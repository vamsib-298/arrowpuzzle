'use strict';
/**
 * R002 P05-COLOR — "Ray Paint": an arrow-based graph-colouring puzzle family built on the real rules-1
 * blocker relation (engine.js compile -> board.blockers). Isolated research prototype; production is read-only.
 *
 * Conflict graph G_B: vertices = arrows, undirected edge {i,j} iff j is in blockers[i] (some cell of j lies on
 * i's ray) or i is in blockers[j]. A k-paint is a proper k-colouring of G_B ("no ray hits a same-coloured arrow").
 * Wave variant: ordered antichain partition of the blocker poset (Mirsky layering) — polynomial, checked here.
 *
 * Parts: (1) exhaustive small-instance checks of the exact DSATUR branch-and-bound and the frontier-DP counter
 * against brute-force set-partition enumeration; (2) chromatic numbers of the 1,000 shipped levels with a time cap,
 * clique lower bounds, height (wave) upper bounds, comparability-graph oracle; (3) deterministic puzzle generator
 * with difficulty proxies.
 *
 * Reproduce: node research\r002\puzzles\coloring.cjs
 * Env: COLOR_TIME_MS (exact-solver cap per graph, default 2000), COLOR_GEN (generator seeds, default 400).
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../../app/src/main/assets/engine.js');
const { splitmix32, LEVELS } = require('../r002_02_proof_audit.cjs');

const TIME_MS = Number(process.env.COLOR_TIME_MS || 2000);
const GEN_SEEDS = Number(process.env.COLOR_GEN || 400);
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// ------------------------------------------------------------------------------------------------
// Graph utilities
// ------------------------------------------------------------------------------------------------
function makeGraph(n) { return { n, m: 0, adj: new Uint8Array(n * n), nbrs: Array.from({ length: n }, () => []) }; }
function addEdge(g, a, b) {
  if (a === b || g.adj[a * g.n + b]) return;
  g.adj[a * g.n + b] = g.adj[b * g.n + a] = 1; g.nbrs[a].push(b); g.nbrs[b].push(a); g.m++;
}
function conflictGraph(board) {
  const A = board.arrows.length, g = makeGraph(A);
  let directed = 0, mutual = 0;
  board.blockers.forEach((bs, i) => bs.forEach(j => { directed++; if (board.blockers[j].includes(i)) mutual++; addEdge(g, i, j); }));
  g.directed = directed; g.mutualPairs = mutual / 2;
  return g;
}
// Comparability graph of the transitive closure of the blocker relation (perfect: chi = omega = longest chain).
function comparabilityGraph(board) {
  const A = board.arrows.length, g = makeGraph(A);
  for (let s = 0; s < A; s++) {
    const seen = new Uint8Array(A), st = [...board.blockers[s]];
    while (st.length) { const v = st.pop(); if (seen[v]) continue; seen[v] = 1; addEdge(g, s, v); for (const w of board.blockers[v]) if (!seen[w]) st.push(w); }
  }
  return g;
}
function isProper(g, col) {
  if (col.length !== g.n) return false;
  for (let v = 0; v < g.n; v++) { if (!(col[v] >= 0)) return false; for (const w of g.nbrs[v]) if (col[w] === col[v]) return false; }
  return true;
}
function componentsOf(g) {
  const seen = new Uint8Array(g.n), out = [];
  for (let r = 0; r < g.n; r++) {
    if (seen[r]) continue;
    const q = [r]; seen[r] = 1;
    for (let i = 0; i < q.length; i++) for (const w of g.nbrs[q[i]]) if (!seen[w]) { seen[w] = 1; q.push(w); }
    out.push(q);
  }
  return out;
}
function induced(g, verts) {
  const idx = new Map(verts.map((v, i) => [v, i])), h = makeGraph(verts.length);
  verts.forEach((v, i) => { for (const w of g.nbrs[v]) { const j = idx.get(w); if (j !== undefined && j > i) addEdge(h, i, j); } });
  return h;
}
const fact = k => { let r = 1n; for (let i = 2n; i <= BigInt(k); i++) r *= i; return r; };

// ------------------------------------------------------------------------------------------------
// Exact maximum clique (simple branch and bound, |cur| + |candidates| <= |best| prune)
// ------------------------------------------------------------------------------------------------
function maxClique(g) {
  const n = g.n; let best = []; const cur = [];
  function expand(P) {
    if (!P.length) { if (cur.length > best.length) best = cur.slice(); return; }
    for (let i = 0; i < P.length; i++) {
      if (cur.length + P.length - i <= best.length) return;
      const v = P[i]; cur.push(v);
      const NP = []; for (let j = i + 1; j < P.length; j++) if (g.adj[v * n + P[j]]) NP.push(P[j]);
      expand(NP); cur.pop();
    }
  }
  expand([...Array(n).keys()].sort((a, b) => g.nbrs[b].length - g.nbrs[a].length || a - b));
  return best;
}

// ------------------------------------------------------------------------------------------------
// DSATUR (Brelaz 1979): greedy, and exact branch-and-bound
// Vertex choice: max saturation degree, ties -> max degree in the uncoloured subgraph, then lowest index.
// ------------------------------------------------------------------------------------------------
function dsaturGreedy(g) {
  const n = g.n, col = new Array(n).fill(-1), sat = Array.from({ length: n }, () => new Set()), udeg = g.nbrs.map(a => a.length);
  for (let s = 0; s < n; s++) {
    let v = -1;
    for (let u = 0; u < n; u++) if (col[u] < 0 && (v < 0 || sat[u].size > sat[v].size || (sat[u].size === sat[v].size && udeg[u] > udeg[v]))) v = u;
    let c = 0; while (sat[v].has(c)) c++;
    col[v] = c; for (const w of g.nbrs[v]) { sat[w].add(c); udeg[w]--; }
  }
  return { col, k: n ? Math.max(...col) + 1 : 0 };
}
/**
 * Exact chromatic number. Contract: deterministic, pure, time-capped.
 * Returns { chi, lb, ub0, exact, colouring, nodes, fails, ms }. exact=false => chi is only an upper bound.
 * opts.noClique: plain DSATUR B&B (lower bound 2 if any edge) — used as the "solver effort" difficulty proxy.
 */
function dsaturExact(g, opts = {}) {
  const n = g.n, t0 = performance.now(), timeMs = opts.timeMs ?? TIME_MS;
  const clique = opts.noClique ? [] : maxClique(g);
  const lb = Math.max(clique.length, g.m > 0 ? 2 : n > 0 ? 1 : 0);
  const greedy = dsaturGreedy(g);
  let best = greedy.k, bestCol = greedy.col.slice();
  const st = { nodes: 0, fails: 0, timedOut: false };
  if (best > lb) {
    const K = n + 1, col = new Int32Array(n).fill(-1), cnt = new Int32Array(n * K), sat = new Int32Array(n);
    const udeg = Int32Array.from(g.nbrs, a => a.length);
    const setC = (v, c) => { col[v] = c; for (const w of g.nbrs[v]) { if (cnt[w * K + c]++ === 0) sat[w]++; udeg[w]--; } };
    const unsetC = v => { const c = col[v]; col[v] = -1; for (const w of g.nbrs[v]) { if (--cnt[w * K + c] === 0) sat[w]--; udeg[w]++; } };
    clique.forEach((v, i) => setC(v, i)); // WLOG: clique vertices receive distinct colours 0..w-1
    let used = clique.length, coloured = clique.length;
    const rec = () => {
      if (st.timedOut) return true;
      if ((++st.nodes & 1023) === 0 && performance.now() - t0 > timeMs) { st.timedOut = true; return true; }
      if (coloured === n) { best = used; bestCol = Array.from(col); return best <= lb; }
      let v = -1;
      for (let u = 0; u < n; u++) if (col[u] < 0 && (v < 0 || sat[u] > sat[v] || (sat[u] === sat[v] && udeg[u] > udeg[v]))) v = u;
      const u0 = used; let tried = false;
      for (let c = 0; c <= Math.min(u0, best - 2); c++) {
        if (cnt[v * K + c]) continue;
        tried = true; if (c === used) used++;
        setC(v, c); coloured++;
        const stop = rec();
        unsetC(v); coloured--; used = u0;
        if (stop) return true;
      }
      if (!tried) st.fails++;
      return false;
    };
    rec();
  }
  if (!isProper(g, bestCol) || (n && Math.max(...bestCol) + 1 !== best)) throw Error('dsaturExact produced an invalid colouring');
  return { chi: best, lb, ub0: greedy.k, exact: !st.timedOut, colouring: bestCol, nodes: st.nodes, fails: st.fails, ms: Number((performance.now() - t0).toFixed(2)) };
}
// Decision search with fixed (clue) colours: DSATUR order, first solution; effort = nodes / fails.
function dsaturDecide(g, k, fixed, nodeCap = 5e6) {
  const n = g.n, col = Int32Array.from(fixed), st = { nodes: 0, fails: 0, capped: false };
  const allowed = v => { const bad = new Uint8Array(k); for (const w of g.nbrs[v]) if (col[w] >= 0) bad[col[w]] = 1; const out = []; for (let c = 0; c < k; c++) if (!bad[c]) out.push(c); return out; };
  for (let v = 0; v < n; v++) if (col[v] >= 0 && g.nbrs[v].some(w => col[w] === col[v])) return { ok: false, ...st };
  const rec = () => {
    if (++st.nodes > nodeCap) { st.capped = true; return true; }
    let v = -1, av = null;
    for (let u = 0; u < n; u++) if (col[u] < 0) { const a = allowed(u); if (v < 0 || a.length < av.length) { v = u; av = a; } }
    if (v < 0) return true;
    if (!av.length) { st.fails++; return false; }
    for (const c of av) { col[v] = c; if (rec()) return true; col[v] = -1; }
    return false;
  };
  const ok = rec() && !st.capped;
  return { ok, colouring: ok ? Array.from(col) : null, ...st };
}

// ------------------------------------------------------------------------------------------------
// Brute force: enumerate every set partition as a restricted growth string (Bell(n) leaves), check at the leaf.
// ------------------------------------------------------------------------------------------------
function bruteForce(g) {
  const n = g.n; if (!n) return { chi: 0, countOpt: 1, byK: [1] };
  const a = new Int32Array(n), byK = new Array(n + 1).fill(0);
  const edges = []; for (let u = 0; u < n; u++) for (const w of g.nbrs[u]) if (w > u) edges.push([u, w]);
  (function rec(i, mx) {
    if (i === n) { for (const [u, w] of edges) if (a[u] === a[w]) return; byK[mx + 1]++; return; }
    for (let c = 0; c <= mx + 1; c++) { a[i] = c; rec(i + 1, Math.max(mx, c)); }
  })(1, 0);
  const chi = byK.findIndex(x => x > 0);
  return { chi, countOpt: byK[chi], byK };
}

// ------------------------------------------------------------------------------------------------
// Counting: number of proper k-colourings P(G,k) by a frontier (path-decomposition style) DP, per component.
// Optional fixed[v] >= 0 restricts v to one colour (clues). Returns BigInt, or null if the state cap is hit.
// Optimal colourings up to colour permutation = P(G,chi)/chi! (every chi-colouring uses all chi colours).
// ------------------------------------------------------------------------------------------------
function countConnected(g, k, fixed, stateCap) {
  const n = g.n, placed = new Uint8Array(n), placedN = new Int32Array(n), order = [];
  for (let s = 0; s < n; s++) {
    let v = -1;
    for (let u = 0; u < n; u++) if (!placed[u] && (v < 0 || placedN[u] > placedN[v] || (placedN[u] === placedN[v] && g.nbrs[u].length > g.nbrs[v].length))) v = u;
    placed[v] = 1; order.push(v); for (const w of g.nbrs[v]) placedN[w]++;
  }
  const pos = new Int32Array(n); order.forEach((v, i) => { pos[v] = i; });
  const last = Int32Array.from({ length: n }, (_, v) => Math.max(pos[v], ...g.nbrs[v].map(w => pos[w])));
  let frontier = [], states = new Map([[0, 1n]]), maxStates = 1;
  for (let i = 0; i < n; i++) {
    const v = order[i], fl = frontier.length;
    if (k ** (fl + 1) > 2 ** 52) return { count: null, maxStates };
    const nbrIdx = []; frontier.forEach((u, j) => { if (g.adj[u * n + v]) nbrIdx.push(j); });
    const ext = frontier.concat([v]), keep = []; ext.forEach((u, j) => { if (last[u] > i) keep.push(j); });
    const next = new Map(), digits = new Array(fl + 1);
    for (const [key, cnt] of states) {
      let rem = key; for (let j = 0; j < fl; j++) { digits[j] = rem % k; rem = Math.floor(rem / k); }
      for (let c = 0; c < k; c++) {
        if (fixed && fixed[v] >= 0 && fixed[v] !== c) continue;
        let ok = true; for (const j of nbrIdx) if (digits[j] === c) { ok = false; break; }
        if (!ok) continue;
        digits[fl] = c; let nk = 0; for (let t = keep.length - 1; t >= 0; t--) nk = nk * k + digits[keep[t]];
        next.set(nk, (next.get(nk) || 0n) + cnt);
      }
    }
    maxStates = Math.max(maxStates, next.size);
    if (next.size > stateCap) return { count: null, maxStates };
    states = next; frontier = keep.map(j => ext[j]);
  }
  let total = 0n; for (const c of states.values()) total += c;
  return { count: total, maxStates };
}
function countColourings(g, k, fixed = null, stateCap = 400000) {
  let total = 1n, maxStates = 0;
  for (const comp of componentsOf(g)) {
    const h = induced(g, comp), f = fixed ? Int32Array.from(comp, v => fixed[v]) : null;
    const r = countConnected(h, k, f, stateCap); maxStates = Math.max(maxStates, r.maxStates);
    if (r.count === null) return { count: null, maxStates };
    total *= r.count; if (total === 0n) break;
  }
  return { count: total, maxStates };
}
function optimalUpToPerm(g, chi) {
  const r = countColourings(g, chi);
  if (r.count === null) return { count: null, maxStates: r.maxStates };
  const f = fact(chi);
  if (r.count % f !== 0n) throw Error('P(G,chi) not divisible by chi!');
  return { count: r.count / f, labelled: r.count, maxStates: r.maxStates };
}

// ------------------------------------------------------------------------------------------------
// Human-difficulty proxy: synchronous "naked single" propagation (a vertex whose neighbours already show k-1
// distinct colours is forced). rounds = length of the forced-deduction chain.
// ------------------------------------------------------------------------------------------------
function propagate(g, k, fixed) {
  const col = Int32Array.from(fixed); let rounds = 0, forced = 0;
  for (;;) {
    const batch = [];
    for (let v = 0; v < g.n; v++) if (col[v] < 0) {
      const used = new Set(); for (const w of g.nbrs[v]) if (col[w] >= 0) used.add(col[w]);
      if (used.size >= k) return { contradiction: true, rounds, forced };
      if (used.size === k - 1) { let c = 0; while (used.has(c)) c++; batch.push([v, c]); }
    }
    if (!batch.length) break;
    rounds++; for (const [v, c] of batch) { if (col[v] < 0) { col[v] = c; forced++; } }
  }
  let remaining = 0; for (const c of col) if (c < 0) remaining++;
  return { contradiction: false, solved: remaining === 0, remaining, rounds, forced, proper: remaining ? null : isProper(g, Array.from(col)) };
}

// ------------------------------------------------------------------------------------------------
// Deterministic generator
// ------------------------------------------------------------------------------------------------
function shuffle(rnd, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function genBoard(rnd, n, arrows, maxLen) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const occ = new Int16Array(n * n).fill(-1), paths = [];
    for (let t = 0; t < arrows * 6 && paths.length < arrows; t++) {
      const c = Math.floor(rnd() * n * n); if (occ[c] >= 0) continue;
      const p = [c], len = 2 + Math.floor(rnd() * (maxLen - 1));
      while (p.length < len) {
        const cur = p[p.length - 1], opts = [];
        for (const [dx, dy] of DIRS) { const x = cur % n + dx, y = Math.floor(cur / n) + dy; if (x >= 0 && y >= 0 && x < n && y < n) { const d = y * n + x; if (occ[d] < 0 && !p.includes(d)) opts.push(d); } }
        if (!opts.length) break;
        p.push(opts[Math.floor(rnd() * opts.length)]);
      }
      if (p.length < 2 || E.ray(n, p).some(x => p.includes(x))) continue;
      p.forEach(x => { occ[x] = paths.length; }); paths.push(p);
    }
    if (paths.length < arrows) continue;
    try { const board = E.compile(n, paths); if (E.solve(board).solved) return { n, paths, board }; } catch (e) { /* retry */ }
  }
  return null;
}
// Clues: greedily fix the vertex (from one optimal colouring) that minimises the labelled completion count,
// until the completion is unique; then drop redundant clues in seeded order (locally minimal clue set).
function chooseClues(g, k, solution, rnd) {
  const fixed = new Int32Array(g.n).fill(-1), order = shuffle(rnd, [...Array(g.n).keys()]);
  let count = countColourings(g, k, fixed).count; let evals = 1;
  while (count !== null && count > 1n) {
    let bv = -1, bc = null;
    for (const v of order) if (fixed[v] < 0) {
      fixed[v] = solution[v]; const c = countColourings(g, k, fixed).count; fixed[v] = -1; evals++;
      if (c !== null && (bc === null || c < bc)) { bc = c; bv = v; }
    }
    if (bv < 0) return { fixed: null, evals };
    fixed[bv] = solution[bv]; count = bc;
  }
  for (const v of shuffle(rnd, order)) if (fixed[v] >= 0) { fixed[v] = -1; evals++; if (countColourings(g, k, fixed).count !== 1n) fixed[v] = solution[v]; }
  return { fixed, evals, clues: Array.from(fixed).filter(c => c >= 0).length };
}
function generatePuzzle(seed) {
  const rnd = splitmix32(seed);
  // Rejection sampling on one seeded stream: an arrow with no conflict (isolated vertex) has a free colour,
  // so boards with isolated arrows are redrawn.
  let n = 0, b = null, g = null, attempts = 0, rejectedIsolated = 0, noBoard = 0;
  while (attempts < 60) {
    attempts++;
    n = 6 + Math.floor(rnd() * 3); const A = 8 + Math.floor(rnd() * 9);
    b = genBoard(rnd, n, Math.min(A, Math.floor(n * n / 2)), 4);
    if (!b) { noBoard++; continue; }
    g = conflictGraph(b.board);
    if (g.nbrs.some(x => !x.length)) { rejectedIsolated++; b = null; continue; }
    break;
  }
  if (!b) return { seed, status: 'no-board', attempts, rejectedIsolated, noBoard };
  const ex = dsaturExact(g, { timeMs: 2000 }), pure = dsaturExact(g, { timeMs: 2000, noClique: true });
  const chi = ex.chi, opt = optimalUpToPerm(g, chi);
  const cl = chooseClues(g, chi, ex.colouring, rnd);
  if (!cl.fixed) return { seed, status: 'clue-failure' };
  const prop = propagate(g, chi, cl.fixed), dec = dsaturDecide(g, chi, cl.fixed);
  if (!dec.ok || !isProper(g, dec.colouring)) throw Error('clued instance not solvable: seed ' + seed);
  const tier = !prop.solved ? 'hard' : chi === 2 ? 'easy' : 'medium';
  return {
    seed, status: 'ok', attempts, rejectedIsolated, noBoard, n, A: g.n, edges: g.m, omega: ex.lb, chi, chiExact: ex.exact, height: E.solve(b.board).depth,
    optUpToPerm: opt.count === null ? null : String(opt.count), log10Opt: opt.count === null ? null : Number(Math.log10(Number(opt.count)).toFixed(3)),
    pureNodes: pure.nodes, pureFails: pure.fails, clues: cl.clues, clueFraction: Number((cl.clues / g.n).toFixed(3)), clueEvals: cl.evals,
    propSolved: prop.solved, propRounds: prop.rounds, propRemaining: prop.remaining, clueSearchNodes: dec.nodes, clueSearchFails: dec.fails, tier,
    paths: b.paths, clueColours: Array.from(cl.fixed)
  };
}

// ------------------------------------------------------------------------------------------------
// Statistics helpers
// ------------------------------------------------------------------------------------------------
const hist = xs => { const h = {}; for (const x of xs) h[x] = (h[x] || 0) + 1; return h; };
function ranks(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(xs.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let t = i; t <= j; t++) r[idx[t][1]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
}
function spearman(a, b) {
  const ra = ranks(a), rb = ranks(b), n = a.length, ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return da && db ? Number((num / Math.sqrt(da * db)).toFixed(3)) : null;
}

// ------------------------------------------------------------------------------------------------
// Part 1 — exhaustive / brute-force verification on small instances
// ------------------------------------------------------------------------------------------------
function checkGraph(g, acc) {
  const bf = bruteForce(g), ex = dsaturExact(g, { timeMs: 60000 }), pure = dsaturExact(g, { timeMs: 60000, noClique: true });
  const gr = dsaturGreedy(g), cnt = bf.chi ? optimalUpToPerm(g, bf.chi) : { count: 1n };
  acc.graphs++;
  if (!ex.exact || ex.chi !== bf.chi) acc.chiMismatch++;
  if (!pure.exact || pure.chi !== bf.chi) acc.pureChiMismatch++;
  if (cnt.count === null) acc.countSkipped++; else if (cnt.count !== BigInt(bf.countOpt)) acc.countMismatch++;
  if (gr.k > bf.chi) acc.greedyAboveChi++;
  if (ex.lb < bf.chi) acc.cliqueBelowChi++;
  acc.maxChi = Math.max(acc.maxChi, bf.chi);
  return bf;
}
const newAcc = () => ({ graphs: 0, chiMismatch: 0, pureChiMismatch: 0, countMismatch: 0, countSkipped: 0, greedyAboveChi: 0, cliqueBelowChi: 0, maxChi: 0 });
function part1AllGraphs(maxN) {
  const acc = newAcc(), t0 = performance.now(); acc.perN = {};
  for (let n = 1; n <= maxN; n++) {
    const pairs = []; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) pairs.push([a, b]);
    let c = 0;
    for (let mask = 0; mask < 2 ** pairs.length; mask++) {
      const g = makeGraph(n); pairs.forEach(([a, b], i) => { if ((mask >>> i) & 1) addEdge(g, a, b); });
      checkGraph(g, acc); c++;
    }
    acc.perN[n] = c;
  }
  acc.ms = Number((performance.now() - t0).toFixed(1));
  return acc;
}
function* matchings(n) {
  const occ = new Uint8Array(n * n), doms = [];
  function* rec(c) {
    if (c === n * n) { if (doms.length) yield doms.slice(); return; }
    if (occ[c]) { yield* rec(c + 1); return; }
    yield* rec(c + 1);
    if (c % n + 1 < n && !occ[c + 1]) { occ[c] = occ[c + 1] = 1; doms.push([c, c + 1]); yield* rec(c + 1); doms.pop(); occ[c] = occ[c + 1] = 0; }
    if (c + n < n * n && !occ[c + n]) { occ[c] = occ[c + n] = 1; doms.push([c, c + n]); yield* rec(c + 1); doms.pop(); occ[c] = occ[c + n] = 0; }
  }
  yield* rec(0);
}
// Every non-empty packing of directed dominoes (2-cell arrows, both orientations) on an n x n grid.
function part1Dominoes(n) {
  const acc = newAcc(), t0 = performance.now(), seen = new Set();
  let packings = 0, boards = 0, compileErrors = 0, acyclic = 0, chiLeHeightViolations = 0; const chiHist = {};
  for (const doms of matchings(n)) {
    packings++;
    for (let mask = 0; mask < 2 ** doms.length; mask++) {
      const paths = doms.map((d, i) => ((mask >>> i) & 1) ? [d[1], d[0]] : [d[0], d[1]]);
      boards++;
      let board; try { board = E.compile(n, paths); } catch (e) { compileErrors++; continue; }
      const g = conflictGraph(board), sol = E.solve(board);
      if (sol.solved) {
        acyclic++;
        if (dsaturExact(g, { timeMs: 60000 }).chi > sol.depth) chiLeHeightViolations++;
      }
      const key = g.n + ':' + Array.from(g.adj).join('');
      if (seen.has(key)) continue;
      seen.add(key);
      const bf = checkGraph(g, acc); chiHist[bf.chi] = (chiHist[bf.chi] || 0) + 1;
    }
  }
  return { n, packings, boards, compileErrors, acyclicBoards: acyclic, chiGreaterThanHeight: chiLeHeightViolations, uniqueLabelledGraphs: seen.size, chiHistUniqueGraphs: chiHist, ...acc, ms: Number((performance.now() - t0).toFixed(1)) };
}
function part1RandomGraphs(count, seed) {
  const rnd = splitmix32(seed), acc = newAcc(), t0 = performance.now();
  for (let t = 0; t < count; t++) {
    const n = 7 + Math.floor(rnd() * 4), p = 0.15 + rnd() * 0.7, g = makeGraph(n);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (rnd() < p) addEdge(g, a, b);
    checkGraph(g, acc);
  }
  acc.ms = Number((performance.now() - t0).toFixed(1));
  return acc;
}
function part1RandomBoards(count, seed) {
  const rnd = splitmix32(seed), acc = newAcc(), t0 = performance.now(); let made = 0, failed = 0;
  for (let t = 0; t < count; t++) {
    const n = 5 + Math.floor(rnd() * 3), A = 5 + Math.floor(rnd() * 6);
    const b = genBoard(rnd, n, Math.min(A, Math.floor(n * n / 2)), 4);
    if (!b) { failed++; continue; }
    made++; checkGraph(conflictGraph(b.board), acc);
  }
  acc.ms = Number((performance.now() - t0).toFixed(1));
  return { boards: made, generatorFailures: failed, ...acc };
}

// ------------------------------------------------------------------------------------------------
// Part 2 — the 1,000 shipped levels
// ------------------------------------------------------------------------------------------------
function part2Levels() {
  const t0 = performance.now(), per = [];
  const s = { levels: LEVELS.length, rules1: 0, exactSolved: 0, timedOut: 0, chiEqualsClique: 0, chiAboveClique: 0, greedyOptimal: 0,
    chiBelowHeight: 0, chiEqualsHeight: 0, chiAboveHeightViolations: 0, comparabilityChiEqualsHeight: 0, comparabilityChecked: 0,
    comparabilityTimedOut: 0, greedyWavesEqualHeight: 0, mutualPairs: 0, countComputed: 0, countSkipped: 0, uniqueOptimal: 0,
    bruteForceChecked: 0, bruteForceChiMismatch: 0, bruteForceCountMismatch: 0, maxArrows: 0, maxMs: 0, totalExactMs: 0 };
  for (const L of LEVELS) {
    if (L.rules !== 1) continue;
    s.rules1++;
    const board = E.compile(L.n, L.paths), g = conflictGraph(board), sol = E.solve(board), height = sol.depth;
    s.maxArrows = Math.max(s.maxArrows, g.n); s.mutualPairs += g.mutualPairs;
    const ex = dsaturExact(g), pure = dsaturExact(g, { noClique: true });
    s.totalExactMs += ex.ms; s.maxMs = Math.max(s.maxMs, ex.ms);
    if (ex.exact) s.exactSolved++; else s.timedOut++;
    if (ex.exact && ex.chi === ex.lb) s.chiEqualsClique++;
    if (ex.exact && ex.chi > ex.lb) s.chiAboveClique++;
    if (ex.exact && ex.ub0 === ex.chi) s.greedyOptimal++;
    if (ex.chi < height) s.chiBelowHeight++;
    if (ex.chi === height) s.chiEqualsHeight++;
    if (ex.chi > height) s.chiAboveHeightViolations++;
    // Wave variant: greedy "launch every free arrow" waves vs height
    const live = new Array(g.n).fill(true); let waves = 0, left = g.n;
    while (left) { const free = []; for (let v = 0; v < g.n; v++) if (live[v] && board.blockers[v].every(b => !live[b])) free.push(v); if (!free.length) { waves = -1; break; } free.forEach(v => { live[v] = false; }); left -= free.length; waves++; }
    if (waves === height) s.greedyWavesEqualHeight++;
    const gc = comparabilityGraph(board), exC = dsaturExact(gc);
    s.comparabilityChecked++;
    if (!exC.exact) s.comparabilityTimedOut++; else if (exC.chi === height && exC.lb === height) s.comparabilityChiEqualsHeight++;
    const opt = ex.exact ? optimalUpToPerm(g, ex.chi) : { count: null };
    if (opt.count === null) s.countSkipped++; else { s.countComputed++; if (opt.count === 1n) s.uniqueOptimal++; }
    if (g.n <= 10) {
      const bf = bruteForce(g); s.bruteForceChecked++;
      if (bf.chi !== ex.chi) s.bruteForceChiMismatch++;
      if (opt.count !== null && opt.count !== BigInt(bf.countOpt)) s.bruteForceCountMismatch++;
    }
    const isolated = g.nbrs.filter(x => !x.length).length;
    per.push([L.id, g.n, g.m, isolated, ex.lb, ex.ub0, ex.chi, ex.exact ? 1 : 0, height, ex.nodes, ex.fails, pure.nodes, pure.fails,
      opt.count === null ? null : String(opt.count), ex.ms]);
  }
  s.totalExactMs = Number(s.totalExactMs.toFixed(1)); s.ms = Number((performance.now() - t0).toFixed(1));
  const col = i => per.map(r => r[i]);
  const exactRows = per.filter(r => r[7]);
  s.chiHist = hist(exactRows.map(r => r[6]));
  s.cliqueHist = hist(col(4));
  s.heightHist = hist(col(8));
  s.chiMinusCliqueHist = hist(exactRows.map(r => r[6] - r[4]));
  s.heightMinusChiHist = hist(exactRows.map(r => r[8] - r[6]));
  s.greedyMinusChiHist = hist(exactRows.map(r => r[5] - r[6]));
  s.isolatedArrows = { total: col(3).reduce((a, b) => a + b, 0), totalArrows: col(1).reduce((a, b) => a + b, 0), levelsWithIsolated: per.filter(r => r[3] > 0).length };
  s.edgesPerArrow = Number((col(2).reduce((a, b) => a + b, 0) / s.isolatedArrows.totalArrows).toFixed(3));
  s.pureFailsHist = hist(col(12).map(f => f === 0 ? '0' : f <= 10 ? '1-10' : f <= 100 ? '11-100' : '>100'));
  s.pureFailsMax = Math.max(...col(12)); s.pureNodesMax = Math.max(...col(11));
  const counts = per.filter(r => r[13] !== null).map(r => Math.log10(Number(r[13])));
  s.log10OptUpToPerm = { min: Number(Math.min(...counts).toFixed(3)), median: Number(counts.slice().sort((a, b) => a - b)[Math.floor(counts.length / 2)].toFixed(3)), max: Number(Math.max(...counts).toFixed(3)) };
  return { summary: s, columns: ['id', 'arrows', 'edges', 'isolated', 'cliqueLB', 'dsaturGreedy', 'chi', 'exact', 'height', 'bbNodes', 'bbFails', 'pureNodes', 'pureFails', 'optUpToPerm', 'ms'], perLevel: per };
}

// ------------------------------------------------------------------------------------------------
// Part 3 — generator
// ------------------------------------------------------------------------------------------------
function part3Generator(seeds) {
  const t0 = performance.now(), out = [];
  for (let s = 1; s <= seeds; s++) out.push(generatePuzzle(s));
  const det = [];
  for (let s = 1; s <= 25; s++) det.push(JSON.stringify(generatePuzzle(s)) === JSON.stringify(out[s - 1]));
  const ok = out.filter(r => r.status === 'ok');
  const byTier = {};
  for (const t of ['easy', 'medium', 'hard']) {
    const rs = ok.filter(r => r.tier === t), med = xs => xs.length ? xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null;
    byTier[t] = { count: rs.length, medianChi: med(rs.map(r => r.chi)), medianLog10Opt: med(rs.map(r => r.log10Opt)), medianPureFails: med(rs.map(r => r.pureFails)),
      medianClueFraction: med(rs.map(r => r.clueFraction)), medianPropRounds: med(rs.map(r => r.propRounds)), medianClueSearchFails: med(rs.map(r => r.clueSearchFails)) };
  }
  const v = k => ok.map(r => r[k]);
  return {
    seeds, determinismRechecked: det.length, determinismMatches: det.filter(Boolean).length,
    statusHist: hist(out.map(r => r.status)), chiHist: hist(v('chi')), tierHist: hist(v('tier')), byTier,
    chiExactAll: ok.every(r => r.chiExact), uniqueOptimalNoClues: ok.filter(r => r.optUpToPerm === '1').length,
    spearman: {
      chi_vs_log10Opt: spearman(v('chi'), v('log10Opt')), chi_vs_pureFails: spearman(v('chi'), v('pureFails')),
      log10Opt_vs_clueFraction: spearman(v('log10Opt'), v('clueFraction')), clueFraction_vs_propRounds: spearman(v('clueFraction'), v('propRounds')),
      pureFails_vs_clueSearchFails: spearman(v('pureFails'), v('clueSearchFails'))
    },
    ms: Number((performance.now() - t0).toFixed(1)), puzzles: out
  };
}

// ------------------------------------------------------------------------------------------------
if (require.main === module) {
  const T = performance.now();
  const result = {
    generatedAt: new Date().toISOString(), node: process.version, command: 'node research\\r002\\puzzles\\coloring.cjs',
    params: { timeMsPerGraph: TIME_MS, generatorSeeds: GEN_SEEDS },
    part1_small: {
      allLabelledGraphsUpTo6: part1AllGraphs(6),
      dominoBoards3x3: part1Dominoes(3),
      dominoBoards4x4: part1Dominoes(4),
      randomGraphs7to10: part1RandomGraphs(1500, 0xC010),
      randomRules1Boards: part1RandomBoards(400, 0xB0A2)
    },
    part2_shipped: part2Levels(),
    part3_generator: part3Generator(GEN_SEEDS)
  };
  result.totalMs = Number((performance.now() - T).toFixed(1));
  fs.writeFileSync(path.join(__dirname, 'results_coloring.json'), JSON.stringify(result, null, 1));
  const brief = JSON.parse(JSON.stringify(result));
  delete brief.part2_shipped.perLevel; delete brief.part3_generator.puzzles;
  console.log(JSON.stringify(brief, null, 1));
}
module.exports = { conflictGraph, comparabilityGraph, dsaturGreedy, dsaturExact, dsaturDecide, maxClique, bruteForce, countColourings, optimalUpToPerm, propagate, generatePuzzle, isProper,
  part1AllGraphs, part1Dominoes, part1RandomGraphs, part1RandomBoards };
