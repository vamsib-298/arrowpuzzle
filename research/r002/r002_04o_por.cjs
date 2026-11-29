'use strict';
/**
 * R002-04O — partial-order reduction (sleep sets, strong stubborn sets), IDA* with a transposition table,
 * and depth-first branch and bound for rules-2 search. Research only: reads production modules, is never
 * imported by production.
 *
 * Part 1  Independence relation: every claimed-independent pair of enabled actions is checked for the
 *         diamond property (both orders executable, same canonical state) and for Godefroid's stronger
 *         "neither enables nor disables" condition, exhaustively on every reachable reference-model state.
 * Part 2  Sleep sets + strong stubborn sets inside layered BFS and A*; distances/verdicts versus exact h*.
 * Part 3  IDA*+TT and DFBnB+TT versus A* (production + mirror) on medium, stress and orient specs at 20k/50k budgets.
 *
 * Reproduce (the recorded run used POR_SMALL=2000 POR_MED=100 POR_P3_MED=30 POR_P3_STRESS=30 POR_P3_ORIENT=30 POR_TIME_MS=5000):
 *   node .work\swarm\slot.cjs cpu --tag A04O --timeout 40 -- node research\r002\r002_04o_por.cjs
 * Knobs (env): POR_SMALL (3000), POR_MED (150), POR_P3_MED (40), POR_P3_STRESS (40), POR_P3_ORIENT (30), POR_GENX (10),
 *              POR_TIME_MS (6000), POR_PARTS (small,studio,medium,p3), POR_OUT (results path)
 */
const fs = require('node:fs');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { referenceModel, randomSpec, splitmix32 } = require('./r002_02_proof_audit.cjs');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');
const heapNow = () => { gc(); return process.memoryUsage().heapUsed; };

const SMALL = Number(process.env.POR_SMALL || 3000);
const MED = Number(process.env.POR_MED || 150);
const P3_MED = Number(process.env.POR_P3_MED || 40);
const P3_STRESS = Number(process.env.POR_P3_STRESS || 40);
const P3_ORIENT = Number(process.env.POR_P3_ORIENT || 30);
const GENX = Number(process.env.POR_GENX || 10);
const TIME_MS = Number(process.env.POR_TIME_MS || 6000);

// ---------------------------------------------------------------------------------------------
// Action alphabet shared by both adapters. One escape per linked group (representative = min id),
// one rotate per rotating arrow, one reverse per reversible arrow; order = production A* order
// (arrow id ascending, escape/rotate/reverse).
// ---------------------------------------------------------------------------------------------
function buildActions(A, groupOf, rotSet, revSet) {
  const acts = [], escOf = new Array(A).fill(-1), orient = Array.from({ length: A }, () => []);
  for (let i = 0; i < A; i++) {
    const g = groupOf[i], rep = Math.min(...g);
    if (rep === i) { escOf[i] = acts.length; acts.push({ kind: 'esc', id: i, members: g.slice().sort((a, b) => a - b) }); }
    if (rotSet.has(i)) { orient[i].push(acts.length); acts.push({ kind: 'rot', id: i, members: [i] }); }
    if (revSet.has(i)) { orient[i].push(acts.length); acts.push({ kind: 'rev', id: i, members: [i] }); }
  }
  for (let i = 0; i < A; i++) escOf[i] = escOf[Math.min(...groupOf[i])];
  const K = acts.length;
  if (K > 30) throw Error('action bitmask supports up to 30 actions');
  // Static dependency D: a == b, or {esc_G, rot_i/rev_i} with i in G. Everything else is claimed independent.
  const dep = (a, b) => {
    if (a === b) return true;
    const x = acts[a], y = acts[b];
    if (x.kind === 'esc' && y.kind !== 'esc') return x.members.includes(y.id);
    if (y.kind === 'esc' && x.kind !== 'esc') return y.members.includes(x.id);
    return false;
  };
  const indep = new Int32Array(K);
  for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) if (!dep(a, b)) indep[a] |= (1 << b);
  // Interference (may disable / non-commuting) used by stubborn sets: exactly the off-diagonal of D.
  const interf = acts.map((x, a) => acts.map((_, b) => b).filter(b => b !== a && dep(a, b)));
  const reps = [...new Set(groupOf.map(g => Math.min(...g)))].sort((a, b) => a - b);
  return { acts, K, escOf, orient, indep, interf, reps, dep };
}

// ---------------------------------------------------------------------------------------------
// Adapter 1: the independent reference model of R002-02 (canonical string states).
// ---------------------------------------------------------------------------------------------
function refTS(spec) {
  const ref = referenceModel(spec);
  const { n, paths } = spec, A = ref.A;
  const xy = c => [c % n, Math.floor(c / n)];
  const cellsOf = paths.map(p => new Set(p));
  const keysOf = paths.map(() => []);
  for (const [a, k] of spec.locks || []) keysOf[a].push(k);
  const portalMate = new Map();
  for (const [a, b] of spec.portals || []) { portalMate.set(a, b); portalMate.set(b, a); }
  const gateKey = new Map((spec.gates || []).map(([c, k]) => [c, k]));
  const base = buildActions(A, ref.groupOf, new Set(spec.rotating || []), new Set(spec.reversible || []));
  const stats = { rays: 0 };
  // First obstacle on member i's ray (same walk as ref.rayClear; validated against it in Part 1).
  function reason(s, i, members) {
    stats.rays++;
    for (const k of keysOf[i]) if (s.live[k]) return { t: 'key', b: k };
    const p = paths[i];
    const head = s.rev[i] ? p[0] : p[p.length - 1], prev = s.rev[i] ? p[1] : p[p.length - 2];
    let [x, y] = xy(head); const [px, py] = xy(prev);
    let dx = x - px, dy = y - py;
    for (let t = 0; t < s.turns[i]; t++) { const ndx = -dy, ndy = dx; dx = ndx; dy = ndy; }
    const landed = new Set();
    for (;;) {
      x += dx; y += dy;
      if (x < 0 || y < 0 || x >= n || y >= n) return { t: 'clear' };
      let c = y * n + x;
      if (landed.has(c)) return { t: 'cycle' };
      landed.add(c);
      if (cellsOf[i].has(c)) return { t: 'self' };
      for (let j = 0; j < A; j++) if (j !== i && s.live[j] && !members.includes(j) && cellsOf[j].has(c)) return { t: 'arrow', b: j };
      if (gateKey.has(c) && s.live[gateKey.get(c)]) return { t: 'gate', b: gateKey.get(c) };
      if (portalMate.has(c)) { c = portalMate.get(c); [x, y] = xy(c); }
    }
  }
  const ts = {
    name: 'ref', A, ...base, stats, ref, initial: ref.initial,
    key: s => ref.canon(s),
    isGoal: s => !s.live.includes(true),
    liveArrow: (s, i) => s.live[i],
    enabled(s, a) {
      const x = base.acts[a];
      if (!s.live[x.id]) return false;
      if (x.kind !== 'esc') return true;
      for (const m of x.members) { stats.rays++; if (!ref.rayClear(s, m, x.members)) return false; }
      return true;
    },
    apply(s, a) {
      const x = base.acts[a];
      if (x.kind === 'rot') { const t = s.turns.slice(); t[x.id] = (t[x.id] + 1) % 4; return { live: s.live, turns: t, rev: s.rev }; }
      if (x.kind === 'rev') { const r = s.rev.slice(); r[x.id] = !r[x.id]; return { live: s.live, turns: s.turns, rev: r }; }
      const live = s.live.slice(), t = s.turns.slice(), r = s.rev.slice();
      for (const m of x.members) { live[m] = false; t[m] = 0; r[m] = false; }
      return { live, turns: t, rev: r };
    },
    reason
  };
  ts.h = s => prodLikeH(ts, s);
  return ts;
}

// ---------------------------------------------------------------------------------------------
// Adapter 2: production primitives (Mechanics.compile -> step/clear/blockerFor, production stateKey).
// ---------------------------------------------------------------------------------------------
const TYPE = { esc: 'escape', rot: 'rotate', rev: 'reverse' };
function prodTS(spec) {
  const P = M.compile(spec), A = P.count;
  const base = buildActions(A, P.group, P.turnable, P.flippable);
  const stats = { rays: 0 };
  const ts = {
    name: 'prod', A, P, ...base, stats, initial: P.initial,
    key: s => s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : ''),
    isGoal: s => !s.live,
    liveArrow: (s, i) => Boolean(s.live & (1 << i)),
    enabled(s, a) {
      const x = base.acts[a];
      if (!(s.live & (1 << x.id))) return false;
      if (x.kind !== 'esc') return true;
      for (const m of x.members) { stats.rays++; if (!P.clear(s, m, x.members)) return false; }
      return true;
    },
    apply: (s, a) => P.step(s, { type: TYPE[base.acts[a].kind], id: base.acts[a].id }),
    reason(s, m, members) {
      stats.rays++;
      for (const k of P.keys[m]) if (s.live & (1 << k)) return { t: 'key', b: k };
      const r = P.blockerFor(s, m, members);
      if (r === -1) return { t: 'clear' };
      if (r === -2) return { t: 'cycle' };
      if (r === m) return { t: 'self' };
      return { t: 'arrow', b: r }; // occupant or live gate key (NES rule is identical for both)
    }
  };
  ts.h = s => prodLikeH(ts, s);
  return ts;
}

// Production solveAStar heuristic: live linked groups + 1 if no live group can escape now.
function prodLikeH(ts, s) {
  if (ts.isGoal(s)) return 0;
  let groups = 0, any = false;
  for (const r of ts.reps) if (ts.liveArrow(s, r)) { groups++; if (!any && ts.enabled(s, ts.escOf[r])) any = true; }
  return groups + (any ? 0 : 1);
}

// ---------------------------------------------------------------------------------------------
// Strong stubborn sets (Valmari; Alkhazraji/Wehrle/Helmert-style for goal reachability):
//  S0 = {esc_G0} for a live group G0 (necessary enabling set of the goal "every arrow escaped");
//  enabled a in S  => all interferers of a in S;  disabled a in S => a necessary enabling set of a in S.
// Necessary enabling set of a disabled esc_G: pick a blocked member m; obstacle on m's current ray
//  key k (k not in G)            -> {esc_G(k)}                    (k in G: never enabled -> {})
//  live arrow / live gate key b  -> {esc_G(b)} + orientation ops of m (b in G: orientation ops only)
//  own cell / portal cycle       -> orientation ops of m
// A disabled rot_i/rev_i (i dead) can never be re-enabled -> {}.
// ---------------------------------------------------------------------------------------------
function nesCandidates(ts, s, a, en) {
  const x = ts.acts[a];
  if (x.kind !== 'esc' || !ts.liveArrow(s, x.id)) return [[]];
  const out = [];
  for (const m of x.members) {
    const r = ts.reason(s, m, x.members);
    if (r.t === 'clear') continue;
    if (r.t === 'key') out.push(x.members.includes(r.b) ? [] : [ts.escOf[r.b]]);
    else if (r.t === 'arrow' || r.t === 'gate') out.push((x.members.includes(r.b) ? [] : [ts.escOf[r.b]]).concat(ts.orient[m]));
    else out.push(ts.orient[m].slice());
  }
  if (!out.length) throw Error('NES requested for an enabled escape');
  return out;
}
function stubbornSet(ts, s, strategy) {
  if (ts.isGoal(s)) return [];
  const K = ts.K, enc = new Int8Array(K).fill(-1);
  const en = a => (enc[a] < 0 ? (enc[a] = ts.enabled(s, a) ? 1 : 0) : enc[a]) === 1;
  const closure = a0 => {
    const inS = new Uint8Array(K), work = [a0]; inS[a0] = 1;
    while (work.length) {
      const a = work.pop();
      let add;
      if (en(a)) add = ts.interf[a];
      else {
        const cands = nesCandidates(ts, s, a, en);
        let best = null, bestNew = Infinity;
        for (const c of cands) { const nw = c.filter(b => !inS[b]).length; if (nw < bestNew) { best = c; bestNew = nw; } }
        add = best;
      }
      for (const b of add) if (!inS[b]) { inS[b] = 1; work.push(b); }
    }
    const res = [];
    for (let a = 0; a < K; a++) if (inS[a] && en(a)) res.push(a);
    return res;
  };
  const live = ts.reps.filter(r => ts.liveArrow(s, r));
  if (strategy === 'first') return closure(ts.escOf[live[0]]);
  let best = null;
  for (const r of live) { const c = closure(ts.escOf[r]); if (!best || c.length < best.length) best = c; if (best.length <= 1) break; }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Searches. Metrics: expanded states, generated successors (= edges evaluated: apply + hash lookup),
// stored states, escape ray walks (stats.rays), wall time.
// ---------------------------------------------------------------------------------------------
function enabledList(ts, s, skipMask) {
  const out = [];
  for (let a = 0; a < ts.K; a++) { if ((skipMask >>> a) & 1) continue; if (ts.enabled(s, a)) out.push(a); }
  return out;
}

// Layered BFS. Sleep sets: successor via t_j gets {t in Sleep(x) U {t_1..t_{j-1}} : t indep t_j};
// a state reached again in the same layer intersects its sleep set; it is expanded only after its layer
// is complete, so every sleep set is final before use (no re-expansion is needed).
function bfs(ts, start, o = {}) {
  const { sss = null, sleep = false, stopAtGoal = true, limit = Infinity } = o;
  const t0 = performance.now(), rays0 = ts.stats.rays;
  const st = { expanded: 0, generated: 0, sleptSkips: 0 };
  const k0 = ts.key(start);
  const info = new Map([[k0, { d: 0, sleep: 0 }]]);
  const done = (status, length) => ({ status, length, stored: info.size, ...st, rays: ts.stats.rays - rays0, ms: performance.now() - t0, info });
  if (ts.isGoal(start)) return done('solved', 0);
  let layer = [[start, k0]], goalAt = -1;
  for (let d = 0; layer.length; d++) {
    const next = [];
    for (const [s, k] of layer) {
      const rec = info.get(k);
      st.expanded++;
      const skip = sleep ? rec.sleep : 0;
      let list;
      if (sss) { list = stubbornSet(ts, s, sss); } else list = enabledList(ts, s, skip);
      let explored = 0;
      for (const a of list) {
        if ((skip >>> a) & 1) { st.sleptSkips++; continue; }
        const ns = ts.apply(s, a); st.generated++;
        const nk = ts.key(ns);
        const cand = sleep ? ((rec.sleep | explored) & ts.indep[a]) : 0;
        explored |= (1 << a);
        const r2 = info.get(nk);
        if (!r2) {
          if (ts.isGoal(ns)) { if (goalAt < 0) goalAt = d + 1; if (stopAtGoal) { info.set(nk, { d: d + 1, sleep: cand }); return done('solved', d + 1); } }
          if (info.size >= limit) return done('budget', -1);
          info.set(nk, { d: d + 1, sleep: cand });
          next.push([ns, nk]);
        } else if (r2.d === d + 1) r2.sleep &= cand;
      }
    }
    layer = next;
  }
  return goalAt >= 0 ? done('solved', goalAt) : done('deadlock', -1);
}

// A* with the production (f, then lower g) heap. Sleep sets: equal-g arrivals intersect; if an already
// expanded state's sleep set shrinks it is re-queued and only the woken actions are expanded
// (their successors inherit only the current sleep set, a conservative choice).
function astar(ts, start, o = {}) {
  const { sss = null, sleep = false, limit = Infinity, onEnd = null } = o;
  const t0 = performance.now(), rays0 = ts.stats.rays;
  const st = { expanded: 0, reexpanded: 0, generated: 0, sleptSkips: 0 };
  const k0 = ts.key(start);
  const nodes = [{ s: start, g: 0, f: ts.h(start), k: k0 }];
  const rec = new Map([[k0, { g: 0, sleep: 0, done: 0, expanded: false }]]);
  const heap = [0];
  const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g);
  const push = v => {
    let i = heap.length; heap.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0; const len = heap.length;
      for (;;) {
        const l = (i << 1) + 1, r = l + 1; let b = i;
        if (l < len && less(heap[l], heap[b])) b = l;
        if (r < len && less(heap[r], heap[b])) b = r;
        if (b === i) break;
        const tmp = heap[i]; heap[i] = heap[b]; heap[b] = tmp; i = b;
      }
    }
    return top;
  };
  const done = (status, length) => {
    const ms = performance.now() - t0;
    const mem = onEnd ? onEnd([nodes, rec, heap]) : undefined;
    return { status, length, stored: rec.size, ...st, rays: ts.stats.rays - rays0, ms, mem };
  };
  while (heap.length) {
    const idx = pop(), cur = nodes[idx], r = rec.get(cur.k);
    if (cur.g > r.g) continue;
    if (ts.isGoal(cur.s)) return done('solved', cur.g);
    const first = !r.expanded;
    first ? st.expanded++ : st.reexpanded++;
    const skip = (sleep ? r.sleep : 0) | r.done;
    const list = sss ? stubbornSet(ts, cur.s, sss) : enabledList(ts, cur.s, skip);
    let explored = 0;
    for (const a of list) {
      if ((skip >>> a) & 1) { st.sleptSkips++; continue; }
      const ns = ts.apply(cur.s, a); st.generated++;
      const nk = ts.key(ns), ng = cur.g + 1;
      const cand = sleep ? ((first ? (r.sleep | explored) : r.sleep) & ts.indep[a]) : 0;
      explored |= (1 << a);
      const r2 = rec.get(nk);
      if (!r2) {
        if (rec.size >= limit) return done('budget', -1);
        rec.set(nk, { g: ng, sleep: cand, done: 0, expanded: false });
        nodes.push({ s: ns, g: ng, f: ng + ts.h(ns), k: nk }); push(nodes.length - 1);
      } else if (ng < r2.g) {
        r2.g = ng; r2.sleep = cand; r2.done = 0; r2.expanded = false;
        nodes.push({ s: ns, g: ng, f: ng + ts.h(ns), k: nk }); push(nodes.length - 1);
      } else if (sleep && ng === r2.g) {
        const m = r2.sleep & cand;
        if (m !== r2.sleep) {
          r2.sleep = m;
          if (r2.expanded) { nodes.push({ s: ns, g: ng, f: ng + ts.h(ns), k: nk }); push(nodes.length - 1); }
        }
      }
    }
    r.done |= explored; r.expanded = true;
  }
  return done('deadlock', -1);
}

// IDA* (Korf 1985) with a transposition table (Reinefeld & Marsland 1994 style): TT[key] = {g, it, hb}
// where (g, it) prunes a re-visit in the same iteration with g >= stored g, and hb is a backed-up
// admissible lower bound reused across iterations. TT holds at most ttCap entries (= A* state budget).
function idaStar(ts, start, o = {}) {
  const { ttCap = Infinity, genCap = Infinity, timeMs = Infinity, onEnd = null } = o;
  const t0 = performance.now();
  // frontier = states generated (cut off) but never expanded in any iteration. Every expanded state
  // generates all its children, so an empty frontier after a full iteration means the reachable set is closed.
  const TT = new Map(), onPath = new Set(), acts = [], frontier = new Set();
  let iter = 0, gen = 0, exp = 0, found = false, aborted = false, iterations = 0, frontierOverflow = false;
  const lbOf = (s, k) => { const e = TT.get(k); const h = ts.h(s); return e ? Math.max(h, e.hb) : h; };
  function dfs(s, k, g, bound) {
    if (ts.isGoal(s)) { found = true; return 0; }
    let e = TT.get(k);
    const h = e ? Math.max(ts.h(s), e.hb) : ts.h(s);
    if (e && e.it === iter && e.g <= g) return h;
    if (g + h > bound) { if (!e) { if (frontier.size < ttCap) frontier.add(k); else frontierOverflow = true; } return h; }
    if (e) { e.g = g; e.it = iter; } else if (TT.size < ttCap) { e = { g, it: iter, hb: h }; TT.set(k, e); frontier.delete(k); }
    if (gen > genCap || ((exp & 1023) === 0 && performance.now() - t0 > timeMs)) { aborted = true; return h; }
    exp++; onPath.add(k);
    let best = Infinity;
    for (let a = 0; a < ts.K && !aborted; a++) {
      if (!ts.enabled(s, a)) continue;
      const ns = ts.apply(s, a); gen++;
      const nk = ts.key(ns);
      let c;
      if (onPath.has(nk)) c = 1 + lbOf(ns, nk);
      else {
        acts.push(a);
        c = 1 + dfs(ns, nk, g + 1, bound);
        if (found) return 0;
        acts.pop();
      }
      if (c < best) best = c;
    }
    onPath.delete(k);
    const nh = Math.max(h, best);
    if (e && !aborted) e.hb = nh;
    return nh;
  }
  const k0 = ts.key(start);
  let bound = ts.h(start), status = 'budget';
  for (;;) {
    iter++; iterations++;
    const r = dfs(start, k0, 0, bound);
    if (found) { status = 'solved'; break; }
    if (aborted) break;
    // Plain IDA* cannot stop on a finite unsolvable graph with cycles: backed-up bounds on a cyclic dead region
    // grow by about 1 per iteration. Stop when the start is proved dead or every generated state was expanded.
    if (r === Infinity || (frontier.size === 0 && !frontierOverflow)) { status = 'deadlock'; break; }
    bound = Math.max(bound + 1, r);
  }
  const ms = performance.now() - t0;
  const mem = onEnd ? onEnd([TT, onPath, acts, frontier]) : undefined;
  return { status, length: status === 'solved' ? acts.length : -1, generated: gen, expanded: exp, iterations, stored: TT.size, frontierLeft: frontier.size, ms, mem, actions: acts.slice() };
}

// Depth-first branch and bound with a TT of best g per state; children ordered by h (best first).
// 'solved' = search completed (incumbent proved optimal); 'incumbent' = cap hit with a solution in hand.
function dfbnb(ts, start, o = {}) {
  const { ttCap = Infinity, genCap = Infinity, timeMs = Infinity, onEnd = null } = o;
  const t0 = performance.now();
  const TT = new Map(), onPath = new Set();
  let best = Infinity, gen = 0, exp = 0, aborted = false, firstAt = -1, improvements = 0;
  function dfs(s, k, g) {
    if (aborted) return;
    if (ts.isGoal(s)) { if (g < best) { best = g; improvements++; if (firstAt < 0) firstAt = gen; } return; }
    const h = ts.h(s);
    if (g + h >= best) return;
    const seen = TT.get(k);
    if (seen !== undefined && seen <= g) return;
    if (seen !== undefined || TT.size < ttCap) TT.set(k, g);
    if (gen > genCap || ((exp & 1023) === 0 && performance.now() - t0 > timeMs)) { aborted = true; return; }
    exp++; onPath.add(k);
    const kids = [];
    for (let a = 0; a < ts.K; a++) {
      if (!ts.enabled(s, a)) continue;
      const ns = ts.apply(s, a); gen++;
      const nk = ts.key(ns);
      if (onPath.has(nk)) continue;
      kids.push([ts.h(ns), a, ns, nk]);
    }
    kids.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (const [, , ns, nk] of kids) { dfs(ns, nk, g + 1); if (aborted) break; }
    onPath.delete(k);
  }
  dfs(start, ts.key(start), 0);
  const ms = performance.now() - t0;
  const mem = onEnd ? onEnd([TT, onPath]) : undefined;
  const status = aborted ? (best < Infinity ? 'incumbent' : 'budget') : (best < Infinity ? 'solved' : 'deadlock');
  return { status, length: best < Infinity ? best : -1, generated: gen, expanded: exp, stored: TT.size, firstSolutionAtGen: firstAt, improvements, ms, mem };
}

// ---------------------------------------------------------------------------------------------
// Part 1 + Part 2 exhaustive checks on one spec.
// ---------------------------------------------------------------------------------------------
const PAIR_TYPES = ['rot/rev(i)-rot/rev(j)', 'rot(i)-rev(i)', 'esc(G)-esc(H)', 'rot/rev(i)-esc(H),i!inH', 'rot/rev(i)-esc(G),i inG'];
function pairType(x, y) {
  if (x.kind !== 'esc' && y.kind !== 'esc') return x.id === y.id ? 1 : 0;
  if (x.kind === 'esc' && y.kind === 'esc') return 2;
  const [e, o] = x.kind === 'esc' ? [x, y] : [y, x];
  return e.members.includes(o.id) ? 4 : 3;
}
const VARIANTS = [
  ['plain', null, false], ['sleep', null, true], ['sss-min', 'min', false], ['sss-first', 'first', false], ['sss-min+sleep', 'min', true]
];
function newAgg() {
  const a = {};
  for (const alg of ['bfs', 'astar', 'bfsFull']) for (const [v] of VARIANTS) a[alg + ':' + v] = { runs: 0, expanded: 0, generated: 0, stored: 0, rays: 0, ms: 0, reexpanded: 0 };
  return a;
}
function addAgg(agg, key, r) {
  const x = agg[key]; x.runs++;
  for (const f of ['expanded', 'generated', 'stored', 'rays', 'ms', 'reexpanded']) x[f] += r[f] || 0;
}

function exhaustive(spec, R, rnd, label) {
  const ts = refTS(spec), ref = ts.ref;
  // Enumerate the full reachable graph with the adapter and cross-check against ref.successors.
  const states = [], idx = new Map(), succ = [], enMask = [];
  const k0 = ts.key(ts.initial); idx.set(k0, 0); states.push(ts.initial);
  for (let i = 0; i < states.length; i++) {
    const s = states[i], out = [];
    let mask = 0;
    for (let a = 0; a < ts.K; a++) if (ts.enabled(s, a)) {
      mask |= 1 << a;
      const ns = ts.apply(s, a), nk = ts.key(ns);
      if (!idx.has(nk)) { idx.set(nk, states.length); states.push(ns); }
      out.push([a, idx.get(nk)]);
    }
    succ.push(out); enMask.push(mask);
    const mine = new Set(out.map(([a, j]) => ts.acts[a].kind + ts.acts[a].id + '>' + ts.key(states[j])));
    const theirs = new Set(ref.successors(s).map(e => (e.type === 'escape' ? 'esc' + Math.min(...ref.groupOf[e.id]) : (e.type === 'rotate' ? 'rot' : 'rev') + e.id) + '>' + ref.canon(e.s)));
    if (mine.size !== theirs.size || [...mine].some(x => !theirs.has(x))) { R.adapterMismatch++; if (!R.examples.adapter) R.examples.adapter = { label, spec }; }
  }
  const N = states.length;
  R.states += N; R.maxStates = Math.max(R.maxStates, N);
  // Exact distance-to-goal h* (reverse BFS) and depth from the initial state.
  const preds = Array.from({ length: N }, () => []);
  succ.forEach((out, i) => out.forEach(([, j]) => preds[j].push(i)));
  const hstar = new Float64Array(N).fill(Infinity), q = [];
  states.forEach((s, i) => { if (ts.isGoal(s)) { hstar[i] = 0; q.push(i); } });
  for (let h = 0; h < q.length; h++) for (const p of preds[q[h]]) if (hstar[p] === Infinity) { hstar[p] = hstar[q[h]] + 1; q.push(p); }
  const depth = new Float64Array(N).fill(Infinity); depth[0] = 0;
  const fq = [0];
  for (let h = 0; h < fq.length; h++) for (const [, j] of succ[fq[h]]) if (depth[j] === Infinity) { depth[j] = depth[fq[h]] + 1; fq.push(j); }
  hstar[0] < Infinity ? R.solvable++ : R.unsolvable++;
  const step = (i, a) => { for (const [b, j] of succ[i]) if (b === a) return j; return -1; };

  // ---- Part 1: independence, enabling/disabling, reason() vs ref.rayClear ----
  for (let i = 0; i < N; i++) {
    const s = states[i];
    for (const r of ts.reps) if (s.live[r]) {
      const G = ts.acts[ts.escOf[r]].members;
      for (const m of G) { R.reasonChecks++; if ((ts.reason(s, m, G).t === 'clear') !== ref.rayClear(s, m, G)) R.reasonMismatch++; }
    }
    const en = succ[i].map(([a]) => a);
    for (let x = 0; x < en.length; x++) for (let y = x + 1; y < en.length; y++) {
      const a = en[x], b = en[y], pt = PAIR_TYPES[pairType(ts.acts[a], ts.acts[b])];
      const ja = step(i, a), jb = step(i, b);
      const jab = step(ja, b), jba = step(jb, a);
      const commute = jab >= 0 && jba >= 0 && jab === jba;
      const P = R.pairs[pt] || (R.pairs[pt] = { claimedIndependent: 0, pairsChecked: 0, diamondHolds: 0, diamondViolations: 0 });
      P.pairsChecked++;
      if (commute) P.diamondHolds++;
      if ((ts.indep[a] >>> b) & 1) { P.claimedIndependent++; if (!commute) { P.diamondViolations++; if (!R.examples.diamond) R.examples.diamond = { label, spec, state: ts.key(s), a: ts.acts[a], b: ts.acts[b] }; } }
    }
    // Godefroid independence needs "a neither enables nor disables b". Count both directions per type.
    for (const [a, j] of succ[i]) for (let b = 0; b < ts.K; b++) if (b !== a && ((ts.indep[a] >>> b) & 1)) {
      const before = (enMask[i] >>> b) & 1, after = (enMask[j] >>> b) & 1;
      if (before === after) continue;
      const pt = PAIR_TYPES[pairType(ts.acts[a], ts.acts[b])];
      const E = R.enableEffects[pt] || (R.enableEffects[pt] = { enables: 0, disables: 0 });
      after ? E.enables++ : E.disables++;
    }
  }
  // NES check: no path avoiding N may reach a state where esc_G is enabled (every candidate of every member).
  if (N <= R.nesStateCap) {
    for (let i = 0; i < N; i++) {
      const s = states[i];
      for (const r of ts.reps) {
        const a = ts.escOf[r];
        if (!s.live[r] || ((enMask[i] >>> a) & 1)) continue;
        for (const cand of nesCandidates(ts, s, a)) {
          R.nesChecks++;
          const ban = cand.reduce((m, b) => m | (1 << b), 0);
          const seen = new Uint8Array(N); seen[i] = 1; const bq = [i]; let bad = false;
          for (let h = 0; h < bq.length && !bad; h++) {
            if ((enMask[bq[h]] >>> a) & 1) { bad = true; break; }
            for (const [b, j] of succ[bq[h]]) if (!((ban >>> b) & 1) && !seen[j]) { seen[j] = 1; bq.push(j); }
          }
          if (bad) { R.nesViolations++; if (!R.examples.nes) R.examples.nes = { label, spec, state: ts.key(s), esc: ts.acts[a], nes: cand.map(b => ts.acts[b]) }; }
        }
      }
    }
  } else R.nesSkippedSpecs++;

  // ---- Part 2a: stubborn reduced graph preserves h* from EVERY state ----
  for (const strat of ['min', 'first']) {
    const red = states.map(s => stubbornSet(ts, s, strat));
    const rpred = Array.from({ length: N }, () => []);
    let redEdges = 0;
    red.forEach((list, i) => { for (const a of list) { const j = step(i, a); if (j < 0) throw Error('stubborn returned a disabled action'); rpred[j].push(i); redEdges++; } });
    const hr = new Float64Array(N).fill(Infinity), rq = [];
    states.forEach((s, i) => { if (ts.isGoal(s)) { hr[i] = 0; rq.push(i); } });
    for (let h = 0; h < rq.length; h++) for (const p of rpred[rq[h]]) if (hr[p] === Infinity) { hr[p] = hr[rq[h]] + 1; rq.push(p); }
    const S = R.sss[strat];
    for (let i = 0; i < N; i++) { S.statesChecked++; if (hr[i] !== hstar[i]) { S.distanceMismatch++; if (!R.examples['sss_' + strat]) R.examples['sss_' + strat] = { label, spec, state: ts.key(states[i]), hstar: hstar[i], hred: hr[i] }; } }
    // reduced reachable set from the initial state
    const seen = new Uint8Array(N); seen[0] = 1; const sq = [0];
    for (let h = 0; h < sq.length; h++) for (const a of red[sq[h]]) { const j = step(sq[h], a); if (!seen[j]) { seen[j] = 1; sq.push(j); } }
    S.fullEdges += succ.reduce((t, o) => t + o.length, 0); S.reducedEdges += redEdges;
    S.fullReachable += N; S.reducedReachable += sq.length;
    let fullEdgesFromReach = 0, redEdgesFromReach = 0;
    for (const i of sq) { fullEdgesFromReach += succ[i].length; redEdgesFromReach += red[i].length; }
    S.edgesFromReducedReachable_full += fullEdgesFromReach; S.edgesFromReducedReachable_reduced += redEdgesFromReach;
    S.singletonStates += red.filter((l, i) => l.length === 1 && succ[i].length > 1).length;
  }

  // ---- Part 2b: searches from the initial state and a few random states ----
  const starts = [0];
  for (let t = 0; t < 3 && N > 1; t++) starts.push(1 + Math.floor(rnd() * (N - 1)));
  for (const si of starts) {
    const want = hstar[si];
    // IDA*+TT and DFBnB+TT, uncapped: verdict and optimal length must equal h* (no POR inside them).
    for (const [alg, r] of [['idaTT', idaStar(ts, states[si])], ['dfbnbTT', dfbnb(ts, states[si])]]) {
      R.searchRuns++;
      const ok = want === Infinity ? r.status === 'deadlock' : (r.status === 'solved' && r.length === want);
      if (!ok) { R.searchMismatch[alg] = (R.searchMismatch[alg] || 0) + 1; if (!R.examples['search_' + alg]) R.examples['search_' + alg] = { label, spec, start: ts.key(states[si]), got: [r.status, r.length], want }; }
      if (alg === 'idaTT' && r.status === 'solved') {
        const end = r.actions.reduce((s, a) => s && ts.enabled(s, a) ? ts.apply(s, a) : null, states[si]);
        if (!end || !ts.isGoal(end)) R.searchMismatch.idaReplay = (R.searchMismatch.idaReplay || 0) + 1;
      }
    }
    for (const [v, sss, sleep] of VARIANTS) {
      const b = bfs(ts, states[si], { sss, sleep });
      const a = astar(ts, states[si], { sss, sleep });
      for (const [alg, r] of [['bfs', b], ['astar', a]]) {
        R.searchRuns++;
        const ok = want === Infinity ? r.status === 'deadlock' : (r.status === 'solved' && r.length === want);
        if (!ok) { R.searchMismatch[alg + ':' + v] = (R.searchMismatch[alg + ':' + v] || 0) + 1; if (!R.examples.search) R.examples.search = { label, spec, start: ts.key(states[si]), alg, v, got: [r.status, r.length], want }; }
        if (si === 0) addAgg(R.agg, alg + ':' + v, r);
      }
      // Full exploration from the initial state: sleep sets must keep every state at its exact BFS depth.
      if (si === 0) {
        const f = bfs(ts, states[0], { sss, sleep, stopAtGoal: false });
        addAgg(R.agg, 'bfsFull:' + v, f);
        if (!sss) {
          let bad = f.info.size !== N;
          for (const [k, rec] of f.info) if (rec.d !== depth[idx.get(k)]) bad = true;
          if (bad) { R.sleepReachabilityMismatch++; if (!R.examples.sleepReach) R.examples.sleepReach = { label, spec, v }; }
        }
        const okF = want === Infinity ? f.status === 'deadlock' : f.status === 'solved' && f.length === want;
        if (!okF) R.searchMismatch['bfsFull:' + v] = (R.searchMismatch['bfsFull:' + v] || 0) + 1;
      }
    }
  }
  // Production-primitive adapter agrees with the reference adapter (reachable count, h* of the initial state).
  const pts = prodTS(spec);
  const pb = bfs(pts, pts.initial, { stopAtGoal: false });
  if (pb.info.size !== N || (pb.status === 'solved' ? pb.length : Infinity) !== hstar[0]) { R.prodAdapterMismatch++; if (!R.examples.prodAdapter) R.examples.prodAdapter = { label, spec, prod: [pb.info.size, pb.length], ref: [N, hstar[0]] }; }
  return { N, hstar0: hstar[0] };
}

function newR(nesStateCap) {
  return {
    specs: 0, compileRejected: 0, states: 0, maxStates: 0, solvable: 0, unsolvable: 0, adapterMismatch: 0, prodAdapterMismatch: 0,
    reasonChecks: 0, reasonMismatch: 0, pairs: {}, enableEffects: {}, nesStateCap, nesChecks: 0, nesViolations: 0, nesSkippedSpecs: 0,
    sss: Object.fromEntries(['min', 'first'].map(s => [s, { statesChecked: 0, distanceMismatch: 0, fullReachable: 0, reducedReachable: 0, fullEdges: 0, reducedEdges: 0, edgesFromReducedReachable_full: 0, edgesFromReducedReachable_reduced: 0, singletonStates: 0 }])),
    searchRuns: 0, searchMismatch: {}, sleepReachabilityMismatch: 0, agg: newAgg(), withMechanic: { rotating: 0, reversible: 0, locks: 0, links: 0, portals: 0, gates: 0 }, examples: {}
  };
}

function runSmall(trials, seed) {
  const rnd = splitmix32(seed), rnd2 = splitmix32(seed ^ 0x5eed);
  const R = newR(2000);
  const t0 = performance.now();
  for (let t = 0; t < trials; t++) {
    const spec = randomSpec(rnd);
    if (!spec) { R.compileRejected++; continue; }
    try { M.compile(spec); } catch { R.compileRejected++; continue; }
    R.specs++;
    for (const k of Object.keys(R.withMechanic)) if (spec[k] && spec[k].length) R.withMechanic[k]++;
    exhaustive(spec, R, rnd2, 'small#' + t);
  }
  R.ms = Math.round(performance.now() - t0);
  return R;
}

function runStudio() {
  const R = newR(100000);
  const levels = [];
  for (const ch of Studio.ADVENTURE_CHAPTERS) for (const L of ch.levels) if (L.rules === 2) levels.push(L);
  R.levels = [];
  const rnd = splitmix32(0x57D10);
  for (const L of levels) {
    const spec = { ...L }; delete spec.name;
    R.specs++;
    const { N, hstar0 } = exhaustive(spec, R, rnd, L.name);
    const pts = prodTS(spec);
    const prodA = M.solveAStar(pts.P, 20000);
    R.levels.push({ name: L.name, reachable: N, optimal: hstar0 === Infinity ? null : hstar0, productionAStar: prodA.status + ':' + (prodA.actions ? prodA.actions.length : -1) });
  }
  return R;
}

// Medium random specs on the reference adapter: solver-mode savings and length agreement across variants.
function runMedium(trials, seed) {
  const rnd = splitmix32(seed);
  const R = { trials, specs: 0, solvable: 0, unsolvable: 0, maxArrows: 0, lengthDisagreements: 0, agg: newAgg(), examples: {} };
  for (let t = 0; t < trials; t++) {
    const spec = randomSpec(rnd, 8, 7, [6, 7]);
    if (!spec) continue;
    try { M.compile(spec); } catch { continue; }
    R.specs++;
    const ts = refTS(spec);
    R.maxArrows = Math.max(R.maxArrows, ts.A);
    const truth = bfs(ts, ts.initial, {});
    truth.status === 'solved' ? R.solvable++ : R.unsolvable++;
    const want = truth.status === 'solved' ? truth.length : -1;
    for (const [v, sss, sleep] of VARIANTS) {
      for (const [alg, fn, extra] of [['bfs', bfs, {}], ['astar', astar, {}], ['bfsFull', bfs, { stopAtGoal: false }]]) {
        const r = fn(ts, ts.initial, { sss, sleep, ...extra });
        addAgg(R.agg, alg + ':' + v, r);
        if (r.length !== want) { R.lengthDisagreements++; if (!R.examples.len) R.examples.len = { t, spec, alg, v, got: r.length, want }; }
      }
    }
  }
  return R;
}

// ---------------------------------------------------------------------------------------------
// Part 3: IDA*+TT and DFBnB+TT versus A* at the production budgets, on production primitives.
// ---------------------------------------------------------------------------------------------
function genP3Specs(kind, trials, seed) {
  const rnd = splitmix32(seed);
  const specs = [];
  for (let t = 0; specs.length < trials && t < trials * 20; t++) {
    const spec = kind === 'medium' ? randomSpec(rnd, 8, 7, [6, 7]) : randomSpec(rnd, 10, 9, [8, 9]);
    if (!spec) continue;
    if (kind !== 'medium' && spec.paths.length < 10) continue;
    if (kind === 'orient') {
      // Own harder family: 4-6 rotating and 2-4 reversible arrows (randomSpec alone gives at most 2 of each).
      const ids = spec.paths.map((_, i) => i);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      const nr = 4 + Math.floor(rnd() * 3), nv = 2 + Math.floor(rnd() * 3);
      spec.rotating = ids.slice(0, nr).sort((a, b) => a - b);
      spec.reversible = ids.slice(nr, nr + nv).sort((a, b) => a - b);
    }
    try { M.compile(spec); } catch { continue; }
    specs.push(spec);
  }
  return specs;
}

// Independent cross-check of Part 3 verdicts that only the stubborn-set searches reached: plain layered BFS
// (no POR, production primitives) with a large state limit on every instance where production A* hit 50k.
function runVerify(prev, limit) {
  const out = { limit, instances: [] };
  const fam = prev.p3 && prev.p3.orient;
  if (!fam) return out;
  const specs = genP3Specs('orient', fam.specs, 0x04F0E);
  for (const row of fam.budgets['50000'].rows) {
    if (row.r.prodAStar[0] !== 'budget') continue;
    const spec = specs[row.si];
    const pts = prodTS(spec);
    const r = bfs(pts, pts.initial, { limit });
    const sss = row.r.astarSSS;
    out.instances.push({ si: row.si, arrows: spec.paths.length, n: spec.n, specMatchesRow: spec.paths.length === row.arrows && spec.n === row.n, plainBfs: [r.status, r.length, r.stored, r.generated, Math.round(r.ms)], astarSSS: sss.slice(0, 3),
      agrees: r.status === 'budget' ? null : (r.status === sss[0] && r.length === sss[1]) });
    console.error('verify', row.si, r.status, r.length, r.stored, Math.round(r.ms));
  }
  return out;
}

function runP3(kind, trials, seed, budgets) {
  const specs = genP3Specs(kind, trials, seed);
  const algs = ['prodAStar', 'mirrorAStar', 'astarSSS', 'astarSleep', 'astarSSSSleep', 'idaTT', 'dfbnbTT'];
  const out = { kind, specs: specs.length, arrows: [Math.min(...specs.map(s => s.paths.length)), Math.max(...specs.map(s => s.paths.length))], budgets: {} };
  for (const B of budgets) {
    const S = Object.fromEntries(algs.map(a => [a, { solved: 0, deadlock: 0, budget: 0, incumbent: 0, ms: 0, msMax: 0, stored: 0, storedMax: 0, generated: 0, memBytesSum: 0, memBytesMax: 0, memRuns: 0 }]));
    const cons = { optimalLengthConflicts: 0, verdictConflicts: 0, mirrorVisitedMismatch: 0, solvedOnlyBy: {}, incumbentSuboptimal: 0, incumbentOptimal: 0, examples: [] };
    const rows = [];
    for (let si = 0; si < specs.length; si++) {
      const spec = specs[si];
      const res = {};
      const measure = (name, fn) => {
        const r = fn();
        res[name] = r;
        const x = S[name]; x[r.status] = (x[r.status] || 0) + 1; x.ms += r.ms; x.msMax = Math.max(x.msMax, r.ms);
        x.stored += r.stored || 0; x.storedMax = Math.max(x.storedMax, r.stored || 0); x.generated += r.generated || 0;
        if (r.mem !== undefined) { x.memBytesSum += r.mem; x.memBytesMax = Math.max(x.memBytesMax, r.mem); x.memRuns++; }
      };
      // memory probe for our implementations: gc while the search structures are still referenced
      const probe = arr => { gc(); return arr.length >= 0 ? process.memoryUsage().heapUsed : 0; };
      measure('prodAStar', () => {
        const pts = prodTS(spec); const t0 = performance.now();
        const r = M.solveAStar(pts.P, B);
        return { status: r.status, length: r.actions ? r.actions.length : -1, stored: r.visited, ms: performance.now() - t0 };
      });
      const runOurs = (name, call) => measure(name, () => {
        const pts = prodTS(spec);
        const base = heapNow();
        const r = call(pts, arr => probe(arr) - base);
        return r;
      });
      runOurs('mirrorAStar', (pts, onEnd) => astar(pts, pts.initial, { limit: B, onEnd }));
      runOurs('astarSSS', (pts, onEnd) => astar(pts, pts.initial, { limit: B, sss: 'min', onEnd }));
      runOurs('astarSleep', (pts, onEnd) => astar(pts, pts.initial, { limit: B, sleep: true, onEnd }));
      runOurs('astarSSSSleep', (pts, onEnd) => astar(pts, pts.initial, { limit: B, sss: 'min', sleep: true, onEnd }));
      runOurs('idaTT', (pts, onEnd) => idaStar(pts, pts.initial, { ttCap: B, genCap: GENX * B, timeMs: TIME_MS, onEnd }));
      runOurs('dfbnbTT', (pts, onEnd) => dfbnb(pts, pts.initial, { ttCap: B, genCap: GENX * B, timeMs: TIME_MS, onEnd }));
      if (res.mirrorAStar.stored !== res.prodAStar.stored || res.mirrorAStar.status !== res.prodAStar.status) cons.mirrorVisitedMismatch++;
      // IDA* witness replay through production step
      if (res.idaTT.status === 'solved') {
        const pts = prodTS(spec);
        const end = res.idaTT.actions.reduce((s, a) => s && pts.apply(s, a), pts.initial);
        if (!end || end.live) cons.idaReplayFailures = (cons.idaReplayFailures || 0) + 1;
      }
      const optimalClaims = algs.filter(a => res[a].status === 'solved').map(a => res[a].length);
      if (new Set(optimalClaims).size > 1) { cons.optimalLengthConflicts++; if (cons.examples.length < 3) cons.examples.push({ si, lens: Object.fromEntries(algs.map(a => [a, res[a].status + ':' + res[a].length])) }); }
      const solvedSet = algs.filter(a => res[a].status === 'solved' || res[a].status === 'incumbent');
      const deadSet = algs.filter(a => res[a].status === 'deadlock');
      if (solvedSet.length && deadSet.length) { cons.verdictConflicts++; if (cons.examples.length < 3) cons.examples.push({ si, verdicts: Object.fromEntries(algs.map(a => [a, res[a].status])) }); }
      if (res.dfbnbTT.status === 'incumbent' && optimalClaims.length) (res.dfbnbTT.length === optimalClaims[0] ? cons.incumbentOptimal++ : cons.incumbentSuboptimal++);
      const exact = algs.filter(a => res[a].status === 'solved' || res[a].status === 'deadlock');
      if (exact.length === 1) cons.solvedOnlyBy[exact[0]] = (cons.solvedOnlyBy[exact[0]] || 0) + 1;
      if (!exact.length) cons.unresolvedByAll = (cons.unresolvedByAll || 0) + 1;
      rows.push({ si, arrows: spec.paths.length, n: spec.n, mech: ['rotating', 'reversible', 'locks', 'links', 'portals', 'gates'].filter(k => spec[k] && spec[k].length).join('+'),
        r: Object.fromEntries(algs.map(a => [a, [res[a].status, res[a].length, res[a].stored, res[a].generated || 0, Number(res[a].ms.toFixed(1))]])) });
    }
    for (const a of algs) {
      const x = S[a];
      x.msMean = Number((x.ms / specs.length).toFixed(2)); x.ms = Number(x.ms.toFixed(1)); x.msMax = Number(x.msMax.toFixed(1));
      x.memMeanMB = x.memRuns ? Number((x.memBytesSum / x.memRuns / 1048576).toFixed(2)) : null;
      x.memMaxMB = x.memRuns ? Number((x.memBytesMax / 1048576).toFixed(2)) : null;
      delete x.memBytesSum; delete x.memBytesMax;
    }
    out.budgets[B] = { perAlgorithm: S, consistency: cons, genCap: GENX * B, timeCapMs: TIME_MS, rowFormat: '[status, length, stored, generated, ms]', rows };
  }
  return out;
}

function roundAgg(agg) {
  for (const v of Object.values(agg)) v.ms = Number(v.ms.toFixed(1));
  return agg;
}

if (require.main === module) {
  const t0 = performance.now();
  const parts = (process.env.POR_PARTS || 'small,studio,medium,p3').split(',');
  const outFile = process.env.POR_OUT || path.join(__dirname, 'results_r002_04o_por.json');
  if (parts.includes('verify')) {
    // Adds a cross-check section to an existing results file without re-running the other parts.
    const prev = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    prev.verifyOrient = runVerify(prev, Number(process.env.POR_VERIFY_LIMIT || 1500000));
    prev.verifyOrient.ms = Math.round(performance.now() - t0);
    fs.writeFileSync(outFile, JSON.stringify(prev, null, 2));
    console.log(JSON.stringify(prev.verifyOrient, null, 1));
    console.log('wrote', outFile);
    return;
  }
  const result = { generatedAt: new Date().toISOString(), node: process.version, knobs: { SMALL, MED, P3_MED, P3_STRESS, P3_ORIENT, GENX, TIME_MS }, actionOrder: 'arrow id asc; escape(rep only), rotate, reverse' };
  if (parts.includes('small')) { result.small = runSmall(SMALL, 0x04F0A); roundAgg(result.small.agg); console.error('small done', Math.round(performance.now() - t0)); }
  if (parts.includes('studio')) { result.studio = runStudio(); roundAgg(result.studio.agg); console.error('studio done', Math.round(performance.now() - t0)); }
  if (parts.includes('medium')) { result.medium = runMedium(MED, 0x04F0B); roundAgg(result.medium.agg); console.error('medium done', Math.round(performance.now() - t0)); }
  if (parts.includes('p3')) {
    result.p3 = {
      medium: runP3('medium', P3_MED, 0x04F0C, [20000, 50000]),
      stress: runP3('stress', P3_STRESS, 0x04F0D, [20000, 50000]),
      orient: runP3('orient', P3_ORIENT, 0x04F0E, [20000, 50000])
    };
    console.error('p3 done', Math.round(performance.now() - t0));
  }
  result.totalMs = Math.round(performance.now() - t0);
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
  const brief = JSON.parse(JSON.stringify(result));
  for (const p of ['small', 'studio']) if (brief[p]) brief[p].examples = Object.keys(brief[p].examples);
  if (brief.p3) for (const k of Object.keys(brief.p3)) for (const b of Object.values(brief.p3[k].budgets)) delete b.rows;
  console.log(JSON.stringify(brief, null, 1));
  console.log('wrote', outFile);
}

module.exports = { refTS, prodTS, stubbornSet, bfs, astar, idaStar, dfbnb, buildActions };
