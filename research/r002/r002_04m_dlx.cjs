'use strict';
/*
 * R002-04M: Dancing Links (Knuth, "Dancing Links", arXiv cs/0011047) / Algorithm X for Arrow Atlas
 * rules-1 layout generation. Research only; never imported by production.
 *
 * Model: rows = oriented arrow placements (self-avoiding paths of L cells, tail..head, head = last cell,
 * escape direction = last step); items = grid cells (primary = must be covered exactly once,
 * secondary = at most once). Rules-1 solvability (engine.js solve: Kahn over blockers) is enforced by an
 * incremental cycle check when a row is selected (edges only accumulate as cells fill, so a cycle in a
 * partial cover persists in every completion: the pruning is sound).
 *
 * Usage:
 *   node research\r002\r002_04m_dlx.cjs            (full run, writes results_r002_04m_dlx.json)
 *   node research\r002\r002_04m_dlx.cjs --quick    (calibration, prints only)
 */
const fs = require('node:fs');
const path = require('node:path');
const E = require('../../app/src/main/assets/engine.js');
const D = require('../../app/src/main/assets/dna.js');
const G = require('../../app/src/main/assets/generator.js');
const { splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const QUICK = process.argv.includes('--quick');
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const COUNT_ONLY = process.argv.includes('--countonly');
const OUT = path.join(__dirname, 'results_r002_04m_dlx.json');
const now = () => Number(process.hrtime.bigint()) / 1e6;
const randInt = (rnd, m) => Math.floor(rnd() * m);
function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = randInt(rnd, i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
const r4 = x => Number(x.toFixed(4));

// ---------- placements ----------
function enumeratePaths(n, Ls) {
  const want = new Set(Ls), maxL = Math.max(...Ls), out = [], seq = [], inPath = new Uint8Array(n * n);
  function rec() {
    if (want.has(seq.length)) out.push(seq.slice());
    if (seq.length === maxL) return;
    const last = seq[seq.length - 1], x = last % n, y = (last / n) | 0;
    for (const [dx, dy] of E.directions) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const c = ny * n + nx;
      if (inPath[c]) continue;
      inPath[c] = 1; seq.push(c); rec(); seq.pop(); inPath[c] = 0;
    }
  }
  for (let c = 0; c < n * n; c++) { inPath[c] = 1; seq.push(c); rec(); seq.pop(); inPath[c] = 0; }
  return out;
}
const selfFacing = (n, p) => { const s = new Set(p); return E.ray(n, p).some(c => s.has(c)); };

// Oriented rows: every SAW is one arrow (head = last cell). Self-facing ones are rejected by E.compile.
function orientedRows(n, Ls) {
  const all = enumeratePaths(n, Ls);
  const rows = all.filter(p => !selfFacing(n, p));
  return { rows, rays: rows.map(p => E.ray(n, p)), selfFacingDropped: all.length - rows.length };
}
// Unoriented rows: one per (path, reverse) pair; keeps the list of valid orientations.
function unorientedRows(n, Ls) {
  const rows = [], valid = [];
  for (const p of enumeratePaths(n, Ls)) {
    if (p[0] > p[p.length - 1]) continue;
    const rev = p.slice().reverse();
    const v = [!selfFacing(n, p), !selfFacing(n, rev)];
    if (!v[0] && !v[1]) continue;
    rows.push(p); valid.push(v);
  }
  return { rows, valid };
}

// ---------- Dancing Links (Algorithm X with secondary items) ----------
function buildDLX(nPrimary, nSecondary, rows) {
  const N = nPrimary + nSecondary;
  let total = N + 1;
  for (const r of rows) total += r.length;
  const L = new Int32Array(total), R = new Int32Array(total), U = new Int32Array(total), Dn = new Int32Array(total);
  const C = new Int32Array(total), ROW = new Int32Array(total).fill(-1), S = new Int32Array(N + 1);
  for (let i = 0; i <= N; i++) { U[i] = Dn[i] = i; C[i] = i; }
  for (let i = 0; i <= nPrimary; i++) { R[i] = (i + 1) % (nPrimary + 1); L[i] = (i + nPrimary) % (nPrimary + 1); }
  for (let i = nPrimary + 1; i <= N; i++) { L[i] = R[i] = i; } // secondary: never in the root list (Knuth's trick)
  let p = N + 1;
  rows.forEach((items, rid) => {
    const first = p, k = items.length;
    for (let t = 0; t < k; t++) {
      const c = items[t];
      C[p] = c; ROW[p] = rid; U[p] = U[c]; Dn[p] = c; Dn[U[c]] = p; U[c] = p; S[c]++;
      L[p] = t ? p - 1 : first + k - 1; R[p] = t === k - 1 ? first : p + 1; p++;
    }
  });
  return { L, R, U, D: Dn, C, ROW, S, nPrimary, N };
}
function cover(d, c) {
  const { L, R, U, D, C, S } = d;
  L[R[c]] = L[c]; R[L[c]] = R[c];
  for (let i = D[c]; i !== c; i = D[i]) for (let j = R[i]; j !== i; j = R[j]) { U[D[j]] = U[j]; D[U[j]] = D[j]; S[C[j]]--; }
}
function uncover(d, c) {
  const { L, R, U, D, C, S } = d;
  for (let i = U[c]; i !== c; i = U[i]) for (let j = L[i]; j !== i; j = L[j]) { S[C[j]]++; U[D[j]] = j; D[U[j]] = j; }
  L[R[c]] = c; R[L[c]] = c;
}
/** opts: { rnd?, hook?{select,unselect}, onSolution(sol)->stop?, nodeLimit? } */
function searchDLX(d, opts) {
  const sol = [], rnd = opts.rnd || null, hook = opts.hook || null, limit = opts.nodeLimit || Infinity;
  let nodes = 0, stop = false, aborted = false, pruned = 0;
  function rec() {
    if (d.R[0] === 0) { if (opts.onSolution(sol)) stop = true; return; }
    if (++nodes > limit) { aborted = true; stop = true; return; }
    let best = -1, bs = Infinity, ties = 0;
    for (let c = d.R[0]; c !== 0; c = d.R[c]) {
      const s = d.S[c];
      if (s < bs) { bs = s; best = c; ties = 1; }
      else if (s === bs && rnd) { ties++; if (randInt(rnd, ties) === 0) best = c; }
    }
    if (bs === 0) return;
    cover(d, best);
    const cand = [];
    for (let r = d.D[best]; r !== best; r = d.D[r]) cand.push(r);
    if (rnd) shuffle(cand, rnd);
    for (const r of cand) {
      const rid = d.ROW[r];
      if (hook && !hook.select(rid)) { pruned++; continue; }
      sol.push(rid);
      for (let j = d.R[r]; j !== r; j = d.R[j]) cover(d, d.C[j]);
      rec();
      for (let j = d.L[r]; j !== r; j = d.L[j]) uncover(d, d.C[j]);
      sol.pop();
      if (hook) hook.unselect(rid);
      if (stop) break;
    }
    uncover(d, best);
  }
  rec();
  return { nodes, aborted, pruned };
}

// Incremental rules-1 acyclicity hook over oriented rows: edge x -> owner(c) for c on ray(x).
function acyclicHook(n, rows, rays) {
  const owner = new Int32Array(n * n).fill(-1), seen = new Int32Array(rows.length);
  let stamp = 0;
  const stack = [];
  return {
    owner,
    select(rid) {
      for (const c of rows[rid]) owner[c] = rid;
      stamp++; stack.length = 0; stack.push(rid); seen[rid] = stamp;
      while (stack.length) {
        const x = stack.pop();
        for (const c of rays[x]) {
          const o = owner[c];
          if (o < 0) continue;
          if (o === rid) { for (const q of rows[rid]) owner[q] = -1; return false; }
          if (seen[o] !== stamp) { seen[o] = stamp; stack.push(o); }
        }
      }
      return true;
    },
    unselect(rid) { for (const c of rows[rid]) owner[c] = -1; }
  };
}

// ---------- experiment (a): exhaustive enumeration ----------
function countAcyclicAssignments(k, B, V, cap) {
  // B[2i+o] = blocker bitmask of arrow i in orientation o (fixed partition => fixed occupancy). k <= 30.
  const mask = new Int32Array(k);
  let count = 0, leaves = 0;
  function rec(i, asg) {
    if (count > cap) return;
    if (i === k) { count++; return; }
    for (let o = 0; o < 2; o++) {
      if (!V[2 * i + o]) continue;
      const m = B[2 * i + o];
      mask[i] = m;
      const a2 = asg | (1 << i);
      let frontier = m & a2, visited = 0, cyc = false;
      while (frontier) {
        const b = frontier & -frontier; frontier ^= b;
        const v = 31 - Math.clz32(b);
        if (v === i) { cyc = true; break; }
        if (visited & b) continue;
        visited |= b; frontier |= mask[v] & a2 & ~visited;
      }
      if (!cyc) rec(i + 1, a2);
      leaves++;
    }
  }
  rec(0, 0);
  return { count, leaves };
}

function enumerateConfig(n, Ls, budgetMs) {
  const t0 = now();
  const { rows, valid } = unorientedRows(n, Ls);
  const d = buildDLX(n * n, 0, rows.map(p => p.map(c => c + 1)));
  let partitions = 0, orientedTotal = 0, solvableTotal = 0, partitionsWithSolvable = 0, maxK = 0, minK = Infinity;
  let orientedTotalBig = 0n, solvableBig = 0n, timedOut = false, minFrac = 1, maxFrac = 0, noSolvableExample = null;
  const byK = {};
  const owner = new Int32Array(n * n);
  const res = searchDLX(d, {
    onSolution(sol) {
      partitions++;
      const k = sol.length;
      if (k > 30) throw Error('k too large for bitmask');
      maxK = Math.max(maxK, k); minK = Math.min(minK, k);
      if (COUNT_ONLY) return false;
      sol.forEach((rid, i) => { for (const c of rows[rid]) owner[c] = i; });
      const B = new Int32Array(2 * k), V = new Uint8Array(2 * k);
      let tot = 1;
      sol.forEach((rid, i) => {
        const p = rows[rid];
        for (let o = 0; o < 2; o++) {
          V[2 * i + o] = valid[rid][o] ? 1 : 0;
          const q = o ? p.slice().reverse() : p;
          let m = 0;
          for (const c of E.ray(n, q)) m |= 1 << owner[c];
          B[2 * i + o] = m;
        }
        tot *= valid[rid][0] + valid[rid][1];
      });
      const { count } = countAcyclicAssignments(k, B, V, Infinity);
      orientedTotalBig += BigInt(tot); solvableBig += BigInt(count);
      if (count > 0) partitionsWithSolvable++;
      else if (!noSolvableExample || k < noSolvableExample.length) noSolvableExample = sol.map(rid => rows[rid].slice());
      const f = count / tot; if (f < minFrac) minFrac = f; if (f > maxFrac) maxFrac = f;
      const e = byK[k] || (byK[k] = { partitions: 0, oriented: 0, solvable: 0 });
      e.partitions++; e.oriented += tot; e.solvable += count;
      if (now() - t0 > budgetMs) { timedOut = true; return true; }
      return false;
    }
  });
  orientedTotal = Number(orientedTotalBig); solvableTotal = Number(solvableBig);
  return {
    n, lengths: Ls, unorientedRows: rows.length, complete: !timedOut, partitions, orientedCovers: orientedTotal,
    solvableOrientedCovers: solvableTotal, solvableFraction: orientedTotal ? solvableTotal / orientedTotal : null,
    partitionsWithAtLeastOneSolvableOrientation: partitionsWithSolvable, noSolvableOrientationExample: noSolvableExample,
    perPartitionSolvableFraction: { min: minFrac, max: maxFrac },
    arrowsPerCover: { min: minK, max: maxK }, byArrowCount: byK, dlxNodes: res.nodes, ms: Math.round(now() - t0)
  };
}

// ---------- randomized DLX sampler for full / partial coverage ----------
function makeSampler(n, Ls, primaryCells = null) {
  const { rows, rays, selfFacingDropped } = orientedRows(n, Ls);
  const isPrimary = new Uint8Array(n * n).fill(primaryCells ? 0 : 1);
  if (primaryCells) for (const c of primaryCells) isPrimary[c] = 1;
  const colOf = new Int32Array(n * n);
  let np = 0;
  for (let c = 0; c < n * n; c++) if (isPrimary[c]) colOf[c] = ++np;
  let ns = np;
  for (let c = 0; c < n * n; c++) if (!isPrimary[c]) colOf[c] = ++ns;
  const d = buildDLX(np, n * n - np, rows.map(p => p.map(c => colOf[c])));
  const hook = acyclicHook(n, rows, rays);
  return {
    rows, rays, selfFacingDropped,
    sample(rnd, nodeLimit) {
      let found = null;
      const st = searchDLX(d, { rnd, hook, nodeLimit, onSolution(sol) { found = sol.slice(); return true; } });
      return { sol: found, nodes: st.nodes, pruned: st.pruned, aborted: st.aborted };
    },
    enumerate(onSol) { return searchDLX(d, { hook, onSolution: onSol }); }
  };
}

function boardMetrics(b, n, ms) {
  const sol = E.solve(b);
  const verified = sol.solved && E.verifyOrder(b, sol.order);
  const occ = b.arrows.reduce((s, a) => s + a.length, 0);
  const dna = D.extract(b);
  return {
    arrows: b.arrows.length, coverage: occ / (n * n), solved: sol.solved, verified, depth: sol.depth,
    width: dna.poset ? dna.poset.width : null, initialLegalRatio: dna.initialLegalRatio,
    meanLength: occ / b.arrows.length, ms
  };
}
function summarize(list) {
  const keys = ['arrows', 'coverage', 'depth', 'width', 'initialLegalRatio', 'meanLength', 'ms'];
  const out = { boards: list.length };
  for (const k of keys) {
    const v = list.map(x => x[k]).filter(x => typeof x === 'number').sort((a, b) => a - b);
    if (!v.length) continue;
    out[k] = { mean: r4(v.reduce((s, x) => s + x, 0) / v.length), min: r4(v[0]), p50: r4(v[Math.floor(v.length / 2)]), max: r4(v[v.length - 1]) };
  }
  out.solvedRate = list.length ? list.filter(x => x.solved && x.verified).length / list.length : null;
  return out;
}
const canonKey = paths => paths.map(p => p.join('.')).sort().join('|');

function dlxCompare(n, Ls, samples, nodeLimit, maxRestarts, seedBase) {
  const tb = now();
  const S = makeSampler(n, Ls);
  const buildMs = now() - tb;
  const boards = [], keys = new Set();
  let attempts = 0, failures = 0, totalNodes = 0, totalPruned = 0;
  const lenHist = {};
  for (let s = 0; s < samples; s++) {
    const rnd = splitmix32(seedBase + s * 7919);
    const t0 = now();
    let got = null;
    for (let a = 0; a <= maxRestarts && !got; a++) {
      attempts++;
      const r = S.sample(rnd, nodeLimit);
      totalNodes += r.nodes; totalPruned += r.pruned;
      if (r.sol) got = r.sol;
    }
    const ms = now() - t0;
    if (!got) { failures++; continue; }
    const paths = got.map(rid => S.rows[rid].slice());
    const b = E.compile(n, paths);
    for (const p of paths) lenHist[p.length] = (lenHist[p.length] || 0) + 1;
    keys.add(canonKey(paths));
    boards.push(boardMetrics(b, n, ms));
  }
  return {
    n, lengths: Ls, orientedRows: S.rows.length, selfFacingDropped: S.selfFacingDropped, buildMs: r4(buildMs),
    requested: samples, failures, attempts, meanNodesPerAttempt: r4(totalNodes / attempts), meanPrunedPerAttempt: r4(totalPruned / attempts),
    distinct: keys.size, lengthHistogram: lenHist, summary: summarize(boards)
  };
}

function generatorCompare(n, count, samples, seedBase, extra = {}) {
  const boards = [], strategies = {}, keys = new Set();
  let nulls = 0, unsolved = 0;
  for (let s = 0; s < samples; s++) {
    const trace = {};
    const t0 = now();
    const b = G.generateBoard(seedBase + s, { width: n, height: n, count, cache: false, ...extra }, trace);
    const ms = now() - t0;
    const st = trace.strategy || 'reverse_constructor';
    strategies[st] = (strategies[st] || 0) + 1;
    if (!b) { nulls++; continue; }
    const m = boardMetrics(b, n, ms);
    if (!m.solved) unsolved++;
    keys.add(canonKey(b.arrows));
    boards.push(m);
  }
  return { n, count: count === undefined ? 'default' : count, extra, requested: samples, nulls, unsolved, distinct: keys.size, strategies, summary: summarize(boards) };
}

// ---------- bias of randomized DLX (non-uniform sampling) ----------
function biasExperiment(n, Ls, draws, seed) {
  const S = makeSampler(n, Ls);
  const index = new Map(), meta = [];
  const t0 = now();
  S.enumerate(sol => {
    const paths = sol.map(rid => S.rows[rid]);
    const key = canonKey(paths);
    if (!index.has(key)) {
      const b = E.compile(n, paths.map(p => p.slice()));
      const so = E.solve(b);
      if (!so.solved) throw Error('hook admitted an unsolvable cover');
      index.set(key, meta.length);
      meta.push({ k: paths.length, depth: so.depth });
    }
    return false;
  });
  const enumMs = now() - t0;
  const M = meta.length;
  const hitDLX = new Float64Array(M), hitUni = new Float64Array(M);
  const rnd = splitmix32(seed), rndU = splitmix32(seed ^ 0x5bd1e995);
  let failures = 0;
  for (let i = 0; i < draws; i++) {
    const r = S.sample(rnd, 1e7);
    if (!r.sol) { failures++; continue; }
    hitDLX[index.get(canonKey(r.sol.map(rid => S.rows[rid])))]++;
    hitUni[randInt(rndU, M)]++;
  }
  const stats = hits => {
    const N = hits.reduce((s, x) => s + x, 0), e = N / M;
    let chi2 = 0, tv = 0, mx = 0, mn = Infinity, zero = 0;
    for (const h of hits) { chi2 += (h - e) * (h - e) / e; tv += Math.abs(h / N - 1 / M); mx = Math.max(mx, h); mn = Math.min(mn, h); if (!h) zero++; }
    return { draws: N, chi2: r4(chi2), dof: M - 1, tvDistance: r4(tv / 2), maxHits: mx, minHits: mn, neverSampled: zero };
  };
  const marg = (hits, f) => {
    const N = hits.reduce((s, x) => s + x, 0), out = {};
    meta.forEach((m, i) => { const key = f(m); out[key] = (out[key] || 0) + hits[i] / N; });
    return out;
  };
  const exactK = {}, exactDepth = {};
  meta.forEach(m => { exactK[m.k] = (exactK[m.k] || 0) + 1 / M; exactDepth[m.depth] = (exactDepth[m.depth] || 0) + 1 / M; });
  const tvMarg = (p, q) => { const ks = new Set([...Object.keys(p), ...Object.keys(q)]); let t = 0; for (const k of ks) t += Math.abs((p[k] || 0) - (q[k] || 0)); return r4(t / 2); };
  const roundMap = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r4(v)]));
  const dK = marg(hitDLX, m => m.k), dD = marg(hitDLX, m => m.depth);
  const uK = marg(hitUni, m => m.k), uD = marg(hitUni, m => m.depth);
  return {
    n, lengths: Ls, solvableCoversEnumerated: M, enumerateMs: Math.round(enumMs), samplerFailures: failures,
    randomizedDLX: stats(hitDLX), uniformBaseline: stats(hitUni),
    marginals: {
      arrowCount: { exactUniform: roundMap(exactK), randomizedDLX: roundMap(dK), uniformSample: roundMap(uK), tvDLX: tvMarg(exactK, dK), tvUniformSample: tvMarg(exactK, uK) },
      depth: { exactUniform: roundMap(exactDepth), randomizedDLX: roundMap(dD), uniformSample: roundMap(uD), tvDLX: tvMarg(exactDepth, dD), tvUniformSample: tvMarg(exactDepth, uD) }
    }
  };
}

// ---------- secondary columns: partial coverage ----------
function partialCoverage(n, Ls, frac, samples, seedBase, nodeLimit) {
  const out = [];
  let fails = 0;
  for (let s = 0; s < samples; s++) {
    const rnd = splitmix32(seedBase + s * 104729);
    const cells = shuffle(Array.from({ length: n * n }, (_, i) => i), rnd).slice(0, Math.ceil(frac * n * n));
    const S = makeSampler(n, Ls, cells);
    const t0 = now();
    let got = null;
    for (let a = 0; a < 20 && !got; a++) got = S.sample(rnd, nodeLimit).sol;
    const ms = now() - t0;
    if (!got) { fails++; continue; }
    const b = E.compile(n, got.map(rid => S.rows[rid].slice()));
    out.push(boardMetrics(b, n, ms));
  }
  return { n, lengths: Ls, primaryFraction: frac, requested: samples, failures: fails, summary: summarize(out) };
}

function shippedLevelsDensity() {
  const byN = {};
  for (const lv of LEVELS) {
    const occ = lv.paths.reduce((s, p) => s + p.length, 0), e = byN[lv.n] || (byN[lv.n] = { levels: 0, cov: [] });
    e.levels++; e.cov.push(occ / (lv.n * lv.n));
  }
  const all = LEVELS.map(lv => lv.paths.reduce((s, p) => s + p.length, 0) / (lv.n * lv.n)).sort((a, b) => a - b);
  return {
    levels: LEVELS.length, coverage: { min: r4(all[0]), p50: r4(all[Math.floor(all.length / 2)]), mean: r4(all.reduce((s, x) => s + x, 0) / all.length), max: r4(all[all.length - 1]) },
    fullCoverageLevels: all.filter(x => x === 1).length,
    byN: Object.fromEntries(Object.entries(byN).map(([k, v]) => [k, { levels: v.levels, meanCoverage: r4(v.cov.reduce((s, x) => s + x, 0) / v.cov.length) }]))
  };
}

// ---------- self-checks ----------
function selfChecks() {
  const out = {};
  // Known counts: domino tilings of 4x4 = 36, 6x6 = 6728, 8x8 = 12988816 (Kasteleyn / Temperley-Fisher).
  for (const [n, expect] of [[4, 36], [6, 6728]]) {
    const { rows } = unorientedRows(n, [2]);
    const d = buildDLX(n * n, 0, rows.map(p => p.map(c => c + 1)));
    let cnt = 0; searchDLX(d, { onSolution() { cnt++; return false; } });
    out['dominoTilings' + n + 'x' + n] = { counted: cnt, expected: expect, ok: cnt === expect };
  }
  // Secondary-item semantics on a toy instance: primary {1,2}, secondary {3}; rows {1,3},{2,3},{1},{2},{1,2}.
  const d = buildDLX(2, 1, [[1, 3], [2, 3], [1], [2], [1, 2]]);
  const sols = []; searchDLX(d, { onSolution(s) { sols.push(s.slice().sort().join(',')); return false; } });
  out.secondaryToy = { solutions: sols.sort(), expected: ['0,3', '1,2', '2,3', '4'], ok: JSON.stringify(sols.sort()) === JSON.stringify(['0,3', '1,2', '2,3', '4']) };
  // Hook vs engine: n=4, L={2,3}: every oriented cover enumerated WITHOUT the hook is checked by E.solve; the hook
  // must accept exactly the E.solve-solvable ones.
  const { rows, rays } = orientedRows(4, [2, 3]);
  const dd = buildDLX(16, 0, rows.map(p => p.map(c => c + 1)));
  let total = 0, engineSolvable = 0, mismatch = 0;
  const h = acyclicHook(4, rows, rays);
  searchDLX(dd, {
    onSolution(sol) {
      total++;
      const b = E.compile(4, sol.map(r => rows[r].slice()));
      const ok = E.solve(b).solved;
      if (ok) engineSolvable++;
      let hookOk = true, done = [];
      for (const r of sol) { if (!h.select(r)) { hookOk = false; break; } done.push(r); }
      for (const r of done) h.unselect(r);
      if (hookOk !== ok) mismatch++;
      return false;
    }
  });
  out.hookVsEngine_n4_L23 = { orientedCovers: total, engineSolvable, mismatches: mismatch, ok: mismatch === 0 };
  return out;
}

// ---------- curriculum usability gates (dna.diagnoseUsability, same gates as tools/polish-curriculum.cjs:88-89) ----------
function minTipCells(b) {
  const n = b.n, h = b.arrows.map(p => [p.at(-1) % n, Math.floor(p.at(-1) / n)]);
  let m = Infinity;
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) m = Math.min(m, Math.hypot(h[i][0] - h[j][0], h[i][1] - h[j][1]));
  return m;
}
function usabilityOf(boards) {
  const rows = boards.map(b => {
    const u = D.diagnoseUsability(b, 390);
    return { risk: u.riskBand, zoom: u.requiresZoomAt390px, clutter: u.clutterScore, tip: minTipCells(b), devRisk: u.device.riskBand };
  });
  const N = rows.length || 1, cnt = f => rows.filter(f).length;
  return {
    boards: rows.length,
    legacyRisk: { low: cnt(r => r.risk === 'low'), medium: cnt(r => r.risk === 'medium'), high: cnt(r => r.risk === 'high') },
    deviceRisk: { low: cnt(r => r.devRisk === 'low'), medium: cnt(r => r.devRisk === 'medium'), high: cnt(r => r.devRisk === 'high') },
    requiresZoomAt390px: cnt(r => r.zoom),
    meanClutter: r4(rows.reduce((s, r) => s + r.clutter, 0) / N),
    minTipGe1_41: cnt(r => r.tip >= 1.41),
    passEarlyGate: cnt(r => r.risk === 'low'),
    passMidGate: cnt(r => r.risk !== 'high' && !r.zoom)
  };
}
function usabilityExperiment(ns, samples) {
  const out = [];
  for (const n of ns) {
    const S = makeSampler(n, [2, 3, 4, 5, 6]);
    const dl = [];
    for (let s = 0; s < samples; s++) {
      const rnd = splitmix32(9000 + n * 131 + s * 7919);
      let got = null;
      for (let a = 0; a < 50 && !got; a++) got = S.sample(rnd, 20000).sol;
      if (got) dl.push(E.compile(n, got.map(rid => S.rows[rid].slice())));
    }
    const k = Math.round(dl.reduce((s, b) => s + b.arrows.length, 0) / dl.length);
    const gk = [], gd = [];
    for (let s = 0; s < samples; s++) {
      const b1 = G.generateBoard(70000 + s, { width: n, height: n, count: k, maxLength: 6, cache: false });
      if (b1) gk.push(b1);
      const b2 = G.generateBoard(70000 + s, { width: n, height: n, cache: false });
      if (b2) gd.push(b2);
    }
    out.push({ n, dlxFullCoverage: usabilityOf(dl), generatorMatchedCount: { count: k, ...usabilityOf(gk) }, generatorDefault: usabilityOf(gd) });
  }
  return out;
}

// ---------- main ----------
function main() {
  const T0 = now();
  const result = {
    id: 'R002-04M', method: 'Algorithm X / Dancing Links with secondary items + incremental rules-1 acyclicity pruning',
    command: 'node research\\r002\\r002_04m_dlx.cjs' + (QUICK ? ' --quick' : ''), quick: QUICK, node: process.version
  };
  const want = k => !ONLY || ONLY.split(',').includes(k);
  if (want('checks')) { result.selfChecks = selfChecks(); console.log('selfChecks', JSON.stringify(result.selfChecks)); }
  if (want('enum')) {
    const enumArg = (process.argv.find(a => a.startsWith('--enum=')) || '').slice(7);
    const cfgs = enumArg ? enumArg.split(';').map(s => { const [n, l] = s.split(':'); return [Number(n), l.split(',').map(Number)]; })
      : QUICK
      ? [[4, [2]], [4, [3]], [4, [2, 3]], [4, [2, 3, 4]]]
      : [[4, [2]], [4, [3]], [4, [2, 3]], [4, [2, 3, 4]], [5, [2, 3]], [6, [2]], [6, [3]]];
    result.exhaustive = [];
    for (const [n, Ls] of cfgs) {
      const r = enumerateConfig(n, Ls, QUICK ? 15000 : 240000);
      result.exhaustive.push(r);
      console.log('enum', n, Ls.join(','), JSON.stringify({ complete: r.complete, partitions: r.partitions, oriented: r.orientedCovers, solvable: r.solvableOrientedCovers, frac: r.solvableFraction, withSolvable: r.partitionsWithAtLeastOneSolvableOrientation, ms: r.ms }));
    }
  }
  if (want('bias')) {
    result.bias = [biasExperiment(4, [2], QUICK ? 4000 : 60000, 424242)];
    if (!QUICK) result.bias.push(biasExperiment(4, [2, 3], 60000, 434343));
    for (const b of result.bias) console.log('bias', b.n, b.lengths.join(','), JSON.stringify({ M: b.solvableCoversEnumerated, dlx: b.randomizedDLX, uni: b.uniformBaseline, kTV: b.marginals.arrowCount.tvDLX, kTVuni: b.marginals.arrowCount.tvUniformSample, dTV: b.marginals.depth.tvDLX, dTVuni: b.marginals.depth.tvUniformSample }));
  }
  if (want('compare')) {
    const Ls = [2, 3, 4, 5, 6];
    const nsArg = (process.argv.find(a => a.startsWith('--ns=')) || '').slice(5);
    const ns = nsArg ? nsArg.split(',').map(Number) : QUICK ? [4, 6, 8] : [4, 5, 6, 7, 8, 10, 12, 15];
    const samples = QUICK ? 10 : 100;
    result.compare = [];
    for (const n of ns) {
      const dl = dlxCompare(n, Ls, samples, 20000, 50, 1000 + n);
      const dlDomino = n % 2 === 0 ? dlxCompare(n, [2], samples, 20000, 50, 3000 + n) : null;
      const k = dl.summary.arrows ? Math.round(dl.summary.arrows.mean) : Math.floor(n * n / 3);
      const gens = [
        generatorCompare(n, undefined, samples, 50000),
        generatorCompare(n, k, samples, 50000, { maxLength: 6 }),
        generatorCompare(n, Math.floor(0.4 * n * n), samples, 50000, { maxLength: 6 }),
        generatorCompare(n, Math.floor(n * n / 2), samples, 50000, { maxLength: 6 })
      ];
      result.compare.push({ n, dlx: dl, dlxDominoOnly: dlDomino, generator: gens });
      const fmt = s => s.summary.boards ? `ok=${s.summary.boards} cov=${s.summary.coverage.mean} k=${s.summary.arrows.mean} ms=${s.summary.ms.mean} depth=${s.summary.depth.mean} width=${s.summary.width && s.summary.width.mean} solved=${s.summary.solvedRate}` : 'none';
      console.log(`compare n=${n} DLX fail=${dl.failures}/${dl.requested} distinct=${dl.distinct} ${fmt(dl)}`);
      if (dlDomino) console.log(`   DLX-domino fail=${dlDomino.failures}/${dlDomino.requested} distinct=${dlDomino.distinct} ${fmt(dlDomino)}`);
      for (const g of gens) console.log(`   gen count=${g.count} nulls=${g.nulls} distinct=${g.distinct} strat=${JSON.stringify(g.strategies)} ${fmt(g)}`);
    }
  }
  if (want('partial')) {
    result.partial = [];
    for (const [n, f] of (QUICK ? [[8, 0.6]] : [[8, 0.5], [8, 0.75], [10, 0.6]])) {
      const r = partialCoverage(n, [2, 3, 4, 5, 6], f, QUICK ? 5 : 40, 777, 20000);
      result.partial.push(r);
      console.log('partial', n, f, JSON.stringify({ fails: r.failures, cov: r.summary.coverage, k: r.summary.arrows, ms: r.summary.ms && r.summary.ms.mean, depth: r.summary.depth && r.summary.depth.mean }));
    }
  }
  if (want('levels')) { result.shippedLevels = shippedLevelsDensity(); console.log('shippedLevels', JSON.stringify(result.shippedLevels.coverage), 'full=', result.shippedLevels.fullCoverageLevels); }
  if (want('usability')) {
    result.usability = usabilityExperiment(QUICK ? [8] : [6, 8, 10, 12], QUICK ? 10 : 50);
    for (const u of result.usability) console.log('usability n=' + u.n, JSON.stringify(u));
  }
  result.totalMs = Math.round(now() - T0);
  console.log('totalMs', result.totalMs);
  if (!QUICK && !ONLY) { fs.writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n'); console.log('wrote', OUT); }
  else if (!QUICK && ONLY && fs.existsSync(OUT)) {
    // Partial re-run: merge the requested sections into the existing results file.
    const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    for (const [k, v] of Object.entries(result)) if (!['command', 'quick', 'totalMs', 'id', 'method', 'node'].includes(k)) prev[k] = v;
    prev.mergedRuns = (prev.mergedRuns || []).concat([{ command: result.command + ' --only=' + ONLY, ms: result.totalMs }]);
    fs.writeFileSync(OUT, JSON.stringify(prev, null, 1) + '\n'); console.log('merged into', OUT);
  }
}
main();
