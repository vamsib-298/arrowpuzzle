'use strict';
/**
 * P05-SCHED - "parallel escape" puzzle prototype on the shipped rules-1 boards (research only).
 *
 * Rule: each turn the player removes up to k arrows that are free at the START of the turn
 * (every blocker already removed in an earlier turn). Goal: clear the board in the fewest turns.
 * This is P | prec, p_j = 1 | C_max with k machines; precedence b -> i for b in Engine.compile(...).blockers[i].
 *
 * Parts
 *   A  exhaustive check on ALL naturally labelled posets with n <= MAXN (every poset appears at least once;
 *      counts are compared with OEIS A006455): exact DP vs Coffman-Graham, HLF, Hu, unbounded-k height.
 *   B  seeded random DAG sample (n = 9..14): exact DP vs branch-and-bound (B&B) vs heuristics.
 *   C  the 1,000 shipped levels: par(k) for k = 1, 2, 3, unbounded; schedules validated with the production
 *      geometric oracle Engine.referenceBlocker; seeded random-play rollouts; mid-game CG hint checks.
 *
 * Usage: node research\r002\puzzles\scheduling.cjs [--maxn 7] [--capnodes 300000] [--capms 30000] [--rollouts 200] [--b2 10000]
 *        [--parts ABC] [--levels N] [--out file]
 *   (--maxn 8 = 2,800,472 posets; not run in R002 because the shared machine was at 100% CPU.)
 * Production modules are only read (require); nothing is written outside research\r002\puzzles.
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../../app/src/main/assets/engine.js');
const DNA = require('../../../app/src/main/assets/dna.js');
const { splitmix32, LEVELS } = require('../r002_02_proof_audit.cjs');

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const MAXN = Number(arg('--maxn', 7));
const CAP_MS = Number(arg('--capms', 30000));
const CAP_NODES = Number(arg('--capnodes', 300000));
const ROLLOUTS = Number(arg('--rollouts', 200));
const LEVEL_LIMIT = Number(arg('--levels', 1e9));
const PARTS = arg('--parts', 'ABC');
const B2_COUNT = Number(arg('--b2', 10000));
const OUT = path.resolve(arg('--out', path.join(__dirname, 'results_scheduling.json')));

// ---------------------------------------------------------------------------------------------
// Poset utilities (bitmasks, n <= 30)
// ---------------------------------------------------------------------------------------------
function pc(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
function bitsOf(m) { const out = []; for (let v = 0; m; v++, m >>>= 1) if (m & 1) out.push(v); return out; }

/** anc[v] = bitmask of all (transitive) predecessors of v. */
function makePoset(n, ancIn) {
  if (n > 30) throw Error('n > 30 not supported');
  const anc = Int32Array.from(ancIn);
  const full = n ? (2 ** n - 1) | 0 : 0;
  const topo = Array.from({ length: n }, (_, i) => i).sort((a, b) => pc(anc[a]) - pc(anc[b]) || a - b);
  const desc = new Int32Array(n);
  for (let v = 0; v < n; v++) for (const u of bitsOf(anc[v])) desc[u] |= 1 << v;
  const coverPred = [], coverSucc = Array.from({ length: n }, () => []);
  for (let v = 0; v < n; v++) {
    const cp = bitsOf(anc[v]).filter(u => (desc[u] & anc[v]) === 0);
    coverPred.push(cp);
    for (const u of cp) coverSucc[u].push(v);
  }
  const level = new Int32Array(n), depth = new Int32Array(n);
  for (let i = n - 1; i >= 0; i--) { const v = topo[i]; let h = 1; for (const s of coverSucc[v]) h = Math.max(h, level[s] + 1); level[v] = h; }
  for (const v of topo) { let d = 1; for (const p of coverPred[v]) d = Math.max(d, depth[p] + 1); depth[v] = d; }
  let height = 0; for (let v = 0; v < n; v++) height = Math.max(height, level[v]);
  return { n, full, anc, desc, coverPred, coverSucc, level, depth, height, topo };
}
/** Direct predecessor lists (may contain transitive edges) -> poset. Throws on a cycle. */
function posetFromPreds(n, preds) {
  const indeg = preds.map(p => p.length), succ = Array.from({ length: n }, () => []);
  preds.forEach((ps, v) => ps.forEach(u => succ[u].push(v)));
  const q = []; indeg.forEach((d, v) => { if (!d) q.push(v); });
  const anc = new Int32Array(n);
  for (let i = 0; i < q.length; i++) for (const w of succ[q[i]]) { anc[w] |= anc[q[i]] | (1 << q[i]); if (--indeg[w] === 0) q.push(w); }
  if (q.length !== n) throw Error('cyclic precedence');
  return makePoset(n, anc);
}
function availOf(P, done) { const av = []; for (let v = 0; v < P.n; v++) if (!((done >>> v) & 1) && (P.anc[v] & ~done) === 0) av.push(v); return av; }

function checkSchedule(P, batches, k, start = 0) {
  let done = start;
  for (const b of batches) {
    if (!b.length || b.length > k) return false;
    let add = 0;
    for (const v of b) { if (((done | add) >>> v) & 1) return false; if ((P.anc[v] & ~done) !== 0) return false; add |= 1 << v; }
    done |= add;
  }
  return done === P.full;
}
/** Busy list scheduling: each turn take up to k ready jobs by priority (desc), ties by index. need = anc (forward) or desc (reversed). */
function listSchedule(P, prio, k, start = 0, need = P.anc) {
  let done = start; const batches = [];
  while (done !== P.full) {
    const ready = [];
    for (let v = 0; v < P.n; v++) if (!((done >>> v) & 1) && (need[v] & ~done) === 0) ready.push(v);
    ready.sort((a, b) => prio[b] - prio[a] || a - b);
    const batch = ready.slice(0, k);
    batches.push(batch);
    for (const v of batch) done |= 1 << v;
  }
  return batches;
}
function lexLess(a, b) { const m = Math.min(a.length, b.length); for (let i = 0; i < m; i++) if (a[i] !== b[i]) return a[i] < b[i]; return a.length < b.length; }
/** Coffman-Graham labels over nodes not in `start` (an up-set remains). succLists = cover successors (default) or raw edges. */
function cgLabels(P, succLists = P.coverSucc, start = 0, tieHigh = false) {
  const n = P.n, label = new Int32Array(n);
  let todo = 0; for (let v = 0; v < n; v++) if (!((start >>> v) & 1)) todo++;
  for (let t = 1; t <= todo; t++) {
    let best = -1, bestKey = null;
    for (let v = 0; v < n; v++) {
      if (label[v] || ((start >>> v) & 1)) continue;
      const ss = succLists[v]; let ok = true;
      for (const s of ss) if (!label[s]) { ok = false; break; }
      if (!ok) continue;
      const key = ss.map(s => label[s]).sort((a, b) => b - a);
      if (best < 0 || lexLess(key, bestKey) || (tieHigh && !lexLess(bestKey, key))) { best = v; bestKey = key; }
    }
    label[best] = t;
  }
  return label;
}
function cgSchedule(P, k, opts = {}) { const start = opts.start || 0; return listSchedule(P, cgLabels(P, opts.succ || P.coverSucc, start, !!opts.tieHigh), k, start); }
function hlfSchedule(P, k, start = 0) { return listSchedule(P, P.level, k, start); }
function forestKind(P) {
  if (P.coverSucc.every(s => s.length <= 1)) return 'in-forest';
  if (P.coverPred.every(p => p.length <= 1)) return 'out-forest';
  return null;
}
/** Hu (1961) highest-level-first on in-forests; out-forests via time reversal (reversed poset is an in-forest). */
function huSchedule(P, k) {
  const kind = forestKind(P);
  if (kind === 'in-forest') return listSchedule(P, P.level, k);
  if (kind === 'out-forest') return listSchedule(P, P.depth, k, 0, P.desc).reverse();
  return null;
}

function forCombos(av, m, cb) {
  const L = av.length;
  const rec = (start, left, mask) => {
    if (left === 0) return cb(mask);
    for (let i = start; i <= L - left; i++) if (rec(i + 1, left - 1, mask | (1 << av[i]))) return true;
    return false;
  };
  return rec(0, m, 0);
}
/** Ground-truth DP over order ideals (downsets). busy: batch size exactly min(k,|avail|); else every size 1..min(k,|avail|). n <= 20. */
function exactDP(P, k, busy = true) {
  if (P.n > 20) throw Error('exactDP n > 20');
  const memo = new Int16Array(2 ** P.n).fill(-1);
  const T = done => {
    if (done === P.full) return 0;
    if (memo[done] >= 0) return memo[done];
    const av = availOf(P, done), mMax = Math.min(k, av.length);
    let best = 1e4;
    for (let m = busy ? mMax : 1; m <= mMax; m++) forCombos(av, m, S => { const t = 1 + T(done | S); if (t < best) best = t; return false; });
    memo[done] = best; return best;
  };
  return T(0);
}
/** Unbounded k: every turn removes all free arrows (ASAP layering). */
function asapTurns(P) { let done = 0, t = 0; while (done !== P.full) { let add = 0; for (const v of availOf(P, done)) add |= 1 << v; done |= add; t++; } return t; }

/** Bottom-up DP over all masks (only downsets are evaluated); returns [opt(k=2), opt(k=3)]. n <= 16. Independent of exactDP's recursion. */
const fastBuf2 = new Int8Array(1 << 16), fastBuf3 = new Int8Array(1 << 16);
function exactDPFast23(P) {
  const n = P.n, full = P.full, anc = P.anc, T2 = fastBuf2, T3 = fastBuf3, av = new Int32Array(n);
  T2[full] = 0; T3[full] = 0;
  for (let D = full - 1; D >= 0; D--) {
    let ok = true, L = 0;
    for (let v = 0; v < n; v++) {
      if ((D >>> v) & 1) { if ((anc[v] & ~D) !== 0) { ok = false; break; } }
      else if ((anc[v] & ~D) === 0) av[L++] = v;
    }
    if (!ok) continue;
    let b2 = 127, b3 = 127;
    if (L <= 2) { let S = 0; for (let i = 0; i < L; i++) S |= 1 << av[i]; b2 = T2[D | S]; }
    else for (let i = 0; i < L; i++) for (let j = i + 1; j < L; j++) { const t = T2[D | (1 << av[i]) | (1 << av[j])]; if (t < b2) b2 = t; }
    if (L <= 3) { let S = 0; for (let i = 0; i < L; i++) S |= 1 << av[i]; b3 = T3[D | S]; }
    else for (let i = 0; i < L; i++) for (let j = i + 1; j < L; j++) for (let l = j + 1; l < L; l++) { const t = T3[D | (1 << av[i]) | (1 << av[j]) | (1 << av[l])]; if (t < b3) b3 = t; }
    T2[D] = b2 + 1; T3[D] = b3 + 1;
  }
  return [T2[0], T3[0]];
}

/** Lower bound on remaining turns: level and depth counting bounds (see report). rem must be an up-set. */
function makeLB(P, k) {
  const n = P.n, cnt = new Int32Array(n + 2), dr = new Int32Array(n);
  return rem => {
    let best = 0;
    cnt.fill(0); let maxL = 0;
    for (let v = 0; v < n; v++) if ((rem >>> v) & 1) { cnt[P.level[v]]++; if (P.level[v] > maxL) maxL = P.level[v]; }
    let N = 0; for (let c = maxL; c >= 1; c--) { N += cnt[c]; best = Math.max(best, c - 1 + Math.ceil(N / k)); }
    cnt.fill(0); let maxD = 0;
    for (const v of P.topo) if ((rem >>> v) & 1) { let d = 1; for (const p of P.coverPred[v]) if ((rem >>> p) & 1) d = Math.max(d, dr[p] + 1); dr[v] = d; cnt[d]++; if (d > maxD) maxD = d; }
    N = 0; for (let c = maxD; c >= 1; c--) { N += cnt[c]; best = Math.max(best, c - 1 + Math.ceil(N / k)); }
    return best;
  };
}
/**
 * Exact branch-and-bound with iterative deepening from the lower bound. Prunings (proved in the report):
 * busy batches; dominance (if desc(a) subset of desc(b), a and b both free, then b is taken whenever a is; equal sets by index);
 * fail memo (downset -> largest budget proved infeasible).
 */
function exactBB(P, k, { start = 0, ub = Infinity, ubSchedule = null, capMs = CAP_MS, capNodes = CAP_NODES } = {}) {
  const n = P.n, full = P.full, lb = makeLB(P, k);
  const dom = new Int32Array(n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && (P.desc[a] & ~P.desc[b]) === 0 && (P.desc[a] !== P.desc[b] || b < a)) dom[a] |= 1 << b;
  const fail = new Map(); let nodes = 0, aborted = false, abortReason = null; const t0 = performance.now(); const pathOut = [];
  const can = (done, budget) => {
    if (done === full) return true;
    if (++nodes > capNodes) { aborted = true; abortReason = 'nodes'; return false; }
    if ((nodes & 255) === 0 && performance.now() - t0 > capMs) { aborted = true; abortReason = 'time'; return false; }
    if (lb(full & ~done) > budget) return false;
    const f = fail.get(done); if (f !== undefined && f >= budget) return false;
    const av = availOf(P, done).sort((a, b) => P.level[b] - P.level[a] || a - b);
    let avMask = 0; for (const v of av) avMask |= 1 << v;
    const m = Math.min(k, av.length);
    const ok = forCombos(av, m, S => {
      for (let s = S; s; s &= s - 1) { const a = 31 - Math.clz32(s & -s); if ((dom[a] & avMask & ~S) !== 0) return false; }
      if (can(done | S, budget - 1)) { pathOut.push(bitsOf(S)); return true; }
      return aborted;
    });
    if (ok && !aborted) return true;
    if (aborted) return false;
    fail.set(done, Math.max(f === undefined ? -1 : f, budget));
    return false;
  };
  const lb0 = lb(full & ~start);
  if (lb0 > ub) throw Error(`lower bound ${lb0} exceeds feasible upper bound ${ub}`);
  if (lb0 === ub) return { opt: ub, proven: true, lb: lb0, nodes, ms: 0, schedule: ubSchedule };
  for (let b = lb0; b < ub; b++) {
    pathOut.length = 0;
    if (can(start, b)) return { opt: b, proven: true, lb: lb0, nodes, ms: performance.now() - t0, schedule: pathOut.slice().reverse() };
    if (aborted) return { opt: null, proven: false, lb: b, ub, nodes, ms: performance.now() - t0, schedule: null, abortReason };
  }
  return { opt: ub, proven: Number.isFinite(ub), lb: lb0, nodes, ms: performance.now() - t0, schedule: ubSchedule };
}

// ---------------------------------------------------------------------------------------------
// Part A - exhaustive over all naturally labelled posets (each new element's predecessor set is a downset)
// ---------------------------------------------------------------------------------------------
function partA(maxN) {
  const A006455 = [1, 1, 2, 7, 40, 357, 4824, 96428, 2800472, 116473461];
  const r = { maxN, perN: {}, examples: {} };
  const t0 = performance.now();
  const record = (key, P, extra) => { if (!r.examples[key]) r.examples[key] = { n: P.n, coverPred: P.coverPred, ...extra }; };
  for (let n = 1; n <= maxN; n++) {
    const s = { posets: 0, oeis: A006455[n], dpImplMismatch: 0, cg2Mismatch: 0, cg2TieHighMismatch: 0, cg2InvalidSchedule: 0, hlf2Subopt: 0, hlf3Subopt: 0, cg3Subopt: 0,
      inForest: 0, outForest: 0, hu2Mismatch: 0, hu3Mismatch: 0, unboundedNeHeight: 0, busyNeAllSizes: 0, busyChecked: 0, bb2Mismatch: 0, bb3Mismatch: 0, lbAboveOpt: 0,
      opt2NeTrivial: 0, opt3NeTrivial: 0 };
    const anc = new Int32Array(n);
    const rec = j => {
      if (j === n) {
        const P = makePoset(n, anc); s.posets++;
        const [o2, o3] = exactDPFast23(P);
        if (n <= 6 && (exactDP(P, 2) !== o2 || exactDP(P, 3) !== o3)) s.dpImplMismatch++;
        const cg2 = cgSchedule(P, 2), cg2h = cgSchedule(P, 2, { tieHigh: true });
        if (!checkSchedule(P, cg2, 2) || !checkSchedule(P, cg2h, 2)) s.cg2InvalidSchedule++;
        if (cg2.length !== o2) { s.cg2Mismatch++; record('cg2Mismatch', P, { opt: o2, cg: cg2.length }); }
        if (cg2h.length !== o2) s.cg2TieHighMismatch++;
        const h2 = hlfSchedule(P, 2), h3 = hlfSchedule(P, 3), c3 = cgSchedule(P, 3);
        if (h2.length !== o2) { s.hlf2Subopt++; record('hlf2Subopt_n' + n, P, { opt: o2, hlf: h2.length, hlfSchedule: h2 }); }
        if (h3.length !== o3) { s.hlf3Subopt++; record('hlf3Subopt_n' + n, P, { opt: o3, hlf: h3.length, hlfSchedule: h3 }); }
        if (c3.length !== o3) { s.cg3Subopt++; record('cg3Subopt_n' + n, P, { opt: o3, cg: c3.length, cgSchedule: c3 }); }
        const kind = forestKind(P);
        if (kind) {
          kind === 'in-forest' ? s.inForest++ : s.outForest++;
          const u2 = huSchedule(P, 2), u3 = huSchedule(P, 3);
          if (!checkSchedule(P, u2, 2) || u2.length !== o2) { s.hu2Mismatch++; record('hu2Mismatch', P, { opt: o2, hu: u2.length }); }
          if (!checkSchedule(P, u3, 3) || u3.length !== o3) { s.hu3Mismatch++; record('hu3Mismatch', P, { opt: o3, hu: u3.length }); }
        }
        if (asapTurns(P) !== P.height || (n <= 6 && exactDP(P, n) !== P.height)) s.unboundedNeHeight++;
        if (n <= 6) { s.busyChecked++; if (exactDP(P, 2, false) !== o2 || exactDP(P, 3, false) !== o3) s.busyNeAllSizes++; }
        if (n <= 7) {
          // n <= 6: unbounded search from the lower bound; n = 7: the Part C code path (UB from heuristics)
          const u2 = n <= 6 ? Infinity : cg2.length, u3 = n <= 6 ? Infinity : Math.min(h3.length, c3.length);
          const b2 = exactBB(P, 2, { capMs: 1e9, ub: u2 }), b3 = exactBB(P, 3, { capMs: 1e9, ub: u3 });
          if (b2.opt !== o2) s.bb2Mismatch++;
          if (b3.opt !== o3) s.bb3Mismatch++;
          if (b2.lb > o2 || b3.lb > o3) s.lbAboveOpt++;
        }
        if (o2 !== Math.max(Math.ceil(n / 2), P.height)) s.opt2NeTrivial++;
        if (o3 !== Math.max(Math.ceil(n / 3), P.height)) s.opt3NeTrivial++;
        return;
      }
      // enumerate downsets D of {0..j-1}: include x only if anc[x] subset of D
      const sub = (x, D) => {
        if (x === j) { anc[j] = D; rec(j + 1); return; }
        sub(x + 1, D);
        if ((anc[x] & ~D) === 0) sub(x + 1, D | (1 << x));
      };
      sub(0, 0);
    };
    rec(0);
    r.perN[n] = s;
    process.stdout.write(`A n=${n} posets=${s.posets} (OEIS A006455 ${s.oeis}) dpImplMismatch=${s.dpImplMismatch} cg2Mismatch=${s.cg2Mismatch} hlf2Subopt=${s.hlf2Subopt} hlf3Subopt=${s.hlf3Subopt} cg3Subopt=${s.cg3Subopt} hu2/3Mismatch=${s.hu2Mismatch}/${s.hu3Mismatch} bb2/3Mismatch=${s.bb2Mismatch}/${s.bb3Mismatch} busyNeAll=${s.busyNeAllSizes} unboundedNeHeight=${s.unboundedNeHeight} t=${((performance.now() - t0) / 1000).toFixed(1)}s\n`);
  }
  r.ms = Math.round(performance.now() - t0);
  return r;
}

// ---------------------------------------------------------------------------------------------
// Part B - seeded random DAG sample (larger n): DP vs B&B vs heuristics
// ---------------------------------------------------------------------------------------------
function randomPoset(rnd, n, p) {
  const preds = Array.from({ length: n }, () => []);
  for (let j = 1; j < n; j++) for (let i = 0; i < j; i++) if (rnd() < p) preds[j].push(i);
  return { P: posetFromPreds(n, preds), preds };
}
function partB(seed) {
  const rnd = splitmix32(seed), r = { seed, cells: [], examples: {} }; const t0 = performance.now();
  for (let n = 9; n <= 14; n++) for (const p of [0.15, 0.3, 0.5]) {
    const c = { n, p, dags: 0, dpImplMismatch: 0, cg2Mismatch: 0, cg2RawMismatch: 0, hlf2Subopt: 0, hlf3Subopt: 0, cg3Subopt: 0, bb2Mismatch: 0, bb3Mismatch: 0, bb3Searched: 0, bbUnproven: 0, bbAbortTime: 0, forests: 0, huMismatch: 0 };
    const trials = n <= 12 ? 150 : 60;
    for (let t = 0; t < trials; t++) {
      const { P, preds } = randomPoset(rnd, n, p); c.dags++;
      const o2 = exactDP(P, 2), o3 = exactDP(P, 3);
      const [f2, f3] = exactDPFast23(P); if (f2 !== o2 || f3 !== o3) c.dpImplMismatch++;
      const succRaw = Array.from({ length: n }, () => []); preds.forEach((ps, v) => ps.forEach(u => succRaw[u].push(v)));
      const cg2 = cgSchedule(P, 2), cgr = cgSchedule(P, 2, { succ: succRaw });
      if (!checkSchedule(P, cg2, 2) || cg2.length !== o2) c.cg2Mismatch++;
      if (!checkSchedule(P, cgr, 2) || cgr.length !== o2) c.cg2RawMismatch++;
      const h3 = hlfSchedule(P, 3), c3 = cgSchedule(P, 3);
      if (hlfSchedule(P, 2).length !== o2) c.hlf2Subopt++;
      if (h3.length !== o3) { c.hlf3Subopt++; if (!r.examples.hlf3Subopt || n < r.examples.hlf3Subopt.n) r.examples.hlf3Subopt = { n, p, coverPred: P.coverPred, opt3: o3, hlf3: h3.length, hlfSchedule: h3 }; }
      if (c3.length !== o3) { c.cg3Subopt++; if (!r.examples.cg3Subopt || n < r.examples.cg3Subopt.n) r.examples.cg3Subopt = { n, p, coverPred: P.coverPred, opt3: o3, cg3: c3.length, cgSchedule: c3 }; }
      const b2 = exactBB(P, 2, { ub: cg2.length, ubSchedule: cg2 });
      const u3s = h3.length <= c3.length ? h3 : c3, b3 = exactBB(P, 3, { ub: u3s.length, ubSchedule: u3s });
      if (b3.nodes > 0) c.bb3Searched++;
      if (!b2.proven || !b3.proven) { c.bbUnproven++; if (b2.abortReason === 'time' || b3.abortReason === 'time') c.bbAbortTime++; }
      else {
        if (b2.opt !== o2) c.bb2Mismatch++;
        if (b3.opt !== o3 || (b3.schedule && !checkSchedule(P, b3.schedule, 3))) c.bb3Mismatch++;
      }
      if (forestKind(P)) { c.forests++; if (huSchedule(P, 2).length !== o2 || huSchedule(P, 3).length !== o3) c.huMismatch++; }
    }
    r.cells.push(c);
  }
  r.ms = Math.round(performance.now() - t0);
  const sum = key => r.cells.reduce((s, c) => s + c[key], 0);
  r.totals = Object.fromEntries(['dags', 'dpImplMismatch', 'cg2Mismatch', 'cg2RawMismatch', 'hlf2Subopt', 'hlf3Subopt', 'cg3Subopt', 'bb2Mismatch', 'bb3Mismatch', 'bb3Searched', 'bbUnproven', 'bbAbortTime', 'forests', 'huMismatch'].map(k => [k, sum(k)]));
  process.stdout.write(`B ${JSON.stringify(r.totals)} t=${(r.ms / 1000).toFixed(1)}s\n`);
  return r;
}
/** Part B2 - larger seeded sample (fast bottom-up DP only) to estimate how rare heuristic failures are. */
function partB2(seed, count) {
  const rnd = splitmix32(seed), r = { seed, count, nRange: [8, 12], pRange: [0.08, 0.38], cg2Mismatch: 0, hlf2Subopt: 0, hlf3Subopt: 0, cg3Subopt: 0, bothSubopt3: 0, examples: [] };
  const t0 = performance.now();
  for (let it = 0; it < count; it++) {
    const n = 8 + Math.floor(rnd() * 5), p = 0.08 + rnd() * 0.3;
    const preds = Array.from({ length: n }, () => []);
    for (let j = 1; j < n; j++) for (let i = 0; i < j; i++) if (rnd() < p) preds[j].push(i);
    const P = posetFromPreds(n, preds), [o2, o3] = exactDPFast23(P);
    if (cgSchedule(P, 2).length !== o2) r.cg2Mismatch++;
    if (hlfSchedule(P, 2).length !== o2) r.hlf2Subopt++;
    const h3 = hlfSchedule(P, 3).length, c3 = cgSchedule(P, 3).length;
    if (h3 !== o3) { r.hlf3Subopt++; if (r.examples.length < 3) r.examples.push({ n, coverPred: P.coverPred, opt3: o3, hlf3: h3, cg3: c3 }); }
    if (c3 !== o3) r.cg3Subopt++;
    if (h3 !== o3 && c3 !== o3) r.bothSubopt3++;
  }
  r.ms = Math.round(performance.now() - t0);
  process.stdout.write(`B2 ${JSON.stringify({ ...r, examples: r.examples.length })}\n`);
  return r;
}

// ---------------------------------------------------------------------------------------------
// Part C - shipped levels
// ---------------------------------------------------------------------------------------------
/** Validate a schedule against the production geometric oracle (Engine.referenceBlocker, coordinates only). */
function oracleValid(board, batches, k) {
  const live = new Set(board.arrows.keys());
  for (const b of batches) {
    if (!b.length || b.length > k) return false;
    for (const id of b) if (!live.has(id) || E.referenceBlocker(board, id, live) !== -1) return false;
    for (const id of b) live.delete(id);
  }
  return live.size === 0;
}
function rollout(P, k, rnd, maxTurns = Infinity) {
  let done = 0, t = 0; const states = [];
  while (done !== P.full && t < maxTurns) {
    states.push(done);
    const av = availOf(P, done), m = Math.min(k, av.length);
    for (let i = 0; i < m; i++) { const j = i + Math.floor(rnd() * (av.length - i)); [av[i], av[j]] = [av[j], av[i]]; done |= 1 << av[i]; }
    t++;
  }
  return { turns: t, states };
}
function partC(seed) {
  const rows = [], t0 = performance.now();
  const agg = { levels: 0, heightNeProductionDepth: 0, invalidOracle: 0, cg2NeBB: 0, cg2RawNeCG: 0, bb2Unproven: 0, bb3Unproven: 0, hlf2Subopt: 0, hlf3Subopt: 0, cg3Subopt: 0,
    inForest: 0, outForest: 0, huMismatch: 0, midgameStates: 0, midgameCgNeExact: 0, midgameUnproven: 0, cgMsTotal: 0, cgMsMax: 0, bb3MsMax: 0, bb3NodesMax: 0, bb3Searched: 0, bbAbortTime: 0 };
  for (const L of LEVELS.slice(0, LEVEL_LIMIT)) {
    if (L.rules !== 1) continue;
    agg.levels++;
    const board = E.compile(L.n, L.paths), A = board.arrows.length;
    const P = posetFromPreds(A, board.blockers.map(b => b.slice()));
    if (P.height !== E.solve(board).depth) agg.heightNeProductionDepth++;
    const width = DNA.extract(board).poset.width;
    let t1 = performance.now();
    const cg2 = cgSchedule(P, 2);
    const cgMs = performance.now() - t1; agg.cgMsTotal += cgMs; agg.cgMsMax = Math.max(agg.cgMsMax, cgMs);
    const cgr = cgSchedule(P, 2, { succ: board.unlocks.map(u => u.slice()) });
    const hlf2 = hlfSchedule(P, 2), hlf3 = hlfSchedule(P, 3), cg3 = cgSchedule(P, 3);
    const b2 = exactBB(P, 2, { ub: Math.min(cg2.length, hlf2.length), ubSchedule: cg2 });
    const ub3s = hlf3.length <= cg3.length ? hlf3 : cg3;
    const b3 = exactBB(P, 3, { ub: ub3s.length, ubSchedule: ub3s });
    agg.bb3MsMax = Math.max(agg.bb3MsMax, b3.ms); agg.bb3NodesMax = Math.max(agg.bb3NodesMax, b3.nodes);
    if (b3.nodes > 0) agg.bb3Searched++;
    if (b2.abortReason === 'time' || b3.abortReason === 'time') agg.bbAbortTime++;
    const valid = oracleValid(board, cg2, 2) && oracleValid(board, cgr, 2) && oracleValid(board, hlf3, 3) && oracleValid(board, cg3, 3) &&
      (!b3.schedule || oracleValid(board, b3.schedule, 3)) && (!b2.schedule || oracleValid(board, b2.schedule, 2));
    if (!valid) agg.invalidOracle++;
    if (!b2.proven) agg.bb2Unproven++; else if (b2.opt !== cg2.length) agg.cg2NeBB++;
    if (cgr.length !== cg2.length) agg.cg2RawNeCG++;
    const par2 = cg2.length; // Coffman-Graham theorem; cross-checked by B&B above
    const par3 = b3.proven ? b3.opt : null;
    if (!b3.proven) agg.bb3Unproven++;
    if (hlf2.length !== par2) agg.hlf2Subopt++;
    if (par3 !== null && hlf3.length !== par3) agg.hlf3Subopt++;
    if (par3 !== null && cg3.length !== par3) agg.cg3Subopt++;
    const kind = forestKind(P);
    if (kind) { kind === 'in-forest' ? agg.inForest++ : agg.outForest++; const u2 = huSchedule(P, 2), u3 = huSchedule(P, 3); if (u2.length !== par2 || (par3 !== null && u3.length !== par3) || !oracleValid(board, u2, 2) || !oracleValid(board, u3, 3)) agg.huMismatch++; }
    // seeded random busy play
    const rnd = splitmix32((seed ^ Math.imul(agg.levels, 0x9e3779b1)) >>> 0);
    let hit2 = 0, hit3 = 0, sum2 = 0, worst2 = 0;
    for (let i = 0; i < ROLLOUTS; i++) {
      const t2 = rollout(P, 2, rnd).turns; sum2 += t2; worst2 = Math.max(worst2, t2); if (t2 === par2) hit2++;
      if (par3 !== null && rollout(P, 3, rnd).turns === par3) hit3++;
    }
    // mid-game hint check: along one random busy k=2 game, CG on the remaining up-set vs exact B&B
    for (const st of rollout(P, 2, rnd).states) {
      if (st === 0) continue;
      agg.midgameStates++;
      const c = cgSchedule(P, 2, { start: st });
      if (!checkSchedule(P, c, 2, st)) { agg.midgameCgNeExact++; continue; }
      const ex = exactBB(P, 2, { start: st, ub: c.length, ubSchedule: c });
      if (!ex.proven) agg.midgameUnproven++; else if (ex.opt !== c.length) agg.midgameCgNeExact++;
    }
    rows.push({ id: L.id, A, height: P.height, width, ceil2: Math.ceil(A / 2), lb2: b2.lb, par2, par2BBProven: b2.proven, hlf2: hlf2.length, cgRaw2: cgr.length,
      ceil3: Math.ceil(A / 3), lb3: b3.lb, ub3: ub3s.length, par3, hlf3: hlf3.length, cg3: cg3.length, bb3Ms: Number(b3.ms.toFixed(2)), bb3Nodes: b3.nodes,
      rand2Hit: Number((hit2 / ROLLOUTS).toFixed(3)), rand2Mean: Number((sum2 / ROLLOUTS).toFixed(2)), rand2Worst: worst2,
      rand3Hit: par3 === null ? null : Number((hit3 / ROLLOUTS).toFixed(3)), forest: kind, family: L.family, tier: L.tier });
  }
  agg.ms = Math.round(performance.now() - t0);
  agg.cgMsMean = Number((agg.cgMsTotal / agg.levels).toFixed(4)); agg.cgMsTotal = Number(agg.cgMsTotal.toFixed(1)); agg.cgMsMax = Number(agg.cgMsMax.toFixed(3)); agg.bb3MsMax = Number(agg.bb3MsMax.toFixed(1));
  // design statistics
  const cnt = f => rows.filter(f).length;
  const d = {
    par2NeCeilHalf: cnt(r => r.par2 !== r.ceil2), par2NeHeight: cnt(r => r.par2 !== r.height),
    par2AboveBothTrivial: cnt(r => r.par2 > Math.max(r.ceil2, r.height)), par2EqHeight: cnt(r => r.par2 === r.height), par2EqCeilHalf: cnt(r => r.par2 === r.ceil2),
    par3Known: cnt(r => r.par3 !== null), par3NeCeilThird: cnt(r => r.par3 !== null && r.par3 !== r.ceil3), par3NeHeight: cnt(r => r.par3 !== null && r.par3 !== r.height),
    par3AboveBothTrivial: cnt(r => r.par3 !== null && r.par3 > Math.max(r.ceil3, r.height)),
    par3EqPar2: cnt(r => r.par3 !== null && r.par3 === r.par2), par2EqHeightAlready: cnt(r => r.par2 === r.height),
    rand2HitBelow50: cnt(r => r.rand2Hit < 0.5), rand2HitBelow20: cnt(r => r.rand2Hit < 0.2), rand2HitEq1: cnt(r => r.rand2Hit === 1),
    rand3HitBelow50: cnt(r => r.rand3Hit !== null && r.rand3Hit < 0.5), rand3HitEq1: cnt(r => r.rand3Hit === 1),
    interesting2: cnt(r => r.par2 > Math.max(r.ceil2, r.height) || r.rand2Hit < 0.5),
    trivial2: cnt(r => r.rand2Hit === 1),
  };
  const hist = key => { const h = {}; for (const r of rows) { const v = r[key]; h[v] = (h[v] || 0) + 1; } return h; };
  const gap2 = {}; for (const r of rows) { const g = r.par2 - Math.max(r.ceil2, r.height); gap2[g] = (gap2[g] || 0) + 1; }
  const gap3 = {}; for (const r of rows) if (r.par3 !== null) { const g = r.par3 - Math.max(r.ceil3, r.height); gap3[g] = (gap3[g] || 0) + 1; }
  const rbins = { '0-0.1': 0, '0.1-0.2': 0, '0.2-0.5': 0, '0.5-0.8': 0, '0.8-1': 0, '1': 0 };
  for (const r of rows) { const x = r.rand2Hit; rbins[x === 1 ? '1' : x >= 0.8 ? '0.8-1' : x >= 0.5 ? '0.5-0.8' : x >= 0.2 ? '0.2-0.5' : x >= 0.1 ? '0.1-0.2' : '0-0.1']++; }
  const byTier = {};
  for (const r of rows) { const t = byTier[r.tier] || (byTier[r.tier] = { levels: 0, interesting2: 0, rand2HitSum: 0 }); t.levels++; if (r.par2 > Math.max(r.ceil2, r.height) || r.rand2Hit < 0.5) t.interesting2++; t.rand2HitSum += r.rand2Hit; }
  for (const t of Object.values(byTier)) { t.rand2HitMean = Number((t.rand2HitSum / t.levels).toFixed(3)); delete t.rand2HitSum; }
  const top = rows.slice().sort((a, b) => a.rand2Hit - b.rand2Hit || b.A - a.A).slice(0, 20).map(r => ({ id: r.id, A: r.A, height: r.height, width: r.width, par2: r.par2, ceil2: r.ceil2, rand2Hit: r.rand2Hit, rand2Worst: r.rand2Worst, par3: r.par3, rand3Hit: r.rand3Hit }));
  process.stdout.write(`C ${JSON.stringify(agg)}\nC design ${JSON.stringify(d)}\nC gap2 ${JSON.stringify(gap2)} gap3 ${JSON.stringify(gap3)} rand2Hit bins ${JSON.stringify(rbins)}\n`);
  return { agg, design: d, gap2Hist: gap2, gap3Hist: gap3, rand2HitBins: rbins, heightHist: hist('height'), byTier, top20HardestByRandomPlay: top, rows };
}

function main() {
  const t0 = performance.now();
  const out = { tool: 'research/r002/puzzles/scheduling.cjs', agent: 'P05-SCHED', node: process.version, params: { MAXN, CAP_MS, CAP_NODES, ROLLOUTS, LEVEL_LIMIT, PARTS, B2_COUNT, seedB: 0x5ced01, seedB2: 0x5ced03, seedC: 0x5ced02 } };
  if (PARTS.includes('A')) out.partA = partA(MAXN);
  if (PARTS.includes('B')) out.partB = partB(out.params.seedB);
  if (PARTS.includes('B')) out.partB2 = partB2(out.params.seedB2, B2_COUNT);
  if (PARTS.includes('C')) out.partC = partC(out.params.seedC);
  out.totalMs = Math.round(performance.now() - t0);
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  process.stdout.write(`wrote ${path.relative(process.cwd(), OUT)} totalMs=${out.totalMs}\n`);
}
if (require.main === module) main();
module.exports = { makePoset, posetFromPreds, cgSchedule, hlfSchedule, huSchedule, exactDP, exactDPFast23, exactBB, makeLB, checkSchedule, partA, partB, partC };
