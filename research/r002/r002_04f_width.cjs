'use strict';
/**
 * R002-04F  Width parameters and separators of the 1,000 shipped rules-1 blocker graphs.
 * Isolated research script; it only reads production modules (engine.js, dna.js, levels.js).
 *
 * Graph: G = undirected underlying graph of Engine.compile(n, paths).blockers
 *        ({id, b} is an edge iff b is in blockers[id], i.e. arrow b occupies a cell of id's escape ray).
 * Per level: treewidth (min-degree / min-fill elimination upper bounds, degeneracy and MMD+(min-d)
 * contraction lower bounds, exact pruned subset DP with time/state caps), exact pathwidth (= vertex
 * separation number, pruned subset DP), exact minimum 1/2-balanced vertex separator (enumeration by size),
 * exact number of order ideals (= reachable rules-1 removal states) by a frontier DP along a linear layout,
 * plus PuzzleDNA's existing Dilworth width / height (reused, not re-derived).
 * Then: Spearman, partial Spearman (controls: arrow count; arrow count + DNA features) with bootstrap 95%
 * CIs against the existing difficulty PROXIES (no human difficulty data exists), and family-grouped CV.
 *
 * Reproduce:  node .work\swarm\slot.cjs cpu --tag A04F --timeout 30 -- node research\r002\r002_04f_width.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const D = require('../../app/src/main/assets/dna.js');
const { splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const SEED = 0xA04F;
// A04F_BOOT / A04F_LIMIT only shrink quick smoke runs; the reported run uses the defaults.
const BOOT = Number(process.env.A04F_BOOT || 2000);
const LIMIT = Number(process.env.A04F_LIMIT || 0);
const TW_TIME_MS = 4000, PW_TIME_MS = 4000, SEP_TIME_MS = 4000, STATE_CAP = 4000000;
const OUT = path.resolve(__dirname, 'results_r002_04f_width.json');
const t0 = performance.now();

// ------------------------------------------------------------------------------------------------
// Bit helpers (graphs with <= 30 vertices are stored as Int32 adjacency masks)
// ------------------------------------------------------------------------------------------------
function popcount(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
const lowBit = m => 31 - Math.clz32(m & -m);
function nbhd(adj, X) { let r = 0, m = X; while (m) { const b = m & -m; r |= adj[31 - Math.clz32(b)]; m ^= b; } return r; }
function componentOf(adj, start, within) {
  let comp = 1 << start, frontier = comp;
  while (frontier) { const nb = nbhd(adj, frontier) & within & ~comp; comp |= nb; frontier = nb; }
  return comp;
}
function components(adj, within) {
  const out = []; let rest = within;
  while (rest) { const c = componentOf(adj, lowBit(rest), within); out.push(c); rest &= ~c; }
  return out;
}
function induced(adj, mask) {
  const verts = []; for (let m = mask; m; m &= m - 1) verts.push(lowBit(m));
  const pos = new Map(verts.map((v, i) => [v, i]));
  const sub = new Int32Array(verts.length);
  verts.forEach((v, i) => { for (let m = adj[v] & mask; m; m &= m - 1) sub[i] |= 1 << pos.get(lowBit(m)); });
  return { sub, verts };
}

// ------------------------------------------------------------------------------------------------
// Treewidth bounds
// ------------------------------------------------------------------------------------------------
function greedyElimination(adj0, k, mode) {
  const adj = Int32Array.from(adj0);
  let alive = k >= 31 ? -1 : (1 << k) - 1, width = 0;
  const order = [];
  for (let step = 0; step < k; step++) {
    let best = -1, bestKey = Infinity, bestDeg = Infinity;
    for (let m = alive; m; m &= m - 1) {
      const v = lowBit(m), N = adj[v] & alive, deg = popcount(N);
      let key = deg;
      if (mode === 'minfill') {
        let fill = 0;
        for (let q = N; q; q &= q - 1) { const u = lowBit(q); fill += popcount(N & ~adj[u] & ~(1 << u)); }
        key = fill / 2;
      }
      if (key < bestKey || (key === bestKey && deg < bestDeg)) { best = v; bestKey = key; bestDeg = deg; }
    }
    const N = adj[best] & alive;
    width = Math.max(width, popcount(N));
    for (let q = N; q; q &= q - 1) { const u = lowBit(q); adj[u] |= N & ~(1 << u); }
    alive &= ~(1 << best);
    order.push(best);
  }
  return { width, order };
}
function degeneracy(adj0, k) {
  let alive = (1 << k) - 1, lb = 0;
  while (alive) {
    let best = -1, bd = Infinity;
    for (let m = alive; m; m &= m - 1) { const v = lowBit(m), d = popcount(adj0[v] & alive); if (d < bd) { bd = d; best = v; } }
    lb = Math.max(lb, bd); alive &= ~(1 << best);
  }
  return lb;
}
// MMD+ with the min-d contraction rule: contract a min-degree vertex into its min-degree neighbour.
function mmdPlus(adj0, k) {
  const adj = Int32Array.from(adj0);
  let alive = (1 << k) - 1, lb = 0;
  while (popcount(alive) >= 2) {
    let v = -1, bd = Infinity;
    for (let m = alive; m; m &= m - 1) { const x = lowBit(m), d = popcount(adj[x] & alive); if (d < bd) { bd = d; v = x; } }
    lb = Math.max(lb, bd);
    const N = adj[v] & alive;
    if (N) {
      let u = -1, ud = Infinity;
      for (let m = N; m; m &= m - 1) { const x = lowBit(m), d = popcount(adj[x] & alive); if (d < ud) { ud = d; u = x; } }
      const merged = (adj[u] | N) & ~(1 << u) & ~(1 << v);
      adj[u] = merged;
      for (let m = merged; m; m &= m - 1) { const x = lowBit(m); adj[x] = (adj[x] | (1 << u)) & ~(1 << v); }
    }
    alive &= ~(1 << v);
  }
  return lb;
}

// Exact treewidth: Bodlaender et al. subset recurrence TW(S+v) = min max(TW(S), |Q(S,v)|), run as a decision BFS.
function qSize(adj, S, v) {
  let C = adj[v] & S, frontier = C;
  while (frontier) { const nb = nbhd(adj, frontier) & S & ~C; C |= nb; frontier = nb; }
  return popcount((adj[v] | nbhd(adj, C)) & ~S & ~(1 << v));
}
// Decision "tw <= w": BFS over vertex sets S reachable by eliminations with |Q| <= w (Set of masks).
function twDecide(adj, k, w, deadline) {
  const seen = new Set([0]); let layer = [0], peak = 1;
  for (let s = 0; s < k; s++) {
    if (k - s - 1 <= w) return { status: 'yes', peak };
    const next = [];
    for (const S of layer) {
      for (let v = 0; v < k; v++) {
        const bit = 1 << v; if (S & bit) continue;
        const S2 = S | bit; if (seen.has(S2)) continue;
        if (qSize(adj, S, v) > w) continue;
        seen.add(S2); next.push(S2);
      }
      if (performance.now() > deadline) return { status: 'capped', reason: 'time', peak };
    }
    peak = Math.max(peak, next.length);
    if (seen.size > STATE_CAP) return { status: 'capped', reason: 'states', peak };
    if (!next.length) return { status: 'no', peak };
    layer = next;
  }
  return { status: 'yes', peak };
}
// Iterative deepening from the lower bound; the first w answered "yes" is the exact treewidth.
function treewidthExact(adj, k, lb, ub, deadline) {
  if (k <= 1) return { exact: true, tw: 0, peakStates: 1 };
  let peak = 0;
  for (let w = lb; w < ub; w++) {
    const r = twDecide(adj, k, w, deadline); peak = Math.max(peak, r.peak);
    if (r.status === 'yes') return { exact: true, tw: w, peakStates: peak };
    if (r.status === 'capped') return { exact: false, reason: r.reason, ub, lbProven: w, peakStates: peak };
  }
  return { exact: true, tw: ub, peakStates: peak };
}

// ------------------------------------------------------------------------------------------------
// Pathwidth = vertex separation number (Kinnersley 1992): VS(S) = max(min_v VS(S-v), |delta(S)|)
// ------------------------------------------------------------------------------------------------
const boundary = (adj, S, full) => { let d = 0; for (let m = S; m; m &= m - 1) if (adj[lowBit(m)] & full & ~S) d++; return d; };
function layoutVsn(adj, k, order) {
  const full = (1 << k) - 1; let S = 0, w = 0;
  for (const v of order) { S |= 1 << v; w = Math.max(w, boundary(adj, S, full)); }
  return w;
}
function greedyLayout(adj, k) {
  const full = (1 << k) - 1; let S = 0; const order = [];
  for (let step = 0; step < k; step++) {
    let best = -1, bk = Infinity, bu = Infinity;
    for (let m = full & ~S; m; m &= m - 1) {
      const v = lowBit(m), b = boundary(adj, S | (1 << v), full), u = popcount(adj[v] & full & ~S);
      if (b < bk || (b === bk && u < bu)) { best = v; bk = b; bu = u; }
    }
    S |= 1 << best; order.push(best);
  }
  return order;
}
// Decision "vsn <= w": BFS over prefixes S with |delta(S)| <= w. Safe closure: a vertex whose
// neighbours are all placed can be appended at once (it never increases any later boundary).
function pwDecide(adj, k, w, deadline) {
  const full = (1 << k) - 1;
  const close = S => { let changed = true; while (changed) { changed = false; for (let m = full & ~S; m; m &= m - 1) { const u = lowBit(m); if (!(adj[u] & full & ~S)) { S |= 1 << u; changed = true; } } } return S; };
  const start = close(0);
  if (start === full) return { status: 'yes', peak: 1 };
  const seen = new Set([start]); const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const S = queue[qi];
    for (let m = full & ~S; m; m &= m - 1) {
      const S2 = S | (1 << lowBit(m));
      if (boundary(adj, S2, full) > w) continue;
      const S3 = close(S2);
      if (S3 === full) return { status: 'yes', peak: seen.size };
      if (seen.has(S3)) continue;
      seen.add(S3); queue.push(S3);
    }
    if ((qi & 255) === 0) {
      if (performance.now() > deadline) return { status: 'capped', reason: 'time', peak: seen.size };
      if (seen.size > STATE_CAP) return { status: 'capped', reason: 'states', peak: seen.size };
    }
  }
  return { status: 'no', peak: seen.size };
}
function pathwidthExact(adj, k, lb, ub, deadline) {
  if (k <= 1) return { exact: true, pw: 0, peakStates: 1 };
  let peak = 0;
  for (let w = lb; w < ub; w++) {
    const r = pwDecide(adj, k, w, deadline); peak = Math.max(peak, r.peak);
    if (r.status === 'yes') return { exact: true, pw: w, peakStates: peak };
    if (r.status === 'capped') return { exact: false, reason: r.reason, ub, lbProven: w, peakStates: peak };
  }
  return { exact: true, pw: ub, peakStates: peak };
}

// ------------------------------------------------------------------------------------------------
// Minimum 1/2-balanced vertex separator: smallest X with every component of G - X of size <= floor(A/2)
// ------------------------------------------------------------------------------------------------
function maxComponent(adj, within) { let best = 0; for (const c of components(adj, within)) best = Math.max(best, popcount(c)); return best; }
function balancedSeparator(adj, A, maxK, deadline) {
  const full = (1 << A) - 1, limit = Math.floor(A / 2);
  let found = null, witness = 0, timedOut = false;
  for (let k = 0; k <= maxK && found === null && !timedOut; k++) {
    const rec = (start, left, X) => {
      if (found !== null || timedOut) return;
      if (!left) {
        if (maxComponent(adj, full & ~X) <= limit) { found = k; witness = X; }
        return;
      }
      for (let v = start; v <= A - left; v++) {
        rec(v + 1, left - 1, X | (1 << v));
        if (found !== null) return;
        if ((v & 7) === 0 && performance.now() > deadline) { timedOut = true; return; }
      }
    };
    rec(0, k, 0);
  }
  return { exact: found !== null, size: found, witness, timedOut };
}

// ------------------------------------------------------------------------------------------------
// Exact number of order ideals (reachable rules-1 removal sets) via a frontier DP along a layout.
// Constraint: id removed => every b in blockers[id] removed. State = removed-bits of frontier vertices.
// ------------------------------------------------------------------------------------------------
function countIdeals(board, adj, order) {
  const A = board.arrows.length, needMask = new Int32Array(A);
  board.blockers.forEach((bs, id) => { for (const b of bs) needMask[id] |= 1 << b; });
  let states = new Map([[0, 1]]), processed = 0, maxFrontier = 0;
  for (const v of order) {
    const bit = 1 << v, next = new Map();
    processed |= bit;
    for (const [R, c] of states) {
      // v not removed: every processed arrow that needs v must be not removed
      let needsV = 0; for (let m = adj[v] & (processed & ~bit); m; m &= m - 1) { const u = lowBit(m); if (needMask[u] & bit) needsV |= 1 << u; }
      if (!(R & needsV)) next.set(R, (next.get(R) || 0) + c);
      // v removed: every processed blocker of v must be removed
      const need = needMask[v] & processed & ~bit;
      if ((R & need) === need) next.set(R | bit, (next.get(R | bit) || 0) + c);
    }
    // drop vertices with no unprocessed neighbours from the frontier
    let keep = 0; for (let m = processed; m; m &= m - 1) { const u = lowBit(m); if (adj[u] & ~processed & ((1 << A) - 1)) keep |= 1 << u; }
    states = new Map();
    for (const [R, c] of next) { const key = R & keep; states.set(key, (states.get(key) || 0) + c); }
    maxFrontier = Math.max(maxFrontier, popcount(keep));
  }
  let total = 0; for (const c of states.values()) total += c;
  return { ideals: total, maxFrontier };
}
function bruteIdeals(board) {
  const A = board.arrows.length, needMask = new Int32Array(A);
  board.blockers.forEach((bs, id) => { for (const b of bs) needMask[id] |= 1 << b; });
  let count = 0;
  for (let R = 0; R < (1 << A); R++) {
    let ok = true;
    for (let m = R; m; m &= m - 1) { const id = lowBit(m); if (needMask[id] & ~R) { ok = false; break; } }
    if (ok) count++;
  }
  return count;
}

// ------------------------------------------------------------------------------------------------
// Whole-graph analysis
// ------------------------------------------------------------------------------------------------
function blockerGraph(board) {
  const A = board.arrows.length;
  if (A > 30) throw Error('A > 30 not supported by Int32 masks');
  const adj = new Int32Array(A);
  board.blockers.forEach((bs, id) => { for (const b of bs) if (b !== id) { adj[id] |= 1 << b; adj[b] |= 1 << id; } });
  return adj;
}
function analyzeGraph(adj, A) {
  const full = (1 << A) - 1;
  const comps = components(adj, full);
  let twLB = 0, twUBdeg = 0, twUBfill = 0, degen = 0, mmd = 0, tw = 0, twExact = true, pw = 0, pwExact = true, pwUB = 0;
  let twDp = false, twCap = '', pwDp = false, pwCap = '', twPeak = 0, pwPeak = 0, twMs = 0, pwMs = 0, twLower = 0, pwLower = 0;
  for (const c of comps) {
    const { sub, verts } = induced(adj, c), k = verts.length;
    const d = degeneracy(sub, k), m = mmdPlus(sub, k);
    const gd = greedyElimination(sub, k, 'mindeg'), gf = greedyElimination(sub, k, 'minfill');
    degen = Math.max(degen, d); mmd = Math.max(mmd, m);
    twUBdeg = Math.max(twUBdeg, gd.width); twUBfill = Math.max(twUBfill, gf.width);
    const lb = Math.max(d, m), ub = Math.min(gd.width, gf.width);
    twLB = Math.max(twLB, lb);
    let ctw, cExact = true;
    const ts = performance.now();
    if (lb === ub) ctw = ub;
    else {
      const r = treewidthExact(sub, k, lb, ub, ts + TW_TIME_MS);
      twPeak = Math.max(twPeak, r.peakStates);
      if (r.exact) { ctw = r.tw; twDp = true; } else { ctw = r.ub; cExact = false; twExact = false; twCap = r.reason; twLower = Math.max(twLower, r.lbProven); }
    }
    twMs += performance.now() - ts;
    tw = Math.max(tw, ctw);
    if (cExact) twLower = Math.max(twLower, ctw);
    // pathwidth on the component
    const layouts = [greedyLayout(sub, k), gf.order, gf.order.slice().reverse(), gd.order, gd.order.slice().reverse()];
    const cub = Math.min(...layouts.map(o => layoutVsn(sub, k, o)));
    pwUB = Math.max(pwUB, cub);
    const plb = cExact ? ctw : lb;
    const ps = performance.now();
    let cpw;
    if (plb === cub) { cpw = cub; pwLower = Math.max(pwLower, cpw); }
    else {
      const r = pathwidthExact(sub, k, plb, cub, ps + PW_TIME_MS);
      pwPeak = Math.max(pwPeak, r.peakStates);
      if (r.exact) { cpw = r.pw; pwDp = true; pwLower = Math.max(pwLower, cpw); } else { cpw = r.ub; pwExact = false; pwCap = r.reason; pwLower = Math.max(pwLower, r.lbProven); }
    }
    pwMs += performance.now() - ps;
    pw = Math.max(pw, cpw);
  }
  const twMethod = twCap ? 'dp-capped:' + twCap : twDp ? 'dp' : 'bounds';
  const pwMethod = pwCap ? 'dp-capped:' + pwCap : pwDp ? 'dp' : 'bounds';
  return { comps: comps.length, maxComp: Math.max(...comps.map(popcount)), degeneracy: degen, mmdPlus: mmd, twLB, twUBmindeg: twUBdeg, twUBminfill: twUBfill,
    tw, twExact, twLower, twMethod, twPeak, twMs, pw, pwUB, pwExact, pwLower, pwMethod, pwPeak, pwMs };
}

// ------------------------------------------------------------------------------------------------
// Self tests against brute force on random small graphs and known families
// ------------------------------------------------------------------------------------------------
function permutations(k) {
  const out = [], a = [...Array(k).keys()];
  const rec = i => { if (i === k) { out.push(a.slice()); return; } for (let j = i; j < k; j++) { [a[i], a[j]] = [a[j], a[i]]; rec(i + 1); [a[i], a[j]] = [a[j], a[i]]; } };
  rec(0); return out;
}
function bruteTreewidth(adj0, k, perms) {
  let best = Infinity;
  for (const p of perms) {
    const adj = Int32Array.from(adj0); let alive = (1 << k) - 1, w = 0;
    for (const v of p) {
      const N = adj[v] & alive; w = Math.max(w, popcount(N));
      if (w >= best) break;
      for (let q = N; q; q &= q - 1) { const u = lowBit(q); adj[u] |= N & ~(1 << u); }
      alive &= ~(1 << v);
    }
    best = Math.min(best, w);
  }
  return best;
}
function brutePathwidth(adj, k, perms) { let best = Infinity; for (const p of perms) best = Math.min(best, layoutVsn(adj, k, p)); return best; }
function fromEdges(k, edges) { const adj = new Int32Array(k); for (const [a, b] of edges) { adj[a] |= 1 << b; adj[b] |= 1 << a; } return adj; }
function wholeTw(adj, k) { return analyzeGraph(adj, k); }

function selfTests() {
  const rnd = splitmix32(SEED ^ 0x5e1f);
  const res = { randomGraphs: 0, twMismatch: 0, pwMismatch: 0, boundViolations: 0, sepViolations: 0, known: [] };
  const permCache = new Map();
  for (let t = 0; t < 600; t++) {
    const k = 3 + Math.floor(rnd() * 5); // 3..7
    const p = 0.15 + rnd() * 0.7;
    const edges = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (rnd() < p) edges.push([i, j]);
    const adj = fromEdges(k, edges);
    if (!permCache.has(k)) permCache.set(k, permutations(k));
    const perms = permCache.get(k);
    const bt = bruteTreewidth(adj, k, perms), bp = brutePathwidth(adj, k, perms);
    const g = wholeTw(adj, k);
    // forced DP (ub = k) on the whole graph, independent of the bound shortcut
    const forced = treewidthExact(adj, k, 0, k, performance.now() + 2000).tw;
    const forcedPw = pathwidthExact(adj, k, 0, k + 1, performance.now() + 2000).pw;
    res.randomGraphs++;
    if (g.tw !== bt || forced !== bt) res.twMismatch++;
    if (g.pw !== bp || forcedPw !== bp) res.pwMismatch++;
    if (!(g.twLB <= bt && bt <= Math.min(g.twUBmindeg, g.twUBminfill))) res.boundViolations++;
    const sep = balancedSeparator(adj, k, k, performance.now() + 2000);
    if (!sep.exact || sep.size > bt + 1) res.sepViolations++;
  }
  const cycle = k => fromEdges(k, [...Array(k).keys()].map(i => [i, (i + 1) % k]));
  const clique = k => { const e = []; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) e.push([i, j]); return fromEdges(k, e); };
  const grid = s => { const e = []; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const v = y * s + x; if (x + 1 < s) e.push([v, v + 1]); if (y + 1 < s) e.push([v, v + s]); } return fromEdges(s * s, e); };
  for (const [name, adj, k, tw, pw] of [['C12', cycle(12), 12, 2, 2], ['K9', clique(9), 9, 8, 8], ['grid3x3', grid(3), 9, 3, 3], ['grid4x4', grid(4), 16, 4, 4], ['grid5x5', grid(5), 25, 5, 5]]) {
    const g = analyzeGraph(adj, k);
    res.known.push({ name, expectTw: tw, gotTw: g.tw, twExact: g.twExact, twMethod: g.twMethod, expectPw: pw, gotPw: g.pw, pwExact: g.pwExact, ok: g.tw === tw && g.pw === pw && g.pwExact, status: g.tw !== tw || g.pw !== pw ? 'FAIL' : g.twExact && g.pwExact ? 'exact' : 'values-match-but-tw-not-proven' });
  }
  return res;
}

// ------------------------------------------------------------------------------------------------
// Statistics: average ranks, Pearson, residualisation, bootstrap
// ------------------------------------------------------------------------------------------------
function avgRank(a) {
  const n = a.length, idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i] - a[j]);
  const r = new Float64Array(n);
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && a[idx[j + 1]] === a[idx[i]]) j++; const v = (i + j) / 2 + 1; for (let q = i; q <= j; q++) r[idx[q]] = v; i = j + 1; }
  return r;
}
function pearson(x, y) {
  const n = x.length; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}
function solveSym(M, b) {
  const n = b.length, A = M.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i]; if (Math.abs(d) < 1e-12) continue;
    for (let c = i; c <= n; c++) A[i][c] /= d;
    for (let r = 0; r < n; r++) { if (r === i) continue; const f = A[r][i]; if (!f) continue; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
  }
  return A.map(r => r[n]);
}
// returns residuals of y regressed (OLS with intercept) on the columns in Z
function residualize(y, Z) {
  const n = y.length, p = Z.length + 1;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
  const row = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    row[0] = 1; for (let j = 1; j < p; j++) row[j] = Z[j - 1][i];
    for (let a = 0; a < p; a++) { Xty[a] += row[a] * y[i]; for (let b = a; b < p; b++) XtX[a][b] += row[a] * row[b]; }
  }
  for (let a = 0; a < p; a++) { for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a]; XtX[a][a] += 1e-9; }
  const beta = solveSym(XtX, Xty), res = new Float64Array(n);
  for (let i = 0; i < n; i++) { let f = beta[0]; for (let j = 1; j < p; j++) f += beta[j] * Z[j - 1][i]; res[i] = y[i] - f; }
  return res;
}
function quantile(sorted, q) { const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos); return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo); }
const r3 = v => (Number.isFinite(v) ? Number(v.toFixed(3)) : null);

// ------------------------------------------------------------------------------------------------
// Main
// ------------------------------------------------------------------------------------------------
function main() {
  const tests = selfTests();
  console.log('selfTests', JSON.stringify({ randomGraphs: tests.randomGraphs, twMismatch: tests.twMismatch, pwMismatch: tests.pwMismatch, boundViolations: tests.boundViolations, sepViolations: tests.sepViolations, known: tests.known.map(k => k.name + ':' + k.status) }));

  const rows = [];
  let stampedDiffMismatch = 0, stampedDepthMismatch = 0, idealBruteChecked = 0, idealBruteMismatch = 0, heightDepthMismatch = 0;
  const levelCount = LIMIT > 0 ? Math.min(LIMIT, LEVELS.length) : LEVELS.length;
  for (let i = 0; i < levelCount; i++) {
    const lv = LEVELS[i];
    const board = E.compile(lv.n, lv.paths), A = board.arrows.length;
    const dna = D.extract(board), diff = D.difficultyScore(board, dna);
    if (diff !== lv.difficulty) stampedDiffMismatch++;
    if (dna.depth !== lv.depth) stampedDepthMismatch++;
    if (!dna.poset || dna.poset.height !== dna.depth) heightDepthMismatch++;
    const adj = blockerGraph(board);
    const g = analyzeGraph(adj, A);
    const ss = performance.now();
    const sep = balancedSeparator(adj, A, A, ss + SEP_TIME_MS);
    const sepMs = performance.now() - ss;
    const layout = greedyLayout(adj, A);
    const ideal = countIdeals(board, adj, layout);
    if (A <= 18) { idealBruteChecked++; if (bruteIdeals(board) !== ideal.ideals) idealBruteMismatch++; }
    let undirectedEdges = 0; for (let v = 0; v < A; v++) undirectedEdges += popcount(adj[v]); undirectedEdges /= 2;
    // syntheticProxy exactly as tools/evaluate-difficulty.cjs:153 (index i is the catalogue index)
    const syntheticProxy = Math.min(100, Math.max(0, 12 * Math.log2(dna.depth + 1) + 28 * (1 - dna.initialLegalRatio) + 18 * dna.density + 22 * dna.visualSearchComplexity + ((i * 19) % 7) - 3));
    rows.push({
      i, id: lv.id, n: lv.n, A, family: lv.family, tier: lv.tier, role: lv.role, stampedDifficulty: lv.difficulty, difficultyScore: diff, syntheticProxy: Number(syntheticProxy.toFixed(3)),
      edgesDirected: dna.unlocking.edges, edgesUndirected: undirectedEdges, depth: dna.depth, lockRatio: Number((1 - dna.initialLegalRatio).toFixed(4)), density: Number(dna.density.toFixed(4)),
      vsc: Number(dna.visualSearchComplexity.toFixed(4)), cleanupRatio: Number(dna.endgame.cleanupRatio.toFixed(4)),
      dilworthWidth: dna.poset ? dna.poset.width : null, dilworthHeight: dna.poset ? dna.poset.height : null,
      comps: g.comps, maxComp: g.maxComp, degeneracy: g.degeneracy, mmdPlus: g.mmdPlus, twLB: g.twLB, twUBmindeg: g.twUBmindeg, twUBminfill: g.twUBminfill,
      tw: g.tw, twExact: g.twExact, twLowerProven: g.twLower, twMethod: g.twMethod, twPeakStates: g.twPeak, twMs: Number(g.twMs.toFixed(2)),
      pw: g.pw, pwUB: g.pwUB, pwExact: g.pwExact, pwLowerProven: g.pwLower, pwMethod: g.pwMethod, pwPeakStates: g.pwPeak, pwMs: Number(g.pwMs.toFixed(2)),
      sep: sep.size, sepExact: sep.exact, sepMs: Number(sepMs.toFixed(2)), sepWitness: sep.exact ? [...Array(A).keys()].filter(v => sep.witness & (1 << v)) : null,
      log2Ideals: Number(Math.log2(ideal.ideals).toFixed(4)), ideals: ideal.ideals, idealFrontier: ideal.maxFrontier
    });
    if ((i + 1) % 100 === 0) console.log('levels', i + 1, 'elapsed_s', ((performance.now() - t0) / 1000).toFixed(1));
  }

  // ---------------- descriptive ----------------
  const hist = key => { const h = {}; for (const r of rows) { const v = r[key]; h[v] = (h[v] || 0) + 1; } return h; };
  const Avals = rows.map(r => r.A);
  const descriptive = {
    levels: rows.length,
    arrows: { min: Math.min(...Avals), max: Math.max(...Avals) },
    gridN: { min: Math.min(...rows.map(r => r.n)), max: Math.max(...rows.map(r => r.n)) },
    twExactCount: rows.filter(r => r.twExact).length,
    twExactByBounds: rows.filter(r => r.twExact && r.twMethod === 'bounds').length,
    twExactByDP: rows.filter(r => r.twExact && r.twMethod === 'dp').length,
    pwExactCount: rows.filter(r => r.pwExact).length,
    pwExactByBounds: rows.filter(r => r.pwExact && r.pwMethod === 'bounds').length,
    sepExactCount: rows.filter(r => r.sepExact).length,
    hist: { tw: hist('tw'), pw: hist('pw'), sep: hist('sep'), degeneracy: hist('degeneracy'), mmdPlus: hist('mmdPlus'), twUBminfill: hist('twUBminfill'), twUBmindeg: hist('twUBmindeg'), dilworthWidth: hist('dilworthWidth'), dilworthHeight: hist('dilworthHeight'), comps: hist('comps') },
    gaps: {
      minfillMinusTw: hist2(rows.map(r => r.twUBminfill - r.tw)), mindegMinusTw: hist2(rows.map(r => r.twUBmindeg - r.tw)),
      twMinusMmdPlus: hist2(rows.map(r => r.tw - r.mmdPlus)), twMinusDegeneracy: hist2(rows.map(r => r.tw - r.degeneracy)), pwMinusTw: hist2(rows.map(r => r.pw - r.tw)),
      sepMinusTwPlus1: hist2(rows.map(r => r.sep - (r.tw + 1)))
    },
    invariants: {
      lbLeTwLeUb: rows.every(r => r.twLB <= r.tw && r.tw <= Math.min(r.twUBmindeg, r.twUBminfill)),
      twLePw: rows.every(r => r.tw <= r.pw),
      sepLeTwPlus1: rows.every(r => r.sep <= r.tw + 1),
      stampedDifficultyMismatches: stampedDiffMismatch, stampedDepthMismatches: stampedDepthMismatch, dilworthHeightNotEqualDepth: heightDepthMismatch,
      idealCountBruteChecked: idealBruteChecked, idealCountBruteMismatches: idealBruteMismatch
    },
    maxMs: { tw: Math.max(...rows.map(r => r.twMs)), pw: Math.max(...rows.map(r => r.pwMs)), sep: Math.max(...rows.map(r => r.sepMs)) },
    peakStates: { tw: Math.max(...rows.map(r => r.twPeakStates)), pw: Math.max(...rows.map(r => r.pwPeakStates)) },
    meanByArrowBand: bandMeans(rows)
  };
  function hist2(a) { const h = {}; for (const v of a) h[v] = (h[v] || 0) + 1; return h; }
  function bandMeans(rs) {
    const bands = [[4, 8], [9, 12], [13, 16], [17, 20], [21, 24], [25, 30]], out = [];
    for (const [lo, hi] of bands) {
      const sel = rs.filter(r => r.A >= lo && r.A <= hi); if (!sel.length) continue;
      const m = k => Number((sel.reduce((s, r) => s + r[k], 0) / sel.length).toFixed(2));
      out.push({ arrows: lo + '-' + hi, count: sel.length, tw: m('tw'), pw: m('pw'), sep: m('sep'), degeneracy: m('degeneracy'), dilworthWidth: m('dilworthWidth'), dilworthHeight: m('dilworthHeight'), log2Ideals: m('log2Ideals'), stampedDifficulty: m('stampedDifficulty') });
    }
    return out;
  }

  // ---------------- correlation analysis ----------------
  const targets = { stampedDifficulty: r => r.stampedDifficulty, syntheticProxy: r => r.syntheticProxy, tier: r => r.tier, catalogIndex: r => r.i };
  const newFeatures = { tw: r => r.tw, pw: r => r.pw, sep: r => r.sep, degeneracy: r => r.degeneracy, mmdPlus: r => r.mmdPlus, twUBminfill: r => r.twUBminfill, log2Ideals: r => r.log2Ideals };
  const knownFeatures = { arrows: r => r.A, dilworthWidth: r => r.dilworthWidth, dilworthHeight: r => r.dilworthHeight };
  const dnaControls = { arrows: r => r.A, depth: r => r.depth, lockRatio: r => r.lockRatio, density: r => r.density, vsc: r => r.vsc, edges: r => r.edgesDirected, cleanupRatio: r => r.cleanupRatio, dilworthWidth: r => r.dilworthWidth };
  const allVars = { ...targets, ...newFeatures, ...knownFeatures, ...dnaControls };
  const names = Object.keys(allVars);
  const raw = Object.fromEntries(names.map(k => [k, Float64Array.from(rows.map(allVars[k]))]));
  const N = rows.length;

  function statsOn(idx) {
    const rk = {};
    for (const k of names) { const a = new Float64Array(idx.length); for (let i = 0; i < idx.length; i++) a[i] = raw[k][idx[i]]; rk[k] = avgRank(a); }
    const out = {};
    const ctrlA = [rk.arrows], ctrlDNA = Object.keys(dnaControls).map(k => rk[k]);
    const resA = {}, resD = {};
    for (const t of Object.keys(targets)) { resA[t] = residualize(rk[t], ctrlA); resD[t] = residualize(rk[t], ctrlDNA); }
    const feats = [...Object.keys(newFeatures), 'dilworthWidth', 'dilworthHeight'];
    for (const f of feats) {
      const fA = residualize(rk[f], ctrlA);
      // dilworthHeight === depth on every level (checked above), so it is already a DNA control
      const inDna = f in dnaControls || f === 'dilworthHeight';
      const fD = inDna ? null : residualize(rk[f], ctrlDNA);
      for (const t of Object.keys(targets)) {
        out[f + '|' + t + '|rho'] = pearson(rk[f], rk[t]);
        out[f + '|' + t + '|partialA'] = pearson(fA, resA[t]);
        out[f + '|' + t + '|partialDNA'] = inDna ? NaN : pearson(fD, resD[t]);
      }
      out[f + '|arrows|rho'] = pearson(rk[f], rk.arrows);
    }
    out['arrows|tw|rho'] = pearson(rk.arrows, rk.tw);
    out['dilworthWidth|tw|rho'] = pearson(rk.dilworthWidth, rk.tw);
    out['dilworthHeight|tw|rho'] = pearson(rk.dilworthHeight, rk.tw);
    out['dilworthWidth|pw|rho'] = pearson(rk.dilworthWidth, rk.pw);
    out['edges|tw|rho'] = pearson(rk.edges, rk.tw);
    for (const t of Object.keys(targets)) out['arrows|' + t + '|rho'] = pearson(rk.arrows, rk[t]);
    return out;
  }
  const allIdx = Array.from({ length: N }, (_, i) => i);
  const point = statsOn(allIdx);
  const rnd = splitmix32(SEED);
  const boots = Object.fromEntries(Object.keys(point).map(k => [k, []]));
  const tb = performance.now();
  for (let b = 0; b < BOOT; b++) {
    const idx = new Array(N); for (let i = 0; i < N; i++) idx[i] = Math.floor(rnd() * N);
    const s = statsOn(idx); for (const k in s) if (Number.isFinite(s[k])) boots[k].push(s[k]);
  }
  const bootMs = performance.now() - tb;
  const corr = {};
  for (const k of Object.keys(point)) {
    const arr = boots[k].sort((a, b) => a - b);
    corr[k] = { est: r3(point[k]), lo: arr.length ? r3(quantile(arr, 0.025)) : null, hi: arr.length ? r3(quantile(arr, 0.975)) : null, excludesZero: arr.length ? (quantile(arr, 0.025) > 0 || quantile(arr, 0.975) < 0) : null };
  }

  // ---------------- family-grouped CV (same fold scheme as tools/evaluate-difficulty.cjs) ----------------
  function olsFit(X, y) {
    const p = X[0].length, XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
    for (let r = 0; r < X.length; r++) for (let a = 0; a < p; a++) { Xty[a] += X[r][a] * y[r]; for (let b = 0; b < p; b++) XtX[a][b] += X[r][a] * X[r][b]; }
    for (let a = 0; a < p; a++) XtX[a][a] += 1e-5;
    return solveSym(XtX, Xty);
  }
  const fams = [...new Set(rows.map(r => r.family))], K = Math.min(5, fams.length), foldOf = new Map(fams.map((f, j) => [f, j % K]));
  const baseF = r => [1, r.A, r.depth, r.lockRatio, r.density, r.vsc, r.edgesDirected, r.cleanupRatio, r.dilworthWidth];
  const sets = { arrowsOnly: r => [1, r.A], arrowsPlusWidth: r => [1, r.A, r.tw, r.pw, r.sep], dnaBaseline: baseF, dnaPlusWidth: r => [...baseF(r), r.tw, r.pw, r.sep, r.log2Ideals] };
  const cv = {};
  for (const t of ['stampedDifficulty', 'syntheticProxy']) {
    cv[t] = {};
    for (const [sn, fx] of Object.entries(sets)) {
      const preds = new Float64Array(N);
      for (let f = 0; f < K; f++) {
        const tr = rows.filter(r => foldOf.get(r.family) !== f), te = rows.filter(r => foldOf.get(r.family) === f);
        const beta = olsFit(tr.map(fx), tr.map(r => r[t]));
        for (const r of te) preds[r.i] = fx(r).reduce((s, v, j) => s + v * beta[j], 0);
      }
      const y = Float64Array.from(rows.map(r => r[t]));
      let mae = 0; for (let i = 0; i < N; i++) mae += Math.abs(preds[i] - y[i]); mae /= N;
      cv[t][sn] = { mae: r3(mae), spearman: r3(pearson(avgRank(preds), avgRank(y))) };
    }
  }

  const result = {
    script: 'research/r002/r002_04f_width.cjs',
    reproduce: 'node .work\\swarm\\slot.cjs cpu --tag A04F --timeout 30 -- node research\\r002\\r002_04f_width.cjs',
    seed: SEED, bootstrapResamples: BOOT, caps: { TW_TIME_MS, PW_TIME_MS, SEP_TIME_MS, STATE_CAP },
    proxyWarning: 'All targets are PROXIES computed from the boards themselves (difficultyScore formula, a synthetic formula from tools/evaluate-difficulty.cjs, curriculum tier, catalogue index). None is human difficulty.',
    graphDefinition: 'Undirected simple graph on arrows; {id,b} is an edge iff b in Engine.compile(...).blockers[id].',
    selfTests: tests,
    descriptive,
    correlations: corr,
    groupedCV: { groupKey: 'family', folds: K, results: cv },
    timing: { totalSeconds: Number(((performance.now() - t0) / 1000).toFixed(1)), bootstrapSeconds: Number((bootMs / 1000).toFixed(1)) },
    levels: rows
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log('descriptive', JSON.stringify({ ...descriptive, meanByArrowBand: undefined }));
  console.log('bands', JSON.stringify(descriptive.meanByArrowBand));
  const show = ['tw', 'pw', 'sep', 'degeneracy', 'mmdPlus', 'twUBminfill', 'log2Ideals', 'dilworthWidth', 'dilworthHeight'];
  for (const t of Object.keys(targets)) {
    console.log('target', t, 'arrows rho', JSON.stringify(corr['arrows|' + t + '|rho']));
    for (const f of show) console.log(' ', f.padEnd(14), 'rho', JSON.stringify(corr[f + '|' + t + '|rho']), 'partialA', JSON.stringify(corr[f + '|' + t + '|partialA']), 'partialDNA', JSON.stringify(corr[f + '|' + t + '|partialDNA']));
  }
  console.log('feature~arrows', JSON.stringify(Object.fromEntries(show.map(f => [f, corr[f + '|arrows|rho'] ? corr[f + '|arrows|rho'].est : null]))));
  console.log('tw-vs', JSON.stringify({ dilworthWidth: corr['dilworthWidth|tw|rho'], dilworthHeight: corr['dilworthHeight|tw|rho'], edges: corr['edges|tw|rho'], dilworthWidthPw: corr['dilworthWidth|pw|rho'] }));
  console.log('groupedCV', JSON.stringify(cv));
  console.log('timing', JSON.stringify(result.timing));
  console.log('wrote', path.relative(process.cwd(), OUT));
}

if (require.main === module) main();
module.exports = { blockerGraph, analyzeGraph, treewidthExact, pathwidthExact, balancedSeparator, countIdeals, mmdPlus, degeneracy, greedyElimination };
