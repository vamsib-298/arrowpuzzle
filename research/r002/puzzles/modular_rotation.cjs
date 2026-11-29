'use strict';
/**
 * P05-MOD — "Clockwork" modular-rotation arrow puzzle prototype (R002 research, isolated).
 *
 * Each arrow sits on one grid cell with orientation o_i in Z_m (m = 4: 0 right, 1 down, 2 left, 3 up,
 * +1 = 90 degrees clockwise on screen, the same convention as mechanics.js:70 `[dx, dy] = [-dy, dx]`).
 * Pressing arrow j adds +1 (mod m) to every arrow in a FIXED neighbourhood N(j) (j included).
 * Goal: orientation == target pattern t. With press counts x in Z_m^K this is A x = t - o (mod m),
 * A[i][j] = [i in N(j)]. Z_4 is a ring with zero divisor 2, so we solve with a Smith normal form computed
 * directly over the local ring Z_{p^k} and cross-check against an integer (BigInt) Smith normal form,
 * a BFS over the game graph and a brute-force enumeration of all press vectors.
 *
 * Production modules are only read (mechanics.js orientation probe). Nothing here is imported by the app.
 * Usage: node research\r002\puzzles\modular_rotation.cjs [--maxCells 9] [--lit] [--out <json>]
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const crypto = require('node:crypto');
const { splitmix32 } = require('../r002_02_proof_audit.cjs');
const M = require('../../../app/src/main/assets/mechanics.js');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const MAX_CELLS = Number(arg('--maxCells', 9));
const OUT = path.resolve(arg('--out', path.join(__dirname, 'results_modular_rotation.json')));
const LIT = argv.includes('--lit');
const RULES = ['plus', 'segment', 'cross'];

// ------------------------------------------------------------------------------------------------
// Geometry and press matrix
// ------------------------------------------------------------------------------------------------
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const mod = (a, m) => ((a % m) + m) % m;

function neighbourhoods(rows, cols, cells, rule) {
  const K = cells.length, at = new Map(cells.map(([r, c], i) => [r * cols + c, i]));
  const inGrid = (r, c) => r >= 0 && r < rows && c >= 0 && c < cols;
  return cells.map(([r, c], j) => {
    const s = new Set([j]);
    if (rule === 'plus') {
      for (const [dx, dy] of DIRS) if (inGrid(r + dy, c + dx) && at.has((r + dy) * cols + c + dx)) s.add(at.get((r + dy) * cols + c + dx));
    } else if (rule === 'segment') {
      for (const [dx, dy] of DIRS) {
        let y = r + dy, x = c + dx;
        while (inGrid(y, x) && at.has(y * cols + x)) { s.add(at.get(y * cols + x)); y += dy; x += dx; }
      }
    } else if (rule === 'cross') {
      for (let i = 0; i < K; i++) if (cells[i][0] === r || cells[i][1] === c) s.add(i);
    } else throw Error('unknown rule ' + rule);
    return [...s].sort((a, b) => a - b);
  });
}

function pressMatrix(N) {
  const K = N.length, A = Array.from({ length: K }, () => Array(K).fill(0));
  N.forEach((list, j) => list.forEach(i => { A[i][j] = 1; }));
  return A;
}

// Clear exit directions of each single-cell arrow: the ray leaves the grid without crossing another arrow cell.
function clearDirections(rows, cols, cells) {
  const occ = new Set(cells.map(([r, c]) => r * cols + c));
  return cells.map(([r, c]) => DIRS.map(([dx, dy], d) => {
    let y = r + dy, x = c + dx;
    while (y >= 0 && y < rows && x >= 0 && x < cols) { if (occ.has(y * cols + x)) return -1; y += dy; x += dx; }
    return d;
  }).filter(d => d >= 0));
}

function connected(N) {
  const K = N.length, adj = Array.from({ length: K }, () => new Set());
  N.forEach((list, j) => list.forEach(i => { adj[i].add(j); adj[j].add(i); }));
  const seen = new Set([0]), q = [0];
  while (q.length) for (const v of adj[q.pop()]) if (!seen.has(v)) { seen.add(v); q.push(v); }
  return seen.size === K;
}

// ------------------------------------------------------------------------------------------------
// Solver 1: Smith normal form directly over the local ring Z_{p^k} (handles zero divisors)
// P A Q = D (mod m), D = diag(p^{v_0}, ..., p^{v_{r-1}}, 0, ...), v non-decreasing. O(K^3) ring ops.
// ------------------------------------------------------------------------------------------------
function primePower(m) {
  for (let p = 2; p <= m; p++) if (m % p === 0) {
    let k = 0, t = m;
    while (t % p === 0) { t /= p; k++; }
    if (t !== 1) throw Error('m must be a prime power (use CRT for composite m)');
    return { p, k };
  }
  throw Error('m >= 2 required');
}
const eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));

function snfLocal(A, m) {
  const { p, k } = primePower(m);
  const K = A.length;
  const D = A.map(r => r.map(v => mod(v, m))), P = eye(K), Q = eye(K);
  const val = a => { if (a === 0) return k; let v = 0; while (a % p === 0) { a /= p; v++; } return v; };
  const inv = u => { for (let x = 1; x < m; x++) if ((u * x) % m === 1) return x; throw Error('not a unit'); };
  let r = 0;
  for (; r < K; r++) {
    let bi = -1, bj = -1, bv = k;
    search: for (let i = r; i < K; i++) for (let j = r; j < K; j++) {
      const v = val(D[i][j]);
      if (v < bv) { bv = v; bi = i; bj = j; if (v === 0) break search; }
    }
    if (bi < 0) break;
    [D[r], D[bi]] = [D[bi], D[r]]; [P[r], P[bi]] = [P[bi], P[r]];
    for (const row of D) [row[r], row[bj]] = [row[bj], row[r]];
    for (const row of Q) [row[r], row[bj]] = [row[bj], row[r]];
    const pv = p ** bv, ui = inv(D[r][r] / pv);
    for (let j = 0; j < K; j++) { D[r][j] = (D[r][j] * ui) % m; P[r][j] = (P[r][j] * ui) % m; }
    for (let i = r + 1; i < K; i++) {
      const c = D[i][r] / pv; // exact: every entry of the active block has valuation >= bv
      if (!c) continue;
      for (let j = 0; j < K; j++) { D[i][j] = mod(D[i][j] - c * D[r][j], m); P[i][j] = mod(P[i][j] - c * P[r][j], m); }
    }
    for (let j = r + 1; j < K; j++) {
      const c = D[r][j] / pv;
      if (!c) continue;
      for (let i = 0; i < K; i++) { D[i][j] = mod(D[i][j] - c * D[i][r], m); Q[i][j] = mod(Q[i][j] - c * Q[i][r], m); }
    }
  }
  const g = Array.from({ length: K }, (_, t) => (t < r ? D[t][t] : m)); // gcd(d_t, m); d_t = p^v_t
  return { D, P, Q, g, rank: r, m };
}

function makeLocalSolver(A, m) {
  const K = A.length, { P, Q, g, D } = snfLocal(A, m);
  // sanity: P A Q == D (mod m)
  const PA = P.map(row => A[0].map((_, j) => { let s = 0; for (let a = 0; a < K; a++) s += row[a] * A[a][j]; return s % m; }));
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
    let s = 0;
    for (let b = 0; b < K; b++) s += PA[i][b] * Q[b][j];
    if (mod(s, m) !== D[i][j]) throw Error('local SNF identity failed');
  }
  const kernelSize = g.reduce((a, b) => a * b, 1);
  const kernelGens = [];
  g.forEach((gt, t) => { if (gt > 1) kernelGens.push({ order: gt, vec: Q.map(row => (row[t] * (m / gt)) % m) }); });
  const c = new Int32Array(K), y = new Int32Array(K);
  function solve(b) { // b: array-like of length K; returns particular x0 or null
    for (let t = 0; t < K; t++) { let s = 0; const Pt = P[t]; for (let a = 0; a < K; a++) s += Pt[a] * b[a]; c[t] = s % m; }
    for (let t = 0; t < K; t++) { if (c[t] % g[t]) return null; y[t] = c[t] / g[t]; }
    const x = new Int32Array(K);
    for (let i = 0; i < K; i++) { let s = 0; const Qi = Q[i]; for (let t = 0; t < K; t++) s += Qi[t] * y[t]; x[i] = s % m; }
    return x;
  }
  function kernelElements(limit = Infinity) {
    if (kernelSize > limit) return null;
    let out = [new Int32Array(K)];
    for (const { order, vec } of kernelGens) {
      const next = [];
      for (const base of out) for (let s = 0; s < order; s++) { const v = new Int32Array(K); for (let i = 0; i < K; i++) v[i] = (base[i] + s * vec[i]) % m; next.push(v); }
      out = next;
    }
    return out;
  }
  // invariants: one linear form per non-trivial invariant factor, with values in a cyclic group of order g_t
  const invariantForms = [];
  g.forEach((gt, t) => { if (gt > 1) invariantForms.push({ order: gt, form: P[t].map(v => (v * (m / gt)) % m) }); });
  return { K, m, g, kernelSize, kernelGens, kernelElements, solve, invariantForms };
}

// ------------------------------------------------------------------------------------------------
// Solver 2: integer Smith normal form (BigInt, U A V = D over Z, d_t | d_{t+1}), then reduce mod m
// ------------------------------------------------------------------------------------------------
function snfInteger(Ain) {
  const n = Ain.length, abs = x => (x < 0n ? -x : x);
  const D = Ain.map(r => r.map(BigInt));
  const I = () => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n)));
  const U = I(), V = I();
  const rowAdd = (i, t, q) => { for (let j = 0; j < n; j++) { D[i][j] -= q * D[t][j]; U[i][j] -= q * U[t][j]; } };
  const colAdd = (j, t, q) => { for (let i = 0; i < n; i++) { D[i][j] -= q * D[i][t]; V[i][j] -= q * V[i][t]; } };
  for (let t = 0; t < n; t++) {
    for (;;) {
      let bi = -1, bj = -1, bv = 0n;
      for (let i = t; i < n; i++) for (let j = t; j < n; j++) if (D[i][j] !== 0n && (bi < 0 || abs(D[i][j]) < bv)) { bi = i; bj = j; bv = abs(D[i][j]); }
      if (bi < 0) break;
      [D[t], D[bi]] = [D[bi], D[t]]; [U[t], U[bi]] = [U[bi], U[t]];
      for (const row of D) [row[t], row[bj]] = [row[bj], row[t]];
      for (const row of V) [row[t], row[bj]] = [row[bj], row[t]];
      let clean = true;
      for (let i = t + 1; i < n; i++) { const q = D[i][t] / D[t][t]; if (q) rowAdd(i, t, q); if (D[i][t] !== 0n) clean = false; }
      for (let j = t + 1; j < n; j++) { const q = D[t][j] / D[t][t]; if (q) colAdd(j, t, q); if (D[t][j] !== 0n) clean = false; }
      if (!clean) continue;
      let bad = -1;
      outer: for (let i = t + 1; i < n; i++) for (let j = t + 1; j < n; j++) if (D[i][j] % D[t][t] !== 0n) { bad = i; break outer; }
      if (bad >= 0) { for (let j = 0; j < n; j++) { D[t][j] += D[bad][j]; U[t][j] += U[bad][j]; } continue; }
      break;
    }
    if (D[t][t] < 0n) for (let j = 0; j < n; j++) { D[t][j] = -D[t][j]; U[t][j] = -U[t][j]; }
  }
  // exact verification U A V == D, D diagonal with divisibility chain
  const A = Ain.map(r => r.map(BigInt));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0n;
    for (let a = 0; a < n; a++) if (U[i][a]) for (let b = 0; b < n; b++) s += U[i][a] * A[a][b] * V[b][j];
    if (s !== D[i][j]) throw Error('integer SNF identity failed');
    if (i !== j && D[i][j] !== 0n) throw Error('integer SNF not diagonal');
  }
  const d = D.map((r, i) => r[i]);
  for (let t = 0; t + 1 < n; t++) if (d[t] !== 0n && d[t + 1] % d[t] !== 0n) throw Error('divisibility chain failed');
  for (let t = 0; t + 1 < n; t++) if (d[t] === 0n && d[t + 1] !== 0n) throw Error('zero before nonzero');
  return { d, U, V };
}

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

function makeIntegerSolver(A, m) {
  const K = A.length, { d, U, V } = snfInteger(A);
  const mb = BigInt(m);
  const Um = U.map(r => r.map(v => Number(((v % mb) + mb) % mb)));
  const Vm = V.map(r => r.map(v => Number(((v % mb) + mb) % mb)));
  const dm = d.map(v => Number(((v % mb) + mb) % mb));
  const g = dm.map(v => gcd(v, m));
  const invMod = (a, q) => { if (q === 1) return 0; for (let x = 1; x < q; x++) if ((a * x) % q === 1) return x; throw Error('no inverse'); };
  const h = dm.map((v, t) => invMod((v / g[t]) % (m / g[t]), m / g[t]));
  const kernelSize = g.reduce((a, b) => a * b, 1);
  function solve(b) {
    const y = new Int32Array(K);
    for (let t = 0; t < K; t++) {
      let s = 0; for (let a = 0; a < K; a++) s += Um[t][a] * b[a];
      const c = s % m;
      if (c % g[t]) return null;
      y[t] = ((c / g[t]) * h[t]) % (m / g[t]);
    }
    const x = new Int32Array(K);
    for (let i = 0; i < K; i++) { let s = 0; for (let t = 0; t < K; t++) s += Vm[i][t] * y[t]; x[i] = s % m; }
    return x;
  }
  return { d: d.map(String), g, kernelSize, solve };
}

// ------------------------------------------------------------------------------------------------
// Oracles: BFS over the game graph (one press per edge) and brute force over all press vectors
// ------------------------------------------------------------------------------------------------
function powers(m, K) { const pw = [1]; for (let i = 1; i <= K; i++) pw.push(pw[i - 1] * m); return pw; }

function addCol(code, list, m, pw, k = 1) {
  for (const i of list) { const dgt = Math.floor(code / pw[i]) % m; code += (((dgt + k) % m) - dgt) * pw[i]; }
  return code;
}

// moves: 'press' (+1 only, the game) or 'pm' (+1 and -1, i.e. a counter-rotate gesture; Lee metric)
function bfs(N, m, moves = 'press', stopAt = -1) {
  const K = N.length, pw = powers(m, K), S = pw[K];
  const dist = new Int8Array(S).fill(-1), q = new Int32Array(S);
  dist[0] = 0; let head = 0, tail = 0; q[tail++] = 0;
  while (head < tail) {
    if (stopAt >= 0 && dist[stopAt] >= 0) break;
    const s = q[head++], ds = dist[s];
    for (let j = 0; j < K; j++) {
      let t = addCol(s, N[j], m, pw);
      if (dist[t] < 0) { dist[t] = ds + 1; q[tail++] = t; }
      if (moves === 'pm') {
        t = addCol(s, N[j], m, pw, m - 1);
        if (dist[t] < 0) { dist[t] = ds + 1; q[tail++] = t; }
      }
    }
  }
  return { dist, reached: tail };
}

function bruteForce(N, m) {
  const K = N.length, pw = powers(m, K), S = pw[K];
  const count = new Int32Array(S), minW = new Int16Array(S).fill(32767);
  const x = new Int8Array(K);
  let b = 0, w = 0;
  for (;;) {
    count[b]++; if (w < minW[b]) minW[b] = w;
    let j = 0;
    while (j < K) {
      b = addCol(b, N[j], m, pw);
      if (++x[j] < m) { w++; break; }
      x[j] = 0; w -= m - 1; j++;
    }
    if (j === K) break;
  }
  return { count, minW };
}

const decode = (code, m, K, out) => { for (let i = 0; i < K; i++) { out[i] = code % m; code = Math.floor(code / m); } return out; };
const matVec = (A, x, m) => A.map(row => row.reduce((s, v, j) => s + v * x[j], 0) % m);

// ------------------------------------------------------------------------------------------------
// Part 1: exhaustive verification on every layout of every r x c grid with r*c <= MAX_CELLS
// ------------------------------------------------------------------------------------------------
function exhaustive() {
  const t0 = performance.now();
  const shapes = [];
  for (let r = 1; r <= MAX_CELLS; r++) for (let c = r; r * c <= MAX_CELLS; c++) shapes.push([r, c]);
  const summary = {};
  const kerByLayout = {}; // rule -> m -> array of kernel sizes in layout order
  for (const rule of RULES) for (const m of [2, 3, 4]) {
    const key = rule + '/Z' + m;
    const S = summary[key] = {
      rule, m, layouts: 0, targetsChecked: 0, reachableTargets: 0, maxArrows: 0,
      invertibleLayouts: 0, kernelSizeHistogram: {}, layoutsWithInvariantFactor2: 0, maxMinPresses: 0,
      mismatches: { reachableCount: 0, bfsVsBrute: 0, bruteCountVsKernel: 0, localSolvable: 0, localMinPress: 0, localWitness: 0, integerSolvable: 0, integerWitness: 0, invariantFactorsLocalVsInteger: 0, invariantPredicate: 0 },
      naiveMod2: m === 4 ? { falsePositives: 0, falseNegatives: 0, layoutsAffected: 0 } : undefined,
      exitGoal: m === 4 ? { layoutsWithEmptyExitSet: 0, layoutsChecked: 0, feasibleFromZero: 0, mismatches: 0, maxLinearSubproblems: 0 } : undefined,
      examples: []
    };
    kerByLayout[key] = [];
    for (const [rows, cols] of shapes) for (let mask = 1; mask < 1 << (rows * cols); mask++) {
      const cells = [];
      for (let c = 0; c < rows * cols; c++) if (mask & (1 << c)) cells.push([Math.floor(c / cols), c % cols]);
      const K = cells.length, N = neighbourhoods(rows, cols, cells, rule), A = pressMatrix(N);
      const loc = makeLocalSolver(A, m), int = makeIntegerSolver(A, m);
      const { dist, reached } = bfs(N, m), { count, minW } = bruteForce(N, m);
      S.layouts++; S.maxArrows = Math.max(S.maxArrows, K);
      kerByLayout[key].push(loc.kernelSize);
      S.kernelSizeHistogram[loc.kernelSize] = (S.kernelSizeHistogram[loc.kernelSize] || 0) + 1;
      if (loc.kernelSize === 1) S.invertibleLayouts++;
      if (m === 4 && loc.g.some(v => v === 2)) S.layoutsWithInvariantFactor2++;
      const gl = loc.g.slice().sort((a, b) => a - b).join(), gi = int.g.slice().sort((a, b) => a - b).join();
      if (gl !== gi) S.mismatches.invariantFactorsLocalVsInteger++;
      const total = Math.pow(m, K);
      if (reached !== total / loc.kernelSize || reached !== total / int.kernelSize) S.mismatches.reachableCount++;
      const kers = loc.kernelElements();
      const mod2 = m === 4 ? makeLocalSolver(A, 2) : null;
      const b = new Int32Array(K), b2 = new Int32Array(K);
      let fp = 0;
      for (let code = 0; code < total; code++) {
        S.targetsChecked++;
        decode(code, m, K, b);
        const reach = dist[code] >= 0;
        if (reach) { S.reachableTargets++; if (dist[code] > S.maxMinPresses) S.maxMinPresses = dist[code]; }
        if (reach !== (count[code] > 0) || (reach && dist[code] !== minW[code])) S.mismatches.bfsVsBrute++;
        if (reach && count[code] !== loc.kernelSize) S.mismatches.bruteCountVsKernel++;
        const x0 = loc.solve(b), xi = int.solve(b);
        if ((x0 !== null) !== reach) S.mismatches.localSolvable++;
        if ((xi !== null) !== reach) S.mismatches.integerSolvable++;
        const invOk = loc.invariantForms.every(({ order, form }) => form.reduce((s, v, i) => s + v * b[i], 0) % m === 0);
        if (invOk !== reach) S.mismatches.invariantPredicate++;
        if (x0) {
          if (matVec(A, x0, m).some((v, i) => v !== b[i])) S.mismatches.localWitness++;
          let best = Infinity;
          for (const kv of kers) { let w = 0; for (let i = 0; i < K; i++) w += (x0[i] + kv[i]) % m; if (w < best) best = w; }
          if (best !== dist[code]) S.mismatches.localMinPress++;
        }
        if (xi && matVec(A, xi, m).some((v, i) => v !== b[i])) S.mismatches.integerWitness++;
        if (mod2) {
          for (let i = 0; i < K; i++) b2[i] = b[i] & 1;
          const p2 = mod2.solve(b2) !== null;
          if (p2 && !reach) fp++;
          if (!p2 && reach) S.naiveMod2.falseNegatives++;
        }
      }
      if (mod2) { S.naiveMod2.falsePositives += fp; if (fp) S.naiveMod2.layoutsAffected++; }
      if (m === 4) {
        // goal variant "every arrow points at a clear exit", started from o = 0 (all arrows point right)
        const C = clearDirections(rows, cols, cells);
        if (C.some(s => s.length === 0)) S.exitGoal.layoutsWithEmptyExitSet++;
        else {
          S.exitGoal.layoutsChecked++;
          let bfsBest = Infinity;
          for (let code = 0; code < total; code++) if (dist[code] >= 0 && decode(code, m, K, b).every((v, i) => C[i].includes(v))) bfsBest = Math.min(bfsBest, dist[code]);
          let combos = 1, snfBest = Infinity;
          for (const s of C) combos *= s.length;
          S.exitGoal.maxLinearSubproblems = Math.max(S.exitGoal.maxLinearSubproblems, combos);
          const idx = Array(K).fill(0);
          for (let n = 0; n < combos; n++) {
            const t = idx.map((v, i) => C[i][v]);
            const x0 = loc.solve(t);
            if (x0) for (const kv of kers) { let w = 0; for (let i = 0; i < K; i++) w += (x0[i] + kv[i]) % m; snfBest = Math.min(snfBest, w); }
            for (let i = 0; i < K; i++) { if (++idx[i] < C[i].length) break; idx[i] = 0; }
          }
          if (bfsBest !== snfBest) S.exitGoal.mismatches++;
          if (bfsBest < Infinity) S.exitGoal.feasibleFromZero++;
        }
      }
      if (S.examples.length < 3 && loc.kernelSize > 1 && K >= 3) S.examples.push({ rows, cols, cells, kernelSize: loc.kernelSize, invariantFactorsModM: loc.g, integerSNFdiag: int.d });
    }
  }
  // Z_4 invertible <=> Z_2 invertible (Z_4 is local with maximal ideal (2))
  const iff = {};
  for (const rule of RULES) {
    const k2 = kerByLayout[rule + '/Z2'], k4 = kerByLayout[rule + '/Z4'];
    iff[rule] = { layouts: k2.length, disagreements: k2.filter((v, i) => (v === 1) !== (k4[i] === 1)).length };
  }
  return { bound: `all ${shapes.map(s => s.join('x')).join(', ')} grids, every non-empty arrow-cell subset, every target b in Z_m^K`, shapes, summary, z4InvertibleIffZ2Invertible: iff, ms: Math.round(performance.now() - t0) };
}

// ------------------------------------------------------------------------------------------------
// Part 2: full rectangular boards (every cell holds an arrow) — kernel sizes mod 2, 3, 4
// ------------------------------------------------------------------------------------------------
function fullBoards(maxN = 10) {
  const out = [];
  for (const rule of ['plus', 'segment']) for (let n = 1; n <= maxN; n++) {
    const cells = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells.push([r, c]);
    const A = pressMatrix(neighbourhoods(n, n, cells, rule));
    const row = { rule, n, arrows: n * n };
    for (const m of [2, 3, 4]) { const s = makeLocalSolver(A, m); row['kernelZ' + m] = s.kernelSize; row['invFactorsZ' + m] = s.g.filter(v => v > 1); }
    out.push(row);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Part 3: production mechanics.js orientation probe (turns semantics == Z_4 orientation model)
// ------------------------------------------------------------------------------------------------
function mechanicsProbe() {
  const n = 5, centre = 12, cell = (x, y) => y * n + x;
  const bases = { 0: [11, 12], 1: [7, 12], 2: [13, 12], 3: [17, 12] }; // tail -> head(centre) for right, down, left, up
  const probes = { 0: [9, 14], 1: [21, 22], 2: [5, 10], 3: [1, 2] };
  let checks = 0, failures = 0, cycleFailures = 0;
  const fail = [];
  for (const base of [0, 1, 2, 3]) for (const pd of [0, 1, 2, 3]) {
    const paths = [bases[base], probes[pd]];
    const puzzle = M.compile({ rules: 2, n, paths, rotating: [0] });
    let s = puzzle.initial;
    for (let turns = 0; turns < 4; turns++) {
      const o = (base + turns) % 4, [dx, dy] = DIRS[o];
      const owner = new Map(); paths.forEach((p, id) => p.forEach(c => owner.set(c, id)));
      let x = 2 + dx, y = 2 + dy, expect = -1;
      while (x >= 0 && x < n && y >= 0 && y < n) { if (owner.has(cell(x, y))) { expect = owner.get(cell(x, y)); break; } x += dx; y += dy; }
      const got = puzzle.blockerFor(s, 0);
      checks++;
      if (got !== expect) { failures++; if (fail.length < 5) fail.push({ base, pd, turns, expect, got }); }
      s = puzzle.step(s, { type: 'rotate', id: 0 });
    }
    if (s.turns[0] !== 0) cycleFailures++;
  }
  return { checks, failures, cycleFailures, fail, centre };
}

// ------------------------------------------------------------------------------------------------
// Part 4: deterministic generator (solvable by construction) + difficulty proxies
// ------------------------------------------------------------------------------------------------
function greedy(A, m, o, t) {
  const K = o.length; let s = o.slice(), steps = 0;
  const correct = v => v.reduce((a, x, i) => a + (x === t[i] ? 1 : 0), 0);
  let cur = correct(s);
  while (cur < K && steps < 4 * K) {
    let best = -1, bestJ = -1;
    for (let j = 0; j < K; j++) { const v = s.map((x, i) => (x + A[i][j]) % m); const c = correct(v); if (c > best) { best = c; bestJ = j; } }
    if (best <= cur) break;
    s = s.map((x, i) => (x + A[i][bestJ]) % m); cur = best; steps++;
  }
  return { solved: cur === K, steps };
}

function generateLevel(seed, cfg) {
  const { rows, cols, m, rule, density, minArrows, maxArrows, support: [lo, hi], minPar = 1, targetMode = 'exit', kernelLimit = 65536 } = cfg;
  const rnd = splitmix32(seed), pick = k => Math.floor(rnd() * k);
  for (let attempt = 0; attempt < 2000; attempt++) {
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (rnd() < density) cells.push([r, c]);
    const K = cells.length;
    if (K < minArrows || K > maxArrows) continue;
    const N = neighbourhoods(rows, cols, cells, rule);
    if (!connected(N)) continue;
    const A = pressMatrix(N), C = clearDirections(rows, cols, cells);
    const target = cells.map((_, i) => (targetMode === 'exit' && m === 4 && C[i].length ? C[i][pick(C[i].length)] : pick(m)));
    const s = Math.min(K, lo + pick(hi - lo + 1)), order = cells.map((_, i) => i);
    for (let i = K - 1; i > 0; i--) { const j = pick(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    const witness = Array(K).fill(0);
    for (const i of order.slice(0, s)) witness[i] = 1 + pick(m - 1);
    const Ax = matVec(A, witness, m);
    const start = target.map((v, i) => mod(v - Ax[i], m));
    if (start.every((v, i) => v === target[i])) continue;
    // replay the witness press-by-press (game semantics) — must reach the target
    let st = start.slice();
    witness.forEach((cnt, j) => { for (let r = 0; r < cnt; r++) st = st.map((v, i) => (v + A[i][j]) % m); });
    if (st.some((v, i) => v !== target[i])) throw Error('witness replay failed');
    const solver = makeLocalSolver(A, m);
    const rhs = target.map((v, i) => mod(v - start[i], m));
    const x0 = solver.solve(rhs);
    if (!x0) throw Error('solver says unsolvable although solvable by construction');
    const kers = solver.kernelElements(kernelLimit);
    let par = null, lee = null, best = null;
    if (kers) {
      par = Infinity; lee = Infinity;
      for (const kv of kers) {
        const x = x0.map((v, i) => (v + kv[i]) % m);
        const w = x.reduce((a, v) => a + v, 0), l = x.reduce((a, v) => a + Math.min(v, m - v), 0);
        if (w < par) { par = w; best = Array.from(x); }
        if (l < lee) lee = l;
      }
    }
    if (par !== null && par < minPar) continue;
    const g = greedy(A, m, start, target);
    return {
      seed, attempt, rows, cols, m, rule, arrows: K, cells, start, target, witness,
      par, leePar: lee, minSolution: best, solutionCount: solver.kernelSize, witnessPresses: witness.reduce((a, v) => a + v, 0),
      proxies: {
        support: best ? best.filter(v => v > 0).length : null,
        maxPressesOnOneArrow: best ? Math.max(...best) : null,
        meanNeighbourhood: Number((N.reduce((a, l) => a + l.length, 0) / K).toFixed(2)),
        initiallyCorrect: start.filter((v, i) => v === target[i]).length,
        greedySolved: g.solved, greedySteps: g.steps
      }
    };
  }
  throw Error('generator exhausted attempts for seed ' + seed);
}

function generatorStudy() {
  const configs = [
    { id: 'G1', rows: 5, cols: 5, m: 4, rule: 'plus', density: 0.6, minArrows: 10, maxArrows: 20, support: [3, 6] },
    { id: 'G2', rows: 5, cols: 5, m: 4, rule: 'segment', density: 0.6, minArrows: 10, maxArrows: 20, support: [3, 6] },
    { id: 'G3', rows: 6, cols: 6, m: 4, rule: 'cross', density: 0.5, minArrows: 12, maxArrows: 24, support: [4, 8] },
    { id: 'G4', rows: 5, cols: 5, m: 3, rule: 'plus', density: 0.6, minArrows: 10, maxArrows: 20, support: [3, 6], targetMode: 'notch' },
    { id: 'GS', rows: 3, cols: 4, m: 4, rule: 'segment', density: 0.6, minArrows: 5, maxArrows: 8, support: [2, 5], bfsVerify: true }
  ];
  const out = [];
  for (const cfg of configs) {
    const t0 = performance.now(), levels = [];
    let bfsChecked = 0, bfsParMismatch = 0, bfsLeeMismatch = 0, deterministic = true;
    for (let i = 0; i < 100; i++) {
      const seed = (0x5eed0000 + i * 7919 + cfg.id.charCodeAt(1)) >>> 0;
      const L = generateLevel(seed, cfg);
      if (i < 5 && JSON.stringify(generateLevel(seed, cfg)) !== JSON.stringify(L)) deterministic = false;
      if (cfg.bfsVerify) {
        const N = neighbourhoods(cfg.rows, cfg.cols, L.cells, cfg.rule), pw = powers(cfg.m, L.arrows);
        const rhs = L.target.map((v, k) => mod(v - L.start[k], cfg.m));
        const code = rhs.reduce((a, v, k) => a + v * pw[k], 0);
        const d1 = bfs(N, cfg.m, 'press', code).dist[code], d2 = bfs(N, cfg.m, 'pm', code).dist[code];
        bfsChecked++;
        if (d1 !== L.par) bfsParMismatch++;
        if (d2 !== L.leePar) bfsLeeMismatch++;
      }
      levels.push(L);
    }
    const pars = levels.map(l => l.par).filter(v => v !== null);
    const q = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
    const mean = arr => Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));
    const greedyOk = levels.filter(l => l.proxies.greedySolved);
    const greedyFail = levels.filter(l => !l.proxies.greedySolved);
    out.push({
      config: cfg, levels: levels.length, deterministicReplayOfFirst5: deterministic,
      levelsSha256: crypto.createHash('sha256').update(JSON.stringify(levels)).digest('hex'),
      solvableByConstruction: levels.length, parExact: pars.length,
      arrows: { min: Math.min(...levels.map(l => l.arrows)), median: q(levels.map(l => l.arrows), 0.5), max: Math.max(...levels.map(l => l.arrows)) },
      par: { min: Math.min(...pars), median: q(pars, 0.5), p90: q(pars, 0.9), max: Math.max(...pars), mean: mean(pars) },
      parBelowWitness: levels.filter(l => l.par !== null && l.par < l.witnessPresses).length,
      leePar: { mean: mean(levels.map(l => l.leePar).filter(v => v !== null)) },
      solutionCountHistogram: levels.reduce((h, l) => { h[l.solutionCount] = (h[l.solutionCount] || 0) + 1; return h; }, {}),
      needsTriplePress: levels.filter(l => l.proxies.maxPressesOnOneArrow === cfg.m - 1).length,
      greedySolved: greedyOk.length,
      meanParGreedySolved: greedyOk.length ? mean(greedyOk.map(l => l.par)) : null,
      meanParGreedyFailed: greedyFail.length ? mean(greedyFail.map(l => l.par)) : null,
      bfsVerify: cfg.bfsVerify ? { checked: bfsChecked, parMismatch: bfsParMismatch, leeParMismatch: bfsLeeMismatch } : undefined,
      sample: levels.slice(0, 2),
      ms: Math.round(performance.now() - t0)
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Part 5 (optional, network): Crossref re-verification of the cited works
// ------------------------------------------------------------------------------------------------
const CITED = [
  { doi: '10.1098/rstl.1861.0016', use: 'Smith normal form (original)', status: 'bibliographic only' },
  { doi: '10.1137/0208040', use: 'polynomial-time Smith/Hermite normal form over Z', status: 'bibliographic only' },
  { doi: '10.1080/03081088608817705', use: 'Howell form: spans/echelon forms over Z_m (zero divisors)', status: 'bibliographic only' },
  { doi: '10.13001/ela.2021.5601', use: 'Lights Out over Z_k (generalisation from Z_2)', status: 'abstract read via Crossref' },
  { doi: '10.1080/0025570x.1998.11996658', use: 'Lights Out as linear algebra over Z_2', status: 'bibliographic only' },
  { doi: '10.1080/00029890.1990.11995540', use: 'sigma/sigma+ game (neighbourhood toggling) and cellular automata', status: 'bibliographic only' },
  { doi: '10.1109/tit.1978.1055873', use: 'NP-hardness of minimum-weight / coset problems for linear codes (analogy for min presses)', status: 'bibliographic only' }
];
async function literature() {
  const out = [];
  for (const c of CITED) {
    try {
      const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(c.doi), { headers: { 'User-Agent': 'ArrowAtlasResearchAudit/0.2 (bibliographic verification)' } });
      if (r.status !== 200) { out.push({ ...c, http: r.status }); continue; }
      const w = (await r.json()).message;
      out.push({ ...c, http: 200, title: (w.title || [])[0], authors: (w.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ')), year: ((w.issued || {})['date-parts'] || [[null]])[0][0], container: (w['container-title'] || [])[0], volume: w.volume, page: w.page });
    } catch (e) { out.push({ ...c, error: String(e.message || e) }); }
  }
  return out;
}

async function main() {
  const t0 = performance.now();
  const result = { script: 'research/r002/puzzles/modular_rotation.cjs', command: 'node research\\r002\\puzzles\\modular_rotation.cjs ' + argv.join(' '), node: process.version, maxCells: MAX_CELLS };
  result.mechanicsProbe = mechanicsProbe();
  console.log('mechanics probe', JSON.stringify(result.mechanicsProbe));
  result.exhaustive = exhaustive();
  for (const [k, s] of Object.entries(result.exhaustive.summary)) console.log(k, 'layouts', s.layouts, 'targets', s.targetsChecked, 'reachable', s.reachableTargets, 'invertible', s.invertibleLayouts, 'mismatches', JSON.stringify(s.mismatches), s.naiveMod2 ? 'naiveMod2 ' + JSON.stringify(s.naiveMod2) : '', s.exitGoal ? 'exit ' + JSON.stringify(s.exitGoal) : '');
  console.log('Z4 invertible iff Z2 invertible', JSON.stringify(result.exhaustive.z4InvertibleIffZ2Invertible), 'exhaustive ms', result.exhaustive.ms);
  result.fullBoards = fullBoards(10);
  for (const r of result.fullBoards) console.log('full', r.rule, r.n + 'x' + r.n, 'ker Z2', r.kernelZ2, 'Z3', r.kernelZ3, 'Z4', r.kernelZ4);
  result.generator = generatorStudy();
  for (const g of result.generator) console.log('gen', g.config.id, 'levels', g.levels, 'det', g.deterministicReplayOfFirst5, 'arrows', JSON.stringify(g.arrows), 'par', JSON.stringify(g.par), 'greedySolved', g.greedySolved, 'triple', g.needsTriplePress, 'sol', JSON.stringify(g.solutionCountHistogram), 'sha', g.levelsSha256.slice(0, 16), g.bfsVerify ? 'bfs ' + JSON.stringify(g.bfsVerify) : '', 'ms', g.ms);
  if (LIT) { result.literature = await literature(); for (const l of result.literature) console.log('lit', l.doi, l.http, l.year, l.title); }
  result.totalMs = Math.round(performance.now() - t0);
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log('wrote', path.relative(process.cwd(), OUT), 'totalMs', result.totalMs);
}

main().catch(e => { console.error(e); process.exit(1); });
