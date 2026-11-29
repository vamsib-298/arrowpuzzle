'use strict';
/**
 * P05-GF2 - "Lane toggle": an arrow-native Lights-Out family over GF(2) for Arrow Atlas.
 * Isolated R002 research prototype. It only READS production engine.js (ray/blocker cross-check) and reuses
 * splitmix32 + LEVELS from research/r002/r002_02_proof_audit.cjs. Production code never imports this file.
 *
 * State: bit s_i = 0 (forward, as authored) or 1 (flipped). Flipping swaps head and tail, exactly like the
 * rules-2 `reversible` mechanic (mechanics.js blockerFor: head = rev ? path[0] : path.at(-1)).
 * Rays pass through to the board edge; an arrow is "hit" if any of its cells lies on the ray (same as the
 * rules-1 blocker relation in engine.js compile()). An arrow's own cells are never hit.
 *   lane    (LINEAR, primary): tap i toggles i and every other arrow on its forward ray OR its flipped ray.
 *           Both rays come from the fixed path, so the toggle set T_i never depends on the state.
 *   forward (LINEAR, alt):     tap i toggles i and every arrow on its forward (authored) ray only.
 *   current (NOT LINEAR):      tap i toggles i and every arrow on the ray i CURRENTLY points along
 *           (forward ray if s_i = 0, flipped ray if s_i = 1). T_i depends on s_i.
 * Goal: all arrows forward (s = 0). For a linear rule, start s0 is solvable iff s0 is in col(A), where column j
 * of A is the indicator vector of T_j; press order is irrelevant and pressing twice cancels.
 *
 * Reproduce:  node research\r002\puzzles\gf2_toggle.cjs
 * Env knobs:  GF2_ABSTRACT_K (5)  GF2_ALL_K (4)  GF2_GEN (300)  GF2_SHIPPED_BFS_K (14)  GF2_GEO_4X4 (1)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { splitmix32, LEVELS } = require('../r002_02_proof_audit.cjs');
const E = require('../../../app/src/main/assets/engine.js');

const pick = (rnd, k) => Math.floor(rnd() * k);
const popcnt = v => {
  v = v >>> 0;
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};
const ctz = v => 31 - Math.clz32(v & -v);

// ---------------------------------------------------------------------------------------------
// Multi-word bitsets (Uint32Array, bit i in word i>>>5)
// ---------------------------------------------------------------------------------------------
const wordsFor = k => (k + 31) >>> 5;
const getBit = (v, i) => (v[i >>> 5] >>> (i & 31)) & 1;
const setBit = (v, i) => { v[i >>> 5] |= 1 << (i & 31); };
const xorInto = (a, b) => { for (let w = 0; w < a.length; w++) a[w] ^= b[w]; };
const weight = v => { let s = 0; for (let w = 0; w < v.length; w++) s += popcnt(v[w]); return s; };
const isZero = v => { for (let w = 0; w < v.length; w++) if (v[w]) return false; return true; };
const bitsOf = v => {
  const out = [];
  for (let w = 0; w < v.length; w++) { let x = v[w]; while (x) { out.push(w * 32 + ctz(x)); x &= x - 1; } }
  return out;
};
const fromIndices = (k, idx) => { const v = new Uint32Array(wordsFor(k)); for (const i of idx) setBit(v, i); return v; };
const parity = (a, b) => { let p = 0; for (let w = 0; w < a.length; w++) p ^= popcnt(a[w] & b[w]); return p & 1; };

// ---------------------------------------------------------------------------------------------
// Geometry (independent of engine.js; cross-checked against Engine.compile().blockers)
// ---------------------------------------------------------------------------------------------
function rayFrom(n, head, prev) {
  const hx = head % n, hy = Math.floor(head / n), dx = hx - prev % n, dy = hy - Math.floor(prev / n);
  const out = [];
  for (let x = hx + dx, y = hy + dy; x >= 0 && y >= 0 && x < n && y < n; x += dx, y += dy) out.push(y * n + x);
  return out;
}
const forwardRay = (n, p) => rayFrom(n, p[p.length - 1], p[p.length - 2]);
const flippedRay = (n, p) => rayFrom(n, p[0], p[1]);
function geometry(n, paths) {
  const own = new Int16Array(n * n).fill(-1);
  paths.forEach((p, i) => p.forEach(c => { if (own[c] !== -1) throw Error('overlap'); own[c] = i; }));
  const hits = (i, cells) => [...new Set(cells.map(c => own[c]).filter(j => j >= 0 && j !== i))].sort((a, b) => a - b);
  return paths.map((p, i) => ({ F: hits(i, forwardRay(n, p)), B: hits(i, flippedRay(n, p)) }));
}
function toggleSets(geo, rule) {
  if (rule !== 'lane' && rule !== 'forward') throw Error('toggleSets: only the linear rules have fixed toggle sets');
  return geo.map((g, i) => {
    const s = new Set([i]);
    g.F.forEach(j => s.add(j));
    if (rule === 'lane') g.B.forEach(j => s.add(j));
    return [...s].sort((a, b) => a - b);
  });
}
const columnsOf = (k, sets) => sets.map(s => fromIndices(k, s));
const maskOf = idx => idx.reduce((m, i) => m | (1 << i), 0);
function applyA(cols, x) { const b = new Uint32Array(x.length); for (const j of bitsOf(x)) xorInto(b, cols[j]); return b; }

// ---------------------------------------------------------------------------------------------
// GF(2) solver: factor once per board (Gauss-Jordan on A with a tracked transform E, E*A = R),
// then each start state costs O(k * W) word ops; minimum presses by Gray-code walk of the null-space coset.
// ---------------------------------------------------------------------------------------------
function factorGF2(k, cols) {
  const W = wordsFor(k);
  const R = new Uint32Array(k * W), T = new Uint32Array(k * W);
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) if (getBit(cols[j], i)) R[i * W + (j >>> 5)] |= 1 << (j & 31);
  for (let i = 0; i < k; i++) T[i * W + (i >>> 5)] |= 1 << (i & 31);
  const swap = (M, a, b) => { for (let w = 0; w < W; w++) { const t = M[a * W + w]; M[a * W + w] = M[b * W + w]; M[b * W + w] = t; } };
  const xorRow = (M, dst, src) => { for (let w = 0; w < W; w++) M[dst * W + w] ^= M[src * W + w]; };
  const pivotCol = [];
  let rank = 0;
  for (let c = 0; c < k && rank < k; c++) {
    const cw = c >>> 5, cb = 1 << (c & 31);
    let p = -1;
    for (let r = rank; r < k; r++) if (R[r * W + cw] & cb) { p = r; break; }
    if (p < 0) continue;
    if (p !== rank) { swap(R, p, rank); swap(T, p, rank); }
    for (let r = 0; r < k; r++) if (r !== rank && (R[r * W + cw] & cb)) { xorRow(R, r, rank); xorRow(T, r, rank); }
    pivotCol.push(c);
    rank++;
  }
  const isPivot = new Uint8Array(k);
  pivotCol.forEach(c => { isPivot[c] = 1; });
  const nullBasis = [];
  for (let f = 0; f < k; f++) {
    if (isPivot[f]) continue;
    const v = new Uint32Array(W);
    setBit(v, f);
    for (let r = 0; r < rank; r++) if ((R[r * W + (f >>> 5)] >>> (f & 31)) & 1) setBit(v, pivotCol[r]);
    nullBasis.push(v);
  }
  const leftNull = [];
  for (let r = rank; r < k; r++) leftNull.push(T.slice(r * W, r * W + W));
  return { k, W, rank, nullity: k - rank, pivotCol, T, nullBasis, leftNull };
}
// Solvable iff every parity invariant y (y^T A = 0) has y.b = 0; returns a particular solution (free vars = 0)
// or the violated invariant as an unsolvability certificate.
function solveGF2(F, b) {
  const { k, W, rank, pivotCol, T } = F;
  const x0 = new Uint32Array(W);
  for (let r = 0; r < k; r++) {
    let p = 0;
    for (let w = 0; w < W; w++) p ^= popcnt(T[r * W + w] & b[w]);
    if (p & 1) {
      if (r >= rank) return { solvable: false, x0: null, invariant: r - rank };
      setBit(x0, pivotCol[r]);
    }
  }
  return { solvable: true, x0, invariant: -1 };
}
function minPress(F, x0, maxNullity = 20) {
  const d = F.nullBasis.length;
  const cur = x0.slice();
  let best = weight(cur), bestX = cur.slice(), count = 1;
  if (d > maxNullity) { // not exact: steepest local improvement over basis vectors
    for (let improved = true; improved;) {
      improved = false;
      for (const v of F.nullBasis) {
        xorInto(cur, v);
        const w = weight(cur);
        if (w < best) { best = w; bestX = cur.slice(); improved = true; } else xorInto(cur, v);
      }
    }
    return { weight: best, x: bestX, minCount: null, exact: false };
  }
  const N = 2 ** d;
  for (let g = 1; g < N; g++) {
    xorInto(cur, F.nullBasis[ctz(g)]);
    const w = weight(cur);
    if (w < best) { best = w; bestX = cur.slice(); count = 1; } else if (w === best) count++;
  }
  return { weight: best, x: bestX, minCount: count, exact: true };
}
/**
 * Solver contract. Input { n, paths, start: indices of flipped arrows, goal?: indices flipped in the target,
 * rule?: 'lane'|'forward' }. Output { k, rank, nullity, solvable, solutionCount (decimal string = 2^nullity or 0),
 * minPresses, presses (one minimum press set, ascending), exact, minSolutionCount, hint (lowest-index press of
 * that minimum set, -1 if solved), invariant (index of a violated parity invariant, -1 if solvable) }.
 * Cost: factor O(k^2 * ceil(k/32)) word ops; per state O(k * ceil(k/32)); minimum O(2^nullity * ceil(k/32)).
 */
function solvePuzzle(puzzle, opts = {}) {
  const k = puzzle.paths.length;
  const cols = columnsOf(k, toggleSets(geometry(puzzle.n, puzzle.paths), puzzle.rule || 'lane'));
  const F = factorGF2(k, cols);
  const b = fromIndices(k, puzzle.start);
  if (puzzle.goal) xorInto(b, fromIndices(k, puzzle.goal));
  const sol = solveGF2(F, b);
  const base = { k, rank: F.rank, nullity: F.nullity };
  if (!sol.solvable) return { ...base, solvable: false, solutionCount: '0', minPresses: null, presses: null, exact: true, minSolutionCount: 0, hint: -1, invariant: sol.invariant };
  const mp = minPress(F, sol.x0, opts.maxNullity == null ? 20 : opts.maxNullity);
  const presses = bitsOf(mp.x);
  return { ...base, solvable: true, solutionCount: (2n ** BigInt(F.nullity)).toString(), minPresses: mp.weight, presses, exact: mp.exact, minSolutionCount: mp.minCount, hint: presses.length ? presses[0] : -1, invariant: -1 };
}

// ---------------------------------------------------------------------------------------------
// Independent checks: BFS over all 2^k states + brute-force preimage enumeration of all 2^k press sets
// ---------------------------------------------------------------------------------------------
function bfsLinear(k, t) { // t[j] = int mask toggled by press j; presses are involutions so dist(s->0) = dist(0->s)
  const N = 1 << k, dist = new Int8Array(N).fill(-1), q = new Int32Array(N);
  let h = 0, tl = 0;
  dist[0] = 0; q[tl++] = 0;
  while (h < tl) {
    const s = q[h++], d = dist[s] + 1;
    for (let j = 0; j < k; j++) { const u = s ^ t[j]; if (dist[u] < 0) { dist[u] = d; q[tl++] = u; } }
  }
  return dist;
}
const newLinStats = () => ({ boards: 0, states: 0, solvable: 0, unsolvable: 0, verdictMismatch: 0, invariantMismatch: 0, certificateMismatch: 0, countMismatch: 0, minMismatch: 0, minCountMismatch: 0, minSolutionInvalid: 0, hintMismatch: 0, rankMismatch: 0, particularNotMinimal: 0, maxMinPresses: 0, nullityHist: {}, solverMinHist: {} });
function verifyLinear(k, t, st) {
  const N = 1 << k;
  const cols = t.map(m => Uint32Array.of(m >>> 0));
  const F = factorGF2(k, cols);
  const dist = bfsLinear(k, t);
  const cnt = new Int32Array(N), minw = new Int8Array(N).fill(-1), cntMin = new Int32Array(N);
  let b = 0;
  for (let g = 0; g < N; g++) {
    if (g) b ^= t[ctz(g)];
    const w = popcnt(g ^ (g >>> 1));
    cnt[b]++;
    if (minw[b] < 0 || w < minw[b]) { minw[b] = w; cntMin[b] = 1; } else if (w === minw[b]) cntMin[b]++;
  }
  let image = 0;
  for (let s = 0; s < N; s++) if (cnt[s]) image++;
  st.boards++; st.states += N;
  st.nullityHist[F.nullity] = (st.nullityHist[F.nullity] || 0) + 1;
  if (image !== 2 ** F.rank) st.rankMismatch++;
  const bv = new Uint32Array(1);
  for (let s = 0; s < N; s++) {
    bv[0] = s;
    const sol = solveGF2(F, bv);
    const bfsOK = dist[s] >= 0, bruteOK = cnt[s] > 0;
    if (sol.solvable !== bfsOK || bfsOK !== bruteOK) { st.verdictMismatch++; continue; }
    let inv = true;
    for (const y of F.leftNull) if (popcnt(y[0] & s) & 1) { inv = false; break; }
    if (inv !== sol.solvable) st.invariantMismatch++;
    if (!sol.solvable) { st.unsolvable++; continue; }
    st.solvable++;
    let ax = 0;
    for (let j = 0; j < k; j++) if ((sol.x0[0] >>> j) & 1) ax ^= t[j];
    if (ax !== s) st.certificateMismatch++;
    if (cnt[s] !== 2 ** F.nullity) st.countMismatch++;
    const mp = minPress(F, sol.x0, 30);
    if (weight(sol.x0) > mp.weight) st.particularNotMinimal++;
    if (mp.weight !== dist[s] || mp.weight !== minw[s]) st.minMismatch++;
    if (mp.minCount !== cntMin[s]) st.minCountMismatch++;
    let am = 0;
    for (let j = 0; j < k; j++) if ((mp.x[0] >>> j) & 1) am ^= t[j];
    if (am !== s) st.minSolutionInvalid++;
    if (s !== 0 && dist[s ^ t[ctz(mp.x[0])]] !== dist[s] - 1) st.hintMismatch++;
    if (mp.weight > st.maxMinPresses) st.maxMinPresses = mp.weight;
    st.solverMinHist[mp.weight] = (st.solverMinHist[mp.weight] || 0) + 1;
  }
  return F;
}
const mismatchTotal = st => st.verdictMismatch + st.invariantMismatch + st.certificateMismatch + st.countMismatch + st.minMismatch + st.minCountMismatch + st.minSolutionInvalid + st.hintMismatch + st.rankMismatch;

// ---------------------------------------------------------------------------------------------
// State-dependent "current ray" rule: exact analysis by BFS (no linear model applies)
// ---------------------------------------------------------------------------------------------
const newCurStats = () => ({ boards: 0, states: 0, boardsWithNonInvolutivePress: 0, boardsWithNonCommutingPair: 0, boardsReachableSetNotAffine: 0, boardsOrbitNotPowerOfTwo: 0, boardsAsymmetricDistance: 0, statesWhereLaneModelWrong: 0, statesWhereForwardModelWrong: 0, boardsWhereLinearModelsWrong: 0, permutationCheckFailures: 0, firstCounterexample: null });
function analyzeCurrent(n, paths, geo, st) {
  const k = paths.length, N = 1 << k;
  const Fm = geo.map(g => maskOf(g.F)), Bm = geo.map(g => maskOf(g.B));
  const press = (s, i) => s ^ (1 << i) ^ (((s >>> i) & 1) ? Bm[i] : Fm[i]);
  const pred = (u, i) => u ^ (1 << i) ^ (((u >>> i) & 1) ? Fm[i] : Bm[i]); // s_i = 1 - u_i
  st.boards++; st.states += N;
  let nonInv = false, nonComm = false, permFail = false;
  for (let s = 0; s < N; s++) for (let i = 0; i < k; i++) {
    const u = press(s, i);
    if (pred(u, i) !== s) permFail = true;
    if (!nonInv && press(u, i) !== s) {
      nonInv = true;
      if (!st.firstCounterexample) st.firstCounterexample = { n, paths, arrow: i, state: s, afterOnePress: u, afterTwoPresses: press(u, i), note: 'state bits: bit i = 1 means arrow i flipped' };
    }
    if (!nonComm) for (let j = i + 1; j < k; j++) if (press(press(s, i), j) !== press(press(s, j), i)) { nonComm = true; break; }
  }
  if (permFail) st.permutationCheckFailures++;
  if (nonInv) st.boardsWithNonInvolutivePress++;
  if (nonComm) st.boardsWithNonCommutingPair++;
  const bfs = (step) => {
    const dist = new Int8Array(N).fill(-1), q = new Int32Array(N);
    let h = 0, tl = 0; dist[0] = 0; q[tl++] = 0;
    while (h < tl) { const s = q[h++]; for (let i = 0; i < k; i++) { const u = step(s, i); if (dist[u] < 0) { dist[u] = dist[s] + 1; q[tl++] = u; } } }
    return dist;
  };
  const toGoal = bfs(pred), fromGoal = bfs(press);
  let orbit = 0, affine = true, asym = false;
  for (let s = 0; s < N; s++) if (toGoal[s] >= 0) { orbit++; if (toGoal[s] !== fromGoal[s]) asym = true; }
  if (orbit & (orbit - 1)) st.boardsOrbitNotPowerOfTwo++;
  outer: for (let a = 0; a < N; a++) if (toGoal[a] >= 0) for (let c = a + 1; c < N; c++) if (toGoal[c] >= 0 && toGoal[a ^ c] < 0) { affine = false; break outer; }
  if (!affine) st.boardsReachableSetNotAffine++;
  if (asym) st.boardsAsymmetricDistance++;
  let wrong = false;
  for (const rule of ['lane', 'forward']) {
    const dl = bfsLinear(k, toggleSets(geo, rule).map(maskOf));
    let bad = 0;
    for (let s = 0; s < N; s++) if (dl[s] !== toGoal[s]) bad++;
    if (bad) wrong = true;
    if (rule === 'lane') st.statesWhereLaneModelWrong += bad; else st.statesWhereForwardModelWrong += bad;
  }
  if (wrong) st.boardsWhereLinearModelsWrong++;
}

// ---------------------------------------------------------------------------------------------
// Exhaustive enumerations
// ---------------------------------------------------------------------------------------------
function abstractExhaustive(k, unitDiagonal) {
  const st = newLinStats();
  const freeBits = unitDiagonal ? k * (k - 1) : k * k;
  const total = 2 ** freeBits;
  for (let m = 0; m < total; m++) {
    const t = new Array(k);
    let bit = 0;
    for (let j = 0; j < k; j++) {
      let col = unitDiagonal ? 1 << j : 0;
      for (let i = 0; i < k; i++) {
        if (unitDiagonal && i === j) continue;
        if (Math.floor(m / 2 ** bit) % 2) col |= 1 << i;
        bit++;
      }
      t[j] = col;
    }
    verifyLinear(k, t, st);
  }
  return st;
}
function shapeList(G, lens) {
  const out = [], maxLen = Math.max(...lens);
  const nb = c => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => [c % G + dx, Math.floor(c / G) + dy])
    .filter(([x, y]) => x >= 0 && y >= 0 && x < G && y < G).map(([x, y]) => y * G + x);
  const ext = p => {
    if (lens.includes(p.length)) out.push(p.slice());
    if (p.length >= maxLen) return;
    for (const d of nb(p[p.length - 1])) if (!p.includes(d)) { p.push(d); ext(p); p.pop(); }
  };
  for (let c = 0; c < G * G; c++) ext([c]);
  return out.filter(p => !forwardRay(G, p).some(q => p.includes(q)));
}
function forEachBoard(G, shapes, fn) {
  const byMin = Array.from({ length: G * G }, () => []);
  for (const p of shapes) byMin[Math.min(...p)].push(p);
  const used = new Uint8Array(G * G), chosen = [];
  (function rec(c) {
    while (c < G * G && used[c]) c++;
    if (c >= G * G) { if (chosen.length) fn(chosen.slice()); return; }
    rec(c + 1);
    for (const p of byMin[c]) {
      if (p.some(q => used[q])) continue;
      p.forEach(q => { used[q] = 1; });
      chosen.push(p);
      rec(c + 1);
      chosen.pop();
      p.forEach(q => { used[q] = 0; });
    }
  })(0);
}
function geometricExhaustive(G, lens) {
  const shapes = shapeList(G, lens);
  const res = { grid: G, pathLengths: lens, orientedShapes: shapes.length, boards: 0, arrowsHist: {}, blockerCrossCheckMismatch: 0, compileRejected: 0, acyclicBoards: 0, forwardAcyclicNotFullRank: 0, forwardCyclicFullRank: 0, lane: newLinStats(), forward: newLinStats(), current: newCurStats() };
  forEachBoard(G, shapes, paths => {
    res.boards++;
    res.arrowsHist[paths.length] = (res.arrowsHist[paths.length] || 0) + 1;
    let board;
    try { board = E.compile(G, paths); } catch (e) { res.compileRejected++; return; }
    const geo = geometry(G, paths);
    geo.forEach((g, i) => { if (board.blockers[i].slice().sort((a, b) => a - b).join() !== g.F.join()) res.blockerCrossCheckMismatch++; });
    verifyLinear(paths.length, toggleSets(geo, 'lane').map(maskOf), res.lane);
    const Ff = verifyLinear(paths.length, toggleSets(geo, 'forward').map(maskOf), res.forward);
    // Theorem check: on an acyclic (rules-1 solvable) board, A_forward = I + N with N nilpotent, so it is invertible.
    if (E.solve(board).solved) { res.acyclicBoards++; if (Ff.nullity) res.forwardAcyclicNotFullRank++; } else if (!Ff.nullity) res.forwardCyclicFullRank++;
    analyzeCurrent(G, paths, geo, res.current);
  });
  return res;
}

// ---------------------------------------------------------------------------------------------
// Shipped geometry (1,000 rules-1 levels re-read as lane-toggle boards)
// ---------------------------------------------------------------------------------------------
function shippedAnalysis(bfsK) {
  const rnd = splitmix32(0x6F2);
  const r = { levels: LEVELS.length, acyclicLevels: 0, arrowsMin: Infinity, arrowsMax: 0, blockerCrossCheckMismatch: 0, nullityHist: {}, fullRankLevels: 0, maxNullity: 0, isolatedArrowHist: {}, meanToggleSize: 0,
    currentRuleNonlinearLevels: 0, forwardNullityHist: {}, certificateChecks: 0, certificateFailures: 0, solvableSampled: 0, unsolvableSampled: 0,
    bfsExhaustive: { maxArrows: bfsK, ...newLinStats() }, factorMsTotal: 0 };
  let toggleSum = 0, arrowSum = 0;
  for (const L of LEVELS) {
    const k = L.paths.length;
    r.arrowsMin = Math.min(r.arrowsMin, k); r.arrowsMax = Math.max(r.arrowsMax, k);
    const geo = geometry(L.n, L.paths), board = E.compile(L.n, L.paths);
    if (E.solve(board).solved) r.acyclicLevels++;
    geo.forEach((g, i) => { if (board.blockers[i].slice().sort((a, b) => a - b).join() !== g.F.join()) r.blockerCrossCheckMismatch++; });
    if (geo.some(g => g.F.join() !== g.B.join())) r.currentRuleNonlinearLevels++;
    const sets = toggleSets(geo, 'lane');
    const iso = sets.filter(s => s.length === 1).length;
    r.isolatedArrowHist[iso] = (r.isolatedArrowHist[iso] || 0) + 1;
    sets.forEach(s => { toggleSum += s.length; }); arrowSum += k;
    const cols = columnsOf(k, sets);
    const t0 = performance.now();
    const F = factorGF2(k, cols);
    r.factorMsTotal += performance.now() - t0;
    r.nullityHist[F.nullity] = (r.nullityHist[F.nullity] || 0) + 1;
    if (!F.nullity) r.fullRankLevels++;
    r.maxNullity = Math.max(r.maxNullity, F.nullity);
    const Ff = factorGF2(k, columnsOf(k, toggleSets(geo, 'forward')));
    r.forwardNullityHist[Ff.nullity] = (r.forwardNullityHist[Ff.nullity] || 0) + 1;
    for (let trial = 0; trial < 64; trial++) { // certificates for uniformly random start states
      const b = fromIndices(k, Array.from({ length: k }, (_, i) => i).filter(() => rnd() < 0.5));
      const sol = solveGF2(F, b);
      r.certificateChecks++;
      if (sol.solvable) {
        r.solvableSampled++;
        const ax = applyA(cols, sol.x0);
        if (ax.join() !== b.join()) r.certificateFailures++;
      } else {
        r.unsolvableSampled++;
        const y = F.leftNull[sol.invariant]; // certificate: y^T A = 0 (checked column by column) and y.b = 1
        let ok = parity(y, b) === 1;
        for (let j = 0; j < k; j++) if (parity(y, cols[j])) ok = false;
        if (!ok) r.certificateFailures++;
      }
    }
    if (k <= bfsK) verifyLinear(k, sets.map(maskOf), r.bfsExhaustive);
  }
  r.meanToggleSize = Number((toggleSum / arrowSum).toFixed(3));
  r.factorMsTotal = Number(r.factorMsTotal.toFixed(1));
  return r;
}

// ---------------------------------------------------------------------------------------------
// Generator: deterministic, solvable by construction (b = A x for a planted press set x)
// ---------------------------------------------------------------------------------------------
function randomBoard(rnd, sizes, arrowRange) {
  for (;;) {
    const n = sizes[pick(rnd, sizes.length)];
    const target = arrowRange[0] + pick(rnd, arrowRange[1] - arrowRange[0] + 1);
    const used = new Uint8Array(n * n), paths = [];
    for (let tries = 0; tries < 400 && paths.length < target; tries++) {
      const len = 2 + pick(rnd, 3);
      let c = pick(rnd, n * n);
      if (used[c]) continue;
      const p = [c];
      while (p.length < len) {
        const x = c % n, y = Math.floor(c / n);
        const nb = [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n)
          .map(([a, b]) => b * n + a).filter(d => !used[d] && !p.includes(d));
        if (!nb.length) break;
        c = nb[pick(rnd, nb.length)];
        p.push(c);
      }
      if (p.length < 2 || forwardRay(n, p).some(q => p.includes(q)) || flippedRay(n, p).some(q => p.includes(q))) continue;
      p.forEach(q => { used[q] = 1; });
      paths.push(p);
    }
    if (paths.length < arrowRange[0]) continue;
    try { E.compile(n, paths); } catch (e) { continue; }
    return { n, paths };
  }
}
function greedyPlayer(k, cols, b) { // taps the arrow that leaves the fewest flipped arrows; never revisits a state
  let s = b.slice();
  const seen = new Set([s.join()]);
  for (let step = 0; step < 4 * k; step++) {
    if (isZero(s)) return { solved: true, steps: step };
    let best = null, bestW = Infinity;
    for (let j = 0; j < k; j++) {
      const u = s.slice(); xorInto(u, cols[j]);
      if (seen.has(u.join())) continue;
      const w = weight(u);
      if (w < bestW) { bestW = w; best = u; }
    }
    if (!best) return { solved: false, steps: step };
    s = best; seen.add(s.join());
  }
  return { solved: isZero(s), steps: 4 * k };
}
function generate(seed, opts = {}) {
  const o = { source: 'shipped', density: 0.35, minPresses: 3, maxNullity: 12, sizes: [5, 6, 7], arrowRange: [6, 14], ...opts };
  const rnd = splitmix32(seed);
  for (let attempt = 0; attempt < 500; attempt++) {
    let n, paths, levelId = null;
    if (o.source === 'shipped') { const L = LEVELS[pick(rnd, LEVELS.length)]; n = L.n; paths = L.paths.map(p => p.slice()); levelId = L.id; } else ({ n, paths } = randomBoard(rnd, o.sizes, o.arrowRange));
    const k = paths.length;
    const sets = toggleSets(geometry(n, paths), 'lane'), cols = columnsOf(k, sets);
    const F = factorGF2(k, cols);
    if (F.nullity > o.maxNullity) continue;
    const planted = fromIndices(k, Array.from({ length: k }, (_, i) => i).filter(() => rnd() < o.density));
    const b = applyA(cols, planted);
    if (isZero(b)) continue;
    const sol = solveGF2(F, b);
    if (!sol.solvable) throw Error('generator invariant broken: b = A x must be solvable');
    const mp = minPress(F, sol.x0, o.maxNullity);
    if (mp.weight < o.minPresses) continue;
    let fixedMask = new Uint32Array(F.W).fill(0xffffffff);
    for (const v of F.nullBasis) for (let w = 0; w < F.W; w++) fixedMask[w] &= ~v[w];
    const forced = bitsOf(sol.x0).filter(i => getBit(fixedMask, i));
    const g = greedyPlayer(k, cols, b);
    return {
      seed, attempt, source: o.source, levelId, n, rule: 'lane', paths, start: bitsOf(b), goal: [],
      proxies: { arrows: k, flippedAtStart: weight(b), plantedPresses: weight(planted), minPresses: mp.weight, rank: F.rank, nullity: F.nullity, rankDeficiency: k - F.rank,
        solutionCount: 2 ** F.nullity, minSolutionCount: mp.minCount, forcedPresses: forced.length, isolatedArrows: sets.filter(s => s.length === 1).length,
        meanToggleSize: Number((sets.reduce((a, s) => a + s.length, 0) / k).toFixed(3)), greedySolved: g.solved, greedySteps: g.steps },
      minSolution: bitsOf(mp.x), hint: bitsOf(mp.x)[0]
    };
  }
  return null;
}
function generatorRun(count, bfsK) {
  const out = {};
  for (const source of ['shipped', 'random']) {
    const seeds = Array.from({ length: count }, (_, i) => (source === 'shipped' ? 0x10000 : 0x20000) + i);
    const puzzles = seeds.map(s => generate(s, { source }));
    const again = seeds.slice(0, 50).map(s => JSON.stringify(generate(s, { source })));
    const deterministic = again.every((js, i) => js === JSON.stringify(puzzles[i]));
    const st = { generated: 0, nulls: 0, bfsVerified: 0, bfsMinMismatch: 0, solverVerdictFailures: 0, greedySolved: 0, minPressesHist: {}, nullityHist: {}, minSolutionUniqueCount: 0, forcedAllCount: 0, attemptsTotal: 0, arrowsHist: {} };
    for (const p of puzzles) {
      if (!p) { st.nulls++; continue; }
      st.generated++;
      st.attemptsTotal += p.attempt + 1;
      const q = p.proxies;
      st.minPressesHist[q.minPresses] = (st.minPressesHist[q.minPresses] || 0) + 1;
      st.nullityHist[q.nullity] = (st.nullityHist[q.nullity] || 0) + 1;
      st.arrowsHist[q.arrows] = (st.arrowsHist[q.arrows] || 0) + 1;
      if (q.greedySolved) st.greedySolved++;
      if (q.minSolutionCount === 1) st.minSolutionUniqueCount++;
      if (q.forcedPresses === q.minPresses) st.forcedAllCount++;
      const s = solvePuzzle({ n: p.n, paths: p.paths, start: p.start });
      if (!s.solvable || s.minPresses !== q.minPresses) st.solverVerdictFailures++;
      if (q.arrows <= bfsK) {
        const dist = bfsLinear(q.arrows, toggleSets(geometry(p.n, p.paths), 'lane').map(maskOf));
        st.bfsVerified++;
        if (dist[maskOf(p.start)] !== q.minPresses) st.bfsMinMismatch++;
      }
    }
    const hash = crypto.createHash('sha256').update(JSON.stringify(puzzles)).digest('hex').slice(0, 16);
    out[source] = { seeds: [seeds[0], seeds[seeds.length - 1]], deterministicFirst50: deterministic, sha256_16: hash, ...st, samples: puzzles.slice(0, 3), proxyTable: puzzles.filter(Boolean).map(p => ({ seed: p.seed, levelId: p.levelId, n: p.n, ...p.proxies, hint: p.hint })) };
  }
  return out;
}

module.exports = { geometry, toggleSets, factorGF2, solveGF2, minPress, solvePuzzle, generate, bfsLinear };
if (require.main !== module) return;

const env = (k, d) => (process.env[k] == null ? d : Number(process.env[k]));
const cfg = { abstractK: env('GF2_ABSTRACT_K', 5), allK: env('GF2_ALL_K', 4), gen: env('GF2_GEN', 300), shippedBfsK: env('GF2_SHIPPED_BFS_K', 14), geo4x4: env('GF2_GEO_4X4', 1) };
const timed = (label, fn) => { const t0 = performance.now(); const v = fn(); const ms = Number((performance.now() - t0).toFixed(1)); console.error(label + ' ' + ms + ' ms'); return { ms, ...v }; };
const T0 = performance.now();
const result = { generatedAt: new Date().toISOString(), node: process.version, config: cfg, command: 'node research\\r002\\puzzles\\gf2_toggle.cjs' };
result.abstractUnitDiagonal = {};
for (let k = 1; k <= cfg.abstractK; k++) result.abstractUnitDiagonal['k' + k] = timed('abstract unit-diagonal k=' + k, () => abstractExhaustive(k, true));
result.abstractAllMatrices = {};
for (let k = 1; k <= cfg.allK; k++) result.abstractAllMatrices['k' + k] = timed('abstract all-matrices k=' + k, () => abstractExhaustive(k, false));
result.geometric = { g3_len2_3: timed('geometric 3x3 len2-3', () => geometricExhaustive(3, [2, 3])) };
if (cfg.geo4x4) result.geometric.g4_len2 = timed('geometric 4x4 dominoes', () => geometricExhaustive(4, [2]));
result.shipped = timed('shipped levels', () => shippedAnalysis(cfg.shippedBfsK));
result.generator = timed('generator', () => generatorRun(cfg.gen, 16));
result.solverExample = { input: { n: LEVELS[0].n, paths: LEVELS[0].paths, start: [0, 2] }, output: solvePuzzle({ n: LEVELS[0].n, paths: LEVELS[0].paths, start: [0, 2] }) };
const linSections = [...Object.values(result.abstractUnitDiagonal), ...Object.values(result.abstractAllMatrices), ...Object.values(result.geometric).flatMap(g => [g.lane, g.forward]), result.shipped.bfsExhaustive];
result.summary = {
  linearStatesChecked: linSections.reduce((a, s) => a + s.states, 0),
  linearBoardsChecked: linSections.reduce((a, s) => a + s.boards, 0),
  linearMismatches: linSections.reduce((a, s) => a + mismatchTotal(s), 0),
  geometryBlockerMismatches: Object.values(result.geometric).reduce((a, g) => a + g.blockerCrossCheckMismatch, 0) + result.shipped.blockerCrossCheckMismatch,
  shippedCertificateFailures: result.shipped.certificateFailures,
  generatorBfsMismatches: result.generator.shipped.bfsMinMismatch + result.generator.random.bfsMinMismatch,
  generatorSolverFailures: result.generator.shipped.solverVerdictFailures + result.generator.random.solverVerdictFailures,
  generatorDeterministic: result.generator.shipped.deterministicFirst50 && result.generator.random.deterministicFirst50
};
result.totalMs = Number((performance.now() - T0).toFixed(1));
fs.writeFileSync(path.join(__dirname, 'results_gf2_toggle.json'), JSON.stringify(result, null, 1));
const brief = JSON.parse(JSON.stringify(result));
for (const s of ['shipped', 'random']) { delete brief.generator[s].samples; delete brief.generator[s].proxyTable; }
console.log(JSON.stringify(brief, null, 1));
