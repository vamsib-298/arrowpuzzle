'use strict';
/**
 * R002-04B â€” benchmark of escape-first pruning for the rules-2 solvers.
 * Production (read-only): app/src/main/assets/mechanics.js. Candidate: research/r002/alt/mechanics_escape_first.js
 * (copy of production + ESCAPE-FIRST blocks in solveAStar, solve and createSession().hint).
 *
 * Instance sets (deterministic seeds):
 *   studio  â€” the 9 rules-2 Adventure levels of studio.js.
 *   medium  â€” randomSpec(rnd, 7, 7, [5, 6]) from r002_02_proof_audit.cjs, seed 0x04B00001.
 *   stress  â€” Workshop-scale specs from stressSpec() below (n 8..9, 10..18 arrows, every mechanic), seed 0x04B00002.
 * Per instance and budget (20,000 and 50,000): status, plan length, visited (= production budget unit, bestG.size),
 * expansions, generated successors, peak open-heap size (instrumented twin, checked output-identical), wall time
 * (median of 3 un-instrumented runs) and heapUsed delta (after a forced GC; approximate).
 * Every returned plan is replayed on the independent reference model of r002_02_proof_audit.cjs.
 *
 * Reproduce: node .work\swarm\slot.cjs cpu --tag A04B --timeout 40 -- node research\r002\r002_04b_escape_first.cjs
 * Env overrides: R4B_MEDIUM (2000), R4B_STRESS (120), R4B_TENX_CAP (6), R4B_REPS (3), R4B_DEADLINE_MIN (32), R4B_OUT (results file).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const v8 = require('node:v8');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc');

const ROOT = path.resolve(__dirname, '../..');
const PROD_PATH = path.join(ROOT, 'app/src/main/assets/mechanics.js');
const ALT_PATH = path.join(__dirname, 'alt/mechanics_escape_first.js');
const M = require(PROD_PATH);
const ALT = require(ALT_PATH);
const Studio = require(path.join(ROOT, 'app/src/main/assets/studio.js'));
const { referenceModel, randomSpec, splitmix32 } = require('./r002_02_proof_audit.cjs');

const N_MEDIUM = Number(process.env.R4B_MEDIUM || 2000);
const N_STRESS = Number(process.env.R4B_STRESS || 120);
const REPS = Number(process.env.R4B_REPS || 3);
const DEADLINE_MS = Number(process.env.R4B_DEADLINE_MIN || 32) * 60000;
const OUT = process.env.R4B_OUT || path.join(__dirname, 'results_r002_04b_escape_first.json');
const BUDGETS = [20000, 50000];
const REF_CAP = 100000;
const SLOW_MS = 500;
const TENX_CAP = Number(process.env.R4B_TENX_CAP || 6);
let tenXRuns = 0;
const T0 = performance.now();
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
const pick = (rnd, k) => Math.floor(rnd() * k);
const median = a => { const s = a.slice().sort((x, y) => x - y); return s[(s.length - 1) >> 1]; };
const round = (x, d = 3) => Number(x.toFixed(d));

// ------------------------------------------------------------------------------------------------
// Workshop-scale stress generator. mode 'build': arrows placed so that removal in placement order is
// legal (no later arrow on an earlier arrow's straight ray, no self-blocking); locks/gates use keys that
// leave earlier; links join consecutive arrows; rotations/reversals only add options. mode 'free':
// unconstrained placement and mechanics (mostly unsolvable).
// ------------------------------------------------------------------------------------------------
function rayCells(n, p) {
  const head = p[p.length - 1], prev = p[p.length - 2];
  const dx = head % n - prev % n, dy = Math.floor(head / n) - Math.floor(prev / n);
  let x = head % n, y = Math.floor(head / n);
  const out = [];
  for (;;) { x += dx; y += dy; if (x < 0 || y < 0 || x >= n || y >= n) return out; out.push(y * n + x); }
}

function stressSpec(rnd, mode) {
  const n = 8 + pick(rnd, 2);
  const target = 10 + pick(rnd, 9);
  const used = new Set(), onRay = new Set(), paths = [], rays = [];
  for (let tries = 0; paths.length < target && tries < 4000; tries++) {
    const len = 2 + pick(rnd, 4);
    let c = pick(rnd, n * n);
    if (used.has(c) || (mode === 'build' && onRay.has(c))) continue;
    const p = [c], local = new Set([c]);
    for (let k = 1; k < len; k++) {
      const x = c % n, y = Math.floor(c / n);
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy])
        .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n).map(([a, b]) => b * n + a)
        .filter(q => !used.has(q) && !local.has(q) && !(mode === 'build' && onRay.has(q)));
      if (!opts.length) break;
      c = opts[pick(rnd, opts.length)]; p.push(c); local.add(c);
    }
    if (p.length < 2) continue;
    const ray = rayCells(n, p);
    if (mode === 'build' && ray.some(q => local.has(q))) continue;
    p.forEach(q => used.add(q)); paths.push(p); rays.push(ray);
    if (mode === 'build') ray.forEach(q => onRay.add(q));
  }
  const A = paths.length;
  if (A < 10) return null;
  const spec = { rules: 2, n, paths };
  const time = paths.map((_, i) => i);
  // links (disjoint)
  const grouped = new Set(), links = [];
  for (let k = pick(rnd, 3); k > 0; k--) {
    const size = 2 + pick(rnd, 2);
    let members;
    if (mode === 'build') { const s = pick(rnd, A - size + 1); members = Array.from({ length: size }, (_, j) => s + j); }
    else members = [...new Set(Array.from({ length: size }, () => pick(rnd, A)))];
    if (members.length < 2 || members.some(m => grouped.has(m))) continue;
    members.forEach(m => grouped.add(m)); links.push(members);
    const t = Math.min(...members); members.forEach(m => { time[m] = t; });
  }
  if (links.length) spec.links = links;
  const rot = [...new Set(Array.from({ length: pick(rnd, 4) }, () => pick(rnd, A)))];
  if (rot.length) spec.rotating = rot;
  const rev = [...new Set(Array.from({ length: pick(rnd, 4) }, () => pick(rnd, A)))];
  if (rev.length) spec.reversible = rev;
  const locks = [];
  for (let k = pick(rnd, 4); k > 0; k--) {
    const a = pick(rnd, A), key = pick(rnd, A);
    if (a === key || (mode === 'build' && time[key] >= time[a])) continue;
    locks.push([a, key]);
  }
  if (locks.length) spec.locks = locks;
  const empties = [];
  for (let c = 0; c < n * n; c++) if (!used.has(c)) empties.push(c);
  const take = cands => { if (!cands.length) return -1; const c = cands[pick(rnd, cands.length)]; empties.splice(empties.indexOf(c), 1); return c; };
  const portals = [];
  for (let k = pick(rnd, 3); k > 0; k--) {
    const quiet = mode === 'build' && rnd() < 0.6;
    const pool = () => empties.filter(c => !quiet || !onRay.has(c));
    const a = take(pool()), b = take(pool());
    if (a < 0 || b < 0) break;
    portals.push([a, b]);
  }
  if (portals.length) spec.portals = portals;
  const gates = [];
  for (let k = pick(rnd, 3); k > 0; k--) {
    const cell = take(empties.slice());
    if (cell < 0) break;
    let key = pick(rnd, A);
    if (mode === 'build') {
      const hit = rays.map((r, i) => r.includes(cell) ? time[i] : Infinity);
      const first = Math.min(...hit);
      const ok = time.map((t, i) => i).filter(i => time[i] < first);
      if (first !== Infinity && !ok.length) continue;
      if (ok.length) key = ok[pick(rnd, ok.length)];
    }
    gates.push([cell, key]);
  }
  if (gates.length) spec.gates = gates;
  return spec;
}

// ------------------------------------------------------------------------------------------------
// Reference-model helpers
// ------------------------------------------------------------------------------------------------
const refFromRaw = (ref, raw) => ({
  live: Array.from({ length: ref.A }, (_, i) => Boolean(raw.live & (1 << i))),
  turns: raw.turns.slice(), rev: (raw.reversed || raw.turns.map(() => false)).map(Boolean)
});

function replayOnRef(ref, actions, start) {
  let s = start || ref.initial;
  for (const a of actions) {
    const e = ref.successors(s).find(x => x.type === a.type && x.id === a.id);
    if (!e) return false;
    s = e.s;
  }
  return !s.live.includes(true);
}

// Exact BFS distance to the goal on the reference model (independent of production code).
function refDistance(ref, start, cap = REF_CAP) {
  const s0 = start || ref.initial;
  if (!s0.live.includes(true)) return { status: 'solvable', d: 0, states: 1 };
  const dist = new Map([[ref.canon(s0), 0]]), q = [s0];
  for (let i = 0; i < q.length; i++) {
    const d = dist.get(ref.canon(q[i]));
    for (const e of ref.successors(q[i])) {
      if (!e.s.live.includes(true)) return { status: 'solvable', d: d + 1, states: dist.size };
      const k = ref.canon(e.s);
      if (!dist.has(k)) {
        if (dist.size >= cap) return { status: 'unverified', states: dist.size };
        dist.set(k, d + 1); q.push(e.s);
      }
    }
  }
  return { status: 'unsolvable', states: dist.size };
}

// ------------------------------------------------------------------------------------------------
// Measurement
// ------------------------------------------------------------------------------------------------
const sameResult = (a, b) => a.status === b.status && a.visited === b.visited &&
  JSON.stringify(a.actions || null) === JSON.stringify(b.actions || null);

function timed(fn, withHeap, reps = REPS) {
  let heapDelta = null;
  const ms = [];
  let res;
  for (let r = 0; r < reps; r++) {
    if (r === 0 && withHeap) gc();
    const h0 = r === 0 && withHeap ? process.memoryUsage().heapUsed : 0;
    const t = performance.now();
    res = fn();
    ms.push(performance.now() - t);
    if (r === 0 && withHeap) heapDelta = process.memoryUsage().heapUsed - h0;
    if (ms[0] > SLOW_MS) break; // long runs (> SLOW_MS) are timed once to keep total CPU modest
  }
  return { res, ms: median(ms), heapDelta, reps: ms.length };
}

const phaseMs = { timedRuns: 0, instrumented: 0, replay: 0, tenX: 0, refBfs: 0, hint: 0, analyze: 0 };
const phase = (k, fn) => { const t = performance.now(); try { return fn(); } finally { phaseMs[k] += performance.now() - t; } };
const counters = {
  instrumentMismatch: 0, replayChecked: 0, replayFailed: 0, lengthMismatchBothSolved: 0,
  statusContradiction: 0, refOptimalityChecked: 0, refOptimalityFailed: 0, refStatusContradiction: 0,
  derivedBudgetMismatch: 0, snapDerivationChecked: 0, snapDerivationMismatch: 0, tenXLengthMismatch: 0, tenXContradiction: 0, tenXSkippedCap: 0, errors: []
};

function runInstance(set, idx, spec, opts) {
  const rec = { set, idx, n: spec.n, arrows: spec.paths.length, mech: {} };
  for (const k of ['locks', 'links', 'rotating', 'reversible', 'portals', 'gates']) if (spec[k] && spec[k].length) rec.mech[k] = spec[k].length;
  if (opts.mode) rec.mode = opts.mode;
  if (opts.name) rec.name = opts.name;
  const P = M.compile(spec), Q = ALT.compile(spec);
  const ref = referenceModel(spec);
  rec.b = {};
  const altFirst = idx % 2 === 1;
  const insCache = {};
  const instrument = (name, B) => {
    if (B === 20000 && insCache[name + 50000]) {
      const hi = insCache[name + 50000];
      const derived = hi.snap ? { ...hi.snap, status: 'budget' } : hi;
      if (!opts.checkSnap) return derived;
      const real = ALT.solveAStarInstrumented(name === 'prod' ? P : Q, B, name === 'alt');
      counters.snapDerivationChecked++;
      if (['status', 'visited', 'expanded', 'generated', 'peakOpen', 'nodes', 'forcedExpansions'].some(k => real[k] !== derived[k])) {
        counters.snapDerivationMismatch++; counters.errors.push({ set, idx, name, kind: 'snapDerivationMismatch' });
      }
      return real;
    }
    const r = ALT.solveAStarInstrumented(name === 'prod' ? P : Q, B, name === 'alt', B === 50000 ? 20000 : 0);
    insCache[name + B] = r;
    return r;
  };
  for (const B of [50000, 20000]) {
    const out = {};
    const runs = altFirst ? [['alt', () => ALT.solveAStar(Q, B)], ['prod', () => M.solveAStar(P, B)]]
      : [['prod', () => M.solveAStar(P, B)], ['alt', () => ALT.solveAStar(Q, B)]];
    for (const [name, fn] of runs) {
      const t = phase('timedRuns', () => timed(fn, opts.heap));
      const ins = phase('instrumented', () => instrument(name, B));
      if (!(B === 20000 && ins.status === 'budget' ? t.res.status === 'budget' && t.res.visited === ins.visited : sameResult(t.res, ins))) { counters.instrumentMismatch++; counters.errors.push({ set, idx, B, name, kind: 'instrumentMismatch' }); }
      const r = { s: t.res.status[0], v: t.res.visited, e: ins.expanded, g: ins.generated, o: ins.peakOpen, nd: ins.nodes, f: ins.forcedExpansions, ms: round(t.ms), reps: t.reps };
      if (t.res.status === 'solved') {
        r.len = t.res.actions.length;
        counters.replayChecked++;
        if (!phase('replay', () => replayOnRef(ref, t.res.actions))) { counters.replayFailed++; r.replayFail = true; counters.errors.push({ set, idx, B, name, kind: 'replayFailed' }); }
      }
      if (t.heapDelta !== null) r.heap = t.heapDelta;
      out[name] = r;
    }
    if (out.prod.s === 's' && out.alt.s === 's' && out.prod.len !== out.alt.len) {
      counters.lengthMismatchBothSolved++; counters.errors.push({ set, idx, B, kind: 'lengthMismatch', prod: out.prod.len, alt: out.alt.len });
    }
    if ((out.prod.s === 's' && out.alt.s === 'd') || (out.prod.s === 'd' && out.alt.s === 's')) {
      counters.statusContradiction++; counters.errors.push({ set, idx, B, kind: 'statusContradiction' });
    }
    rec.b[B] = out;
  }
  // Consistency of the budget semantics: the 20k outcome must be derivable from the 50k run.
  for (const name of ['prod', 'alt']) {
    const hi = rec.b[50000][name], lo = rec.b[20000][name];
    const derived = hi.s !== 'b' && hi.v <= 20000 ? hi.s : 'b';
    if (derived !== lo.s) { counters.derivedBudgetMismatch++; counters.errors.push({ set, idx, name, kind: 'derivedBudgetMismatch' }); }
  }
  // 10x re-runs for any budget exhaustion (one 500,000 run; the 200,000 outcome is derived exactly as above).
  for (const name of ['prod', 'alt']) {
    if (rec.b[20000][name].s !== 'b') continue;
    if (rec.b[50000][name].s !== 'b') { const hi = rec.b[50000][name]; rec['x10_' + name] = { derivedFrom50k: true, s200k: hi.s }; continue; }
    if (tenXRuns >= TENX_CAP) { counters.tenXSkippedCap++; rec['x10_' + name] = { skippedCap: true }; continue; }
    tenXRuns++;
    const fn = name === 'prod' ? () => M.solveAStar(P, 500000) : () => ALT.solveAStar(Q, 500000);
    gc();
    const t = performance.now();
    const res = phase('tenX', fn);
    const x = { s: res.status[0], v: res.visited, ms: round(performance.now() - t, 1) };
    if (res.status === 'solved') {
      x.len = res.actions.length;
      counters.replayChecked++;
      if (!replayOnRef(ref, res.actions)) { counters.replayFailed++; x.replayFail = true; counters.errors.push({ set, idx, name, kind: 'replayFailed10x' }); }
    }
    x.s200k = res.status !== 'budget' && res.visited <= 200000 ? x.s : 'b';
    rec['x10_' + name] = x;
  }
  // Compare finished outcomes across all runs of both variants (any budget, incl. 10x).
  const finished = [];
  for (const B of BUDGETS) for (const name of ['prod', 'alt']) finished.push(rec.b[B][name]);
  if (rec.x10_prod && rec.x10_prod.s) finished.push(rec.x10_prod);
  if (rec.x10_alt && rec.x10_alt.s) finished.push(rec.x10_alt);
  const solvedLens = new Set(finished.filter(r => r.s === 's').map(r => r.len));
  const anyDead = finished.some(r => r.s === 'd');
  if (solvedLens.size > 1) { counters.tenXLengthMismatch++; counters.errors.push({ set, idx, kind: 'lengthMismatchAcrossRuns', lens: [...solvedLens] }); }
  if (solvedLens.size && anyDead) { counters.tenXContradiction++; counters.errors.push({ set, idx, kind: 'solvedVsDeadlockAcrossRuns' }); }
  rec.truth = solvedLens.size ? 'solvable' : anyDead ? 'unsolvable' : 'unknown';
  if (solvedLens.size) rec.opt = [...solvedLens][0];
  // Independent reference BFS (bounded) for studio and medium instances.
  if (opts.refBfs) {
    const rd = phase('refBfs', () => refDistance(ref));
    rec.ref = rd.status === 'solvable' ? 's' + rd.d : rd.status === 'unsolvable' ? 'x' : '?';
    if (rd.status !== 'unverified') {
      counters.refOptimalityChecked++;
      const want = rd.status === 'solvable' ? 'solvable' : 'unsolvable';
      if (rec.truth !== 'unknown' && rec.truth !== want) { counters.refStatusContradiction++; counters.errors.push({ set, idx, kind: 'refStatus' }); }
      if (rd.status === 'solvable' && rec.opt !== undefined && rec.opt !== rd.d) { counters.refOptimalityFailed++; counters.errors.push({ set, idx, kind: 'refLength', ref: rd.d, opt: rec.opt }); }
    }
  }
  if (opts.hint) rec.hint = phase('hint', () => hintCheck(spec, P, Q, ref, opts));
  if (opts.analyze) rec.an = phase('analyze', () => analyzeCheck(P, Q));
  return rec;
}

// Hint: initial state plus random-walk states; only states without an enabled escape reach the pruned BFS.
const hintCounters = { prod: { states: 0, bfsStates: 0, none: 0, noneSolvable: 0, illegal: 0, optimal: 0, nonOptimal: 0, unknown: 0, ms: [] },
  alt: { states: 0, bfsStates: 0, none: 0, noneSolvable: 0, illegal: 0, optimal: 0, nonOptimal: 0, unknown: 0, ms: [] }, sameAction: 0, diffAction: 0 };

function distanceOf(spec, P, ref, raw, useRef) {
  if (useRef) {
    const rd = refDistance(ref, refFromRaw(ref, raw));
    return rd.status === 'solvable' ? rd.d : rd.status === 'unsolvable' ? Infinity : undefined;
  }
  const r = ALT.solveAStar({ ...P, initial: raw }, 500000);
  return r.status === 'solved' ? r.actions.length : r.status === 'deadlock' ? Infinity : undefined;
}

function hintCheck(spec, P, Q, ref, opts) {
  const rnd = splitmix32(0x04B0B000 + opts.seedIdx);
  const walks = [[]];
  for (let w = 0; w < opts.hintWalks; w++) {
    const acts = [];
    let s = P.initial;
    const len = 1 + pick(rnd, 6);
    for (let k = 0; k < len; k++) {
      const legal = [];
      for (let id = 0; id < P.count; id++) for (const type of ['escape', 'rotate', 'reverse']) { const ns = P.step(s, { type, id }); if (ns && ns.live) legal.push([{ type, id }, ns]); }
      if (!legal.length) break;
      const [a, ns] = legal[pick(rnd, legal.length)];
      acts.push(a); s = ns;
    }
    if (acts.length) walks.push(acts);
  }
  const out = [];
  for (const acts of walks) {
    const mk = (Mod, puzzle) => { const ses = Mod.createSession(puzzle, true); acts.forEach((a, i) => ses.dispatch({ type: a.type, id: a.id, seq: i + 1 })); return ses; };
    const sp = mk(M, P), sa = mk(ALT, Q);
    let raw = P.initial;
    for (const a of acts) raw = P.step(raw, a);
    const hasEscape = Array.from({ length: P.count }, (_, id) => id).some(id => (raw.live & (1 << id)) && P.step(raw, { type: 'escape', id }));
    const dS = distanceOf(spec, P, ref, raw, opts.refBfs);
    const row = { walk: acts.length, esc: hasEscape, d: dS === Infinity ? 'inf' : dS };
    for (const [name, ses] of [['prod', sp], ['alt', sa]]) {
      const hc = hintCounters[name];
      const t = timed(() => ses.hint(), false);
      const h = t.res;
      hc.states++; if (!hasEscape) hc.bfsStates++;
      hc.ms.push(t.ms);
      row[name] = h.type === 'none' ? 'none' : h.type[0] + h.id;
      row[name + 'Ms'] = round(t.ms);
      if (h.type === 'none') { hc.none++; if (dS !== Infinity && dS !== undefined) hc.noneSolvable++; continue; }
      const ns = P.step(raw, { type: h.type, id: h.id });
      if (!ns) { hc.illegal++; counters.errors.push({ kind: 'hintIllegal', name }); continue; }
      if (dS === undefined || dS === Infinity) { hc.unknown++; continue; }
      const d1 = ns.live ? distanceOf(spec, P, ref, ns, opts.refBfs) : 0;
      if (d1 === undefined) hc.unknown++;
      else if (d1 === dS - 1) hc.optimal++;
      else { hc.nonOptimal++; row[name + 'NonOpt'] = d1; }
    }
    if (row.prod === row.alt) hintCounters.sameAction++; else hintCounters.diffAction++;
    out.push(row);
  }
  return out;
}

const anCounters = { runs: 0, fieldsIdentical: 0, hasSolutionChanged: 0, deadEndCountChanged: 0, otherFieldChanged: 0, prodMs: [], altMs: [], examples: [] };
function analyzeCheck(P, Q) {
  const tp = timed(() => M.analyzeSolvability(P, 5000), false, 1), ta = timed(() => ALT.analyzeSolvability(Q, 5000), false, 1);
  anCounters.runs++; anCounters.prodMs.push(tp.ms); anCounters.altMs.push(ta.ms);
  const a = tp.res, b = ta.res;
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (same) anCounters.fieldsIdentical++;
  else {
    if (a.hasSolution !== b.hasSolution) anCounters.hasSolutionChanged++;
    if (a.deadEndCount !== b.deadEndCount) anCounters.deadEndCountChanged++;
    if (Object.keys(a).some(k => !['hasSolution', 'deadEndCount', 'exploredStates', 'undeterminedStates', 'truncated', 'allReachableSolvable', 'recoverableViaUndoOrRestart'].includes(k) && a[k] !== b[k])) anCounters.otherFieldChanged++;
    if (anCounters.examples.length < 5) anCounters.examples.push({ prod: a, alt: b });
  }
  return same ? 'same' : { prod: a, alt: b };
}

// ------------------------------------------------------------------------------------------------
// Main
// ------------------------------------------------------------------------------------------------
const instances = [];
let truncated = false;
const progress = (label, i, total) => {
  if (i % 100 === 0 || i === total - 1) console.log(`${label} ${i + 1}/${total} t=${((performance.now() - T0) / 1000).toFixed(1)}s heapMB=${(process.memoryUsage().heapUsed / 1048576).toFixed(0)}`);
};

let si = 0;
for (const ch of Studio.ADVENTURE_CHAPTERS) for (const lv of ch.levels) {
  if (lv.rules !== 2) continue;
  instances.push(runInstance('studio', si, lv, { name: lv.name, heap: true, checkSnap: true, refBfs: true, hint: true, hintWalks: 3, seedIdx: si, analyze: true }));
  si++;
}
console.log('studio done', si);

{
  const rnd = splitmix32(0x04B00001);
  let made = 0, skipped = 0;
  for (let t = 0; t < N_MEDIUM; t++) {
    if (performance.now() - T0 > DEADLINE_MS * 0.4) { truncated = true; break; }
    const spec = randomSpec(rnd, 7, 7, [5, 6]);
    if (!spec) { skipped++; continue; }
    try { M.compile(spec); } catch { skipped++; continue; }
    instances.push(runInstance('medium', t, spec, { heap: t % 4 === 0, checkSnap: true, refBfs: true, hint: t % 2 === 0, hintWalks: 2, seedIdx: 1000 + t, analyze: true }));
    made++;
    progress('medium', t, N_MEDIUM);
  }
  console.log('medium done', made, 'skipped', skipped);
}

{
  const rnd = splitmix32(0x04B00002);
  let made = 0, skipped = 0;
  for (let t = 0; t < N_STRESS; t++) {
    if (performance.now() - T0 > DEADLINE_MS) { truncated = true; break; }
    const mode = t % 5 < 3 ? 'build' : 'free';
    const spec = stressSpec(rnd, mode);
    if (!spec) { skipped++; continue; }
    try { M.compile(spec); } catch { skipped++; continue; }
    instances.push(runInstance('stress', t, spec, { mode, heap: true, refBfs: false, hint: t % 3 === 0, hintWalks: 1, seedIdx: 5000 + t }));
    made++;
    progress('stress', t, N_STRESS);
  }
  console.log('stress done', made, 'skipped', skipped);
}

// ------------------------------------------------------------------------------------------------
// Summary
// ------------------------------------------------------------------------------------------------
const q = (arr, p) => { if (!arr.length) return null; const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const dist = arr => arr.length ? { median: round(q(arr, 0.5)), p95: round(q(arr, 0.95)), max: round(q(arr, 1)) } : null;

function summarize(set) {
  const recs = instances.filter(r => r.set === set);
  const s = { instances: recs.length, truth: { solvable: 0, unsolvable: 0, unknown: 0 }, byBudget: {} };
  for (const r of recs) s.truth[r.truth]++;
  if (set === 'stress') s.modes = { build: recs.filter(r => r.mode === 'build').length, free: recs.filter(r => r.mode === 'free').length };
  s.arrows = dist(recs.map(r => r.arrows));
  for (const B of BUDGETS) {
    const b = {};
    for (const name of ['prod', 'alt']) {
      const rs = recs.map(r => r.b[B][name]);
      b[name] = {
        solved: rs.filter(x => x.s === 's').length, provedUnsolvable: rs.filter(x => x.s === 'd').length, budgetExhausted: rs.filter(x => x.s === 'b').length,
        visited: dist(rs.map(x => x.v)), expanded: dist(rs.map(x => x.e)), generated: dist(rs.map(x => x.g)), peakOpen: dist(rs.map(x => x.o)),
        ms: dist(rs.map(x => x.ms)), heapBytes: dist(rs.filter(x => x.heap !== undefined).map(x => x.heap)),
        totalMs: round(rs.reduce((a, x) => a + x.ms, 0), 1)
      };
    }
    const both = recs.filter(r => r.b[B].prod.s !== 'b' && r.b[B].alt.s !== 'b');
    b.bothFinished = both.length;
    b.speedupMs_prodOverAlt = dist(both.map(r => r.b[B].prod.ms / Math.max(r.b[B].alt.ms, 1e-3)));
    b.visitedRatio_prodOverAlt = dist(both.map(r => r.b[B].prod.v / r.b[B].alt.v));
    b.altSlower = both.filter(r => r.b[B].alt.ms > r.b[B].prod.ms).length;
    b.altSlowerBy10pctAnd0_1ms = both.filter(r => r.b[B].alt.ms > 1.1 * r.b[B].prod.ms && r.b[B].alt.ms - r.b[B].prod.ms > 0.1).length;
    b.altMoreVisited = recs.filter(r => r.b[B].alt.v > r.b[B].prod.v).length;
    b.altMoreExpanded = recs.filter(r => r.b[B].alt.e > r.b[B].prod.e).length;
    b.altSlowestCases = both.map(r => ({ idx: r.idx, prodMs: r.b[B].prod.ms, altMs: r.b[B].alt.ms, prodV: r.b[B].prod.v, altV: r.b[B].alt.v }))
      .sort((x, y) => (y.altMs - y.prodMs) - (x.altMs - x.prodMs)).slice(0, 3);
    const pb = recs.filter(r => r.b[B].prod.s === 'b');
    b.prodBudgetFailures = {
      total: pb.length,
      altSolved: pb.filter(r => r.b[B].alt.s === 's').length,
      altProvedUnsolvable: pb.filter(r => r.b[B].alt.s === 'd').length,
      altStillBudget: pb.filter(r => r.b[B].alt.s === 'b').length,
      prod10xSolved: pb.filter(r => r.x10_prod && (B === 20000 ? r.x10_prod.s200k : r.x10_prod.s) === 's').length,
      prod10xDeadlock: pb.filter(r => r.x10_prod && (B === 20000 ? r.x10_prod.s200k : r.x10_prod.s) === 'd').length,
      prod10xBudget: pb.filter(r => r.x10_prod && (B === 20000 ? r.x10_prod.s200k : r.x10_prod.s) === 'b').length,
      prod10xNotRun: pb.filter(r => !r.x10_prod || r.x10_prod.skippedCap).length,
      altSolvedLenEqualsProd10x: pb.filter(r => r.b[B].alt.s === 's' && r.x10_prod && r.x10_prod.s === 's' && r.x10_prod.len === r.b[B].alt.len).length,
      altSolvedProd10xSolvedLenDiffers: pb.filter(r => r.b[B].alt.s === 's' && r.x10_prod && r.x10_prod.s === 's' && r.x10_prod.len !== r.b[B].alt.len).length,
      solvableFalseRejectionsRemoved: pb.filter(r => r.b[B].alt.s === 's').length
    };
    s.byBudget[B] = b;
  }
  const tenx = recs.filter(r => r.x10_prod && r.x10_prod.s);
  s.prod10x = { runs: tenx.length, ms: dist(tenx.map(r => r.x10_prod.ms)), solved: tenx.filter(r => r.x10_prod.s === 's').length,
    deadlock: tenx.filter(r => r.x10_prod.s === 'd').length, budget: tenx.filter(r => r.x10_prod.s === 'b').length };
  const tenxA = recs.filter(r => r.x10_alt && r.x10_alt.s);
  s.alt10x = { runs: tenxA.length, ms: dist(tenxA.map(r => r.x10_alt.ms)), solved: tenxA.filter(r => r.x10_alt.s === 's').length,
    deadlock: tenxA.filter(r => r.x10_alt.s === 'd').length, budget: tenxA.filter(r => r.x10_alt.s === 'b').length };
  const withOpt = recs.filter(r => r.opt !== undefined);
  s.planLength = dist(withOpt.map(r => r.opt));
  if (set !== 'stress') s.refBfs = { solvable: recs.filter(r => r.ref && r.ref[0] === 's').length, unsolvable: recs.filter(r => r.ref === 'x').length, unverified: recs.filter(r => r.ref === '?').length };
  return s;
}

const hintSummary = {};
for (const name of ['prod', 'alt']) { const h = hintCounters[name]; hintSummary[name] = { ...h, ms: dist(h.ms) }; }
hintSummary.sameAction = hintCounters.sameAction; hintSummary.diffAction = hintCounters.diffAction;
const result = {
  task: 'R002-04B escape-first pruning benchmark',
  generatedAt: new Date().toISOString(), node: process.version, platform: process.platform,
  command: 'node .work\\swarm\\slot.cjs cpu --tag A04B --timeout 40 -- node research\\r002\\r002_04b_escape_first.cjs',
  config: { N_MEDIUM, N_STRESS, REPS, SLOW_MS, TENX_CAP, tenXRuns, BUDGETS, REF_CAP, mediumGenerator: 'randomSpec(rnd, 7, 7, [5, 6]) seed 0x04B00001', stressSeed: '0x04B00002', truncated },
  sha256_16: { productionMechanics: sha(PROD_PATH), altMechanics: sha(ALT_PATH) },
  counters,
  summary: { studio: summarize('studio'), medium: summarize('medium'), stress: summarize('stress') },
  hint: hintSummary,
  analyzeSolvability: { ...anCounters, prodMs: dist(anCounters.prodMs), altMs: dist(anCounters.altMs) },
  totalMs: round(performance.now() - T0, 0),
  phaseMs: Object.fromEntries(Object.entries(phaseMs).map(([k, v]) => [k, round(v, 0)])),
  legend: 'b[budget][prod|alt]: s=status(s solved,d deadlock,b budget) v=visited(bestG.size) e=expanded g=generated o=peakOpen nd=nodes f=forcedEscapeExpansions ms=median wall ms heap=heapUsed delta bytes len=plan length; x10_*: one 500k run, s200k derived; truth from all runs; ref=reference BFS (s<d> solvable at distance d | x unsolvable | ? unverified at cap)',
  instances: '__INSTANCES__'
};
const head = JSON.stringify(result, null, 2);
const body = '[\n' + instances.map(x => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]';
fs.writeFileSync(OUT, head.replace('"__INSTANCES__"', body));
const brief = { ...result, instances: undefined };
console.log(JSON.stringify({ counters: brief.counters, totalMs: brief.totalMs, phaseMs: brief.phaseMs, truncated }, null, 1));
for (const set of ['studio', 'medium', 'stress']) {
  const s = result.summary[set];
  console.log(set, 'n=' + s.instances, 'truth', JSON.stringify(s.truth));
  for (const B of BUDGETS) {
    const b = s.byBudget[B];
    console.log(` B=${B} prod s/d/b=${b.prod.solved}/${b.prod.provedUnsolvable}/${b.prod.budgetExhausted} alt s/d/b=${b.alt.solved}/${b.alt.provedUnsolvable}/${b.alt.budgetExhausted}` +
      ` prodMs=${JSON.stringify(b.prod.ms)} altMs=${JSON.stringify(b.alt.ms)} prodV=${JSON.stringify(b.prod.visited)} altV=${JSON.stringify(b.alt.visited)}` +
      ` speedup=${JSON.stringify(b.speedupMs_prodOverAlt)} altSlower=${b.altSlower} altSlower10%=${b.altSlowerBy10pctAnd0_1ms} budgetFail=${JSON.stringify(b.prodBudgetFailures)}`);
  }
}
console.log('hint', JSON.stringify({ prod: { ...hintSummary.prod }, alt: { ...hintSummary.alt }, same: hintSummary.sameAction, diff: hintSummary.diffAction }));
console.log('analyze', JSON.stringify({ ...result.analyzeSolvability, examples: undefined }));
console.log('wrote', path.relative(ROOT, OUT));
