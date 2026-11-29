'use strict';
// P05-FLOW (R002 research prototype; never imported by production code).
// Arrow-tile routing puzzles whose optimum is decided exactly by max-flow / min vertex cut (Menger).
//
// Reproduce (full run, ~1-2 min CPU):  node research\r002\puzzles\flow_routing.cjs
// Smoke run (2x2 exhaustive + small generator, no file written unless --write):
//                                       node research\r002\puzzles\flow_routing.cjs --quick
//
// Board: w x h grid. Cell kinds: WALL, EXIT, FIXED arrow (one direction), ROT (rotatable arrow, any of
// 4 directions, current facing dir[v]; one tap turns it 90 degrees clockwise like mechanics.js 'rotate').
// Some arrow cells hold a token (source). Directions: 0 right, 1 down, 2 left, 3 up (screen coordinates).
//
// Route mode (stateful): the player sets every ROT tile's direction (sigma), then releases one wave.
//   Wave semantics: tokens are released one at a time (any order); a token follows the arrow of its
//   current cell; every cell (exits included) admits at most one token per wave; a cell still holding an
//   unreleased token is occupied; a token jams on a wall, the board edge, or an occupied/used cell; a token
//   entering an EXIT is delivered. Score = delivered tokens. Optimum = max over sigma.
// Seal mode (removal-only): the player blocks k cells (any non-wall cell) so that no token can reach any
//   exit under ANY orientation (i.e. no source->exit path in the digraph D of all allowed arrows).
//   Optimum = minimum k.
// Claims checked here (exhaustively on small boards, by sampling on 3x3):
//   T1 for every sigma and every release order: delivered = #distinct exits reached by the sigma-walks of sources.
//   T2 max_sigma delivered = maxflow(vertex-split D) = min vertex cut = Seal optimum (Dinic = Edmonds-Karp).
//   T3 min taps among optimal sigma = min-cost max-flow (arc cost = clockwise taps of a ROT tile).
//   T4 residual-graph test "source-side min cut == sink-side min cut" <=> the min vertex cut is unique.
//   T5 witnesses: the flow decomposition gives a sigma that really delivers F tokens; the residual cut seals.
//   N1 (negative) colour-matched tokens (token i must reach exit i): flow value is NOT the optimum.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const ARROW = '>v<^';
const WALL = 0, EXIT = 1, FIXED = 2, ROT = 3;
const INF = 1 << 20;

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

// ------------------------------------------------------------------ board model
function makeBoard(w, h) {
  return { w, h, N: w * h, kind: new Int8Array(w * h), dir: new Int8Array(w * h), src: new Uint8Array(w * h) };
}
function nb(b, v, d) {
  const x = v % b.w + DX[d], y = ((v / b.w) | 0) + DY[d];
  return x < 0 || y < 0 || x >= b.w || y >= b.h ? -1 : y * b.w + x;
}
function encode(b) {
  const rows = [];
  for (let y = 0; y < b.h; y++) {
    const t = [];
    for (let x = 0; x < b.w; x++) {
      const v = y * b.w + x, k = b.kind[v];
      t.push((b.src[v] ? 'S' : '') + (k === WALL ? '#' : k === EXIT ? 'E' : k === ROT ? '@' + ARROW[b.dir[v]] : ARROW[b.dir[v]]));
    }
    rows.push(t.join(' '));
  }
  return rows;
}
function prep(b) {
  const outs = [], srcs = [], exits = [], rots = [];
  for (let v = 0; v < b.N; v++) {
    const o = [];
    outs.push(o);
    const k = b.kind[v];
    if (k === WALL) continue;
    if (b.src[v]) srcs.push(v);
    if (k === EXIT) { exits.push(v); continue; }
    if (k === ROT) rots.push(v);
    const ds = k === ROT ? [0, 1, 2, 3] : [b.dir[v]];
    for (const d of ds) {
      const u = nb(b, v, d);
      if (u >= 0 && b.kind[u] !== WALL) o.push(u, d);
    }
  }
  return { outs, srcs, exits, rots };
}
const tapCost = (b, v, d) => (b.kind[v] === ROT ? (d - b.dir[v] + 4) & 3 : 0);

// ------------------------------------------------------------------ game semantics (reference)
function simulate(b, sigma, order, used) {
  used.fill(0);
  for (const s of order) used[s] = 2;
  let delivered = 0;
  for (const s of order) {
    used[s] = 1;
    let v = s;
    for (;;) {
      const u = nb(b, v, sigma[v]);
      if (u < 0 || b.kind[u] === WALL || used[u]) break;
      used[u] = 1;
      v = u;
      if (b.kind[u] === EXIT) { delivered++; break; }
    }
  }
  return delivered;
}
function walkEnd(b, sigma, s) {
  let v = s;
  for (let k = 0; k <= b.N; k++) {
    const u = nb(b, v, sigma[v]);
    if (u < 0 || b.kind[u] === WALL) return -1;
    if (b.kind[u] === EXIT) return u;
    v = u;
  }
  return -1; // cycle
}
function exitsReached(b, sigma, srcs) {
  const seen = [];
  for (const s of srcs) {
    const e = walkEnd(b, sigma, s);
    if (e >= 0 && !seen.includes(e)) seen.push(e);
  }
  return seen.length;
}
function taps(b, sigma) {
  let t = 0;
  for (let v = 0; v < b.N; v++) if (b.kind[v] === ROT) t += (sigma[v] - b.dir[v] + 4) & 3;
  return t;
}

// ------------------------------------------------------------------ flow network (vertex splitting)
function makeGraph(nodes, maxArcs) {
  return {
    n: nodes, m: 0, head: new Int32Array(nodes).fill(-1), next: new Int32Array(maxArcs), to: new Int32Array(maxArcs),
    cap: new Int32Array(maxArcs), cap0: new Int32Array(maxArcs), cost: new Int32Array(maxArcs), kind: new Int8Array(maxArcs)
  };
}
function addArc(g, a, c, capacity, w, kind) {
  let e = g.m;
  g.to[e] = c; g.cap[e] = capacity; g.cap0[e] = capacity; g.cost[e] = w; g.kind[e] = kind; g.next[e] = g.head[a]; g.head[a] = e;
  e++;
  g.to[e] = a; g.cap[e] = 0; g.cap0[e] = 0; g.cost[e] = -w; g.kind[e] = kind; g.next[e] = g.head[c]; g.head[c] = e;
  g.m += 2;
  return e - 1;
}
// cell v -> in-node 2v, out-node 2v+1; arc kinds: 0 vertex (cap 1), 1 move (INF), 2 super-source, 3 super-sink
function network(b, P) {
  const N = b.N, S = 2 * N, T = 2 * N + 1;
  const g = makeGraph(2 * N + 2, 2 * (N + 4 * N + 2 * N) + 4);
  for (let v = 0; v < N; v++) if (b.kind[v] !== WALL) addArc(g, 2 * v, 2 * v + 1, 1, 0, 0);
  for (let v = 0; v < N; v++) {
    const o = P.outs[v];
    for (let i = 0; i < o.length; i += 2) addArc(g, 2 * v + 1, 2 * o[i], INF, tapCost(b, v, o[i + 1]), 1);
  }
  for (const s of P.srcs) addArc(g, S, 2 * s, INF, 0, 2);
  for (const e of P.exits) addArc(g, 2 * e + 1, T, INF, 0, 3);
  g.S = S; g.T = T;
  return g;
}
function dinic(g) {
  const { S, T } = g;
  let flow = 0, phases = 0;
  const level = new Int32Array(g.n), it = new Int32Array(g.n), q = new Int32Array(g.n);
  const dfs = (x, f) => {
    if (x === T) return f;
    for (; it[x] !== -1; it[x] = g.next[it[x]]) {
      const e = it[x], y = g.to[e];
      if (g.cap[e] > 0 && level[y] === level[x] + 1) {
        const r = dfs(y, Math.min(f, g.cap[e]));
        if (r > 0) { g.cap[e] -= r; g.cap[e ^ 1] += r; return r; }
      }
    }
    return 0;
  };
  for (;;) {
    level.fill(-1);
    level[S] = 0;
    let qh = 0, qt = 0;
    q[qt++] = S;
    while (qh < qt) {
      const x = q[qh++];
      for (let e = g.head[x]; e !== -1; e = g.next[e]) if (g.cap[e] > 0 && level[g.to[e]] < 0) { level[g.to[e]] = level[x] + 1; q[qt++] = g.to[e]; }
    }
    if (level[T] < 0) break;
    phases++;
    it.set(g.head);
    let f;
    while ((f = dfs(S, INF)) > 0) flow += f;
  }
  return { flow, phases };
}
function edmondsKarp(g) {
  const { S, T } = g;
  let flow = 0;
  const augCells = [], augCancels = [];
  const prev = new Int32Array(g.n), q = new Int32Array(g.n);
  for (;;) {
    prev.fill(-1);
    prev[S] = -2;
    let qh = 0, qt = 0;
    q[qt++] = S;
    while (qh < qt && prev[T] === -1) {
      const x = q[qh++];
      for (let e = g.head[x]; e !== -1; e = g.next[e]) {
        const y = g.to[e];
        if (g.cap[e] > 0 && prev[y] === -1) { prev[y] = e; q[qt++] = y; }
      }
    }
    if (prev[T] === -1) break;
    let f = INF, cells = 0, cancels = 0;
    for (let y = T; y !== S; y = g.to[prev[y] ^ 1]) f = Math.min(f, g.cap[prev[y]]);
    for (let y = T; y !== S; y = g.to[prev[y] ^ 1]) {
      const e = prev[y];
      g.cap[e] -= f; g.cap[e ^ 1] += f;
      if (e & 1) cancels++; else if (g.kind[e] === 0) cells++;
    }
    flow += f;
    augCells.push(cells);
    augCancels.push(cancels);
  }
  return { flow, augCells, augCancels };
}
function minCostMaxFlow(g) {
  const { S, T } = g;
  let flow = 0, cost = 0;
  const dist = new Int32Array(g.n), prev = new Int32Array(g.n), inq = new Uint8Array(g.n);
  for (;;) {
    dist.fill(INF); prev.fill(-1);
    dist[S] = 0;
    const q = [S];
    inq.fill(0); inq[S] = 1;
    for (let qh = 0; qh < q.length; qh++) { // SPFA (Bellman-Ford with queue); residual costs may be negative
      const x = q[qh]; inq[x] = 0;
      for (let e = g.head[x]; e !== -1; e = g.next[e]) {
        const y = g.to[e];
        if (g.cap[e] > 0 && dist[x] + g.cost[e] < dist[y]) {
          dist[y] = dist[x] + g.cost[e]; prev[y] = e;
          if (!inq[y]) { inq[y] = 1; q.push(y); }
        }
      }
    }
    if (dist[T] >= INF) break;
    let f = INF;
    for (let y = T; y !== S; y = g.to[prev[y] ^ 1]) f = Math.min(f, g.cap[prev[y]]);
    for (let y = T; y !== S; y = g.to[prev[y] ^ 1]) { g.cap[prev[y]] -= f; g.cap[prev[y] ^ 1] += f; }
    flow += f;
    cost += f * dist[T];
  }
  return { flow, cost };
}
// Flow conservation / capacity / antisymmetry invariants of a finished flow.
function conservationOk(g, value) {
  const bal = new Int32Array(g.n);
  for (let e = 0; e < g.m; e += 2) {
    const f = g.cap0[e] - g.cap[e];
    if (f < 0 || f > g.cap0[e] || g.cap[e ^ 1] !== f) return false;
    bal[g.to[e ^ 1]] -= f;
    bal[g.to[e]] += f;
  }
  for (let x = 0; x < g.n; x++) if (x !== g.S && x !== g.T && bal[x] !== 0) return false;
  return bal[g.T] === value && bal[g.S] === -value;
}
function residualReach(g) {
  const seen = new Uint8Array(g.n), q = [g.S];
  seen[g.S] = 1;
  for (let i = 0; i < q.length; i++) for (let e = g.head[q[i]]; e !== -1; e = g.next[e]) if (g.cap[e] > 0 && !seen[g.to[e]]) { seen[g.to[e]] = 1; q.push(g.to[e]); }
  return seen;
}
function residualCoReach(g) {
  const seen = new Uint8Array(g.n), q = [g.T];
  seen[g.T] = 1;
  for (let i = 0; i < q.length; i++) {
    for (let e = g.head[q[i]]; e !== -1; e = g.next[e]) { // e: y->x, so e^1: x->y
      const x = g.to[e];
      if (g.cap[e ^ 1] > 0 && !seen[x]) { seen[x] = 1; q.push(x); }
    }
  }
  return seen;
}
function cutsFromResidual(g, N) {
  const A = residualReach(g), B = residualCoReach(g), sourceSide = [], sinkSide = [];
  for (let v = 0; v < N; v++) {
    if (A[2 * v] && !A[2 * v + 1]) sourceSide.push(v);
    if (!B[2 * v] && B[2 * v + 1]) sinkSide.push(v);
  }
  return { sourceSide, sinkSide, unique: sourceSide.join(',') === sinkSide.join(',') };
}
function decompose(g, N) {
  const fl = new Int32Array(g.m);
  for (let e = 0; e < g.m; e += 2) fl[e] = g.cap0[e] - g.cap[e];
  const paths = [];
  for (;;) {
    let e0 = -1;
    for (let e = g.head[g.S]; e !== -1; e = g.next[e]) if (!(e & 1) && fl[e] > 0) { e0 = e; break; }
    if (e0 < 0) break;
    fl[e0]--;
    const nodes = [g.to[e0]];
    let x = g.to[e0];
    while (x !== g.T) {
      let nxt = -1;
      for (let e = g.head[x]; e !== -1; e = g.next[e]) if (!(e & 1) && fl[e] > 0) { nxt = e; break; }
      if (nxt < 0) throw Error('decomposition: conservation broken');
      fl[nxt]--;
      x = g.to[nxt];
      const at = nodes.indexOf(x);
      if (at >= 0) nodes.length = at + 1; // drop a circulation
      else if (x !== g.T) nodes.push(x);
    }
    paths.push(nodes.filter(z => !(z & 1)).map(z => z >> 1));
  }
  return paths;
}
function witnessSigma(b, paths) {
  const sigma = Int8Array.from(b.dir);
  let fixedViolations = 0;
  for (const p of paths) {
    for (let i = 0; i + 1 < p.length; i++) {
      let d = 0;
      while (d < 4 && nb(b, p[i], d) !== p[i + 1]) d++;
      if (d === 4 || (b.kind[p[i]] === FIXED && b.dir[p[i]] !== d)) fixedViolations++;
      sigma[p[i]] = d;
    }
  }
  return { sigma, fixedViolations };
}
function sealedBy(b, P, blocked) {
  const seen = new Uint8Array(b.N), q = [];
  for (const s of P.srcs) if (!blocked[s]) { seen[s] = 1; q.push(s); }
  for (let i = 0; i < q.length; i++) {
    const v = q[i];
    if (b.kind[v] === EXIT) return false;
    const o = P.outs[v];
    for (let j = 0; j < o.length; j += 2) if (!blocked[o[j]] && !seen[o[j]]) { seen[o[j]] = 1; q.push(o[j]); }
  }
  return true;
}

// Solver contract: value F, par taps, witness orientation, witness min cut, uniqueness flag. O(F * (V+E)).
function solve(b, P = prep(b)) {
  const g1 = network(b, P), d = dinic(g1);
  const cuts = cutsFromResidual(g1, b.N);
  const paths = decompose(g1, b.N);
  const g3 = network(b, P), mc = minCostMaxFlow(g3);
  const mPaths = decompose(g3, b.N);
  const wit = witnessSigma(b, mPaths);
  return {
    F: d.flow, phases: d.phases, conserved: conservationOk(g1, d.flow) && conservationOk(g3, mc.flow),
    parTaps: mc.cost, mcmfFlow: mc.flow, cut: cuts.sourceSide, sinkCut: cuts.sinkSide, uniqueCut: cuts.unique,
    paths, parPaths: mPaths, sigma: wit.sigma, fixedViolations: wit.fixedViolations
  };
}

// ------------------------------------------------------------------ brute force references
function permutations(a) {
  if (a.length <= 1) return [a.slice()];
  const out = [];
  a.forEach((x, i) => permutations(a.slice(0, i).concat(a.slice(i + 1))).forEach(p => out.push([x].concat(p))));
  return out;
}
function bruteRoute(b, P, orders, colours) {
  const r = P.rots.length, total = 2 ** (2 * r), sigma = Int8Array.from(b.dir), used = new Uint8Array(b.N);
  let best = -1, bestTaps = INF, nBest = 0, t1fail = 0, matchedBest = 0;
  for (let idx = 0; idx < total; idx++) {
    let t = 0;
    for (let j = 0; j < r; j++) {
      const v = P.rots[j], dd = Math.floor(idx / 4 ** j) % 4;
      sigma[v] = dd;
      t += (dd - b.dir[v] + 4) & 3;
    }
    const closed = exitsReached(b, sigma, P.srcs);
    let del = -1;
    for (const ord of orders) {
      const x = simulate(b, sigma, ord, used);
      if (del < 0) del = x;
      if (x !== closed) t1fail++;
    }
    if (del > best) { best = del; bestTaps = t; nBest = 1; }
    else if (del === best) { nBest++; if (t < bestTaps) bestTaps = t; }
    if (colours) {
      let m = 0;
      for (let i = 0; i < colours.src.length; i++) if (walkEnd(b, sigma, colours.src[i]) === colours.exit[i]) m++;
      if (m > matchedBest) matchedBest = m;
    }
  }
  return { best, bestTaps, nBest, total, t1fail, matchedBest };
}
function bruteSeal(b, P) {
  const cells = [];
  for (let v = 0; v < b.N; v++) if (b.kind[v] !== WALL) cells.push(v);
  const out = new Int32Array(b.N);
  let srcMask = 0, exitMask = 0;
  for (let v = 0; v < b.N; v++) {
    const o = P.outs[v];
    for (let j = 0; j < o.length; j += 2) out[v] |= 1 << o[j];
  }
  for (const s of P.srcs) srcMask |= 1 << s;
  for (const e of P.exits) exitMask |= 1 << e;
  let min = INF, count = 0;
  for (let m = 0; m < 1 << cells.length; m++) {
    let X = 0, pc = 0;
    for (let i = 0; i < cells.length; i++) if (m >> i & 1) { X |= 1 << cells[i]; pc++; }
    if (pc > min) continue;
    let reach = srcMask & ~X, frontier = reach;
    while (frontier) {
      const v = 31 - Math.clz32(frontier & -frontier);
      frontier &= frontier - 1;
      const nx = out[v] & ~X & ~reach;
      reach |= nx;
      frontier |= nx;
    }
    if (!(reach & exitMask)) { if (pc < min) { min = pc; count = 1; } else count++; }
  }
  return { min, count };
}

// ------------------------------------------------------------------ exhaustive / sampled verification
function symbols(withFacing) {
  if (withFacing === 'A8') { // reduced alphabet for 2x3: # E > v < @ S> S@  (ROT facing right)
    return [{ k: WALL, d: 0, src: 0 }, { k: EXIT, d: 0, src: 0 }, { k: FIXED, d: 0, src: 0 }, { k: FIXED, d: 1, src: 0 },
      { k: FIXED, d: 2, src: 0 }, { k: ROT, d: 0, src: 0 }, { k: FIXED, d: 0, src: 1 }, { k: ROT, d: 0, src: 1 }];
  }
  const s = [{ k: WALL, d: 0, src: 0 }, { k: EXIT, d: 0, src: 0 }];
  for (const src of [0, 1]) {
    for (let d = 0; d < 4; d++) s.push({ k: FIXED, d, src });
    for (let d = 0; d < (withFacing ? 4 : 1); d++) s.push({ k: ROT, d, src });
  }
  return s;
}
function newStats(name) {
  return {
    name, boards: 0, orientationsSimulated: 0, mismatches: {}, firstCounterexample: {},
    flowValueHistogram: {}, uniqueCutBoards: 0, multiCutBoards: 0, maxMinCutCount: 0, gapLabelled: { eligible: 0, gap: 0, maxGap: 0, example: null }
  };
}
function bump(st, key, b, info) {
  st.mismatches[key] = (st.mismatches[key] || 0) + 1;
  if (!st.firstCounterexample[key]) st.firstCounterexample[key] = { board: encode(b), info };
}
function checkBoard(b, st, allOrders, labelled) {
  const P = prep(b);
  st.boards++;
  const sol = solve(b, P);
  const g2 = network(b, P), ek = edmondsKarp(g2);
  const orders = allOrders ? permutations(P.srcs) : [P.srcs, P.srcs.slice().reverse()];
  let colours = null;
  if (labelled && P.srcs.length === 2 && P.exits.length === 2) colours = { src: P.srcs, exit: P.exits };
  const br = bruteRoute(b, P, orders, colours);
  const bs = bruteSeal(b, P);
  st.orientationsSimulated += br.total * orders.length;
  const used = new Uint8Array(b.N);
  const witDelivered = simulate(b, sol.sigma, P.srcs, used);
  const blocked = new Uint8Array(b.N);
  sol.cut.forEach(v => { blocked[v] = 1; });
  if (br.t1fail) bump(st, 'T1_orderIndependentClosedForm', b, br.t1fail);
  if (sol.F !== ek.flow) bump(st, 'T2_dinicVsEdmondsKarp', b, [sol.F, ek.flow]);
  if (sol.F !== br.best) bump(st, 'T2_flowVsBruteRoute', b, [sol.F, br.best]);
  if (sol.F !== bs.min) bump(st, 'T2_flowVsBruteSeal', b, [sol.F, bs.min]);
  if (sol.mcmfFlow !== sol.F) bump(st, 'T3_mcmfFlowValue', b, [sol.mcmfFlow, sol.F]);
  if (sol.parTaps !== br.bestTaps) bump(st, 'T3_parTapsVsBrute', b, [sol.parTaps, br.bestTaps]);
  if (sol.uniqueCut !== (bs.count === 1)) bump(st, 'T4_uniqueFlagVsBruteCount', b, [sol.uniqueCut, bs.count]);
  if (!sol.conserved) bump(st, 'INV_conservation', b, null);
  if (sol.fixedViolations) bump(st, 'T5_witnessUsesFixedArrowWrongly', b, sol.fixedViolations);
  if (witDelivered !== sol.F) bump(st, 'T5_witnessSigmaDelivers', b, [witDelivered, sol.F]);
  if (taps(b, sol.sigma) !== sol.parTaps) bump(st, 'T5_witnessSigmaTaps', b, [taps(b, sol.sigma), sol.parTaps]);
  if (sol.cut.length !== sol.F || !sealedBy(b, P, blocked)) bump(st, 'T5_witnessCutSeals', b, sol.cut);
  st.flowValueHistogram[sol.F] = (st.flowValueHistogram[sol.F] || 0) + 1;
  if (bs.count === 1) st.uniqueCutBoards++; else st.multiCutBoards++;
  st.maxMinCutCount = Math.max(st.maxMinCutCount, bs.count);
  if (colours) {
    st.gapLabelled.eligible++;
    const gap = sol.F - br.matchedBest;
    if (gap < 0) bump(st, 'N1_labelledExceedsFlow', b, [br.matchedBest, sol.F]);
    if (gap > 0) {
      st.gapLabelled.gap++;
      if (gap > st.gapLabelled.maxGap || !st.gapLabelled.example) {
        st.gapLabelled.maxGap = Math.max(st.gapLabelled.maxGap, gap);
        st.gapLabelled.example = { board: encode(b), F: sol.F, matchedOptimum: br.matchedBest, colouredSources: P.srcs, colouredExits: P.exits };
      }
    }
  }
}
function exhaustive(w, h, withFacing, allOrders, labelled, limit = Infinity) {
  const sym = symbols(withFacing), N = w * h, st = newStats(`exhaustive ${w}x${h}, ${sym.length} cell symbols${withFacing === 'A8' ? ' (# E > v < @ S> S@; ROT facing right)' : withFacing ? ' (# E, 4 fixed, 4 ROT facings, each arrow with/without source)' : ' (ROT facing right only)'}`);
  const t0 = Date.now(), digits = new Int32Array(N), total = Math.min(limit, sym.length ** N);
  const b = makeBoard(w, h);
  for (let idx = 0; idx < total; idx++) {
    let x = idx;
    for (let i = 0; i < N; i++) { digits[i] = x % sym.length; x = Math.floor(x / sym.length); const s = sym[digits[i]]; b.kind[i] = s.k; b.dir[i] = s.d; b.src[i] = s.src; }
    checkBoard(b, st, allOrders, labelled);
  }
  st.expectedBoards = total;
  st.ms = Date.now() - t0;
  return st;
}
function sampled(w, h, count, seed, maxRot) {
  const sym = symbols(true), N = w * h, st = newStats(`sampled ${w}x${h}: ${count} boards, splitmix32 seed ${seed}, 18 symbols uniform, conditioned on <= ${maxRot} ROT cells (redraw otherwise)`);
  const rnd = splitmix32(seed), t0 = Date.now(), b = makeBoard(w, h);
  let redraws = 0;
  while (st.boards < count) {
    let rots = 0;
    for (let i = 0; i < N; i++) { const s = sym[Math.floor(rnd() * sym.length)]; b.kind[i] = s.k; b.dir[i] = s.d; b.src[i] = s.src; if (s.k === ROT) rots++; }
    if (rots > maxRot) { redraws++; continue; }
    checkBoard(b, st, false, true);
  }
  st.redraws = redraws;
  st.ms = Date.now() - t0;
  return st;
}

// ------------------------------------------------------------------ generator + difficulty proxies
function pickDir(rnd) { const r = rnd(); return r < 0.4 ? 0 : r < 0.6 ? 1 : r < 0.8 ? 3 : 2; }
function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Planted generator: sources on the left column, exits on the right column; `cfg.planted` vertex-disjoint
// routes are carved with random-weight shortest paths (so F >= planted unless a route fails to carve);
// route cells become ROT (random facing, so taps are needed) or FIXED along the route; every other cell is a
// wall (wallP), a decoy ROT (decoyRotP) or a random FIXED arrow. More sources than exits creates scarcity.
function generate(seed, cfg) {
  const rnd = splitmix32(seed), { w, h } = cfg, b = makeBoard(w, h);
  const rowsE = shuffle([...Array(h).keys()], rnd).slice(0, cfg.exits), rowsS = shuffle([...Array(h).keys()], rnd).slice(0, cfg.sources);
  const carved = new Uint8Array(b.N), reserved = new Uint8Array(b.N);
  rowsE.forEach(y => { reserved[y * w + w - 1] = 1; });
  rowsS.forEach(y => { reserved[y * w] = 1; });
  const planted = Math.min(cfg.planted, rowsE.length, rowsS.length);
  // pair rows in sorted order: disjoint left-to-right routes in a planar grid cannot cross
  const pS = rowsS.slice(0, planted).sort((a, c) => a - c), pE = rowsE.slice(0, planted).sort((a, c) => a - c);
  for (let i = 0; i < planted; i++) {
    const s = pS[i] * w, t = pE[i] * w + w - 1;
    const wt = Float64Array.from({ length: b.N }, () => 1 + 3 * rnd());
    const dist = new Float64Array(b.N).fill(Infinity), prev = new Int32Array(b.N).fill(-1), done = new Uint8Array(b.N);
    dist[s] = 0;
    for (;;) {
      let v = -1;
      for (let u = 0; u < b.N; u++) if (!done[u] && dist[u] < Infinity && (v < 0 || dist[u] < dist[v])) v = u;
      if (v < 0 || v === t) break;
      done[v] = 1;
      for (let d = 0; d < 4; d++) {
        const u = nb(b, v, d);
        if (u < 0 || carved[u] || (reserved[u] && u !== t) || dist[v] + wt[u] >= dist[u]) continue;
        dist[u] = dist[v] + wt[u]; prev[u] = v;
      }
    }
    if (dist[t] === Infinity) continue;
    const route = [];
    for (let v = t; v !== -1; v = prev[v]) route.unshift(v);
    for (let k = 0; k + 1 < route.length; k++) {
      const v = route[k];
      let d = 0;
      while (nb(b, v, d) !== route[k + 1]) d++;
      carved[v] = 1;
      if (rnd() < cfg.routeRotP) { b.kind[v] = ROT; b.dir[v] = Math.floor(rnd() * 4); } else { b.kind[v] = FIXED; b.dir[v] = d; }
    }
    carved[t] = 1;
  }
  for (let v = 0; v < b.N; v++) {
    if (carved[v] || reserved[v]) continue;
    if (rnd() < cfg.wallP) b.kind[v] = WALL;
    else if (rnd() < cfg.decoyRotP) { b.kind[v] = ROT; b.dir[v] = Math.floor(rnd() * 4); }
    else { b.kind[v] = FIXED; b.dir[v] = pickDir(rnd); }
  }
  rowsE.forEach(y => { const v = y * w + w - 1; b.kind[v] = EXIT; b.dir[v] = 0; });
  rowsS.forEach(y => {
    const v = y * w;
    if (!carved[v]) { b.kind[v] = rnd() < 0.5 ? ROT : FIXED; b.dir[v] = b.kind[v] === ROT ? Math.floor(rnd() * 4) : 0; }
    b.src[v] = 1;
  });
  return b;
}
function greedy(b, P, order) {
  const used = new Uint8Array(b.N), prev = new Int32Array(b.N);
  let count = 0;
  for (const s of order) {
    if (used[s]) continue;
    prev.fill(-2);
    prev[s] = -1;
    const q = [s];
    let hit = -1;
    for (let i = 0; i < q.length && hit < 0; i++) {
      const v = q[i], o = P.outs[v];
      for (let j = 0; j < o.length; j += 2) {
        const u = o[j];
        if (used[u] || prev[u] !== -2) continue;
        prev[u] = v;
        if (b.kind[u] === EXIT) { hit = u; break; }
        q.push(u);
      }
    }
    if (hit < 0) continue;
    for (let v = hit; v !== -1; v = prev[v]) used[v] = 1;
    count++;
  }
  return count;
}
function binom(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }
function countMinCuts(b, P, F, cap) {
  // only cells on some source->exit path of D can be in a minimum cut
  const fw = new Uint8Array(b.N), bw = new Uint8Array(b.N), rev = Array.from({ length: b.N }, () => []);
  for (let v = 0; v < b.N; v++) for (let j = 0; j < P.outs[v].length; j += 2) rev[P.outs[v][j]].push(v);
  const q1 = P.srcs.slice(); q1.forEach(s => { fw[s] = 1; });
  for (let i = 0; i < q1.length; i++) for (let j = 0; j < P.outs[q1[i]].length; j += 2) { const u = P.outs[q1[i]][j]; if (!fw[u]) { fw[u] = 1; q1.push(u); } }
  const q2 = P.exits.slice(); q2.forEach(e => { bw[e] = 1; });
  for (let i = 0; i < q2.length; i++) for (const u of rev[q2[i]]) if (!bw[u]) { bw[u] = 1; q2.push(u); }
  const rel = [];
  for (let v = 0; v < b.N; v++) if (fw[v] && bw[v]) rel.push(v);
  const combos = binom(rel.length, F);
  if (F === 0 || combos > cap) return { count: F === 0 ? 1 : null, relevantCells: rel.length, combos };
  const blocked = new Uint8Array(b.N), idx = [...Array(F).keys()];
  let count = 0;
  for (;;) {
    idx.forEach(i => { blocked[rel[i]] = 1; });
    if (sealedBy(b, P, blocked)) count++;
    idx.forEach(i => { blocked[rel[i]] = 0; });
    let i = F - 1;
    while (i >= 0 && idx[i] === rel.length - F + i) i--;
    if (i < 0) break;
    idx[i]++;
    for (let j = i + 1; j < F; j++) idx[j] = idx[j - 1] + 1;
  }
  return { count, relevantCells: rel.length, combos };
}
function densityOf(b, P, F, seed, exactMaxRot, samples) {
  const r = P.rots.length, sigma = Int8Array.from(b.dir), used = new Uint8Array(b.N);
  if (r <= exactMaxRot) {
    let hit = 0;
    const total = 4 ** r;
    for (let idx = 0; idx < total; idx++) {
      for (let j = 0; j < r; j++) sigma[P.rots[j]] = Math.floor(idx / 4 ** j) % 4;
      if (simulate(b, sigma, P.srcs, used) === F) hit++;
    }
    return { exact: true, optimal: hit, of: total, density: hit / total };
  }
  const rnd = splitmix32(seed);
  let hit = 0;
  for (let k = 0; k < samples; k++) {
    for (let j = 0; j < r; j++) sigma[P.rots[j]] = Math.floor(rnd() * 4);
    if (simulate(b, sigma, P.srcs, used) === F) hit++;
  }
  return { exact: false, optimal: hit, of: samples, density: hit / samples };
}
function metrics(b, seed) {
  const P = prep(b), sol = solve(b, P);
  const ek = edmondsKarp(network(b, P));
  const perms = permutations(P.srcs), gres = perms.map(o => greedy(b, P, o));
  const bestGreedy = Math.max(...gres), worstGreedy = Math.min(...gres);
  const mc = countMinCuts(b, P, sol.F, 300000);
  const dens = densityOf(b, P, sol.F, seed ^ 0x5bd1e995, 7, 10000);
  return {
    F: sol.F, sources: P.srcs.length, exits: P.exits.length, slack: P.srcs.length - sol.F, rotCells: P.rots.length,
    log2OrientationSpace: 2 * P.rots.length, parTaps: sol.parTaps, uniqueMinCut: sol.uniqueCut, minCut: sol.cut,
    minCutCount: mc.count, minCutCountRelevantCells: mc.relevantCells,
    ekAugmentingPathCells: ek.augCells, ekCancellations: ek.augCancels.reduce((a, c) => a + c, 0), dinicPhases: sol.phases,
    greedyIndexOrder: greedy(b, P, P.srcs), bestGreedy, worstGreedy, trapOrderFraction: gres.filter(x => x < sol.F).length / gres.length,
    routeLengths: sol.parPaths.map(p => p.length), solutionDensity: dens,
    tier: sol.F < 2 ? 'reject' : worstGreedy === sol.F ? 'intro' : bestGreedy === sol.F ? 'medium' : 'hard',
    witnessDelivers: simulate(b, sol.sigma, P.srcs, new Uint8Array(b.N)) === sol.F
  };
}
function runGenerator(baseSeed, attempts, keepPerTier) {
  const cfgs = [
    { w: 6, h: 6, wallP: 0.25, decoyRotP: 0.25, routeRotP: 0.5, sources: 4, exits: 3, planted: 3 },
    { w: 7, h: 7, wallP: 0.3, decoyRotP: 0.25, routeRotP: 0.5, sources: 5, exits: 4, planted: 3 }
  ];
  const tierCounts = {}, levels = { intro: [], medium: [], hard: [] }, trace = [];
  const agg = { uniqueMinCut: 0, accepted: 0, sumF: 0, sumSlack: 0, sumParTaps: 0, withCancellation: 0, densityZeroInSample: 0 };
  let n = 0;
  for (let k = 0; k < attempts; k++) {
    const cfg = cfgs[k % cfgs.length], seed = (baseSeed + k) >>> 0;
    const b = generate(seed, cfg), m = metrics(b, seed);
    n++;
    trace.push(sha({ board: encode(b), m }).slice(0, 16));
    tierCounts[m.tier] = (tierCounts[m.tier] || 0) + 1;
    if (m.tier !== 'reject') {
      agg.accepted++; agg.sumF += m.F; agg.sumSlack += m.slack; agg.sumParTaps += m.parTaps;
      if (m.uniqueMinCut) agg.uniqueMinCut++;
      if (m.ekCancellations > 0) agg.withCancellation++;
      if (m.solutionDensity.optimal === 0) agg.densityZeroInSample++;
      if (levels[m.tier].length < keepPerTier) levels[m.tier].push({ seed, cfg, board: encode(b), metrics: m });
    }
  }
  return { attempts: n, tierCounts, aggregateOverAccepted: agg, levels, trace };
}
function sha(o) { return crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex'); }

function benchmark(seed, size, boards) {
  const times = { dinicMs: [], ekMs: [], mcmfMs: [] };
  let sumF = 0;
  for (let k = 0; k < boards; k++) {
    const b = generate(seed + k, { w: size, h: size, wallP: 0.25, decoyRotP: 0.3, routeRotP: 0.5, sources: Math.floor(size / 2), exits: Math.floor(size / 3), planted: Math.floor(size / 3) });
    const P = prep(b);
    let t = process.hrtime.bigint();
    const f1 = dinic(network(b, P)).flow;
    times.dinicMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    t = process.hrtime.bigint();
    const f2 = edmondsKarp(network(b, P)).flow;
    times.ekMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    t = process.hrtime.bigint();
    const f3 = minCostMaxFlow(network(b, P)).flow;
    times.mcmfMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    if (f1 !== f2 || f1 !== f3) throw Error('benchmark disagreement at seed ' + (seed + k));
    sumF += f1;
  }
  const summary = a => ({ mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(4), max: +Math.max(...a).toFixed(4) });
  return { size: `${size}x${size}`, boards, meanF: +(sumF / boards).toFixed(3), dinicMs: summary(times.dinicMs), ekMs: summary(times.ekMs), mcmfMs: summary(times.mcmfMs) };
}

// ------------------------------------------------------------------ main
if (require.main === module) {
  const quick = process.argv.includes('--quick');
  const write = !quick || process.argv.includes('--write');
  const t0 = Date.now();
  const out = { agent: 'P05-FLOW', command: quick ? 'node research\\r002\\puzzles\\flow_routing.cjs --quick' : 'node research\\r002\\puzzles\\flow_routing.cjs', node: process.version, quick };
  const log = s => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

  const ex = [];
  ex.push(exhaustive(2, 2, true, true, true)); log(JSON.stringify(ex[0].mismatches) + ' ' + ex[0].boards + ' boards 2x2');
  ex.push(exhaustive(1, 4, true, true, true)); log(JSON.stringify(ex[1].mismatches) + ' ' + ex[1].boards + ' boards 1x4');
  if (!quick) {
    ex.push(exhaustive(2, 3, 'A8', false, true)); log(JSON.stringify(ex[2].mismatches) + ' ' + ex[2].boards + ' boards 2x3');
    ex.push(sampled(3, 3, 20000, 20261128, 7)); log(JSON.stringify(ex[3].mismatches) + ' ' + ex[3].boards + ' boards 3x3 sample');
  }
  out.verification = ex;

  const attempts = quick ? 40 : 300, recheck = quick ? 20 : 60;
  const gen1 = runGenerator(0xA11CE, attempts, quick ? 2 : 8);
  const gen2 = runGenerator(0xA11CE, recheck, quick ? 2 : 8);
  out.generator = {
    baseSeed: 0xA11CE, configs: 'alternating 6x6 (wall 0.25, decoy ROT 0.25, 4 sources left column, 3 exits right column, 3 planted disjoint routes with ROT prob 0.5) and 7x7 (wall 0.3, decoy ROT 0.25, 5 sources, 4 exits, 3 planted routes)',
    tierRule: "reject: F<2; intro: every source order of the no-reroute greedy reaches F; medium: some order reaches F, some do not; hard: no order of the no-reroute greedy reaches F",
    deterministic: JSON.stringify(gen2.trace) === JSON.stringify(gen1.trace.slice(0, recheck)), determinismRecheckedAttempts: recheck,
    sha256: sha(gen1), ...gen1
  };
  delete out.generator.trace;
  log('generator ' + JSON.stringify(gen1.tierCounts) + ' deterministic=' + out.generator.deterministic);
  out.benchmark = quick ? [benchmark(777, 10, 20)] : [benchmark(777, 10, 200), benchmark(888, 15, 100), benchmark(999, 30, 20)];
  log('benchmark ' + JSON.stringify(out.benchmark));
  out.totalMs = Date.now() - t0;
  const totalMismatches = ex.reduce((a, s) => a + Object.values(s.mismatches).reduce((x, y) => x + y, 0), 0);
  out.totalMismatches = totalMismatches;
  log('TOTAL mismatches=' + totalMismatches);
  if (write) {
    const file = path.join(__dirname, 'results_flow_routing.json');
    fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
    log('wrote ' + file);
  }
  process.exitCode = totalMismatches ? 1 : 0;
}

module.exports = { splitmix32, makeBoard, prep, simulate, solve, network, dinic, edmondsKarp, minCostMaxFlow, bruteRoute, bruteSeal, generate, metrics, encode, exhaustive, sampled, runGenerator };
