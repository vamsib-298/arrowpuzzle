'use strict';
// P05-EXACT - "Atlas packing": a player-facing exact-cover puzzle built from Arrow Atlas rules-1 arrows.
// Isolated research prototype. Production code is only read (engine.js is required as an oracle).
//
// Puzzle: given a region R of an n x n board and a multiset of arrow pieces (fixed self-avoiding paths
// whose last cell is the head), place every piece (translation only by default) so that R is covered
// exactly once AND the resulting rules-1 board is solvable (blocker digraph acyclic, engine.js solve()).
//
// Solver: Knuth's Algorithm X with Dancing Links (arXiv cs/0011047): one "ghost" column per piece copy
// plus one column per region cell; MRV column choice. Extra side constraints checked when a row is chosen:
//   (a) symmetry break for identical copies (placement index strictly increasing with copy index);
//   (b) incremental cycle detection on the partial blocker graph (sound because the blocker relation of a
//       partial placement is the induced subgraph of the final relation; see report "Invariants").
// Oracles: (A) enumerate every oriented path partition of R (lowest-uncovered-cell recursion, no DLX)
// and test acyclicity with production Engine.compile + Engine.solve; (B) per-instance cartesian brute
// force over piece placements with only an overlap check, again judged by Engine.compile + Engine.solve.
//
// Reproduce:  node research\r002\puzzles\exact_cover.cjs            (full run, writes results JSON)
//             node research\r002\puzzles\exact_cover.cjs --quick    (smaller smoke run, no JSON write)
const fs = require('fs');
const path = require('path');
const Engine = require(path.join(__dirname, '..', '..', '..', 'app', 'src', 'main', 'assets', 'engine.js'));

const QUICK = process.argv.includes('--quick');
const OUT = path.join(__dirname, 'results_exact_cover.json');

// Copied verbatim from research/r002/r002_02_proof_audit.cjs:26 (deterministic PRNG).
function splitmix32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// Shapes. A shape is the step string from tail to head (R=+x, D=+y, L=-x, U=-y); last step = head direction.
const DIRS = { R: [1, 0], D: [0, 1], L: [-1, 0], U: [0, -1] };
const OPP = { R: 'L', L: 'R', U: 'D', D: 'U' };
const ROT = { R: 'D', D: 'L', L: 'U', U: 'R' }; // quarter turn clockwise on screen (y grows downward)
const HEAD = { R: '>', D: 'v', L: '<', U: '^' };

function shapeCells(s) {
  let x = 0, y = 0;
  const c = [[0, 0]];
  for (const d of s) { x += DIRS[d][0]; y += DIRS[d][1]; c.push([x, y]); }
  return c;
}
function selfAvoiding(s) {
  const seen = new Set();
  for (const [x, y] of shapeCells(s)) { const k = x + ',' + y; if (seen.has(k)) return false; seen.add(k); }
  return true;
}
function shapesOfLength(len) {
  const out = [];
  (function rec(s) {
    if (s.length === len - 1) { if (selfAvoiding(s)) out.push(s); return; }
    for (const d of 'RDLU') if (!s.length || OPP[s[s.length - 1]] !== d) rec(s + d);
  })('');
  return out;
}
const rotateShape = s => [...s].map(d => ROT[d]).join('');
function rotClass(s) {
  const r = [s];
  for (let i = 0; i < 3; i++) r.push(rotateShape(r[r.length - 1]));
  return r.slice().sort()[0];
}
function rotations(s) {
  const r = [s];
  for (let i = 0; i < 3; i++) r.push(rotateShape(r[r.length - 1]));
  return [...new Set(r)];
}
const shapeLen = s => s.length + 1;
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------------------------------------------------------------------------------------------
// Regions and placements.
function makeRegion(n, cells) {
  const inR = new Uint8Array(n * n);
  for (const c of cells) inR[c] = 1;
  const sorted = cells.slice().sort((a, b) => a - b);
  return { n, inR, cells: sorted, key: n + ':' + sorted.join(',') };
}
function rectRegion(n, w = n, h = n) {
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(y * n + x);
  return makeRegion(n, cells);
}

const placementCache = new Map();
function placementsOf(region, s) {
  const ck = region.key + '|' + s;
  if (placementCache.has(ck)) return placementCache.get(ck);
  const { n, inR } = region, off = shapeCells(s), out = [];
  for (let y0 = 0; y0 < n; y0++) for (let x0 = 0; x0 < n; x0++) {
    const p = [];
    let ok = true;
    for (const [dx, dy] of off) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= n || y >= n || !inR[y * n + x]) { ok = false; break; }
      p.push(y * n + x);
    }
    if (!ok) continue;
    const ray = Engine.ray(n, p); // production ray (engine.js:6-15)
    if (ray.some(c => p.includes(c))) continue; // engine.js:33 rejects 'Arrow faces its own path'
    const rayIn = ray.filter(c => inR[c]); // cells outside R stay empty forever, so they never block
    const rayHas = new Uint8Array(n * n);
    for (const c of rayIn) rayHas[c] = 1;
    out.push({ shape: s, path: p, ray: rayIn, rayHas, key: p.join('-') });
  }
  placementCache.set(ck, out);
  return out;
}
const typeCache = new Map();
function typePlacements(region, type, rotation) {
  const ck = region.key + '|' + type + '|' + (rotation ? 'r' : 'f');
  if (typeCache.has(ck)) return typeCache.get(ck);
  const shapes = rotation ? rotations(type) : [type];
  const seen = new Set(), list = [];
  for (const s of shapes) for (const pl of placementsOf(region, s)) if (!seen.has(pl.key)) { seen.add(pl.key); list.push(pl); }
  typeCache.set(ck, list);
  return list;
}

// ---------------------------------------------------------------------------------------------
// DLX solver with side constraints.
// opts: rotation (bool), acyclic (default true), incremental (default true), cap, collect, nodeLimit,
//       givens: [{shape, path}] pre-placed pieces, keyLast: shape of the gold piece that must be forced last.
function solvePacking(region, shapes, opts = {}) {
  const rotation = !!opts.rotation, acyclic = opts.acyclic !== false, incremental = opts.incremental !== false;
  const cap = opts.cap === undefined ? Infinity : opts.cap, collect = !!opts.collect;
  const nodeLimit = opts.nodeLimit === undefined ? Infinity : opts.nodeLimit;
  const n = region.n, m = region.cells.length;
  const typeOf = s => (rotation ? rotClass(s) : s);
  const copies = shapes.map(s => ({ type: typeOf(s), shape: s })).sort((a, b) => cmpStr(a.type, b.type));
  for (const c of copies) c.list = typePlacements(region, c.type, rotation);
  for (const g of opts.givens || []) {
    const key = g.path.join('-');
    const pl = placementsOf(region, g.shape).find(p => p.key === key);
    if (!pl) throw Error('given does not fit region: ' + key);
    copies.push({ type: 'G:' + key, shape: g.shape, list: [pl] });
  }
  const k = copies.length;
  if (k > 30) throw Error('bitmask graph supports at most 30 pieces');
  const res = { count: 0, nodes: 0, attempts: 0, cyclePrunes: 0, orderPrunes: 0, leafRejects: 0, firstNodes: -1, aborted: false };
  if (collect) res.solutions = [];
  if (copies.reduce((s, c) => s + shapeLen(c.shape), 0) !== m) { res.areaMismatch = true; return res; }
  let gold = -1;
  if (opts.keyLast !== undefined) {
    const t = typeOf(opts.keyLast), idx = copies.map((c, i) => (c.type === t ? i : -1)).filter(i => i >= 0);
    if (idx.length !== 1) throw Error('keyLast shape must occur exactly once');
    gold = idx[0];
  }

  // Dancing-links node arrays (column headers 1..k pieces, k+1..k+m cells, root 0).
  const ncols = k + m, cellCol = new Int32Array(n * n).fill(-1);
  region.cells.forEach((c, ix) => { cellCol[c] = k + 1 + ix; });
  const rowCopy = [], rowPl = [];
  let total = 1 + ncols;
  copies.forEach((c, i) => c.list.forEach((pl, pi) => { rowCopy.push(i); rowPl.push(pi); total += 1 + pl.path.length; }));
  const L = new Int32Array(total), R = new Int32Array(total), U = new Int32Array(total), D = new Int32Array(total);
  const C = new Int32Array(total), ROW = new Int32Array(total), S = new Int32Array(ncols + 1);
  for (let c = 0; c <= ncols; c++) { L[c] = c - 1; R[c] = c + 1; U[c] = c; D[c] = c; C[c] = c; }
  L[0] = ncols; R[ncols] = 0;
  let p = ncols + 1;
  for (let r = 0; r < rowCopy.length; r++) {
    const i = rowCopy[r], pl = copies[i].list[rowPl[r]];
    const cols = [1 + i].concat(pl.path.map(c => cellCol[c]));
    const first = p;
    for (const col of cols) {
      C[p] = col; ROW[p] = r; U[p] = U[col]; D[p] = col; D[U[col]] = p; U[col] = p; S[col]++;
      L[p] = p - 1; R[p] = p + 1; p++;
    }
    L[first] = p - 1; R[p - 1] = first;
  }
  const cover = c => {
    R[L[c]] = R[c]; L[R[c]] = L[c];
    for (let i = D[c]; i !== c; i = D[i]) for (let j = R[i]; j !== i; j = R[j]) { D[U[j]] = D[j]; U[D[j]] = U[j]; S[C[j]]--; }
  };
  const uncover = c => {
    for (let i = U[c]; i !== c; i = U[i]) for (let j = L[i]; j !== i; j = L[j]) { S[C[j]]++; D[U[j]] = j; U[D[j]] = j; }
    R[L[c]] = c; L[R[c]] = c;
  };

  // Partial blocker graph: out[i] = bitmask of copies that block copy i (they sit on i's ray).
  const out = new Int32Array(k), owner = new Int16Array(n * n).fill(-1), chosen = new Int32Array(k).fill(-1);
  let placedMask = 0;
  const reaches = i => { // is i reachable from its own successors? (a cycle through i)
    let seen = 0, stack = out[i];
    while (stack) {
      const b = stack & -stack; stack ^= b;
      if (seen & b) continue;
      seen |= b;
      const j = 31 - Math.clz32(b);
      if (j === i) return true;
      stack |= out[j] & ~seen;
    }
    return false;
  };
  const undoLog = [];
  function place(i, pi) {
    const pl = copies[i].list[pi];
    let o = 0;
    for (const c of pl.ray) { const w = owner[c]; if (w >= 0) o |= 1 << w; }
    const log = [];
    let mm = placedMask;
    while (mm) {
      const b = mm & -mm; mm ^= b;
      const j = 31 - Math.clz32(b), pj = copies[j].list[chosen[j]];
      for (const c of pl.path) if (pj.rayHas[c]) { log.push(j, out[j]); out[j] |= 1 << i; break; }
    }
    out[i] = o; chosen[i] = pi; placedMask |= 1 << i;
    for (const c of pl.path) owner[c] = i;
    undoLog.push(log);
    if (acyclic && incremental && reaches(i)) { unplace(i); return false; }
    return true;
  }
  function unplace(i) {
    const pl = copies[i].list[chosen[i]], log = undoLog.pop();
    for (let t = log.length - 2; t >= 0; t -= 2) out[log[t]] = log[t + 1];
    for (const c of pl.path) owner[c] = -1;
    out[i] = 0; chosen[i] = -1; placedMask &= ~(1 << i);
  }
  const orderOK = (i, pi) => {
    const t = copies[i].type;
    for (let j = i - 1; j >= 0 && copies[j].type === t; j--) if (chosen[j] >= 0 && chosen[j] >= pi) return false;
    for (let j = i + 1; j < k && copies[j].type === t; j++) if (chosen[j] >= 0 && chosen[j] <= pi) return false;
    return true;
  };
  const fullMask = k === 0 ? 0 : (k === 31 ? -1 : (1 << k) - 1);
  function leafOK() {
    if (acyclic && !incremental) for (let i = 0; i < k; i++) if (reaches(i)) return false;
    if (gold >= 0) { // forced last <=> every other piece is a transitive blocker of gold
      let seen = 0, stack = out[gold];
      while (stack) { const b = stack & -stack; stack ^= b; if (seen & b) continue; seen |= b; stack |= out[31 - Math.clz32(b)] & ~seen; }
      if (seen !== (fullMask & ~(1 << gold))) return false;
    }
    return true;
  }
  function search() {
    if (res.count >= cap || res.aborted) return;
    if (++res.nodes > nodeLimit) { res.aborted = true; return; }
    if (R[0] === 0) {
      if (!leafOK()) { res.leafRejects++; return; }
      res.count++;
      if (res.firstNodes < 0) { res.firstNodes = res.nodes; res.first = copies.map((c, i) => ({ shape: c.list[chosen[i]].shape, path: c.list[chosen[i]].path })); }
      if (collect) res.solutions.push(copies.map((c, i) => c.list[chosen[i]].key).sort().join('|'));
      return;
    }
    let c = R[0], best = S[c];
    for (let j = R[c]; j !== 0; j = R[j]) if (S[j] < best) { best = S[j]; c = j; }
    if (best === 0) return;
    cover(c);
    for (let r = D[c]; r !== c; r = D[r]) {
      const row = ROW[r], i = rowCopy[row], pi = rowPl[row];
      res.attempts++;
      if (!orderOK(i, pi)) { res.orderPrunes++; continue; }
      if (!place(i, pi)) { res.cyclePrunes++; continue; }
      for (let j = R[r]; j !== r; j = R[j]) cover(C[j]);
      search();
      for (let j = L[r]; j !== r; j = L[j]) uncover(C[j]);
      unplace(i);
      if (res.count >= cap || res.aborted) break;
    }
    uncover(c);
  }
  search();
  return res;
}

// ---------------------------------------------------------------------------------------------
// Oracle A: every oriented path partition of R (no DLX); acyclicity judged by production engine.
function canonOf(paths) { return paths.map(p => p.join('-')).sort().join('|'); }
function engineSolvable(n, paths) { return Engine.solve(Engine.compile(n, paths)).solved; }
function forcedLastIds(board) { // ids t with descendants(t) == all others (blocker DAG assumed)
  const A = board.arrows.length, outIds = [];
  for (let t = 0; t < A; t++) {
    const seen = new Uint8Array(A), q = [t]; seen[t] = 1; let cnt = 0;
    for (let h = 0; h < q.length; h++) for (const b of board.blockers[q[h]]) if (!seen[b]) { seen[b] = 1; cnt++; q.push(b); }
    if (cnt === A - 1) outIds.push(t);
  }
  return outIds;
}
function oracleA(region, shapes, withKeyLast) {
  const { n } = region, pls = shapes.flatMap(s => placementsOf(region, s));
  const byCell = Array.from({ length: n * n }, () => []);
  for (const pl of pls) for (const c of pl.path) byCell[c].push(pl);
  const covered = new Uint8Array(n * n), stack = [];
  const fixed = new Map(), rot = new Map();
  let partitions = 0, acyclicCount = 0;
  const bump = (map, key) => { let e = map.get(key); if (!e) { e = { tilings: 0, solutions: [], keyLast: [] }; map.set(key, e); } return e; };
  (function rec() {
    let c = -1;
    for (const x of region.cells) if (!covered[x]) { c = x; break; }
    if (c < 0) {
      partitions++;
      const paths = stack.map(pl => pl.path), sh = stack.map(pl => pl.shape);
      const board = Engine.compile(n, paths), solved = Engine.solve(board).solved;
      const canon = canonOf(paths);
      const ef = bump(fixed, sh.slice().sort(cmpStr).join(','));
      const er = bump(rot, sh.map(rotClass).sort(cmpStr).join(','));
      ef.tilings++; er.tilings++;
      if (solved) {
        acyclicCount++;
        ef.solutions.push(canon); er.solutions.push(canon);
        if (withKeyLast) for (const t of forcedLastIds(board)) {
          if (sh.filter(s => s === sh[t]).length === 1) ef.keyLast.push(sh[t] + '#' + canon);
        }
      }
      return;
    }
    for (const pl of byCell[c]) {
      if (pl.path.some(q => covered[q])) continue;
      for (const q of pl.path) covered[q] = 1;
      stack.push(pl); rec(); stack.pop();
      for (const q of pl.path) covered[q] = 0;
    }
  })();
  return { partitions, acyclicCount, fixed, rot };
}

// Oracle B: cartesian brute force over piece placements (overlap check only), fixed orientation.
function oracleB(region, shapes) {
  const { n } = region, sorted = shapes.slice().sort(cmpStr), lists = sorted.map(s => placementsOf(region, s));
  const used = new Uint8Array(n * n), chosen = [], idx = [], sols = [];
  let tilings = 0;
  (function rec(i) {
    if (i === sorted.length) {
      tilings++; // pieces are disjoint, inside R, and total area = |R|  =>  exact cover
      const paths = chosen.map(pl => pl.path);
      if (engineSolvable(n, paths)) sols.push(canonOf(paths));
      return;
    }
    const start = i > 0 && sorted[i] === sorted[i - 1] ? idx[i - 1] + 1 : 0;
    for (let pi = start; pi < lists[i].length; pi++) {
      const pl = lists[i][pi];
      if (pl.path.some(q => used[q])) continue;
      for (const q of pl.path) used[q] = 1;
      chosen[i] = pl; idx[i] = pi;
      rec(i + 1);
      for (const q of pl.path) used[q] = 0;
    }
  })(0);
  return { tilings, solutions: sols };
}

function multisetsOfArea(lib, area) { // nondecreasing index combinations of lib whose lengths sum to area
  const out = [];
  (function rec(start, rem, acc) {
    if (rem === 0) { out.push(acc.slice()); return; }
    for (let i = start; i < lib.length; i++) {
      const l = shapeLen(lib[i]);
      if (l > rem) continue;
      acc.push(lib[i]); rec(i, rem - l, acc); acc.pop();
    }
  })(0, area, []);
  return out;
}
const sameSet = (a, b) => {
  if (a.length !== b.length) return false;
  const x = a.slice().sort(), y = b.slice().sort();
  return x.every((v, i) => v === y[i]);
};

// ---------------------------------------------------------------------------------------------
// Exhaustive verification families.
function verifyFamily(name, regions, lib, opts) {
  const t0 = Date.now();
  const stat = {
    name, regions: regions.length, library: lib.length, libraryLengths: [...new Set(lib.map(shapeLen))],
    instances: 0, instancesWithTiling: 0, instancesSolvable: 0, totalTilings: 0, totalSolutions: 0,
    oracleBChecked: 0, leafOnlyChecked: 0, rotationInstances: 0, rotationSolutions: 0,
    keyLastInstances: 0, keyLastSolutions: 0, mismatches: [], partitions: 0, acyclicPartitions: 0,
    multisetScope: opts.allMultisets ? 'all multisets with total length = |R|' : 'multisets with >=1 tiling (from oracle A)',
  };
  const mismatch = (what, region, shapes, extra) => { if (stat.mismatches.length < 20) stat.mismatches.push({ what, region: region.key, shapes, extra }); stat.mismatchCount = (stat.mismatchCount || 0) + 1; };
  const msCache = new Map();
  for (const region of regions) {
    const A = oracleA(region, lib, !!opts.keyLast);
    stat.partitions += A.partitions; stat.acyclicPartitions += A.acyclicCount;
    let sets;
    if (opts.allMultisets) {
      const a = region.cells.length;
      if (!msCache.has(a)) msCache.set(a, multisetsOfArea(lib, a));
      sets = msCache.get(a);
    } else sets = [...A.fixed.keys()].map(k => k.split(','));
    for (const shapes of sets) {
      stat.instances++;
      const key = shapes.slice().sort(cmpStr).join(',');
      const ora = A.fixed.get(key) || { tilings: 0, solutions: [], keyLast: [] };
      if (ora.tilings) stat.instancesWithTiling++;
      if (ora.solutions.length) stat.instancesSolvable++;
      stat.totalTilings += ora.tilings; stat.totalSolutions += ora.solutions.length;
      const dx = solvePacking(region, shapes, { collect: true });
      if (!sameSet(dx.solutions || [], ora.solutions)) mismatch('dlx-vs-A', region, shapes, { dlx: dx.count, oracle: ora.solutions.length });
      const tl = solvePacking(region, shapes, { acyclic: false });
      if (tl.count !== ora.tilings) mismatch('tilings-vs-A', region, shapes, { dlx: tl.count, oracle: ora.tilings });
      if (opts.leafOnly) {
        stat.leafOnlyChecked++;
        const lo = solvePacking(region, shapes, { collect: true, incremental: false });
        if (!sameSet(lo.solutions || [], ora.solutions)) mismatch('leafonly-vs-A', region, shapes, { dlx: lo.count, oracle: ora.solutions.length });
      }
      if (opts.oracleB) {
        stat.oracleBChecked++;
        const B = oracleB(region, shapes);
        if (B.tilings !== ora.tilings || !sameSet(B.solutions, ora.solutions)) mismatch('B-vs-A', region, shapes, { B: B.solutions.length, Bt: B.tilings, A: ora.solutions.length, At: ora.tilings });
      }
      if (opts.keyLast) {
        const counts = new Map();
        for (const s of shapes) counts.set(s, (counts.get(s) || 0) + 1);
        const goldShape = shapes.find(s => counts.get(s) === 1);
        if (goldShape !== undefined && shapes.length > 1) {
          stat.keyLastInstances++;
          const want = ora.keyLast.filter(x => x.startsWith(goldShape + '#')).map(x => x.slice(goldShape.length + 1));
          stat.keyLastSolutions += want.length;
          const kl = solvePacking(region, shapes, { collect: true, keyLast: goldShape });
          if (!sameSet(kl.solutions || [], want)) mismatch('keylast-vs-A', region, shapes, { dlx: kl.count, oracle: want.length });
        }
      }
    }
    if (opts.rotation) for (const [rkey, ora] of A.rot) {
      stat.rotationInstances++;
      stat.rotationSolutions += ora.solutions.length;
      const dx = solvePacking(region, rkey.split(','), { rotation: true, collect: true });
      if (!sameSet(dx.solutions || [], ora.solutions)) mismatch('rotation-vs-A', region, rkey.split(','), { dlx: dx.count, oracle: ora.solutions.length });
    }
  }
  stat.mismatchCount = stat.mismatchCount || 0;
  stat.ms = Date.now() - t0;
  return stat;
}

// ---------------------------------------------------------------------------------------------
// Deterministic generator.
function weightedOrder(items, rnd, w) { // Efraimidis-Spirakis keys: smaller key first
  return items.map(it => ({ it, key: -Math.log(1 - rnd()) / w(it) })).sort((a, b) => a.key - b.key).map(o => o.it);
}
function randomAcyclicTiling(region, lib, rnd, weightOf, budget = 200000) {
  const { n } = region, pls = lib.flatMap(s => placementsOf(region, s));
  const byCell = Array.from({ length: n * n }, () => []);
  for (const pl of pls) for (const c of pl.path) byCell[c].push(pl);
  const owner = new Int16Array(n * n).fill(-1), stack = [], out = [];
  let nodes = 0, left = region.cells.length;
  const cyc = d => {
    let seen = 0, st = out[d];
    while (st) { const b = st & -st; st ^= b; if (seen & b) continue; seen |= b; const j = 31 - Math.clz32(b); if (j === d) return true; st |= out[j] & ~seen; }
    return false;
  };
  function rec() {
    if (left === 0) return true;
    let best = null;
    for (const c of region.cells) if (owner[c] < 0) {
      const cand = byCell[c].filter(pl => pl.path.every(q => owner[q] < 0));
      if (!best || cand.length < best.length) best = cand;
      if (!cand.length) return false;
    }
    for (const pl of weightedOrder(best, rnd, weightOf)) {
      if (++nodes > budget) return false;
      const d = stack.length;
      if (d >= 30) return false;
      let o = 0; for (const c of pl.ray) if (owner[c] >= 0) o |= 1 << owner[c];
      const log = [];
      for (let j = 0; j < d; j++) for (const c of pl.path) if (stack[j].rayHas[c]) { log.push(j, out[j]); out[j] |= 1 << d; break; }
      out[d] = o; stack.push(pl); for (const c of pl.path) owner[c] = d; left -= pl.path.length;
      if (!cyc(d) && rec()) return true;
      stack.pop(); for (const c of pl.path) owner[c] = -1; left += pl.path.length; out[d] = 0;
      for (let t = log.length - 2; t >= 0; t -= 2) out[log[t]] = log[t + 1];
    }
    return false;
  }
  return rec() ? stack.map(pl => ({ shape: pl.shape, path: pl.path })) : null;
}
function greedyGivens(region, shapes, intended, startCount, cap) {
  const givens = [];
  let remaining = shapes.slice(), count = startCount, rounds = 0;
  while (count > 1 && remaining.length) {
    rounds++;
    let bestIdx = -1, bestCount = Infinity;
    intended.forEach((pc, idx) => {
      if (givens.some(g => g.path === pc.path)) return;
      const rest = remaining.slice(); rest.splice(rest.indexOf(pc.shape), 1);
      const r = solvePacking(region, rest, { givens: givens.concat([pc]), cap: Math.min(cap, bestCount) });
      if (r.count < bestCount) { bestCount = r.count; bestIdx = idx; }
    });
    const pc = intended[bestIdx];
    givens.push(pc); remaining.splice(remaining.indexOf(pc.shape), 1); count = bestCount;
  }
  return { givens: givens.length, finalCount: count };
}
function asciiBoard(region, pieces) {
  const { n, inR } = region, g = Array.from({ length: n * n }, (_, c) => (inR[c] ? '.' : '#'));
  pieces.forEach((pc, i) => {
    const letter = String.fromCharCode(65 + i);
    pc.path.forEach((c, j) => { g[c] = j === pc.path.length - 1 ? HEAD[pc.shape[pc.shape.length - 1]] : letter; });
  });
  const rows = [];
  for (let y = 0; y < n; y++) rows.push(g.slice(y * n, y * n + n).join(' '));
  return rows;
}

function generatorStudy(cfg) {
  const t0 = Date.now();
  const rows = [];
  const lib = cfg.lengths.flatMap(shapesOfLength);
  const weightOf = pl => cfg.weights[shapeLen(pl.shape)] || 1;
  for (let seed = 1; seed <= cfg.seeds; seed++) {
    const rnd = splitmix32(cfg.seedBase + seed);
    let region;
    if (cfg.holes) {
      const cells = [];
      for (let c = 0; c < cfg.n * cfg.n; c++) cells.push(c);
      for (let h = 0; h < cfg.holes; h++) cells.splice(Math.floor(rnd() * cells.length), 1);
      region = makeRegion(cfg.n, cells);
    } else region = rectRegion(cfg.n);
    // Rejection sampling: up to cfg.attempts random acyclic tilings, keep the first with a unique solution.
    let attemptsUsed = 0, chosen = null, firstRow = null;
    for (let a = 0; a < cfg.attempts; a++) {
      attemptsUsed++;
      const intended = randomAcyclicTiling(region, lib, rnd, weightOf);
      if (!intended) continue;
      const shapes = intended.map(p => p.shape);
      const r = solvePacking(region, shapes, { cap: a === 0 ? cfg.cap : 2 }); // later attempts only need "unique or not"
      const row = { intended, shapes, count: r.count, capped: r.count >= cfg.cap, nodes: r.nodes, firstNodes: r.firstNodes, cyclePrunes: r.cyclePrunes };
      if (!firstRow) firstRow = row;
      if (r.count === 1) { chosen = row; break; }
    }
    const fr = firstRow;
    if (!fr) { rows.push({ seed, failed: true }); continue; }
    // Metrics on the FIRST random instance (unfiltered population).
    const tl = solvePacking(region, fr.shapes, { acyclic: false, cap: cfg.tilingCap });
    const lo = solvePacking(region, fr.shapes, { incremental: false, cap: cfg.cap });
    const rot = solvePacking(region, fr.shapes, { rotation: true, cap: cfg.cap, nodeLimit: cfg.rotNodeLimit });
    const board = Engine.compile(region.n, fr.intended.map(p => p.path));
    const play = Engine.solve(board);
    const counts = new Map();
    for (const s of fr.shapes) counts.set(s, (counts.get(s) || 0) + 1);
    const forced = forcedLastIds(board).filter(t => counts.get(fr.shapes[t]) === 1);
    let keyLast = null;
    if (forced.length) {
      const gs = fr.shapes[forced[0]];
      const kr = solvePacking(region, fr.shapes, { keyLast: gs, cap: cfg.cap });
      keyLast = { count: kr.count, capped: kr.count >= cfg.cap };
    }
    const gv = fr.count > 1 ? greedyGivens(region, fr.shapes, fr.intended, fr.count, cfg.cap) : { givens: 0, finalCount: 1 };
    rows.push({
      seed, pieces: fr.shapes.length, area: region.cells.length,
      solutions: fr.count, solutionsCapped: fr.capped, tilingsIgnoringArrows: tl.count, tilingsCapped: tl.count >= cfg.tilingCap,
      nodesAll: fr.nodes, nodesFirst: fr.firstNodes, cyclePrunes: fr.cyclePrunes,
      leafOnlyNodes: lo.nodes, leafOnlyCount: lo.count,
      rotationSolutions: rot.count, rotationCapped: rot.count >= cfg.cap, rotationAborted: rot.aborted,
      keyLast, givensForUnique: gv.givens, givensFinalCount: gv.finalCount,
      playDepth: play.depth, playSolved: play.solved,
      uniqueWithinAttempts: !!chosen, attemptsUsed,
      chosenNodes: chosen ? chosen.nodes : null,
      example: seed <= 2 && chosen ? { pieces: chosen.shapes, solution: asciiBoard(region, chosen.intended) } : undefined,
    });
  }
  const ok = rows.filter(r => !r.failed);
  const q = (arr, f) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(f * (s.length - 1) + 0.5))] : null; };
  const nums = key => ok.map(r => r[key]);
  const sum = {
    config: { n: cfg.n, holes: cfg.holes || 0, lengths: cfg.lengths, weights: cfg.weights, seeds: cfg.seeds, seedBase: cfg.seedBase, cap: cfg.cap, tilingCap: cfg.tilingCap, attempts: cfg.attempts },
    generated: ok.length, failed: rows.length - ok.length,
    piecesMedian: q(nums('pieces'), 0.5), piecesRange: [Math.min(...nums('pieces')), Math.max(...nums('pieces'))],
    firstInstanceUnique: ok.filter(r => r.solutions === 1).length,
    firstInstanceSolutions: { median: q(nums('solutions'), 0.5), p90: q(nums('solutions'), 0.9), max: Math.max(...nums('solutions')), capped: ok.filter(r => r.solutionsCapped).length },
    tilingsIgnoringArrows: { median: q(nums('tilingsIgnoringArrows'), 0.5), p90: q(nums('tilingsIgnoringArrows'), 0.9), capped: ok.filter(r => r.tilingsCapped).length },
    arrowRuleBites: ok.filter(r => r.tilingsIgnoringArrows > r.solutions).length,
    arrowRuleMakesUnique: ok.filter(r => r.solutions === 1 && r.tilingsIgnoringArrows > 1).length,
    solvedFraction: { median: q(ok.map(r => r.solutions / Math.max(1, r.tilingsIgnoringArrows)), 0.5) },
    nodesAll: { median: q(nums('nodesAll'), 0.5), p90: q(nums('nodesAll'), 0.9), max: Math.max(...nums('nodesAll')) },
    nodesFirst: { median: q(nums('nodesFirst'), 0.5), p90: q(nums('nodesFirst'), 0.9), max: Math.max(...nums('nodesFirst')) },
    leafOnlyNodes: { median: q(nums('leafOnlyNodes'), 0.5), p90: q(nums('leafOnlyNodes'), 0.9), max: Math.max(...nums('leafOnlyNodes')) },
    leafOnlyCountMatches: ok.filter(r => r.leafOnlyCount === r.solutions).length,
    rotation: { unique: ok.filter(r => r.rotationSolutions === 1).length, median: q(nums('rotationSolutions'), 0.5), capped: ok.filter(r => r.rotationCapped).length, aborted: ok.filter(r => r.rotationAborted).length },
    keyLast: { applicable: ok.filter(r => r.keyLast).length, unique: ok.filter(r => r.keyLast && r.keyLast.count === 1).length, median: q(ok.filter(r => r.keyLast).map(r => r.keyLast.count), 0.5) },
    givensForUnique: { zero: ok.filter(r => r.givensForUnique === 0).length, median: q(nums('givensForUnique'), 0.5), p90: q(nums('givensForUnique'), 0.9), max: Math.max(...nums('givensForUnique')), allReachedOne: ok.every(r => r.givensFinalCount === 1) },
    uniqueWithinAttempts: ok.filter(r => r.uniqueWithinAttempts).length,
    attemptsUsed: { median: q(nums('attemptsUsed'), 0.5), max: Math.max(...nums('attemptsUsed')) },
    playDepth: { median: q(nums('playDepth'), 0.5), max: Math.max(...nums('playDepth')), allSolved: ok.every(r => r.playSolved) },
    ms: Date.now() - t0,
  };
  return { summary: sum, rows };
}

// ---------------------------------------------------------------------------------------------
if (require.main === module) {
  const T0 = Date.now();
  const lib23 = [...shapesOfLength(2), ...shapesOfLength(3)];
  const lib234 = [...lib23, ...shapesOfLength(4)];
  const result = {
    agent: 'P05-EXACT', node: process.version, quick: QUICK,
    command: 'node research\\r002\\puzzles\\exact_cover.cjs' + (QUICK ? ' --quick' : ''),
    shapeCounts: { len2: shapesOfLength(2).length, len3: shapesOfLength(3).length, len4: shapesOfLength(4).length, len5: shapesOfLength(5).length,
      rotClassesLen2: new Set(shapesOfLength(2).map(rotClass)).size, rotClassesLen3: new Set(shapesOfLength(3).map(rotClass)).size,
      rotClassesLen4: new Set(shapesOfLength(4).map(rotClass)).size },
    verification: [], generator: [],
  };
  // F1: every non-empty subset of the 3x3 board, pieces of length 2..4, all multisets with total length |R|.
  const sub3 = [];
  for (let mask = 1; mask < 512; mask++) { const cells = []; for (let c = 0; c < 9; c++) if (mask >> c & 1) cells.push(c); sub3.push(makeRegion(3, cells)); }
  result.verification.push(verifyFamily('F1 all 511 non-empty subsets of 3x3, len 2-4', QUICK ? sub3.slice(0, 80) : sub3, lib234, { allMultisets: true, oracleB: true, leafOnly: true, rotation: true, keyLast: true }));
  console.log(JSON.stringify(result.verification.at(-1)));
  // F2: full 4x4, pieces of length 2..3, all multisets with total length 16.
  result.verification.push(verifyFamily('F2 full 4x4, len 2-3', [rectRegion(4)], lib23, { allMultisets: true, oracleB: false, leafOnly: true, rotation: true, keyLast: true }));
  console.log(JSON.stringify(result.verification.at(-1)));
  // F3: 4x3 and 3x4 rectangles inside a 4x4 board, len 2..4, every multiset that has >=1 tiling.
  if (!QUICK) {
    const f3 = [rectRegion(4, 4, 3), rectRegion(4, 3, 4)];
    result.verification.push(verifyFamily('F3 4x3 and 3x4 inside 4x4, len 2-4', f3, lib234, { allMultisets: false, oracleB: true, leafOnly: true, rotation: true, keyLast: true }));
    console.log(JSON.stringify(result.verification.at(-1)));
  }
  const W = { 2: 1, 3: 3, 4: 3, 5: 2 };
  const gens = QUICK
    ? [{ n: 5, lengths: [2, 3, 4], weights: W, seeds: 10, seedBase: 5000, cap: 1000, tilingCap: 5000, attempts: 20, rotNodeLimit: 2e5 }]
    : [
      { n: 4, lengths: [2, 3, 4], weights: W, seeds: 100, seedBase: 4000, cap: 1000, tilingCap: 5000, attempts: 50, rotNodeLimit: 2e5 },
      { n: 5, lengths: [2, 3, 4], weights: W, seeds: 80, seedBase: 5000, cap: 1000, tilingCap: 5000, attempts: 50, rotNodeLimit: 2e5 },
      { n: 5, lengths: [3, 4, 5], weights: W, seeds: 80, seedBase: 5500, cap: 1000, tilingCap: 5000, attempts: 50, rotNodeLimit: 2e5 },
      { n: 6, lengths: [2, 3, 4], weights: W, seeds: 30, seedBase: 6000, cap: 1000, tilingCap: 5000, attempts: 50, rotNodeLimit: 2e5 },
      { n: 6, holes: 4, lengths: [2, 3, 4], weights: W, seeds: 30, seedBase: 6600, cap: 1000, tilingCap: 5000, attempts: 50, rotNodeLimit: 2e5 },
    ];
  for (const g of gens) {
    const r = generatorStudy(g);
    result.generator.push(r);
    console.log(JSON.stringify(r.summary));
  }
  result.totalMs = Date.now() - T0;
  result.totalMismatches = result.verification.reduce((s, v) => s + v.mismatchCount, 0);
  console.log('totalMismatches', result.totalMismatches, 'totalMs', result.totalMs);
  if (!QUICK) { fs.writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n'); console.log('wrote', OUT); }
}

module.exports = { shapesOfLength, rotClass, makeRegion, rectRegion, placementsOf, solvePacking, oracleA, oracleB, randomAcyclicTiling, generatorStudy, splitmix32 };
