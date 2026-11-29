'use strict';
/**
 * R002-05 complexity audit (agent P05-CPLX). Research only: reads production modules, never edits them.
 *
 * Part 1 (rules 1, engine.js): solvable <=> blocker digraph acyclic; every topological order is a solution;
 *   removal never creates blockers. Checked on all 1,000 shipped LEVELS. Exact linear-extension counts e(P)
 *   (component decomposition + order-ideal DP, BigInt) and order-ideal counts i(P), plus cheap bounds.
 * Part 2 (rules 2, mechanics.js): exact canonical state bound, decoupling/monotonicity theorems,
 *   a polynomial greedy decision procedure and an orientation-cost DP for optimal plan length, all compared
 *   against exhaustive reachable-state BFS built from the independent referenceModel of R002-02.
 * Part 3: production solveAStar budget behaviour on scaling families and Workshop-sized random specs.
 *
 * Reproduce: node research\r002\r002_05_complexity.cjs   (writes results_r002_05_complexity.json)
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const M = require('../../app/src/main/assets/mechanics.js');
const W = require('../../app/src/main/assets/workshop.js');
const Studio = require('../../app/src/main/assets/studio.js');
const G = require('../../app/src/main/assets/generator.js');
const { referenceModel, randomSpec, splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const T0 = performance.now();
const ms = t => Number((performance.now() - t).toFixed(1));
const pick = (rnd, k) => Math.floor(rnd() * k);
const popcount = x => { let c = 0; while (x) { x &= x - 1; c++; } return c; };
function stats(arr) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return { n: s.length, min: s[0], p10: q(0.1), median: q(0.5), mean: Number((s.reduce((a, b) => a + b, 0) / s.length).toFixed(4)), p90: q(0.9), max: s[s.length - 1] };
}
function factBig(n) { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; }
function log2Big(x) {
  if (x <= 0n) return -Infinity;
  const s = x.toString(2);
  if (s.length <= 53) return Math.log2(parseInt(s, 2));
  return Math.log2(parseInt(s.slice(0, 53), 2)) + (s.length - 53);
}
const r4 = x => Number(x.toFixed(4));

// =============================================================================================
// Part 1 — rules 1
// =============================================================================================
function isAcyclicDFS(A, unlocks) {
  // Iterative three-colour DFS (independent of Engine.solve's Kahn queue).
  const colour = new Uint8Array(A);
  for (let r = 0; r < A; r++) {
    if (colour[r]) continue;
    const stack = [[r, 0]]; colour[r] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1], [v, i] = top;
      if (i < unlocks[v].length) {
        top[1]++;
        const w = unlocks[v][i];
        if (colour[w] === 1) return false;
        if (!colour[w]) { colour[w] = 1; stack.push([w, 0]); }
      } else { colour[v] = 2; stack.pop(); }
    }
  }
  return true;
}
function randomTopo(board, rnd) {
  const A = board.arrows.length, cnt = board.blockers.map(b => b.length), avail = [], out = [];
  for (let i = 0; i < A; i++) if (!cnt[i]) avail.push(i);
  while (avail.length) {
    const j = pick(rnd, avail.length), v = avail[j];
    avail[j] = avail[avail.length - 1]; avail.pop(); out.push(v);
    for (const w of board.unlocks[v]) if (--cnt[w] === 0) avail.push(w);
  }
  return out;
}
const IDEAL_LAYER_CAP = 1500000;
function componentCount(board, comp) {
  // Exact e(C) and i(C) by layered order-ideal DP. Returns null when a layer exceeds the cap.
  const s = comp.length, local = new Map(comp.map((v, i) => [v, i]));
  const need = comp.map(v => board.blockers[v].reduce((m, u) => m | (1 << local.get(u)), 0));
  let cur = new Map([[0, 1n]]), ideals = 1, maxLayer = 1;
  for (let layer = 0; layer < s; layer++) {
    const next = new Map();
    for (const [mask, c] of cur) for (let v = 0; v < s; v++) {
      if (mask & (1 << v) || (need[v] & mask) !== need[v]) continue;
      const nm = mask | (1 << v);
      next.set(nm, (next.get(nm) || 0n) + c);
    }
    if (next.size > IDEAL_LAYER_CAP) return null;
    ideals += next.size; maxLayer = Math.max(maxLayer, next.size); cur = next;
  }
  return { e: cur.get((2 ** s - 1) | 0) ?? cur.values().next().value, ideals, maxLayer };
}
function componentBounds(board, comp) {
  // Lower: prod |height level|!  (level-by-level orders are linear extensions).
  // Upper: s!/prod c_j! over a minimum chain partition (Kuhn matching on the transitive closure);
  //        a linear extension is determined by how it interleaves the chains.
  const s = comp.length, local = new Map(comp.map((v, i) => [v, i]));
  const lvl = new Map();
  const level = v => { if (lvl.has(v)) return lvl.get(v); const x = Math.max(-1, ...board.blockers[v].map(level)) + 1; lvl.set(v, x); return x; };
  const sizes = new Map(); for (const v of comp) { const l = level(v); sizes.set(l, (sizes.get(l) || 0) + 1); }
  let lower = 1n; for (const c of sizes.values()) lower *= factBig(c);
  const less = Array.from({ length: s }, () => new Uint8Array(s));
  comp.forEach(v => board.blockers[v].forEach(u => { less[local.get(u)][local.get(v)] = 1; }));
  for (let k = 0; k < s; k++) for (let i = 0; i < s; i++) if (less[i][k]) for (let j = 0; j < s; j++) if (less[k][j]) less[i][j] = 1;
  const matchR = new Int32Array(s).fill(-1), matchL = new Int32Array(s).fill(-1);
  const kuhn = (u, vis) => { for (let v = 0; v < s; v++) if (less[u][v] && !vis[v]) { vis[v] = 1; if (matchR[v] < 0 || kuhn(matchR[v], vis)) { matchR[v] = u; matchL[u] = v; return true; } } return false; };
  for (let u = 0; u < s; u++) kuhn(u, new Uint8Array(s));
  let upper = factBig(s);
  for (let u = 0; u < s; u++) if (matchR[u] < 0) { let len = 0; for (let x = u; x >= 0; x = matchL[x]) len++; upper /= factBig(len); }
  return { lower, upper, width: Array.from(matchR).filter(x => x < 0).length };
}
function part1() {
  const t = performance.now(), rnd = splitmix32(0x5051);
  const r = {
    levels: LEVELS.length, rules1: 0, acyclicDFS: 0, engineSolved: 0, dfsVsEngineMismatch: 0, nontrivialSCC: 0,
    randomTopoOrdersPerLevel: 20, randomTopoOrdersChecked: 0, randomTopoOrderRejectedByGeometricOracle: 0,
    dispatchReplays: 0, dispatchReplayFailures: 0, reversedOrderControlsWithEdges: 0, reversedOrderControlRejected: 0,
    freeStaysFreeChecks: 0, freeStaysFreeViolations: 0, levelsWithStoredSolution: 0, storedSolutionNotTopological: 0,
    exactCountLevels: 0, boundOnlyLevels: 0, boundsViolatedWhereExact: 0, arrows: null, edges: null, components: null,
    log2LinearExtensions: null, freedomExact: null, log2OrderIdeals: null, boundsLog2GapWhereExact: null, perLevel: []
  };
  const arrows = [], edges = [], comps = [], le = [], freedom = [], idealsL = [], gap = [];
  const limit = Math.min(LEVELS.length, Number(process.env.P05_LEVELS || LEVELS.length));
  for (let li = 0; li < limit; li++) {
    const L = LEVELS[li];
    if (L.rules !== undefined && L.rules !== 1) continue;
    r.rules1++;
    const board = E.compile(L.n, L.paths), A = board.arrows.length;
    const nE = board.blockers.reduce((s, b) => s + b.length, 0);
    const acyc = isAcyclicDFS(A, board.unlocks), sol = E.solve(board);
    if (acyc) r.acyclicDFS++;
    if (sol.solved) r.engineSolved++;
    if (acyc !== sol.solved) r.dfsVsEngineMismatch++;
    if (E.scc(board).some(g => g.length > 1)) r.nontrivialSCC++;
    if (Array.isArray(L.solution)) {
      r.levelsWithStoredSolution++;
      const pos = new Map(L.solution.map((v, i) => [v, i]));
      if (L.solution.length !== A || board.blockers.some((bs, v) => bs.some(u => !(pos.get(u) < pos.get(v))))) r.storedSolutionNotTopological++;
    }
    for (let k = 0; k < r.randomTopoOrdersPerLevel; k++) {
      const order = randomTopo(board, rnd);
      r.randomTopoOrdersChecked++;
      if (!E.verifyOrder(board, order)) r.randomTopoOrderRejectedByGeometricOracle++;
      if (k === 0) {
        // Replay through production dispatch in classic mode: no life may be lost and the board must be won.
        let s = E.initial(board, 'classic'), ok = true;
        for (const id of order) { const res = E.dispatch(board, s, { type: 'attempt', id, seq: s.serial + 1 }); if (res.event !== 'removed') ok = false; s = res.state; }
        r.dispatchReplays++;
        if (!ok || E.status(s) !== 'won' || s.lives !== 3) r.dispatchReplayFailures++;
        // Free-stays-free along the order, using the coordinate oracle (not the blockers array).
        const live = new Set(board.arrows.keys());
        let freePrev = null;
        for (const id of order) {
          const liveArr = [...live];
          const free = new Set(liveArr.filter(v => E.referenceBlocker(board, v, liveArr) === -1));
          if (freePrev) for (const v of freePrev) if (live.has(v)) { r.freeStaysFreeChecks++; if (!free.has(v)) r.freeStaysFreeViolations++; }
          freePrev = free; live.delete(id);
        }
        if (nE > 0) { r.reversedOrderControlsWithEdges++; if (!E.verifyOrder(board, order.slice().reverse())) r.reversedOrderControlRejected++; }
      }
    }
    // Linear extensions.
    const groups = E.components(board);
    let eTotal = factBig(A), idealsTotal = 1n, exact = true, lowTotal = factBig(A), upTotal = factBig(A), maxComp = 0;
    for (const g of groups) {
      maxComp = Math.max(maxComp, g.length);
      const fs_ = factBig(g.length);
      eTotal /= fs_; lowTotal /= fs_; upTotal /= fs_;
      const b = componentBounds(board, g);
      lowTotal *= b.lower; upTotal *= b.upper;
      const c = exact ? componentCount(board, g) : null;
      if (!c) { exact = false; continue; }
      if (c.e < b.lower || c.e > b.upper) r.boundsViolatedWhereExact++;
      eTotal *= c.e; idealsTotal *= BigInt(c.ideals);
    }
    const logFact = log2Big(factBig(A));
    const row = { level: li + 1, n: L.n, arrows: A, edges: nE, components: groups.length, maxComponent: maxComp, depth: sol.depth,
      log2LowerBound: r4(log2Big(lowTotal)), log2UpperBound: r4(log2Big(upTotal)), log2Factorial: r4(logFact) };
    if (exact) {
      r.exactCountLevels++;
      row.linearExtensions = eTotal.toString(); row.orderIdeals = idealsTotal.toString();
      row.log2LinearExtensions = r4(log2Big(eTotal)); row.freedom = A > 1 ? r4(log2Big(eTotal) / logFact) : 1;
      le.push(row.log2LinearExtensions); freedom.push(row.freedom); idealsL.push(r4(log2Big(idealsTotal)));
      gap.push(r4(row.log2UpperBound - row.log2LowerBound));
    } else r.boundOnlyLevels++;
    arrows.push(A); edges.push(nE); comps.push(groups.length);
    r.perLevel.push(row);
  }
  Object.assign(r, { arrows: stats(arrows), edges: stats(edges), components: stats(comps), log2LinearExtensions: stats(le),
    freedomExact: stats(freedom), log2OrderIdeals: stats(idealsL), boundsLog2GapWhereExact: stats(gap) });
  const byFreedom = r.perLevel.filter(x => x.freedom !== undefined).sort((a, b) => a.freedom - b.freedom);
  r.lowestFreedom = byFreedom.slice(0, 3).map(x => ({ level: x.level, arrows: x.arrows, freedom: x.freedom, linearExtensions: x.linearExtensions }));
  r.highestFreedom = byFreedom.slice(-3).map(x => ({ level: x.level, arrows: x.arrows, freedom: x.freedom, linearExtensions: x.linearExtensions }));
  const big = r.perLevel.filter(x => x.linearExtensions).sort((a, b) => b.log2LinearExtensions - a.log2LinearExtensions)[0];
  r.mostLinearExtensions = big && { level: big.level, arrows: big.arrows, linearExtensions: big.linearExtensions, orderIdeals: big.orderIdeals };
  r.ms = ms(t);
  return r;
}

// Small brute-force cross-check of the linear-extension DP (permutation enumeration), on shipped levels split
// into components of <= 8 arrows, so the counter itself is validated.
function part1DPcheck() {
  const r = { componentsChecked: 0, mismatches: 0 };
  for (const L of LEVELS.slice(0, 200)) {
    const board = E.compile(L.n, L.paths);
    for (const g of E.components(board)) {
      if (g.length > 8 || g.length < 2) continue;
      const c = componentCount(board, g);
      const local = new Map(g.map((v, i) => [v, i])), need = g.map(v => board.blockers[v].reduce((m, u) => m | (1 << local.get(u)), 0));
      let brute = 0;
      const rec = (used, rem) => { if (used === g.length) { brute++; return; } for (let v = 0; v < g.length; v++) if (!(rem & (1 << v)) && (need[v] & rem) === need[v]) rec(used + 1, rem | (1 << v)); };
      rec(0, 0);
      r.componentsChecked++;
      if (BigInt(brute) !== c.e) r.mismatches++;
    }
  }
  return r;
}

// =============================================================================================
// Part 2 — rules 2 theory checks against exhaustive BFS of the independent reference model
// =============================================================================================
function r2Model(spec) {
  const ref = referenceModel(spec), A = ref.A;
  const rot = new Set(spec.rotating || []), rv = new Set(spec.reversible || []);
  const O = Array.from({ length: A }, (_, m) => {
    const out = [];
    for (let t = 0; t < (rot.has(m) ? 4 : 1); t++) for (const r of (rv.has(m) ? [false, true] : [false])) out.push([t, r]);
    return out;
  });
  const gk = new Map();
  for (let i = 0; i < A; i++) gk.set(ref.groupOf[i].join(','), ref.groupOf[i]);
  const groups = [...gk.values()], gMask = groups.map(g => g.reduce((m, i) => m | (1 << i), 0));
  const groupIdx = Array(A); groups.forEach((g, gi) => g.forEach(i => { groupIdx[i] = gi; }));
  const full = (2 ** A - 1) | 0;
  const clearMemo = new Map();
  function clearSet(m, L) {
    const key = m * 1073741824 + L;
    let v = clearMemo.get(key);
    if (v) return v;
    const live = Array.from({ length: A }, (_, i) => Boolean(L & (1 << i)));
    v = O[m].map(([t, r]) => {
      const turns = Array(A).fill(0), rev = Array(A).fill(false); turns[m] = t; rev[m] = r;
      return ref.rayClear({ live, turns, rev }, m, groups[groupIdx[m]]);
    });
    clearMemo.set(key, v);
    return v;
  }
  const esc = (gi, L) => (gMask[gi] & L) === gMask[gi] && groups[gi].every(m => clearSet(m, L).some(Boolean));
  function cstar(m, L, t0, r0) {
    const cs = clearSet(m, L); let best = Infinity;
    O[m].forEach(([t, r], k) => { if (cs[k]) best = Math.min(best, ((t - t0 + 4) % 4) + (r !== r0 ? 1 : 0)); });
    return best;
  }
  function greedy(L) {
    for (let changed = true; L && changed;) {
      changed = false;
      for (let gi = 0; gi < groups.length; gi++) if (esc(gi, L)) { L &= ~gMask[gi]; changed = true; }
    }
    return L === 0;
  }
  // OPT(L, o): survivors keep their orientation, so within one query the memo is keyed by L alone.
  function optimal(L0, turns, rev, cap = Infinity) {
    const memo = new Map();
    const F = L => {
      if (!L) return 0;
      const hit = memo.get(L); if (hit !== undefined) return hit;
      if (memo.size > cap) throw Error('dp-cap');
      let best = Infinity;
      for (let gi = 0; gi < groups.length; gi++) {
        if (!esc(gi, L)) continue;
        let c = 1; for (const m of groups[gi]) c += cstar(m, L, turns[m] || 0, Boolean(rev[m]));
        const rest = F(L & ~gMask[gi]);
        if (c + rest < best) best = c + rest;
      }
      memo.set(L, best); return best;
    };
    return { value: F(L0), memo: memo.size };
  }
  function liveSets(cap = Infinity) {
    const seen = new Set([full]), q = [full];
    for (let i = 0; i < q.length; i++) for (let gi = 0; gi < groups.length; gi++) if (esc(gi, q[i])) {
      const nx = q[i] & ~gMask[gi];
      if (!seen.has(nx)) { if (seen.size >= cap) return null; seen.add(nx); q.push(nx); }
    }
    return seen;
  }
  const oSize = O.map(o => o.length);
  const upper = groups.reduce((p, g) => p * (1 + g.reduce((q, m) => q * oSize[m], 1)), 1);
  const naive = 2 ** A * 4 ** rot.size * 2 ** rv.size;
  const planUpper = L => groups.filter((g, gi) => (gMask[gi] & L) === gMask[gi]).length +
    [...Array(A).keys()].filter(m => L & (1 << m)).reduce((s, m) => s + (rot.has(m) ? 3 : 0) + (rv.has(m) ? 1 : 0), 0);
  return { ref, A, O, oSize, groups, gMask, full, esc, greedy, optimal, liveSets, upper, naive, planUpper, rot, rv };
}
function exhaustive(ref, cap) {
  const states = new Map(), order = [], edges = new Map();
  const k0 = ref.canon(ref.initial); states.set(k0, ref.initial); order.push(k0);
  for (let i = 0; i < order.length; i++) {
    const s = states.get(order[i]), outs = [];
    for (const e of ref.successors(s)) {
      const k = ref.canon(e.s); outs.push(k);
      if (!states.has(k)) { if (states.size >= cap) return null; states.set(k, e.s); order.push(k); }
    }
    edges.set(order[i], outs);
  }
  const preds = new Map(order.map(k => [k, []]));
  for (const [k, outs] of edges) for (const o of outs) preds.get(o).push(k);
  const h = new Map(), q = [];
  for (const [k, s] of states) if (!s.live.includes(true)) { h.set(k, 0); q.push(k); }
  for (let i = 0; i < q.length; i++) for (const p of preds.get(q[i])) if (!h.has(p)) { h.set(p, h.get(q[i]) + 1); q.push(p); }
  return { states, k0, h };
}
const maskOf = live => live.reduce((m, l, i) => l ? m | (1 << i) : m, 0);

function checkSpec(spec, r, opts) {
  let puzzle; try { puzzle = M.compile(spec); } catch { r.compileRejected++; return null; }
  const md = r2Model(spec), ex = exhaustive(md.ref, opts.cap);
  if (!ex) { r.overCap++; return null; }
  r.specs++;
  const R = ex.states.size;
  const liveRef = new Set([...ex.states.values()].map(s => maskOf(s.live)));
  const liveAbs = md.liveSets();
  const setsEqual = liveRef.size === liveAbs.size && [...liveRef].every(x => liveAbs.has(x));
  if (!setsEqual) { r.liveSetMismatch++; if (!r.examples.liveSet) r.examples.liveSet = spec; }
  const formula = [...liveAbs].reduce((s, L) => s + md.oSize.reduce((p, o, m) => (L & (1 << m)) ? p * o : p, 1), 0);
  if (formula !== R) { r.stateFormulaMismatch++; if (!r.examples.formula) r.examples.formula = { spec, R, formula }; }
  if (R > md.upper) r.upperBoundViolations++;
  r.statesChecked += R;
  r.fracUpper.push(R / md.upper); r.fracNaive.push(R / md.naive); r.fracLive.push(liveAbs.size / 2 ** md.groups.length);
  r.maxReachable = Math.max(r.maxReachable, R);
  const h0 = ex.h.has(ex.k0) ? ex.h.get(ex.k0) : Infinity;
  h0 < Infinity ? r.solvable++ : r.unsolvable++;
  let idx = 0;
  for (const [k, s] of ex.states) {
    idx++;
    const L = maskOf(s.live), hs = ex.h.has(k) ? ex.h.get(k) : Infinity;
    if (md.greedy(L) !== (hs < Infinity)) { r.greedyMismatch++; if (!r.examples.greedy) r.examples.greedy = { spec, state: k, hs }; }
    if (opts.allStates || idx === 1 || idx % opts.sampleEvery === 0) {
      r.dpChecked++;
      const dp = md.optimal(L, s.turns, s.rev).value;
      if (dp !== hs) { r.dpMismatch++; if (!r.examples.dp) r.examples.dp = { spec, state: k, dp, hs }; }
      if (hs < Infinity) {
        const G = md.groups.filter((g, gi) => (md.gMask[gi] & L) === md.gMask[gi]).length;
        if (hs < G || hs > md.planUpper(L)) r.planBoundViolations++;
        r.boundSlack.push(md.planUpper(L) - hs);
      }
    }
  }
  if (h0 < Infinity) {
    const G = md.groups.length; r.extraOrientationMoves.push(h0 - G);
    if (md.planUpper(md.full) > G) r.optimalUsesOrientation += h0 > G ? 1 : 0;
  }
  const a = M.solveAStar(puzzle, 400000);
  r.aStarRuns++;
  if ((a.status === 'solved') !== (h0 < Infinity) || (a.status === 'solved' && a.actions.length !== h0)) r.aStarMismatch++;
  r.aStarVisitedOverReachable.push(a.visited / R);
  const d = deepTieAStar(puzzle, 400000);
  if ((d.status === 'solved') !== (h0 < Infinity) || (d.status === 'solved' && d.actions.length !== h0)) r.deepTieMismatch++;
  r.deepTieVisitedOverReachable.push(d.visited / R);
  return { md, R, h0 };
}
function part2(trials, seed, args, opts) {
  const t = performance.now(), rnd = splitmix32(seed);
  const r = { trials, seed: '0x' + seed.toString(16), randomSpecArgs: args, specs: 0, compileRejected: 0, overCap: 0, statesChecked: 0,
    solvable: 0, unsolvable: 0, maxReachable: 0, liveSetMismatch: 0, stateFormulaMismatch: 0, upperBoundViolations: 0,
    greedyMismatch: 0, dpChecked: 0, dpMismatch: 0, planBoundViolations: 0, optimalUsesOrientation: 0,
    aStarRuns: 0, aStarMismatch: 0, deepTieMismatch: 0,
    fracUpper: [], fracNaive: [], fracLive: [], boundSlack: [], extraOrientationMoves: [], aStarVisitedOverReachable: [], deepTieVisitedOverReachable: [], examples: {} };
  for (let i = 0; i < trials; i++) {
    const spec = randomSpec(rnd, ...args);
    if (!spec) { r.compileRejected++; continue; }
    checkSpec(spec, r, opts);
  }
  for (const k of ['fracUpper', 'fracNaive', 'fracLive', 'boundSlack', 'extraOrientationMoves', 'aStarVisitedOverReachable', 'deepTieVisitedOverReachable']) {
    r[k] = stats(r[k].map(r4));
  }
  r.ms = ms(t);
  return r;
}
function part2Studio() {
  const out = [];
  for (const ch of Studio.ADVENTURE_CHAPTERS) for (const lv of ch.levels) {
    if (lv.rules !== 2) continue;
    const r = { name: lv.name };
    const md = r2Model(lv), ex = exhaustive(md.ref, 1e6), puzzle = M.compile(lv);
    const liveAbs = md.liveSets();
    const R = ex.states.size, h0 = ex.h.has(ex.k0) ? ex.h.get(ex.k0) : Infinity;
    let greedyMis = 0, dpMis = 0;
    for (const [k, s] of ex.states) {
      const L = maskOf(s.live), hs = ex.h.has(k) ? ex.h.get(k) : Infinity;
      if (md.greedy(L) !== (hs < Infinity)) greedyMis++;
      if (md.optimal(L, s.turns, s.rev).value !== hs) dpMis++;
    }
    const a = M.solveAStar(puzzle, 20000), dt = deepTieAStar(puzzle, 20000);
    Object.assign(r, { arrows: md.A, groups: md.groups.length, rotating: md.rot.size, reversible: md.rv.size,
      naiveBound: md.naive, canonicalUpperBound: md.upper, reachableStates: R, reachableLiveSets: liveAbs.size,
      reachableOverUpper: r4(R / md.upper), optimalLength: h0, planBound: [md.groups.length, md.planUpper(md.full)],
      greedySolvable: md.greedy(md.full), greedyMismatches: greedyMis, dpMismatches: dpMis,
      aStar20000: { status: a.status, length: a.actions ? a.actions.length : null, visited: a.visited },
      deepTieAStar20000: { status: dt.status, length: dt.actions ? dt.actions.length : null, visited: dt.visited } });
    out.push(r);
  }
  return out;
}

// =============================================================================================
// Research prototype (NOT production): production solveAStar with one change — on equal f prefer larger g.
// =============================================================================================
function stateKey(s) { return s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : ''); }
function deepTieAStar(puzzle, limit) {
  const reps = [...new Set(puzzle.group.map(g => Math.min(...g)))];
  const h = s => {
    if (!s.live) return 0;
    let groups = 0, any = false;
    for (const r of reps) if (s.live & (1 << r)) { groups++; if (!any && puzzle.group[r].every(m => puzzle.clear(s, m, puzzle.group[r]))) any = true; }
    return groups + (any ? 0 : 1);
  };
  const nodes = [{ state: puzzle.initial, g: 0, f: h(puzzle.initial), parent: -1, action: null }];
  const bestG = new Map([[stateKey(puzzle.initial), 0]]), heap = [0];
  const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g > nodes[j].g);
  const push = v => { let i = heap.length; heap.push(v); while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, rr = l + 1; let b = i; if (l < heap.length && less(heap[l], heap[b])) b = l; if (rr < heap.length && less(heap[rr], heap[b])) b = rr; if (b === i) break; [heap[i], heap[b]] = [heap[b], heap[i]]; i = b; } } return top; };
  while (heap.length) {
    const idx = pop(), cur = nodes[idx];
    if (cur.g > bestG.get(stateKey(cur.state))) continue;
    if (!cur.state.live) {
      const actions = []; for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
      actions.reverse();
      if (actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial).live) throw Error('replay failed');
      return { status: 'solved', actions, visited: bestG.size };
    }
    for (let id = 0; id < puzzle.count; id++) {
      if (!(cur.state.live & (1 << id))) continue;
      const rep = Math.min(...puzzle.group[id]);
      for (const type of ['escape', 'rotate', 'reverse']) {
        if (type === 'escape' && id !== rep) continue;
        const action = { type, id }, next = puzzle.step(cur.state, action);
        if (!next) continue;
        const k = stateKey(next), ng = cur.g + 1;
        if (ng < (bestG.get(k) ?? Infinity)) {
          if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
          bestG.set(k, ng); nodes.push({ state: next, g: ng, f: ng + h(next), parent: idx, action }); push(nodes.length - 1);
        }
      }
    }
  }
  return { status: 'deadlock', visited: bestG.size };
}

// =============================================================================================
// Part 3 — production solveAStar budget behaviour (Workshop 50,000; Studio solver tab 20,000)
// =============================================================================================
function freeArrows(k, rotRev) {
  // k length-2 arrows on the left/right border pointing off-board: every arrow is free in every live set.
  const n = 9, paths = [];
  for (let i = 0; i < k; i++) { const y = i % n; paths.push(i < n ? [y * n + 1, y * n] : [y * n + 7, y * n + 8]); }
  const spec = { rules: 2, n, paths };
  if (rotRev) { spec.rotating = paths.map((_, i) => i); spec.reversible = paths.map((_, i) => i); }
  return spec;
}
function part3Families() {
  const t = performance.now(), rows = [];
  for (const [family, rotRev, ks0, bigLimit] of [['free', false, [4, 8, 12, 13, 14, 15, 16, 17, 18], 300000], ['free+rotating+reversible', true, [2, 4, 6, 8, 9, 10, 11, 12, 13, 14], 300000]]) {
    const maxK = Number(process.env.P05_FAMILY_MAXK || (process.env.P05_DRYRUN ? 10 : 99));
    const ks = ks0.filter(k => k <= maxK);
    for (const k of ks) {
      const spec = freeArrows(k, rotRev), puzzle = M.compile(spec), md = r2Model(spec);
      const t1 = performance.now();
      const a50 = M.solveAStar(puzzle, 50000), a50ms = ms(t1);
      const a20 = M.solveAStar(puzzle, 20000);
      const t2 = performance.now();
      const big = M.solveAStar(puzzle, bigLimit), bigMs = ms(t2);
      const dt = deepTieAStar(puzzle, 50000);
      const t3 = performance.now(); const gr = md.greedy(md.full), grMs = ms(t3);
      // The optimal-length DP visits every reachable live set (2^k here), so it is only run for k <= 14.
      const t4 = performance.now(); const opt = k <= 14 ? md.optimal(md.full, Array(k).fill(0), Array(k).fill(false)).value : null, dpMs = ms(t4);
      let decode = 'accepted';
      try { W.decode(JSON.stringify(spec)); } catch (e) { decode = 'rejected: ' + e.message; }
      rows.push({ family, arrows: k, canonicalUpperBound: md.upper, log2Upper: r4(Math.log2(md.upper)), greedySolvable: gr, greedyMs: grMs, dpOptimal: opt, dpMs,
        aStar50000: a50.status + '/' + a50.visited, aStar50000Ms: a50ms, aStar20000: a20.status + '/' + a20.visited,
        aStarBig: big.status + '/' + big.visited + (big.actions ? '/len' + big.actions.length : ''), aStarBigLimit: bigLimit, aStarBigMs: bigMs,
        deepTie50000: dt.status + '/' + dt.visited + (dt.actions ? '/len' + dt.actions.length : ''), workshopDecode: decode });
    }
  }
  return { rows, ms: ms(t) };
}
function decoratedGeneratorSpec(rnd, seed) {
  // Certified rules-1 board from the production generator, decorated with rules-2 mechanics.
  const n = 8 + pick(rnd, 2), count = 12 + pick(rnd, 7);
  const b = G.generateBoard(seed, { width: n, height: n, count, maxLength: 4, template: rnd() < 0.5 ? 'cascade' : 'knot', budget: 360 });
  if (!b || b.arrows.length < 2 || b.arrows.length > 18) return null;
  const paths = b.arrows.map(p => p.slice()), A = paths.length, spec = { rules: 2, n: b.n, paths };
  const order = E.solve(E.compile(b.n, paths)).order, pos = new Map(order.map((v, i) => [v, i]));
  const rotating = [], reversible = [];
  for (let i = 0; i < A; i++) { if (rnd() < 0.35) rotating.push(i); if (rnd() < 0.25) reversible.push(i); }
  if (rotating.length) spec.rotating = rotating;
  if (reversible.length) spec.reversible = reversible;
  const locks = [];
  for (let t = 0; t < 2; t++) { const a = pick(rnd, A), k = pick(rnd, A); if (a !== k && pos.get(k) < pos.get(a)) locks.push([a, k]); }
  if (locks.length) spec.locks = locks;
  const used = new Set(paths.flat()), empties = [];
  for (let c = 0; c < b.n * b.n; c++) if (!used.has(c)) empties.push(c);
  const take = () => empties.splice(pick(rnd, empties.length), 1)[0];
  if (rnd() < 0.3 && A >= 3) { const a = pick(rnd, A), c = pick(rnd, A); if (a !== c) spec.links = [[a, c]]; }
  if (rnd() < 0.3 && empties.length >= 2) spec.portals = [[take(), take()]];
  if (rnd() < 0.3 && empties.length >= 1) spec.gates = [[take(), pick(rnd, A)]];
  return spec;
}
function part3Workshop(trials, seed, source) {
  // Workshop-sized rules-2 specs (12..18 arrows, n 8..9). Ground truth = greedy decision + live-set DP
  // (both proven exact in Part 2 and checked against exhaustive BFS there), not exhaustive BFS here.
  const t = performance.now(), rnd = splitmix32(seed);
  const r = { trials, seed: '0x' + seed.toString(16), source, specs: 0, compileRejected: 0, arrows: [],
    greedySolvable: 0, greedyUnsolvable: 0, dpCapped: 0, log2CanonicalUpper: [], reachableLiveSets: [], liveSetsCapped: 0,
    aStar50000: { solved: 0, budget: 0, deadlock: 0, falseRejectSolvable: 0, lengthMismatch: 0, visited: [] },
    aStar20000: { solved: 0, budget: 0, deadlock: 0, budgetSolvable: 0 },
    deepTie50000: { solved: 0, budget: 0, deadlock: 0, falseRejectSolvable: 0, lengthMismatch: 0, visited: [] },
    statusContradictions: 0, greedyMsMax: 0, examples: {} };
  for (let i = 0; i < trials; i++) {
    const spec = source === 'generator' ? decoratedGeneratorSpec(rnd, seed + i) : randomSpec(rnd, 12, 7, [8, 9]);
    let puzzle; try { if (!spec) throw 0; puzzle = M.compile(spec); } catch { r.compileRejected++; continue; }
    r.specs++; r.arrows.push(puzzle.count);
    const md = r2Model(spec), tg = performance.now(), solvable = md.greedy(md.full);
    r.greedyMsMax = Math.max(r.greedyMsMax, ms(tg));
    solvable ? r.greedySolvable++ : r.greedyUnsolvable++;
    r.log2CanonicalUpper.push(r4(Math.log2(md.upper)));
    const ls = md.liveSets(50000); ls ? r.reachableLiveSets.push(ls.size) : r.liveSetsCapped++;
    let opt = null;
    if (solvable) { try { opt = md.optimal(md.full, Array(md.A).fill(0), Array(md.A).fill(false), 50000).value; } catch { r.dpCapped++; } }
    for (const [key, fn, limit] of [['aStar50000', p => M.solveAStar(p, 50000), 50000], ['deepTie50000', p => deepTieAStar(p, 50000), 50000], ['aStar20000', p => M.solveAStar(p, 20000), 20000]]) {
      const a = fn(puzzle), bucket = r[key];
      bucket[a.status]++;
      if (bucket.visited) bucket.visited.push(a.visited);
      if (a.status === 'deadlock' && solvable) r.statusContradictions++;
      if (a.status === 'solved' && !solvable) r.statusContradictions++;
      if (a.status === 'budget' && solvable) {
        if (key === 'aStar20000') bucket.budgetSolvable++; else bucket.falseRejectSolvable++;
        if (key === 'aStar50000' && !r.examples.falseReject) r.examples.falseReject = { spec, opt, visited: a.visited };
      }
      if (a.status === 'solved' && opt !== null && a.actions.length !== opt && bucket.lengthMismatch !== undefined) bucket.lengthMismatch++;
    }
  }
  r.arrows = stats(r.arrows); r.log2CanonicalUpper = stats(r.log2CanonicalUpper); r.reachableLiveSets = stats(r.reachableLiveSets);
  r.aStar50000.visited = stats(r.aStar50000.visited); r.deepTie50000.visited = stats(r.deepTie50000.visited);
  r.ms = ms(t);
  return r;
}
function part3StudioCrashShape() {
  // game.js:1346-1348 runs solveAStar(board.mech, 20000) and then reads res.actions.length.
  const spec = freeArrows(15, false), puzzle = M.compile(spec);
  let decode; try { decode = W.decode(JSON.stringify(spec)).solution.length; } catch (e) { decode = 'rejected: ' + e.message; }
  const res = M.solveAStar(puzzle, 20000);
  let expr; try { expr = 'Rules v2 Solver: ' + res.status + ' (' + res.actions.length + ' steps, ' + res.visited + ' visited states)'; } catch (e) { expr = e.constructor.name + ': ' + e.message; }
  return { spec: 'freeArrows(15) rules-2, n=9', workshopDecodeSolutionLength: decode, solveAStar20000: { status: res.status, visited: res.visited, hasActions: Array.isArray(res.actions) }, game1348Expression: expr };
}

// =============================================================================================
const result = { generatedAt: new Date().toISOString(), node: process.version, agent: 'P05-CPLX', reproduce: 'node research\\r002\\r002_05_complexity.cjs',
  config: Object.fromEntries(['P05_LEVELS', 'P05_SMALL', 'P05_MEDIUM', 'P05_WORKSHOP', 'P05_WORKSHOP_GEN', 'P05_FAMILY_MAXK', 'P05_DRYRUN'].map(k => [k, process.env[k] || 'default'])) };
result.part1_rules1_levels = part1();
result.part1_dp_bruteforce_check = part1DPcheck();
result.part2_rules2_small = part2(Number(process.env.P05_SMALL || 1500), 0x5EED05, [2, 6, [4, 5]], { cap: 200000, allStates: true, sampleEvery: 1 });
result.part2_rules2_medium = part2(Number(process.env.P05_MEDIUM || 150), 0x5EED06, [8, 7, [6, 7]], { cap: 200000, allStates: false, sampleEvery: 17 });
result.part2_studio_rules2 = part2Studio();
result.part3_families = part3Families();
result.part3_workshop_random = part3Workshop(Number(process.env.P05_WORKSHOP || 60), 0x5EED07, 'randomSpec(12,7,[8,9])');
result.part3_workshop_generator = part3Workshop(Number(process.env.P05_WORKSHOP_GEN || 100), 0x5EED08, 'generator');
result.part3_studio_solver_crash_shape = part3StudioCrashShape();
result.totalMs = ms(T0);
if (!process.env.P05_DRYRUN) fs.writeFileSync(path.join(__dirname, 'results_r002_05_complexity.json'), JSON.stringify(result, null, 1));
const brief = JSON.parse(JSON.stringify(result));
brief.part1_rules1_levels.perLevel = '[' + result.part1_rules1_levels.perLevel.length + ' rows in JSON]';
console.log(JSON.stringify(brief, null, 1));
