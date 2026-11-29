'use strict';
/**
 * R002-04G — incremental dependency-graph audit of engine.js createIncrementalGraph (rules 1).
 * Research only: reads production modules, is never imported by production.
 * Part 1: differential test after EVERY operation versus recompute-from-scratch (fresh E.compile of the
 *         live paths + independent coordinate oracle E.referenceBlocker), over all 1,000 shipped LEVELS.
 * Part 2: deterministic edge cases. Parts 1-2 run on the working-tree engine ("current") and on
 *         `git show <BASE_REV>:app/src/main/assets/engine.js` ("baseline").
 * Part 3: per-move timing, incremental vs full recompute, at 4, 12 and 26 arrows.
 * Reproduce (repo root):
 *   node .work\swarm\slot.cjs cpu --tag A04G -- node research\r002\r002_04g_incremental.cjs
 * Env: OPS (ops per sequence, 40), SEQS (sequences per mode per level, 1), BENCH_SAMPLES (150), BASE_REV (c7cf9c8).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const E = require('../../app/src/main/assets/engine.js');
const { splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const ROOT = path.resolve(__dirname, '../..');
const BASE_REV = process.env.BASE_REV || 'c7cf9c8';
const OPS = Number(process.env.OPS || 40), SEQS = Number(process.env.SEQS || 1), SAMPLES = Number(process.env.BENCH_SAMPLES || 150);

function loadBaseline() {
  const src = execFileSync('git', ['--no-pager', 'show', BASE_REV + ':app/src/main/assets/engine.js'], { cwd: ROOT, encoding: 'utf8' });
  const mod = { exports: {} };
  vm.runInThisContext('(function (module) {' + src + '\n})', { filename: 'engine.js@' + BASE_REV })(mod);
  return mod.exports;
}
const ENGINES = { current: E, baseline: loadBaseline() };
const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];

// ---------------------------------------------------------------------------------------------
// Oracle: recompute everything from scratch for the live set.
// ---------------------------------------------------------------------------------------------
function oracleFresh(board, mask) {
  const A = board.arrows.length, liveIds = [];
  for (let i = 0; i < A; i++) if (mask[i]) liveIds.push(i);
  const allPending = board.blockers.map(bs => { let c = 0; for (const b of bs) if (mask[b]) c++; return c; });
  if (!liveIds.length) return { liveIds, inDeg: new Map(), free: [], order: [], solved: true, allPending, disagree: 0 };
  const fresh = E.compile(board.n, liveIds.map(i => board.arrows[i]));
  const inDeg = new Map(), free = [];
  let disagree = 0;
  liveIds.forEach((id, k) => {
    const d = fresh.blockers[k].length;
    inDeg.set(id, d);
    if (!d) free.push(id);
    const mapped = fresh.blockers[k].map(j => liveIds[j]), filt = board.blockers[id].filter(b => mask[b]);
    if (mapped.length !== filt.length || mapped.some((v, x) => v !== filt[x])) disagree++;
    if ((E.referenceBlocker(board, id, liveIds) === -1) !== (d === 0)) disagree++;
  });
  const sol = E.solve(fresh);
  return { liveIds, inDeg, free, order: sol.order.map(k => liveIds[k]), solved: sol.solved, allPending, disagree, fresh };
}

function compare(g, board, mask, o) {
  const obs = [], internal = [], A = board.arrows.length;
  for (let i = 0; i < A; i++) if ((g.live[i] ? 1 : 0) !== (mask[i] ? 1 : 0)) { obs.push('liveMask'); break; }
  for (const [id, d] of o.inDeg) if (g.pending[id] !== d) { obs.push('inDegree'); break; }
  if (g.getLegalCount() !== o.free.length) obs.push('legalCount');
  const av = g.available();
  if (av.length !== o.free.length || av.some((v, k) => v !== o.free[k])) obs.push('freeSet');
  const r = g.solveRemaining();
  if (r.solved !== o.solved) obs.push('solvedFlag');
  if (r.order.length !== o.order.length || r.order.some((v, k) => v !== o.order[k])) {
    obs.push('solveOrderExact');
    const local = r.order.map(id => o.liveIds.indexOf(id));
    if (!o.fresh || local.includes(-1) || !E.verifyOrder(o.fresh, local)) obs.push('solveOrderInvalid');
  }
  for (let i = 0; i < A; i++) if (!mask[i] && g.pending[i] !== o.allPending[i]) { internal.push('deadArrowPending'); break; }
  return { obs, internal };
}

// ---------------------------------------------------------------------------------------------
// Part 1: seeded differential sequences.
// ---------------------------------------------------------------------------------------------
const OPS_GAME = [['removeFree', 34], ['attemptBlocked', 14], ['removeRemoved', 5], ['undoLIFO', 18], ['doubleUndo', 4],
  ['redo', 9], ['restart', 3], ['badId', 5], ['solveOut', 2]];
const OPS_API = OPS_GAME.concat([['undoArbitrary', 10], ['restoreRandom', 8], ['restoreSame', 3], ['restoreEdge', 2]]);
function weighted(rnd, table) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * total;
  for (const [name, w] of table) { if (r < w) return name; r -= w; }
  return table[0][0];
}

function newStats() {
  return { sequences: 0, ops: 0, opsByType: {}, divergedSequences: 0, divergedByOp: {}, failByCheck: {}, threw: 0,
    opsWithInternalInvariantBroken: 0, firstDivergenceOpIndex: [], oracleDisagree: 0, examples: [] };
}

// Modes: game = LIFO undo/redo/restart only; api = adds non-LIFO undo and restoreFromLive.
// *Int variants never pass non-integer ids (no undo of an empty-history pop, badId limited to -1, A, A+3).
const MODES = ['game', 'gameInt', 'api', 'apiInt'];
function runSequence(Eng, L, board, rnd, mode, st, cache) {
  const A = board.arrows.length, table = mode.startsWith('api') ? OPS_API : OPS_GAME, intOnly = mode.endsWith('Int');
  const oracle = (b, m) => { const key = m.map(v => (v ? 1 : 0)).join(''); let r = cache.get(key); if (!r) cache.set(key, r = oracleFresh(b, m)); return r; };
  const g = Eng.createIncrementalGraph(board);
  let mask = new Array(A).fill(true), hist = [], redo = [], lastUndone = -1, drain = false;
  let o = oracle(board, mask);
  st.sequences++;
  let c = compare(g, board, mask, o);
  if (c.obs.length) { st.divergedSequences++; st.divergedByOp.init = (st.divergedByOp.init || 0) + 1; return; }
  for (let k = 0; k < OPS; k++) {
    const free = o.free, freeSet = new Set(free), blocked = o.liveIds.filter(i => !freeSet.has(i)), dead = [];
    for (let i = 0; i < A; i++) if (!mask[i]) dead.push(i);
    let op = drain ? 'removeFree' : weighted(rnd, table);
    if (op === 'solveOut') { drain = true; op = 'removeFree'; }
    const fallback = () => (free.length ? 'removeFree' : 'undoLIFO');
    if (op === 'removeFree' && !free.length) { drain = false; op = 'undoLIFO'; }
    if ((op === 'attemptBlocked' && !blocked.length) || ((op === 'removeRemoved' || op === 'undoArbitrary') && !dead.length) ||
      (op === 'doubleUndo' && !(lastUndone >= 0 && mask[lastUndone])) || (op === 'redo' && !redo.length)) op = fallback();
    if (intOnly && op === 'undoLIFO' && !hist.length) op = free.length ? 'removeFree' : dead.length ? 'undoArbitrary' : 'restart';
    let label = op, ret, expect, threw = null;
    try {
      if (op === 'removeFree') {
        const id = pick(rnd, free); expect = true; ret = g.remove(id);
        mask[id] = false; hist.push(id); redo = [];
      } else if (op === 'attemptBlocked') { expect = false; ret = g.remove(pick(rnd, blocked)); }
      else if (op === 'removeRemoved') { expect = false; ret = g.remove(pick(rnd, dead)); }
      else if (op === 'undoLIFO') {
        const id = hist.pop();
        if (id === undefined) label = 'undoPastStart';
        expect = id !== undefined; ret = g.undo(id);
        if (id !== undefined) { mask[id] = true; redo.push(id); lastUndone = id; }
      } else if (op === 'doubleUndo') { expect = false; ret = g.undo(lastUndone); }
      else if (op === 'redo') {
        const id = redo.pop(); expect = freeSet.has(id); ret = g.remove(id);
        if (expect) { mask[id] = false; hist.push(id); }
      } else if (op === 'restart') { g.reset(); mask = new Array(A).fill(true); hist = []; redo = []; lastUndone = -1; }
      else if (op === 'badId') {
        const id = pick(rnd, intOnly ? [-1, A, A + 3] : [-1, A, A + 3, NaN, 1.5, undefined]), useUndo = rnd() < 0.5;
        label = (useUndo ? 'badId.undo(' : 'badId.remove(') + String(id) + ')';
        expect = false; ret = useUndo ? g.undo(id) : g.remove(id);
      } else if (op === 'undoArbitrary') {
        const id = pick(rnd, dead); expect = true; ret = g.undo(id);
        mask[id] = true; hist = hist.filter(x => x !== id); redo = [];
      } else if (op === 'restoreRandom') {
        const p = 0.15 + 0.7 * rnd(), next = mask.map(() => rnd() < p);
        g.restoreFromLive(rnd() < 0.5 ? Uint8Array.from(next, Number) : next.slice());
        mask = next; hist = []; redo = [];
      } else if (op === 'restoreSame') { g.restoreFromLive(mask.slice()); }
      else if (op === 'restoreEdge') {
        const v = rnd() < 0.5; mask = new Array(A).fill(v); g.restoreFromLive(mask.slice()); hist = []; redo = [];
      }
    } catch (e) { threw = e.constructor.name + ': ' + e.message; }
    st.ops++;
    const typeKey = label.startsWith('badId') ? label.replace(/\(.*\)/, '') : label;
    st.opsByType[typeKey] = (st.opsByType[typeKey] || 0) + 1;
    o = oracle(board, mask);
    st.oracleDisagree += o.disagree;
    c = compare(g, board, mask, o);
    if (threw) { c.obs.unshift('threw'); st.threw++; }
    if (expect !== undefined && ret !== expect && !threw) c.obs.unshift('returnValue');
    if (c.internal.length) st.opsWithInternalInvariantBroken++;
    if (c.obs.length) {
      st.divergedSequences++;
      st.divergedByOp[typeKey] = (st.divergedByOp[typeKey] || 0) + 1;
      st.firstDivergenceOpIndex.push(k);
      for (const f of c.obs) st.failByCheck[f] = (st.failByCheck[f] || 0) + 1;
      if (st.examples.length < 6) st.examples.push({ level: L.id, mode, op: k, label, ret, expect, threw, failed: c.obs,
        internal: c.internal, liveCount: o.liveIds.length, oracleFree: o.free.slice(0, 8), graphFree: g.available().slice(0, 8),
        graphLegal: g.getLegalCount() });
      return;
    }
  }
}

// Both engines replay identical seeded sequences per level; the per-level oracle cache is shared.
function differentialAll() {
  const out = {}, ns = {};
  for (const eng of Object.keys(ENGINES)) { out[eng] = Object.fromEntries(MODES.map(m => [m, newStats()])); ns[eng] = 0n; }
  LEVELS.forEach((L, li) => {
    if (L.rules !== 1) return;
    const board = E.compile(L.n, L.paths), cache = new Map();
    for (const [eng, Eng] of Object.entries(ENGINES)) {
      const t0 = process.hrtime.bigint();
      for (const [mi, mode] of MODES.entries())
        for (let s = 0; s < SEQS; s++) runSequence(Eng, L, board, splitmix32(0xA0469 + li * 7919 + s * 104729 + mi * 15485863), mode, out[eng][mode], cache);
      ns[eng] += process.hrtime.bigint() - t0;
    }
  });
  for (const eng of Object.keys(ENGINES)) {
    for (const st of MODES.map(m => out[eng][m])) {
      const f = st.firstDivergenceOpIndex.slice().sort((a, b) => a - b);
      st.firstDivergenceOpIndex = f.length ? { n: f.length, min: f[0], median: f[f.length >> 1], max: f[f.length - 1] } : null;
    }
    out[eng].wallMsIncludingOracle = Number((Number(ns[eng]) / 1e6).toFixed(0));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Part 2: deterministic edge cases.
// ---------------------------------------------------------------------------------------------
function edgeCases(Eng) {
  const res = [];
  const run = (name, fn) => { try { const r = fn(); res.push({ name, pass: r.pass, detail: r.detail }); } catch (e) { res.push({ name, pass: false, detail: 'threw ' + e.constructor.name + ': ' + e.message }); } };
  const b = E.compile(5, [[0, 1], [7, 2], [23, 22, 17]]); // blockers [[1],[],[1]]
  const snap = g => ({ live: Array.from(g.live), pending: Array.from(g.pending), legal: g.getLegalCount(), avail: g.available(), keys: Object.keys(g.live).length });
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  run('removeAlreadyRemoved', () => { const g = Eng.createIncrementalGraph(b); g.remove(1); const s0 = snap(g); const r = g.remove(1); return { pass: r === false && same(s0, snap(g)), detail: { ret: r } }; });
  run('undoPastStart([].pop())', () => { const g = Eng.createIncrementalGraph(b); const s0 = snap(g); const r = g.undo([].pop()); return { pass: r === false && same(s0, snap(g)), detail: { ret: r, after: snap(g) } }; });
  run('undoOutOfRange(-1,3)', () => { const g = Eng.createIncrementalGraph(b); const s0 = snap(g); const r = [g.undo(-1), g.undo(3)]; return { pass: r.every(x => x === false) && same(s0, snap(g)), detail: { ret: r } }; });
  run('undoNonInteger(NaN,1.5)', () => { const g = Eng.createIncrementalGraph(b); const s0 = snap(g); const r = [g.undo(NaN), g.undo(1.5)]; return { pass: r.every(x => x === false) && same(s0, snap(g)), detail: { ret: r } }; });
  run('doubleUndo', () => { const g = Eng.createIncrementalGraph(b); const r = [g.remove(1), g.undo(1), g.undo(1)]; return { pass: same(r, [true, true, false]) && same(snap(g), snap(Eng.createIncrementalGraph(b))), detail: { ret: r } }; });
  run('emptyBoardObject', () => { const g = Eng.createIncrementalGraph({ n: 5, arrows: [], blockers: [], unlocks: [] }); const r = { legal: g.getLegalCount(), avail: g.available(), solve: g.solveRemaining(), rm: g.remove(0), un: g.undo(0) };
    return { pass: r.legal === 0 && !r.avail.length && r.solve.solved && !r.solve.order.length && r.rm === false && r.un === false, detail: r }; });
  run('emptyStateAfterSolvingLevel1', () => { const L = LEVELS[0], bb = E.compile(L.n, L.paths), g = Eng.createIncrementalGraph(bb); const ok = E.solve(bb).order.every(id => g.remove(id));
    const s = g.solveRemaining(); return { pass: ok && g.getLegalCount() === 0 && !g.available().length && s.solved && !s.order.length, detail: { arrows: bb.arrows.length } }; });
  run('singleArrowBoard', () => { const one = E.compile(5, [[0, 1]]), g = Eng.createIncrementalGraph(one); const r = [g.getLegalCount(), g.remove(0), g.getLegalCount(), g.remove(0), g.undo(0), g.getLegalCount(), g.undo(0)];
    return { pass: same(r, [1, true, 0, false, true, 1, false]), detail: r }; });
  run('rules2Guard', () => { let t = 0; for (const x of [{ rules: 2, n: 5, arrows: [] }, null, undefined]) { try { Eng.createIncrementalGraph(x); } catch { t++; } } return { pass: t === 3, detail: { threwFor: t } }; });
  run('restoreThenUndoBlocked', () => { const g = Eng.createIncrementalGraph(b); g.restoreFromLive([false, true, true]); const u = g.undo(0); const r = { undo: u, legal: g.getLegalCount(), avail: g.available(), pending0: g.pending[0], remove0: g.remove(0) };
    return { pass: u && r.legal === 1 && same(r.avail, [1]) && r.pending0 === 1 && r.remove0 === false, detail: r }; });
  run('restoreThenRemoveThenUndo', () => { const g = Eng.createIncrementalGraph(b); g.restoreFromLive([false, true, false]); const r1 = g.remove(1); const pend = Array.from(g.pending); const u = g.undo(0);
    const r = { remove1: r1, pendingAfterRemove: pend, undo0: u, legal: g.getLegalCount(), avail: g.available(), remove0: g.remove(0) };
    return { pass: r1 && u && r.legal === 1 && same(r.avail, [0]) && r.remove0 === true, detail: r }; });
  run('restoreRoundTripEqualsIncrementalState', () => { const L = LEVELS[500], bb = E.compile(L.n, L.paths), g = Eng.createIncrementalGraph(bb), h = Eng.createIncrementalGraph(bb);
    const ord = E.solve(bb).order; for (const id of ord.slice(0, Math.floor(ord.length / 2))) g.remove(id); h.restoreFromLive(Array.from(g.live));
    return { pass: same(snap(g), snap(h)), detail: { incPending: Array.from(g.pending), restorePending: Array.from(h.pending) } }; });
  run('restoreFullEqualsReset', () => { const g = Eng.createIncrementalGraph(b), h = Eng.createIncrementalGraph(b); g.remove(1); g.restoreFromLive([1, 1, 1]); return { pass: same(snap(g), snap(h)), detail: snap(g) }; });
  run('documented:restoreShortMask([true])', () => { const g = Eng.createIncrementalGraph(b); g.restoreFromLive([true]); return { pass: true, detail: snap(g) }; });
  run('documented:stringId("1")', () => { const g = Eng.createIncrementalGraph(b); return { pass: true, detail: { removeStr: g.remove('1'), undoStr: g.undo('1') } }; });
  return res;
}

// ---------------------------------------------------------------------------------------------
// Part 3: per-move timing (batched; distribution is over batches).
// ---------------------------------------------------------------------------------------------
function quant(a, q) { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]; }
function bench() {
  const out = {};
  let sink = 0;
  for (const size of [4, 12, 26]) {
    const levels = LEVELS.filter(L => L.rules === 1 && L.paths.length === size).slice(0, 5);
    const per = { incremental: [], restoreCurrent: [], restoreBaseline: [], freshCompile: [] };
    for (const L of levels) {
      const board = E.compile(L.n, L.paths), A = size, order = E.solve(board).order, rev = order.slice().reverse();
      const gI = E.createIncrementalGraph(board), gR = E.createIncrementalGraph(board), gB = ENGINES.baseline.createIncrementalGraph(board);
      const methods = {
        incremental: { K: Math.ceil(4000 / (2 * A)), fn() { for (const id of order) { gI.remove(id); sink += gI.getLegalCount(); } for (const id of rev) { gI.undo(id); sink += gI.getLegalCount(); } } },
        restoreCurrent: { K: Math.ceil(400 / (2 * A)), fn() { const m = new Uint8Array(A).fill(1); for (const id of order) { m[id] = 0; gR.restoreFromLive(m); sink += gR.getLegalCount(); } for (const id of rev) { m[id] = 1; gR.restoreFromLive(m); sink += gR.getLegalCount(); } } },
        restoreBaseline: { K: Math.ceil(400 / (2 * A)), fn() { const m = new Uint8Array(A).fill(1); for (const id of order) { m[id] = 0; gB.restoreFromLive(m); sink += gB.getLegalCount(); } for (const id of rev) { m[id] = 1; gB.restoreFromLive(m); sink += gB.getLegalCount(); } } },
        freshCompile: { K: Math.ceil(40 / (2 * A)), fn() {
          const m = new Uint8Array(A).fill(1);
          const step = () => { const ps = []; for (let i = 0; i < A; i++) if (m[i]) ps.push(board.arrows[i]); if (ps.length) { const fb = E.compile(board.n, ps); for (const bs of fb.blockers) if (!bs.length) sink++; } };
          for (const id of order) { m[id] = 0; step(); } for (const id of rev) { m[id] = 1; step(); }
        } }
      };
      for (const [name, { K, fn }] of Object.entries(methods)) {
        for (let w = 0; w < 30; w++) for (let k = 0; k < K; k++) fn();
        for (let s = 0; s < SAMPLES; s++) {
          const t = process.hrtime.bigint();
          for (let k = 0; k < K; k++) fn();
          per[name].push(Number(process.hrtime.bigint() - t) / (K * 2 * A));
        }
      }
    }
    const summary = {};
    for (const [name, v] of Object.entries(per)) summary[name] = { samples: v.length, nsPerMoveMedian: Number(quant(v, 0.5).toFixed(1)), nsPerMoveP95: Number(quant(v, 0.95).toFixed(1)) };
    summary.speedupMedian = {
      vsRestoreCurrent: Number((summary.restoreCurrent.nsPerMoveMedian / summary.incremental.nsPerMoveMedian).toFixed(1)),
      vsFreshCompile: Number((summary.freshCompile.nsPerMoveMedian / summary.incremental.nsPerMoveMedian).toFixed(1)),
      restoreFixOverheadRatio: Number((summary.restoreCurrent.nsPerMoveMedian / summary.restoreBaseline.nsPerMoveMedian).toFixed(2))
    };
    out['arrows' + size] = { levels: levels.map(L => ({ id: L.id, n: L.n, edges: E.compile(L.n, L.paths).blockers.reduce((s, x) => s + x.length, 0) })), ...summary };
  }
  // Interleaved A/B of restoreFromLive (current vs baseline) so machine-load drift hits both equally.
  for (const size of [12, 26]) {
    const boards = LEVELS.filter(L => L.rules === 1 && L.paths.length === size).slice(0, 5).map(L => E.compile(L.n, L.paths));
    const gs = { current: boards.map(b => E.createIncrementalGraph(b)), baseline: boards.map(b => ENGINES.baseline.createIncrementalGraph(b)) };
    const orders = boards.map(b => E.solve(b).order);
    const run = name => {
      const t = process.hrtime.bigint(); let ops = 0;
      for (let k = 0; k < 40; k++) boards.forEach((b, j) => {
        const g = gs[name][j], m = new Uint8Array(size).fill(1);
        for (const id of orders[j]) { m[id] = 0; g.restoreFromLive(m); ops++; }
        for (const id of orders[j].slice().reverse()) { m[id] = 1; g.restoreFromLive(m); ops++; }
      });
      return Number(process.hrtime.bigint() - t) / ops;
    };
    for (let w = 0; w < 10; w++) { run('current'); run('baseline'); }
    const c = [], bl = [];
    for (let r = 0; r < 41; r++) { if (r % 2) { c.push(run('current')); bl.push(run('baseline')); } else { bl.push(run('baseline')); c.push(run('current')); } }
    out['restoreAB_arrows' + size] = { rounds: 41, currentNsPerRestoreMedian: Number(quant(c, 0.5).toFixed(1)), baselineNsPerRestoreMedian: Number(quant(bl, 0.5).toFixed(1)),
      ratio: Number((quant(c, 0.5) / quant(bl, 0.5)).toFixed(2)) };
  }
  out.sink = sink % 1000;
  return out;
}

const t0 = Date.now();
const result = {
  generatedAt: new Date().toISOString(), node: process.version, baseRev: BASE_REV,
  command: 'node .work\\swarm\\slot.cjs cpu --tag A04G -- node research\\r002\\r002_04g_incremental.cjs',
  params: { OPS, SEQS, BENCH_SAMPLES: SAMPLES, levels: LEVELS.length, seedFormula: '0xA0469 + levelIndex*7919 + seq*104729 + modeIndex*15485863 (splitmix32)' },
  differential: differentialAll(),
  edgeCases: { current: edgeCases(ENGINES.current), baseline: edgeCases(ENGINES.baseline) },
  benchmark: bench()
};
result.totalMs = Date.now() - t0;
fs.writeFileSync(path.join(__dirname, 'results_r002_04g_incremental.json'), JSON.stringify(result, null, 2));
const brief = { differential: {}, edgeFailures: {}, benchmark: result.benchmark, totalMs: result.totalMs };
for (const [eng, d] of Object.entries(result.differential)) for (const mode of MODES) {
  const s = d[mode];
  brief.differential[eng + '.' + mode] = { sequences: s.sequences, ops: s.ops, diverged: s.divergedSequences, byOp: s.divergedByOp, byCheck: s.failByCheck,
    internalBrokenOps: s.opsWithInternalInvariantBroken, oracleDisagree: s.oracleDisagree, firstDiv: s.firstDivergenceOpIndex };
}
for (const [eng, r] of Object.entries(result.edgeCases)) brief.edgeFailures[eng] = r.filter(x => !x.pass).map(x => x.name);
console.log(JSON.stringify(brief, null, 1));
