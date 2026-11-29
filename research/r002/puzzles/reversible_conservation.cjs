'use strict';
// P05-REV (R002): reversible, token-conserving arrow puzzle families analysed with permutation groups.
// Isolated research prototype. Never imported by production code.
// Reproduce: node research\r002\puzzles\reversible_conservation.cjs
//   optional: --no-big (skip Schreier-Sims on 16..36-point groups), --m10 (add the 10-point exhaustive BFS, ~4 min),
//             --quick (smoke test; writes nothing), --big-only (Schreier-Sims timing probe; writes nothing)
// Writes research\r002\puzzles\results_reversible_conservation.json
const fs = require('fs');
const path = require('path');

const ARGS = new Set(process.argv.slice(2));
const OUT = path.join(__dirname, 'results_reversible_conservation.json');
const T0 = Date.now();
const log = (...a) => console.log(...a);

// ---------- deterministic PRNG (splitmix32-style, own copy) ----------
function splitmix32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return z / 4294967296;
  };
}

// ---------- permutations: p[x] = image of x; mul(p,q) = "p then q" ----------
const idPerm = n => Array.from({ length: n }, (_, i) => i);
const mul = (p, q) => p.map(x => q[x]);
const inv = p => { const r = new Array(p.length); for (let i = 0; i < p.length; i++) r[p[i]] = i; return r; };
const isId = p => { for (let i = 0; i < p.length; i++) if (p[i] !== i) return false; return true; };
function cycleCount(p) {
  const seen = new Uint8Array(p.length); let c = 0;
  for (let i = 0; i < p.length; i++) if (!seen[i]) { c++; let j = i; while (!seen[j]) { seen[j] = 1; j = p[j]; } }
  return c;
}
const sign = p => ((p.length - cycleCount(p)) % 2 === 0 ? 1 : -1);
function cyclePerm(n, seg) { const p = idPerm(n); for (let i = 0; i < seg.length; i++) p[seg[i]] = seg[(i + 1) % seg.length]; return p; }

// ---------- deterministic Schreier-Sims (Sims 1970; incremental form as in Seress 2003 ch.4) ----------
function schreierSims(n, gens) {
  const base = [], sg = [], trans = [];
  let schreierGensSifted = 0;
  const gensAt = i => sg.filter(g => g.lvl >= i).map(g => g.p);
  function orbitTrans(i) {
    const b = base[i], S = gensAt(i), id = idPerm(n);
    const T = new Map([[b, { u: id, ui: id }]]), queue = [b];
    for (let q = 0; q < queue.length; q++) {
      const beta = queue[q], u = T.get(beta).u;
      for (const s of S) {
        const g = s[beta];
        if (!T.has(g)) { const w = mul(u, s); T.set(g, { u: w, ui: inv(w) }); queue.push(g); }
      }
    }
    return T;
  }
  for (const g of gens) {
    if (isId(g)) continue;
    let lvl = 0;
    while (lvl < base.length && g[base[lvl]] === base[lvl]) lvl++;
    if (lvl === base.length) { base.push(g.findIndex((x, k) => x !== k)); trans.push(null); }
    sg.push({ p: g.slice(), lvl });
  }
  for (let i = 0; i < base.length; i++) trans[i] = orbitTrans(i);
  let i = base.length - 1;
  while (i >= 0) {
    trans[i] = orbitTrans(i);
    const S = gensAt(i);
    let added = false;
    outer: for (const [beta, { u }] of trans[i]) {
      for (const s of S) {
        const h = mul(mul(u, s), trans[i].get(s[beta]).ui);
        schreierGensSifted++;
        let r = h, j = i + 1;
        while (j < base.length) { const t = trans[j].get(r[base[j]]); if (!t) break; r = mul(r, t.ui); j++; }
        if (j < base.length || !isId(r)) {
          if (j === base.length) { base.push(r.findIndex((x, k) => x !== k)); trans.push(null); }
          sg.push({ p: r, lvl: j });
          for (let l = i + 1; l <= j; l++) trans[l] = orbitTrans(l);
          i = j; added = true; break outer;
        }
      }
    }
    if (!added) i--;
  }
  let order = 1n;
  for (const T of trans) order *= BigInt(T.size);
  function sift(g) {
    let r = g;
    for (let j = 0; j < base.length; j++) { const t = trans[j].get(r[base[j]]); if (!t) return { r, j }; r = mul(r, t.ui); }
    return { r, j: base.length };
  }
  const contains = g => { const { r, j } = sift(g); return j === base.length && isId(r); };
  function random(rnd) {
    let g = idPerm(n);
    for (let j = base.length - 1; j >= 0; j--) { const vals = [...trans[j].values()]; g = mul(g, vals[Math.floor(rnd() * vals.length)].u); }
    return g;
  }
  return { n, base, order, strongGens: sg.length, schreierGensSifted, basicOrbitSizes: trans.map(T => T.size), contains, random };
}
const factBig = k => { let r = 1n; for (let i = 2n; i <= BigInt(k); i++) r *= i; return r; };
function orbitsOf(n, gens) {
  const parent = idPerm(n);
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (const g of gens) for (let x = 0; x < n; x++) { const a = find(x), b = find(g[x]); if (a !== b) parent[a] = b; }
  const groups = new Map();
  for (let x = 0; x < n; x++) { const r = find(x); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(x); }
  return [...groups.values()];
}
function identify(n, ss, gens) {
  const orbits = orbitsOf(n, gens).filter(o => o.length > 1);
  const moved = orbits.reduce((s, o) => s + o.length, 0);
  const allEven = gens.every(g => sign(g) === 1);
  let label = 'other';
  if (orbits.length === 1) {
    const m = orbits[0].length;
    if (ss.order === factBig(m)) label = 'Sym(' + m + ')';
    else if (ss.order * 2n === factBig(m)) label = 'Alt(' + m + ')';
  }
  return { movedPoints: moved, orbitSizes: orbits.map(o => o.length), allGeneratorsEven: allEven, label };
}

// ---------- permutation ranking (Lehmer code), m <= 12 ----------
const FACT = [1]; for (let i = 1; i <= 12; i++) FACT[i] = FACT[i - 1] * i;
function rankPerm(a) {
  const m = a.length; let r = 0;
  for (let i = 0; i < m; i++) { let c = 0; const ai = a[i]; for (let j = i + 1; j < m; j++) if (a[j] < ai) c++; r += c * FACT[m - 1 - i]; }
  return r;
}
function unrankPerm(r, m) {
  const avail = idPerm(m), a = new Array(m);
  for (let i = 0; i < m; i++) { const f = FACT[m - 1 - i], q = Math.floor(r / f); r -= q * f; a[i] = avail.splice(q, 1)[0]; }
  return a;
}
// arrangement arr[pos] = token. Forward shift along seg: token at seg[i] moves to seg[i+1], last wraps to seg[0].
function shiftFwd(arr, seg) { const r = arr.slice(), k = seg.length; for (let i = 0; i < k; i++) r[seg[(i + 1) % k]] = arr[seg[i]]; return r; }
function shiftBack(arr, seg) { const r = arr.slice(), k = seg.length; for (let i = 0; i < k; i++) r[seg[i]] = arr[seg[(i + 1) % k]]; return r; }

// ---------- boards ----------
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // R D L U
const DIRN = 'RDLU';
function shape(name, w, h, pred = () => true) {
  const cells = [], index = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pred(x, y)) { index.set(x + ',' + y, cells.length); cells.push([x, y]); }
  const ahead = cells.map(([x, y]) => DIRS.map(([dx, dy]) => {
    const out = []; let cx = x + dx, cy = y + dy;
    while (index.has(cx + ',' + cy)) { out.push(index.get(cx + ',' + cy)); cx += dx; cy += dy; }
    return out;
  }));
  return { name, w, h, cells, index, ahead, m: cells.length };
}
const ringPred = (w, h) => (x, y) => x === 0 || y === 0 || x === w - 1 || y === h - 1;
const plusPred = c => (x, y) => x === c || y === c;
function pivotSeg(sh, x, y, dir, k) {
  const [dx, dy] = DIRS['RDLU'.indexOf(dir)], seg = [];
  for (let i = 0; i < k; i++) { const key = (x + i * dx) + ',' + (y + i * dy); if (!sh.index.has(key)) throw Error('pivot leaves track'); seg.push(sh.index.get(key)); }
  return seg;
}
function loopPivots(w, h) {
  const p = [];
  for (let y = 0; y < h; y++) p.push([0, y, 'R', w]);
  for (let x = 0; x < w; x++) p.push([x, 0, 'D', h]);
  return p;
}

// ---------- Variant A: fixed floor pivots (state-independent position permutations) ----------
function instanceA(name, sh, pivots) {
  const segs = pivots.map(([x, y, d, k]) => pivotSeg(sh, x, y, d, k));
  return { name, sh, pivots, segs, gens: segs.map(s => cyclePerm(sh.m, s)) };
}
function bfsGroup(m, segs, mode) {
  // mode 'fwd': distance-to-solved when only forward taps are allowed (BFS from solved over inverse taps)
  // mode 'both': forward and inverse taps allowed (undirected Cayley graph)
  const N = FACT[m], dist = new Int8Array(N).fill(-1), queue = new Int32Array(N);
  let head = 0, tail = 0;
  const r0 = rankPerm(idPerm(m)); dist[r0] = 0; queue[tail++] = r0;
  while (head < tail) {
    const r = queue[head++], a = unrankPerm(r, m), d = dist[r];
    for (const s of segs) {
      const nexts = mode === 'fwd' ? [shiftBack(a, s)] : [shiftBack(a, s), shiftFwd(a, s)];
      for (const b of nexts) { const rb = rankPerm(b); if (dist[rb] < 0) { dist[rb] = d + 1; queue[tail++] = rb; } }
    }
  }
  const hist = [];
  for (let i = 0; i < tail; i++) { const d = dist[queue[i]]; hist[d] = (hist[d] || 0) + 1; }
  return { dist, reached: tail, diameter: hist.length - 1, histogram: hist };
}
function bfsColour(target, segs, mode) {
  const dist = new Map([[target, 0]]), q = [target];
  for (let i = 0; i < q.length; i++) {
    const s = q[i], a = s.split(''), d = dist.get(s);
    for (const seg of segs) {
      const nexts = mode === 'fwd' ? [shiftBack(a, seg)] : [shiftBack(a, seg), shiftFwd(a, seg)];
      for (const b of nexts) { const k = b.join(''); if (!dist.has(k)) { dist.set(k, d + 1); q.push(k); } }
    }
  }
  const hist = [];
  for (const d of dist.values()) hist[d] = (hist[d] || 0) + 1;
  return { dist, reached: dist.size, diameter: hist.length - 1, histogram: hist };
}
function multisetPerms(str) {
  const out = [], a = str.split('').sort();
  const rec = (pre, rest) => {
    if (!rest.length) { out.push(pre); return; }
    for (let i = 0; i < rest.length; i++) { if (i && rest[i] === rest[i - 1]) continue; rec(pre + rest[i], rest.slice(0, i).concat(rest.slice(i + 1))); }
  };
  rec('', a);
  return out;
}
// Coloured solvability: exact poly-time rule when G contains every 3-cycle on each of its orbits
// (i.e. G >= product of Alt(O_i)); otherwise returns null (caller must fall back to bounded search).
function colouredSolver(ss, n, gens) {
  const orbits = orbitsOf(n, gens);
  const fullAlt = orbits.every(o => o.length < 3 || o.slice(2).every(c => ss.contains(cyclePerm(n, [o[0], o[1], c]))));
  return {
    fullAlt,
    solvable(s, t) { // s,t: arrays of colours; returns true/false, or null if undecidable by this rule
      for (const o of orbits) {
        const a = o.map(p => s[p]).sort().join(''), b = o.map(p => t[p]).sort().join('');
        if (a !== b) return false;
      }
      if (!fullAlt) return null;
      // build arrangement pi with t[p] = s[pi(p)] (orbit-wise canonical matching), then fix parity per orbit
      const pi = idPerm(n), flips = [];
      for (const o of orbits) {
        const pool = new Map();
        for (const p of o) { if (!pool.has(s[p])) pool.set(s[p], []); pool.get(s[p]).push(p); }
        for (const p of o) pi[p] = pool.get(t[p]).shift();
        const byCol = new Map(); let pair = null;
        for (const p of o) { if (byCol.has(t[p])) { pair = [byCol.get(t[p]), p]; break; } byCol.set(t[p], p); }
        if (pair) flips.push(pair);
      }
      for (let mask = 0; mask < (1 << flips.length); mask++) {
        let q = pi.slice();
        flips.forEach(([u, v], i) => { if (mask & (1 << i)) { const w = q[u]; q[u] = q[v]; q[v] = w; } });
        if (ss.contains(q)) return true;
      }
      return false;
    }
  };
}

// ---------- statistics ----------
function spearman(xs, ys) {
  const rank = v => {
    const idx = v.map((x, i) => i).sort((a, b) => v[a] - v[b]), r = new Float64Array(v.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k]] = avg; i = j + 1; }
    return r;
  };
  const rx = rank(xs), ry = rank(ys), n = xs.length;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += rx[i]; my += ry[i]; } mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = rx[i] - mx, b = ry[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return +(sxy / Math.sqrt(sxx * syy)).toFixed(4);
}
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

// ======================= Section 1: Variant A (fixed pivots) =======================
const results = { meta: {}, literatureChecked: [], variantA: [], variantA_big: [], colouredA: [], scrambleA: {}, proxiesA: {}, variantBC: [], scrambleC: {}, fredkin: [], uniformSampling: {} };
results.meta = {
  agent: 'P05-REV', node: process.version, started: new Date().toISOString(),
  command: 'node research\\r002\\puzzles\\reversible_conservation.cjs' + (process.argv.length > 2 ? ' ' + process.argv.slice(2).join(' ') : ''),
  conventions: 'arr[pos]=token; tap = cyclic shift of tokens one step along the pivot ray segment; distances are tap counts'
};

const sh33 = shape('3x3', 3, 3), sh23 = shape('2x3', 3, 2), sh24 = shape('2x4', 4, 2), sh25 = shape('2x5', 5, 2);
const ring8 = shape('ring3x3', 3, 3, ringPred(3, 3)), plus5 = shape('plus5', 5, 5, plusPred(2));
const smallA = [
  instanceA('rows3 (3x3, 3 row pivots k=3)', sh33, [[0, 0, 'R', 3], [0, 1, 'R', 3], [0, 2, 'R', 3]]),
  instanceA('loop2x3 (rows k=3, cols k=2)', sh23, loopPivots(3, 2)),
  instanceA('ring8 2 pivots k=3', ring8, [[0, 0, 'R', 3], [2, 0, 'D', 3]]),
  instanceA('ring8 4 corner pivots k=3', ring8, [[0, 0, 'R', 3], [2, 0, 'D', 3], [2, 2, 'L', 3], [0, 2, 'U', 3]]),
  instanceA('loop3 partial (rows0,1 cols0,1 k=3)', sh33, [[0, 0, 'R', 3], [0, 1, 'R', 3], [0, 0, 'D', 3], [1, 0, 'D', 3]]),
  instanceA('loop2x4 (rows k=4, cols k=2)', sh24, loopPivots(4, 2)),
  instanceA('plus5 (row k=5, col k=5)', plus5, [[0, 2, 'R', 5], [2, 0, 'D', 5]]),
  instanceA('loop3 (3x3 Loopover-style, k=3)', sh33, loopPivots(3, 3))
];
if (ARGS.has('--m10')) smallA.push(instanceA('loop2x5 (rows k=5, cols k=2)', sh25, loopPivots(5, 2)));
if (ARGS.has('--big-only')) smallA.length = 0;

const keep = {};
for (const inst of smallA) {
  const t = Date.now(), m = inst.sh.m;
  const ss = schreierSims(m, inst.gens);
  const id = identify(m, ss, inst.gens);
  const tSS = Date.now() - t;
  const fwd = bfsGroup(m, inst.segs, 'fwd');
  const both = bfsGroup(m, inst.segs, 'both');
  // exhaustive membership agreement over ALL m! arrangements (sift vs BFS reachability)
  let mismatch = 0, oddReached = 0;
  for (let r = 0; r < FACT[m]; r++) {
    const a = unrankPerm(r, m), inG = ss.contains(a), reached = fwd.dist[r] >= 0;
    if (inG !== reached) mismatch++;
    if (reached && sign(a) < 0) oddReached++;
    if (reached !== (both.dist[r] >= 0)) mismatch++;
  }
  const row = {
    name: inst.name, positions: m, pivots: inst.pivots.map(p => p.join('')), generatorCycleLengths: inst.segs.map(s => s.length),
    schreierSims: { order: ss.order.toString(), base: ss.base, basicOrbitSizes: ss.basicOrbitSizes, strongGens: ss.strongGens, schreierGensSifted: ss.schreierGensSifted, ms: tSS },
    structure: id,
    bfs: { arrangementsEnumerated: FACT[m], reachedFwd: fwd.reached, reachedBoth: both.reached, godsNumberFwdTaps: fwd.diameter, godsNumberWithInverseTaps: both.diameter, histFwd: fwd.histogram, histBoth: both.histogram },
    orderEqualsBfs: ss.order.toString() === String(fwd.reached),
    membershipMismatches: mismatch, oddPermutationsReached: oddReached, ms: Date.now() - t
  };
  results.variantA.push(row);
  keep[inst.name] = { inst, ss, fwd, both };
  log('[A]', inst.name, '| |G|=' + row.schreierSims.order, id.label, 'orbits=' + JSON.stringify(id.orbitSizes), 'allEven=' + id.allGeneratorsEven,
    '| BFS reached=' + fwd.reached + '/' + FACT[m], 'God(fwd)=' + fwd.diameter, 'God(both)=' + both.diameter, 'mismatch=' + mismatch, 'oddReached=' + oddReached, (Date.now() - t) + 'ms');
}

// Big instances: Schreier-Sims only (BFS infeasible)
if (!ARGS.has('--no-big')) {
  const big = [
    instanceA('loop4 (4x4 Loopover-style, k=4)', shape('4x4', 4, 4), loopPivots(4, 4)),
    instanceA('loop5 (5x5 Loopover-style, k=5)', shape('5x5', 5, 5), loopPivots(5, 5)),
    instanceA('loop6 (6x6 Loopover-style, k=6)', shape('6x6', 6, 6), loopPivots(6, 6)),
    instanceA('ring16 (5x5 border, 4 corner pivots k=5)', shape('ring5x5', 5, 5, ringPred(5, 5)), [[0, 0, 'R', 5], [4, 0, 'D', 5], [4, 4, 'L', 5], [0, 4, 'U', 5]]),
    instanceA('loop4 rows-only (k=4)', shape('4x4', 4, 4), [[0, 0, 'R', 4], [0, 1, 'R', 4], [0, 2, 'R', 4], [0, 3, 'R', 4]]),
    instanceA('4x4 short rays (k=3 pivots at x=0 rows, y=0 cols)', shape('4x4', 4, 4), [0, 1, 2, 3].map(y => [0, y, 'R', 3]).concat([0, 1, 2, 3].map(x => [x, 0, 'D', 3])))
  ];
  for (const inst of big) {
    const t = Date.now(), m = inst.sh.m;
    const ss = schreierSims(m, inst.gens), id = identify(m, ss, inst.gens);
    const rnd = splitmix32(4242);
    let sampleOk = 0; for (let i = 0; i < 200; i++) if (ss.contains(ss.random(rnd))) sampleOk++;
    const row = { name: inst.name, positions: m, generatorCycleLengths: inst.segs.map(s => s.length), order: ss.order.toString(), orderDigits: ss.order.toString().length, structure: id, baseLength: ss.base.length, strongGens: ss.strongGens, schreierGensSifted: ss.schreierGensSifted, randomElementsSelfMember: sampleOk + '/200', ms: Date.now() - t };
    results.variantA_big.push(row);
    log('[A-big]', inst.name, '|G|=' + row.order, id.label, 'orbits=' + JSON.stringify(id.orbitSizes), 'allEven=' + id.allGeneratorsEven, 'base=' + ss.base.length, 'SG=' + ss.strongGens, 'sifted=' + ss.schreierGensSifted, (Date.now() - t) + 'ms');
  }
}
if (ARGS.has('--big-only')) { log('big-only: done, nothing written'); process.exit(0); }

// Coloured goals: exhaustive check of the poly-time coloured solver against BFS over every colouring of the multiset
const colourCases = [
  { key: 'loop3 (3x3 Loopover-style, k=3)', target: [0, 1, 2, 1, 2, 0, 2, 0, 1].map(c => 'abc'[c]).join(''), note: 'Latin-square colouring (x+y) mod 3' },
  { key: 'ring8 4 corner pivots k=3', target: 'aabbccdd', note: '4 colours x 2' },
  { key: 'loop2x3 (rows k=3, cols k=2)', target: 'abcabc', note: '3 colours x 2' },
  { key: 'rows3 (3x3, 3 row pivots k=3)', target: 'aabbbcccc', note: 'rows only (three disjoint 3-cycles; abelian)' },
  { key: 'loop2x4 (rows k=4, cols k=2)', target: 'aabbccdd', note: '4 colours x 2' },
  { key: 'plus5 (row k=5, col k=5)', target: 'aabbcccdd', note: '4 colours' },
  { key: 'loop3 (3x3 Loopover-style, k=3)', target: 'abcdefghi', note: 'all distinct (labelled): parity matters' }
];
for (const cc of colourCases) {
  const { inst, ss } = keep[cc.key], m = inst.sh.m, t = Date.now();
  const fwd = bfsColour(cc.target, inst.segs, 'fwd'), both = bfsColour(cc.target, inst.segs, 'both');
  const solver = colouredSolver(ss, m, inst.gens);
  const all = multisetPerms(cc.target);
  let agree = 0, disagree = 0, undecided = 0;
  for (const s of all) {
    const v = solver.solvable(s.split(''), cc.target.split(''));
    if (v === null) { undecided++; continue; }
    if (v === fwd.dist.has(s)) agree++; else disagree++;
  }
  const row = { instance: cc.key, target: cc.target, note: cc.note, colouringsOfMultiset: all.length, reachable: fwd.reached, godsNumberFwdTaps: fwd.diameter, godsNumberWithInverseTaps: both.diameter, histFwd: fwd.histogram, solverRuleApplicable: solver.fullAlt, solverAgree: agree, solverDisagree: disagree, solverUndecided: undecided, ms: Date.now() - t };
  results.colouredA.push(row);
  keep['col:' + cc.key + ':' + cc.target] = fwd;
  log('[A-colour]', cc.key, cc.target, '| reachable ' + fwd.reached + '/' + all.length, 'God(fwd)=' + fwd.diameter, 'God(both)=' + both.diameter, 'rule=' + solver.fullAlt, 'agree=' + agree, 'disagree=' + disagree, 'undecided=' + undecided);
}

// Scramble-by-random-taps experiment (true distance via exact BFS tables)
function scrambleStats(sampleFn, distFn, Ls, samples, seed) {
  const rnd = splitmix32(seed), out = [];
  for (const L of Ls) {
    const ds = [];
    for (let i = 0; i < samples; i++) ds.push(distFn(sampleFn(L, rnd)));
    const h = []; for (const d of ds) h[d] = (h[d] || 0) + 1;
    out.push({ L, mean: +mean(ds).toFixed(3), zero: ds.filter(d => d === 0).length, max: Math.max(...ds), hist: Array.from(h, x => x || 0) });
  }
  return out;
}
const LS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 30, 50];
{
  const { inst, fwd } = keep['loop3 (3x3 Loopover-style, k=3)'];
  const walk = (L, rnd) => { let a = idPerm(9); for (let i = 0; i < L; i++) a = shiftFwd(a, inst.segs[Math.floor(rnd() * inst.segs.length)]); return a; };
  results.scrambleA.loop3_labelled = { samplesPerL: 2000, seed: 7, uniformMean: +(fwd.histogram.reduce((s, c, d) => s + c * d, 0) / fwd.reached).toFixed(3), godsNumber: fwd.diameter, rows: scrambleStats(walk, a => fwd.dist[rankPerm(a)], LS, 2000, 7) };
  const colT = 'abcbcacab', cf = keep['col:loop3 (3x3 Loopover-style, k=3):' + colT];
  const walkC = (L, rnd) => { let a = colT.split(''); for (let i = 0; i < L; i++) a = shiftFwd(a, inst.segs[Math.floor(rnd() * inst.segs.length)]); return a.join(''); };
  results.scrambleA.loop3_latin_colours = { samplesPerL: 2000, seed: 8, uniformMean: +(cf.histogram.reduce((s, c, d) => s + c * d, 0) / cf.reached).toFixed(3), godsNumber: cf.diameter, rows: scrambleStats(walkC, s => cf.dist.get(s), LS, 2000, 8) };
  for (const [k, v] of Object.entries(results.scrambleA)) log('[A-scramble]', k, 'uniformMean=' + v.uniformMean, 'God=' + v.godsNumber, v.rows.map(r => 'L' + r.L + ':' + r.mean + '/z' + r.zero).join(' '));

  // Uniform sampling from the group via BSGS (guaranteed-solvable generator without random walks)
  const ss = keep['loop3 (3x3 Loopover-style, k=3)'].ss, rnd = splitmix32(99), N = 20000, h = [];
  for (let i = 0; i < N; i++) { const d = fwd.dist[rankPerm(ss.random(rnd))]; h[d] = (h[d] || 0) + 1; }
  const exact = fwd.histogram.map(c => +(c / fwd.reached).toFixed(4)), emp = Array.from(h, c => +((c || 0) / N).toFixed(4));
  const tv = +(0.5 * exact.reduce((s, p, d) => s + Math.abs(p - (emp[d] || 0)), 0)).toFixed(4);
  results.uniformSampling = { instance: 'loop3', samples: N, seed: 99, exactDistanceDistribution: exact, sampledDistanceDistribution: emp, totalVariation: tv };
  log('[A-uniform]', 'BSGS uniform sampling TV distance vs exact distribution =', tv);

  // Difficulty proxies vs true optimal distance over ALL reachable labelled states of loop3
  const ds = [], dsB = [], ham = [], tor = [], trn = [];
  for (let r = 0; r < FACT[9]; r++) {
    if (fwd.dist[r] < 0) continue;
    const a = unrankPerm(r, 9);
    ds.push(fwd.dist[r]); dsB.push(keep['loop3 (3x3 Loopover-style, k=3)'].both.dist[r]);
    let hm = 0, tm = 0;
    for (let p = 0; p < 9; p++) {
      if (a[p] !== p) hm++;
      const dx = Math.abs((p % 3) - (a[p] % 3)), dy = Math.abs(Math.floor(p / 3) - Math.floor(a[p] / 3));
      tm += Math.min(dx, 3 - dx) + Math.min(dy, 3 - dy);
    }
    ham.push(hm); tor.push(tm); trn.push(9 - cycleCount(a));
  }
  results.proxiesA.loop3 = {
    states: ds.length,
    spearman_fwdDistance: { hamming: spearman(ham, ds), torusManhattanSum: spearman(tor, ds), transpositionDistance: spearman(trn, ds) },
    spearman_bothDistance: { hamming: spearman(ham, dsB), torusManhattanSum: spearman(tor, dsB), transpositionDistance: spearman(trn, dsB) },
    admissibleLowerBound_bothTaps: 'ceil(torusManhattanSum/3) (one tap moves 3 tokens by 1 torus step)',
    lowerBoundViolations: ds.reduce((s, d, i) => s + (Math.ceil(tor[i] / 3) > dsB[i] ? 1 : 0), 0)
  };
  log('[A-proxies]', JSON.stringify(results.proxiesA.loop3));
}

// ======================= Section 2: Variants B and C (state-dependent, arrow heads select the ray) =======================
// C ("controlled ray shift", Fredkin-style control invariance): tapping the arrow at cell c with head d cyclically shifts
//   the tokens strictly AHEAD of c along d (needs >= 2 cells ahead). The tapped arrow stays put -> its head is unchanged ->
//   the move is a bijection of the whole state space and its inverse is the same tap repeated (L-1) times.
// B ("head-driven, self-included"): same, but the segment starts AT c (tapped arrow moves too). Not control-invariant.
function exploreSD(m, moveFn, start) {
  const N = FACT[m], idOf = new Int32Array(N).fill(-1), ranks = [rankPerm(start)], E = [];
  idOf[ranks[0]] = 0;
  for (let q = 0; q < ranks.length; q++) {
    const a = unrankPerm(ranks[q], m);
    for (let c = 0; c < m; c++) {
      const b = moveFn(a, c);
      if (!b) { E.push(-1); continue; }
      const r = rankPerm(b);
      if (idOf[r] < 0) { idOf[r] = ranks.length; ranks.push(r); }
      E.push(idOf[r]);
    }
  }
  const R = ranks.length, indeg = new Int32Array(R + 1);
  for (const t of E) if (t >= 0) indeg[t + 1]++;
  for (let i = 0; i < R; i++) indeg[i + 1] += indeg[i];
  const rev = new Int32Array(indeg[R]), fill = indeg.slice(0, R);
  for (let s = 0; s < R; s++) for (let c = 0; c < m; c++) { const t = E[s * m + c]; if (t >= 0) rev[fill[t]++] = s; }
  const distTo = new Int16Array(R).fill(-1), q2 = [0]; distTo[0] = 0;
  for (let i = 0; i < q2.length; i++) { const t = q2[i]; for (let k = indeg[t]; k < indeg[t + 1]; k++) { const s = rev[k]; if (distTo[s] < 0) { distTo[s] = distTo[t] + 1; q2.push(s); } } }
  const stamp = new Int32Array(R).fill(-1); let collisions = 0;
  for (let c = 0; c < m; c++) for (let s = 0; s < R; s++) { const t = E[s * m + c]; if (t < 0) continue; if (stamp[t] === c) collisions++; else stamp[t] = c; }
  const hist = []; for (let s = 0; s < R; s++) if (distTo[s] >= 0) hist[distTo[s]] = (hist[distTo[s]] || 0) + 1;
  return { R, E, ranks, distTo, canReachStart: q2.length, collisions, hist: Array.from(hist, x => x || 0) };
}
function headsFor(sh, seed) { const rnd = splitmix32(seed); return sh.cells.map(() => Math.floor(rnd() * 4)); }
const QUICK = ARGS.has('--quick');
const shapesBC = QUICK ? [ring8, sh24] : [sh33, plus5, ring8, sh24];
const SEEDS = QUICK ? [1] : [1, 2, 3, 4, 5, 6];
let bestC = null;
for (const sh of shapesBC) for (const seed of SEEDS) {
  const t = Date.now(), m = sh.m, heads = headsFor(sh, 1000 * m + seed), start = idPerm(m);
  const moveC = (a, c) => { const seg = sh.ahead[c][heads[a[c]]]; return seg.length >= 2 ? shiftFwd(a, seg) : null; };
  const moveB = (a, c) => { const ah = sh.ahead[c][heads[a[c]]]; return ah.length >= 1 ? shiftFwd(a, [c, ...ah]) : null; };
  const segsC = [], segsB = [];
  for (let c = 0; c < m; c++) for (let d = 0; d < 4; d++) { const ah = sh.ahead[c][d]; if (ah.length >= 2) segsC.push(ah); if (ah.length >= 1) segsB.push([c, ...ah]); }
  const envC = schreierSims(m, segsC.map(s => cyclePerm(m, s))), envB = schreierSims(m, segsB.map(s => cyclePerm(m, s)));
  const C = exploreSD(m, moveC, start), B = exploreSD(m, moveB, start);
  // exhaustive check of the inverse law in C: tapping the same arrow L times (L = cells ahead) is the identity
  let invLawViolations = 0, invChecks = 0;
  for (let s = 0; s < C.R; s++) {
    const a = unrankPerm(C.ranks[s], m);
    for (let c = 0; c < m; c++) {
      if (C.E[s * m + c] < 0) continue;
      const L = sh.ahead[c][heads[a[c]]].length;
      let x = s; for (let i = 0; i < L; i++) x = C.E[x * m + c];
      let y = s; let firstReturn = 0; do { y = C.E[y * m + c]; firstReturn++; } while (y !== s && firstReturn <= L);
      invChecks++; if (x !== s || firstReturn !== L) invLawViolations++;
    }
  }
  const row = {
    shape: sh.name, tokens: m, seed: 1000 * m + seed, heads: heads.map(h => DIRN[h]).join(''),
    C: { reachable: C.R, canReturnToSolved: C.canReachStart, trapStates: C.R - C.canReachStart, moveCollisions: C.collisions, godsNumberFwdTaps: C.hist.length - 1, hist: C.hist, inverseLawChecks: invChecks, inverseLawViolations: invLawViolations, envelopeOrder: envC.order.toString() },
    B: { reachable: B.R, canReturnToSolved: B.canReachStart, trapStates: B.R - B.canReachStart, trapFraction: +((B.R - B.canReachStart) / B.R).toFixed(4), moveCollisions: B.collisions, envelopeOrder: envB.order.toString() },
    ms: Date.now() - t
  };
  results.variantBC.push(row);
  if (!bestC || C.R > bestC.C.R) bestC = { sh, heads, C, seed: row.seed };
  log('[BC]', sh.name, 'seed=' + row.seed, 'heads=' + row.heads, '| C: R=' + C.R, 'traps=' + row.C.trapStates, 'coll=' + C.collisions, 'God=' + row.C.godsNumberFwdTaps, 'invViol=' + invLawViolations + '/' + invChecks, 'env=' + row.C.envelopeOrder,
    '| B: R=' + B.R, 'traps=' + row.B.trapStates, 'coll=' + B.collisions, 'env=' + row.B.envelopeOrder, (Date.now() - t) + 'ms');
}
{
  const { sh, heads, C, seed } = bestC, m = sh.m;
  const walk = (L, rnd) => {
    let s = 0;
    for (let i = 0; i < L; i++) { const opts = []; for (let c = 0; c < m; c++) if (C.E[s * m + c] >= 0) opts.push(C.E[s * m + c]); s = opts[Math.floor(rnd() * opts.length)]; }
    return s;
  };
  const um = C.hist.reduce((s, c, d) => s + c * d, 0) / C.R;
  results.scrambleC = { shape: sh.name, seed, heads: heads.map(h => DIRN[h]).join(''), reachable: C.R, godsNumber: C.hist.length - 1, uniformMean: +um.toFixed(3), samplesPerL: 2000, walkSeed: 11, rows: scrambleStats(walk, s => C.distTo[s], LS, 2000, 11) };
  log('[C-scramble]', sh.name, 'R=' + C.R, 'uniformMean=' + um.toFixed(3), 'God=' + (C.hist.length - 1), results.scrambleC.rows.map(r => 'L' + r.L + ':' + r.mean + '/z' + r.zero).join(' '));
}

// ======================= Section 3: Fredkin / Toffoli reversible-logic variant =======================
function gatePerm(w, f) { return Array.from({ length: 1 << w }, (_, x) => f(x)); }
const bit = (x, i) => (x >> i) & 1;
const fredkin = (c, a, b) => x => (bit(x, c) && bit(x, a) !== bit(x, b)) ? x ^ (1 << a) ^ (1 << b) : x;
const toffoli = (c1, c2, t) => x => (bit(x, c1) && bit(x, c2)) ? x ^ (1 << t) : x;
const cnot = (c, t) => x => bit(x, c) ? x ^ (1 << t) : x;
const notg = t => x => x ^ (1 << t);
const popc = x => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
function fredkinSet(w) { const g = []; for (let c = 0; c < w; c++) for (let a = 0; a < w; a++) for (let b = a + 1; b < w; b++) if (a !== c && b !== c) g.push(gatePerm(w, fredkin(c, a, b))); return g; }
const fredCases = [
  { name: 'all Fredkin gates, 3 wires', w: 3, gens: fredkinSet(3) },
  { name: 'all Fredkin gates, 4 wires', w: 4, gens: fredkinSet(4) },
  { name: 'all Fredkin gates, 5 wires', w: 5, gens: fredkinSet(5) },
  { name: 'Toffoli+CNOT+NOT, 3 wires', w: 3, gens: [gatePerm(3, toffoli(0, 1, 2)), gatePerm(3, toffoli(0, 2, 1)), gatePerm(3, toffoli(1, 2, 0)), gatePerm(3, cnot(0, 1)), gatePerm(3, cnot(1, 2)), gatePerm(3, cnot(2, 0)), gatePerm(3, notg(0)), gatePerm(3, notg(1)), gatePerm(3, notg(2))] },
  { name: 'Toffoli+CNOT+NOT, 4 wires', w: 4, gens: (() => { const g = []; for (let a = 0; a < 4; a++) { g.push(gatePerm(4, notg(a))); for (let b = 0; b < 4; b++) if (b !== a) { g.push(gatePerm(4, cnot(a, b))); for (let c = b + 1; c < 4; c++) if (c !== a) g.push(gatePerm(4, toffoli(b, c, a))); } } return g; })() }
];
for (const fc of fredCases) {
  const n = 1 << fc.w, ss = schreierSims(n, fc.gens), orbits = orbitsOf(n, fc.gens);
  const weightPreserving = fc.gens.every(g => g.every((y, x) => popc(y) === popc(x)));
  const orbitWeights = orbits.map(o => [...new Set(o.map(popc))]);
  const row = { name: fc.name, wires: fc.w, degree: n, generators: fc.gens.length, order: ss.order.toString(), orbitSizes: orbits.map(o => o.length), orbitWeights, hammingWeightConserved: weightPreserving, allGeneratorsEven: fc.gens.every(g => sign(g) === 1) };
  results.fredkin.push(row);
  log('[Fredkin]', fc.name, '|G|=' + row.order, 'orbits=' + JSON.stringify(row.orbitSizes), 'weights=' + JSON.stringify(orbitWeights), 'weightConserved=' + weightPreserving, 'allEven=' + row.allGeneratorsEven);
}

results.meta.totalMs = Date.now() - T0;
results.meta.finished = new Date().toISOString();
if (!QUICK) fs.writeFileSync(OUT, JSON.stringify(results, (k, v) => (v instanceof Int8Array || v instanceof Int16Array ? undefined : v), 1));
log(QUICK ? 'quick mode: results NOT written' : 'wrote ' + path.relative(process.cwd(), OUT), 'in', results.meta.totalMs, 'ms');
