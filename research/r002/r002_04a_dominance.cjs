'use strict';
/**
 * R002-04A Escape-first dominance for rules 2 (advanced mechanics).
 *
 * Theorem under test: if some group escape e is enabled in state s, then
 *   (i)  s is solvable  <=>  e(s) is solvable, and
 *   (ii) if solvable, h*(e(s)) = h*(s) - 1   (rotate, reverse and escape each cost 1).
 * The proof is in research/r002/agents/A04A.md. This script enumerates the full reachable state graph of
 * every spec twice: with the independent reference model (referenceModel in r002_02_proof_audit.cjs) and
 * with the production transition function Mechanics.step (app/src/main/assets/mechanics.js), computes the
 * exact h* by reverse BFS from the goal states and checks the theorem for every enabled escape in every
 * reachable state, together with the lemmas the proof uses and some deliberately false stronger claims.
 * Research only: it reads production modules and never modifies them.
 *
 * Usage: node research/r002/r002_04a_dominance.cjs [--set1 3000] [--set2 3000] [--set3 2000] [--set4 1500] [--bench 150]
 *                                                  [--mutant 1000] [--probe 200000] [--out <file>|none]
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { execSync } = require('node:child_process');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');
const { referenceModel, randomSpec, splitmix32 } = require('./r002_02_proof_audit.cjs');

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const SET1 = Number(opt('set1', 3000)), SET2 = Number(opt('set2', 3000)), SET3 = Number(opt('set3', 2000)), SET4 = Number(opt('set4', 1500));
const BENCH = Number(opt('bench', 150)), MUTANT = Number(opt('mutant', 1000));
const OUT_ARG = opt('out', path.join(__dirname, 'results_r002_04a_dominance.json'));
const SEEDS = { set1: 0xA04A0001, set2: 0xA04A0002, set3: 0xA04A0003, set4: 0xA04A0004, bench: 0xA04A00B0, subsets: 0xA04A005B };
const pick = (rnd, k) => Math.floor(rnd() * k);
const MECHS = ['rotating', 'reversible', 'locks', 'links', 'portals', 'gates'];
const INF = Infinity;

// Adversarial generator: denser mechanics than randomSpec, deliberately allowing the configurations that look
// most likely to break monotonicity: keys and gate keys inside the escaping link group, self-locks, two portal
// pairs (portal loops), two gates, two link groups of size 2-3. Orientation state space is capped.
function adversarialSpec(rnd, portalsMin = 0, portalsMax = 2) {
  const base = randomSpec(rnd, 2, 5, [4, 5]);
  if (!base) return null;
  const { n, paths } = base, A = paths.length;
  const spec = { rules: 2, n, paths };
  const used = new Set(paths.flat());
  const empties = []; for (let c = 0; c < n * n; c++) if (!used.has(c)) empties.push(c);
  const take = () => empties.splice(pick(rnd, empties.length), 1)[0];
  const rotating = [], reversible = [];
  for (let i = 0; i < A; i++) {
    if (rotating.length < 3 && rnd() < 0.35) rotating.push(i);
    if (reversible.length < 2 && rnd() < 0.3) reversible.push(i);
  }
  if (rotating.length) spec.rotating = rotating;
  if (reversible.length) spec.reversible = reversible;
  const ids = Array.from({ length: A }, (_, i) => i);
  for (let i = ids.length - 1; i > 0; i--) { const j = pick(rnd, i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const links = [];
  if (A >= 3 && rnd() < 0.6) {
    const size = Math.min(A - 1, 2 + pick(rnd, 2));
    links.push(ids.splice(0, size));
    if (ids.length >= 2 && rnd() < 0.3) links.push(ids.splice(0, 2));
  }
  if (links.length) spec.links = links;
  const groupOf = i => links.find(g => g.includes(i)) || [i];
  const locks = [];
  const nLocks = pick(rnd, 4);
  for (let t = 0; t < nLocks; t++) {
    const a = pick(rnd, A);
    let k;
    const r = rnd();
    if (r < 0.05) k = a; // self-lock: permanently blocked
    else if (r < 0.3 && groupOf(a).length > 1) k = groupOf(a).filter(x => x !== a)[0]; // key inside own group
    else k = pick(rnd, A);
    locks.push([a, k]);
  }
  if (locks.length) spec.locks = locks;
  const portals = [];
  const nPortals = portalsMin + pick(rnd, portalsMax - portalsMin + 1);
  for (let t = 0; t < nPortals && empties.length >= 2; t++) portals.push([take(), take()]);
  if (portals.length) spec.portals = portals;
  const gates = [];
  const nGates = pick(rnd, 3);
  for (let t = 0; t < nGates && empties.length >= 1; t++) gates.push([take(), pick(rnd, A)]);
  if (gates.length) spec.gates = gates;
  return spec;
}

// Mutation used only to show that the harness can detect a broken monotonicity lemma: a "closing gate" that
// blocks rays once its key has LEFT (the opposite of RULES.md). Otherwise identical to referenceModel.
function closingGateModel(spec) {
  const base = referenceModel(spec);
  const { n, paths } = spec, A = paths.length;
  const xy = c => [c % n, Math.floor(c / n)];
  const cellsOf = paths.map(p => new Set(p));
  const keysOf = paths.map(() => []);
  for (const [a, k] of spec.locks || []) keysOf[a].push(k);
  const rot = new Set(spec.rotating || []), rev = new Set(spec.reversible || []);
  const portalMate = new Map();
  for (const [a, b] of spec.portals || []) { portalMate.set(a, b); portalMate.set(b, a); }
  const gateKey = new Map((spec.gates || []).map(([c, k]) => [c, k]));
  function rayClear(s, i, members) {
    for (const k of keysOf[i]) if (s.live[k]) return false;
    const p = paths[i];
    const head = s.rev[i] ? p[0] : p[p.length - 1], prev = s.rev[i] ? p[1] : p[p.length - 2];
    let [x, y] = xy(head); const [px, py] = xy(prev);
    let dx = x - px, dy = y - py;
    for (let t = 0; t < s.turns[i]; t++) { const ndx = -dy, ndy = dx; dx = ndx; dy = ndy; }
    const landed = new Set();
    for (;;) {
      x += dx; y += dy;
      if (x < 0 || y < 0 || x >= n || y >= n) return true;
      let c = y * n + x;
      if (landed.has(c)) return false;
      landed.add(c);
      if (cellsOf[i].has(c)) return false;
      for (let j = 0; j < A; j++) if (j !== i && s.live[j] && !members.includes(j) && cellsOf[j].has(c)) return false;
      if (gateKey.has(c) && !s.live[gateKey.get(c)]) return false; // MUTATION: closed once the key has left
      if (portalMate.has(c)) { c = portalMate.get(c); [x, y] = xy(c); }
    }
  }
  function successors(s) {
    const out = [];
    for (let i = 0; i < A; i++) {
      if (!s.live[i]) continue;
      if (rot.has(i)) { const t = s.turns.slice(); t[i] = (t[i] + 1) % 4; out.push({ type: 'rotate', id: i, s: { live: s.live, turns: t, rev: s.rev } }); }
      if (rev.has(i)) { const r = s.rev.slice(); r[i] = !r[i]; out.push({ type: 'reverse', id: i, s: { live: s.live, turns: s.turns, rev: r } }); }
      const g = base.groupOf[i];
      if (g.every(m => rayClear(s, m, g))) {
        const live = s.live.slice(); for (const m of g) live[m] = false;
        out.push({ type: 'escape', id: i, s: { live, turns: s.turns, rev: s.rev } });
      }
    }
    return out;
  }
  return { A, initial: base.initial, canon: base.canon, successors, groupOf: base.groupOf, rayClear };
}

// Portal-loop probe: does Mechanics.blockerFor ever return -2 ("Portal cycle")? Exhaustive for n = 4, one arrow of
// length 2 (every head/prev pair), every rotation, every set of 1 or 2 portal pairs on the free cells; plus random
// n = 5 configurations with 2-4 pairs. Proof in A04A.md says the branch is unreachable (own-head check fires first).
function portalLoopProbe(randomTrials, seed) {
  const r = { exhaustiveN4Configs: 0, exhaustiveN4Rays: 0, randomN5Configs: 0, randomN5Rays: 0, cycleReturns: 0, selfBlocks: 0, exits: 0, example: null };
  const test = (spec, tag) => {
    let pz; try { pz = M.compile(spec); } catch { return; }
    r[tag + 'Configs']++;
    for (let t = 0; t < 4; t++) {
      const b = pz.blockerFor({ live: 1, turns: [t], reversed: [false] }, 0);
      r[tag + 'Rays']++;
      if (b === -2) { r.cycleReturns++; if (!r.example) r.example = { spec, turns: t }; }
      else if (b === 0) r.selfBlocks++;
      else if (b === -1) r.exits++;
    }
  };
  const n = 4;
  for (let head = 0; head < n * n; head++) {
    const hx = head % n, hy = Math.floor(head / n);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const px = hx + dx, py = hy + dy;
      if (px < 0 || py < 0 || px >= n || py >= n) continue;
      const prev = py * n + px;
      const free = []; for (let c = 0; c < n * n; c++) if (c !== head && c !== prev) free.push(c);
      const pairs = []; for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) pairs.push([free[i], free[j]]);
      for (let a = 0; a < pairs.length; a++) {
        test({ rules: 2, n, paths: [[prev, head]], rotating: [0], portals: [pairs[a]] }, 'exhaustiveN4');
        for (let b = a + 1; b < pairs.length; b++) {
          const [p, q] = pairs[a], [u, v] = pairs[b];
          if (u === p || u === q || v === p || v === q) continue;
          test({ rules: 2, n, paths: [[prev, head]], rotating: [0], portals: [pairs[a], pairs[b]] }, 'exhaustiveN4');
        }
      }
    }
  }
  const rnd = splitmix32(seed);
  for (let t = 0; t < randomTrials; t++) {
    const m = 5, head = pick(rnd, m * m), hx = head % m, hy = Math.floor(head / m);
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [hx + dx, hy + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < m && y < m).map(([x, y]) => y * m + x);
    const prev = nb[pick(rnd, nb.length)];
    const free = []; for (let c = 0; c < m * m; c++) if (c !== head && c !== prev) free.push(c);
    const take = () => free.splice(pick(rnd, free.length), 1)[0];
    const portals = []; for (let k = 2 + pick(rnd, 3); k > 0; k--) portals.push([take(), take()]);
    test({ rules: 2, n: m, paths: [[prev, head]], rotating: [0], portals }, 'randomN5');
  }
  return r;
}

function reverseBfs(keys, isGoal, preds) {
  const dist = new Map(), q = [];
  for (const k of keys) if (isGoal(k)) { dist.set(k, 0); q.push(k); }
  for (let i = 0; i < q.length; i++) for (const p of preds.get(q[i])) if (!dist.has(p)) { dist.set(p, dist.get(q[i]) + 1); q.push(p); }
  return dist;
}
const predsOf = (order, out, filter) => {
  const preds = new Map(order.map(k => [k, []]));
  for (const k of order) for (const e of filter ? filter(k, out.get(k)) : out.get(k)) preds.get(e.k).push(k);
  return preds;
};

function newCounters() {
  return {
    specs: 0, nullSpecs: 0, refAnalyzed: 0, prodCompiled: 0, prodRejected: 0, prodRejectReasons: {},
    withMechanic: Object.fromEntries(MECHS.map(m => [m, 0])),
    ref: {
      states: 0, rawEdges: 0, maxStates: 0, solvableRoots: 0, unsolvableRoots: 0, solvableStates: 0,
      statesWithEscape: 0, escapePairs: 0, escapePairsFromSolvable: 0,
      T1_solvabilityViolations: 0, T2_distanceViolations: 0,
      L1_monotoneSubsetChecks: 0, L1_monotoneSubsetViolations: 0,
      L2_diamondChecks: 0, L2_diamondViolations: 0,
      L3_orientationCommuteChecks: 0, L3_orientationCommuteViolations: 0,
      C1_rotRevOfEscapableGroupChecks: 0, C1_rotRevOfEscapableGroupOptimal: 0,
      C2_rotRevChecks: 0, C2_rotRevChangesSolvability: 0,
      C3_deadEndsInSolvableRoots: 0,
      X_exchangeReplays: 0, X_exchangeReplayFailures: 0, X_optimalPlanTouchesGroupBeforeEscape: 0,
      P_prunedFirstMismatch: 0, P_prunedLastMismatch: 0, P_fullReachableFromRoot: 0, P_prunedReachableFromRoot: 0,
      escapePairsEnablingNewEscape: 0, escapePairsRemovingLockKey: 0, escapePairsOpeningGate: 0, escapePairsInPortalSpecs: 0
    },
    prod: {
      states: 0, edges: 0, statesWithEscape: 0, escapePairs: 0, escapePairsFromSolvable: 0,
      T1_solvabilityViolations: 0, T2_distanceViolations: 0,
      C1_rotRevOfEscapableGroupChecks: 0, C1_rotRevOfEscapableGroupOptimal: 0,
      C2_rotRevChecks: 0, C2_rotRevChangesSolvability: 0,
      L1_monotoneSubsetChecks: 0, L1_monotoneSubsetViolations: 0,
      X_exchangeReplays: 0, X_exchangeReplayFailures: 0,
      crossModelStateCountMismatch: 0, crossModelHstarMismatch: 0,
      rayPortalCycleBlocks: 0, raySelfBlocks: 0,
      prunedAStarRuns: 0, prunedAStarStatusMismatch: 0, prunedAStarLengthMismatch: 0,
      aStarVisited: 0, prunedAStarVisited: 0
    },
    falseClaims: {
      F1_everyEnabledRotRevIsOptimal: { statesTested: 0, statesRefuting: 0, movesTested: 0, movesNotOptimal: 0 },
      F2_noEscapeThenEveryRotRevIsOptimal: { statesTested: 0, statesRefuting: 0, movesTested: 0, movesNotOptimal: 0 },
      F3_everyEnabledMoveIsOptimal: { statesTested: 0, statesRefuting: 0, movesTested: 0, movesNotOptimal: 0 },
      F4_rotRevThatEnablesOwnEscapeIsOptimal: { statesTested: 0, statesRefuting: 0, movesTested: 0, movesNotOptimal: 0 },
      F5_escapeEnabledImpliesHstarEqualsLiveGroups: { statesTested: 0, statesRefuting: 0 }
    },
    examples: {}
  };
}
const example = (C, name, value) => { if (!C.examples[name]) C.examples[name] = value; };

// ---------------------------------------------------------------------------------------------
// Reference-model analysis
// ---------------------------------------------------------------------------------------------
function analyzeRef(spec, C, subsetRnd, model = referenceModel) {
  const ref = model(spec);
  const A = ref.A, rep = i => ref.groupOf[i][0];
  const states = new Map(), out = new Map(), order = [];
  const k0 = ref.canon(ref.initial); states.set(k0, ref.initial); order.push(k0);
  for (let i = 0; i < order.length; i++) {
    const s = states.get(order[i]), edges = [];
    for (const e of ref.successors(s)) {
      const k = ref.canon(e.s);
      edges.push({ type: e.type, id: e.id, k });
      if (!states.has(k)) { states.set(k, e.s); order.push(k); }
    }
    out.set(order[i], edges);
  }
  const isGoal = k => !states.get(k).live.includes(true);
  const hs = reverseBfs(order, isGoal, predsOf(order, out));
  const H = k => hs.has(k) ? hs.get(k) : INF;
  const R = C.ref;
  R.states += states.size; R.maxStates = Math.max(R.maxStates, states.size);
  const rootSolvable = H(k0) < INF;
  rootSolvable ? R.solvableRoots++ : R.unsolvableRoots++;
  const escapesOf = k => {
    const seen = new Set(), list = [];
    for (const e of out.get(k)) if (e.type === 'escape' && !seen.has(rep(e.id))) { seen.add(rep(e.id)); list.push(e); }
    return list;
  };
  const liveGroups = s => new Set(s.live.map((l, i) => l ? rep(i) : -1).filter(x => x >= 0)).size;
  const F = C.falseClaims;
  for (const k of order) {
    const s = states.get(k), edges = out.get(k), h = H(k);
    R.rawEdges += edges.length;
    if (h < INF) R.solvableStates++;
    if (rootSolvable && h === INF) { R.C3_deadEndsInSolvableRoots++; example(C, 'C3', { spec, state: k }); }
    if (isGoal(k)) continue;
    const esc = escapesOf(k), escReps = new Set(esc.map(e => rep(e.id)));
    const rr = edges.filter(e => e.type !== 'escape');
    if (esc.length) R.statesWithEscape++;
    // Theorem (i)/(ii) for every enabled group escape.
    for (const e of esc) {
      R.escapePairs++;
      const he = H(e.k);
      if ((h < INF) !== (he < INF)) { R.T1_solvabilityViolations++; example(C, 'T1_ref', { spec, state: k, escape: e, h, he }); }
      if (h < INF) {
        R.escapePairsFromSolvable++;
        if (he !== h - 1) { R.T2_distanceViolations++; example(C, 'T2_ref', { spec, state: k, escape: e, h, he }); }
      }
      if (escapesOf(e.k).some(f => !escReps.has(rep(f.id)))) R.escapePairsEnablingNewEscape++;
      const G = ref.groupOf[e.id];
      if ((spec.locks || []).some(([a, key]) => s.live[a] && !G.includes(a) && G.includes(key))) R.escapePairsRemovingLockKey++;
      if ((spec.gates || []).some(([, key]) => G.includes(key))) R.escapePairsOpeningGate++;
      if ((spec.portals || []).length) R.escapePairsInPortalSpecs++;
      // Lemma L1 (monotonicity): removing any subset of other live arrows keeps every member ray clear.
      const others = []; for (let x = 0; x < A; x++) if (s.live[x] && !G.includes(x)) others.push(x);
      const masks = [];
      if (others.length <= 5) for (let m = 1; m < (1 << others.length); m++) masks.push(m);
      else for (let t = 0; t < 31; t++) masks.push(1 + pick(subsetRnd, (1 << others.length) - 1));
      for (const m of masks) {
        const live = s.live.slice();
        others.forEach((x, b) => { if (m & (1 << b)) live[x] = false; });
        const red = { live, turns: s.turns, rev: s.rev };
        R.L1_monotoneSubsetChecks++;
        if (!G.every(g => ref.rayClear(red, g, G))) { R.L1_monotoneSubsetViolations++; example(C, 'L1_ref', { spec, state: k, group: G, removedMask: m }); }
      }
      // Lemma L3: rotating/reversing an arrow outside the group never disables the group escape.
      for (const r of rr) if (!G.includes(r.id)) {
        R.L3_orientationCommuteChecks++;
        if (!escapesOf(r.k).some(f => rep(f.id) === rep(e.id))) { R.L3_orientationCommuteViolations++; example(C, 'L3_ref', { spec, state: k, escape: e, move: r }); }
      }
      // Corollary C1: no rotate/reverse of a member of an escapable group lies on an optimal path.
      for (const r of rr) if (G.includes(r.id)) {
        R.C1_rotRevOfEscapableGroupChecks++;
        if (h < INF && H(r.k) === h - 1) { R.C1_rotRevOfEscapableGroupOptimal++; example(C, 'C1_ref', { spec, state: k, move: r, h }); }
      }
    }
    // Lemma L2 (diamond): two enabled escapes of different groups commute.
    for (let a = 0; a < esc.length; a++) for (let b = a + 1; b < esc.length; b++) {
      R.L2_diamondChecks++;
      const ab = escapesOf(esc[a].k).find(f => rep(f.id) === rep(esc[b].id));
      const ba = escapesOf(esc[b].k).find(f => rep(f.id) === rep(esc[a].id));
      if (!ab || !ba || ab.k !== ba.k) { R.L2_diamondViolations++; example(C, 'L2_ref', { spec, state: k, e1: esc[a], e2: esc[b] }); }
    }
    // Corollary C2: rotate/reverse never change solvability (they are invertible: r^4 = id, f^2 = id).
    for (const r of rr) {
      R.C2_rotRevChecks++;
      if ((h < INF) !== (H(r.k) < INF)) { R.C2_rotRevChangesSolvability++; example(C, 'C2_ref', { spec, state: k, move: r }); }
    }
    // Constructive plan exchange: optimal plan pi from s; pi' = e + (pi without moves on e's group).
    if (h < INF && esc.length) {
      const pi = [];
      for (let cur = k; !isGoal(cur);) {
        const nx = out.get(cur).find(f => H(f.k) === H(cur) - 1);
        pi.push(nx); cur = nx.k;
      }
      for (const e of esc) {
        const G = ref.groupOf[e.id];
        const touched = pi.findIndex(m => G.includes(m.id) && m.type === 'escape');
        if (pi.slice(0, touched).some(m => G.includes(m.id))) R.X_optimalPlanTouchesGroupBeforeEscape++;
        const plan = [e, ...pi.filter(m => !G.includes(m.id))];
        let cur = k, ok = true;
        for (const m of plan) {
          const nx = out.get(cur).find(f => f.type === m.type && (m.type === 'escape' ? rep(f.id) === rep(m.id) : f.id === m.id));
          if (!nx) { ok = false; break; }
          cur = nx.k;
        }
        R.X_exchangeReplays++;
        if (!ok || !isGoal(cur) || plan.length !== h) { R.X_exchangeReplayFailures++; example(C, 'X_ref', { spec, state: k, escape: e, pi, ok }); }
      }
    }
    // Deliberately false stronger claims.
    if (h < INF) {
      const nonOpt = list => list.filter(f => H(f.k) !== h - 1).length;
      const tally = (rec, list) => {
        if (!list.length) return;
        rec.statesTested++; rec.movesTested += list.length;
        const bad = nonOpt(list); rec.movesNotOptimal += bad; if (bad) rec.statesRefuting++;
        return bad;
      };
      if (tally(F.F1_everyEnabledRotRevIsOptimal, rr)) example(C, 'F1', { spec, state: k, h, moves: rr.map(f => ({ ...f, h: H(f.k) })) });
      if (!esc.length && tally(F.F2_noEscapeThenEveryRotRevIsOptimal, rr)) example(C, 'F2', { spec, state: k, h, moves: rr.map(f => ({ ...f, h: H(f.k) })) });
      if (tally(F.F3_everyEnabledMoveIsOptimal, edges)) example(C, 'F3', { spec, state: k, h, moves: edges.map(f => ({ ...f, h: H(f.k) })) });
      if (!esc.length) {
        const enabling = rr.filter(f => escapesOf(f.k).some(g => rep(g.id) === rep(f.id)));
        if (tally(F.F4_rotRevThatEnablesOwnEscapeIsOptimal, enabling)) example(C, 'F4', { spec, state: k, h, moves: enabling.map(f => ({ ...f, h: H(f.k) })), all: edges.map(f => ({ ...f, h: H(f.k) })) });
      } else {
        const rec = F.F5_escapeEnabledImpliesHstarEqualsLiveGroups; rec.statesTested++;
        if (h !== liveGroups(s)) { rec.statesRefuting++; example(C, 'F5', { spec, state: k, h, liveGroups: liveGroups(s) }); }
      }
    }
  }
  // Pruned graph: expand exactly one enabled escape (first or last group) when any exists, else all moves.
  for (const which of ['first', 'last']) {
    const keep = (k, edges) => {
      const esc = escapesOf(k);
      return esc.length ? [which === 'first' ? esc[0] : esc[esc.length - 1]] : edges;
    };
    const hp = reverseBfs(order, isGoal, predsOf(order, out, keep));
    let mism = 0;
    for (const k of order) if ((hp.has(k) ? hp.get(k) : INF) !== H(k)) mism++;
    if (which === 'first') R.P_prunedFirstMismatch += mism; else R.P_prunedLastMismatch += mism;
    if (mism) example(C, 'P_' + which, { spec, mism });
    if (which === 'first') {
      const seen = new Set([k0]), q = [k0];
      for (let i = 0; i < q.length; i++) for (const e of keep(q[i], out.get(q[i]))) if (!seen.has(e.k)) { seen.add(e.k); q.push(e.k); }
      R.P_fullReachableFromRoot += states.size; R.P_prunedReachableFromRoot += seen.size;
    }
  }
  return { ref, H, size: states.size, h0: H(k0) };
}

// ---------------------------------------------------------------------------------------------
// Production analysis (Mechanics.compile + Mechanics.step)
// ---------------------------------------------------------------------------------------------
// Same formula as the module-private stateKey in mechanics.js (live/turns/reversed).
const prodKey = s => s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');

function heuristicFor(puzzle) {
  const reps = [...new Set(puzzle.group.map(g => Math.min(...g)))];
  return s => {
    if (!s.live) return 0;
    let groups = 0, anyEscape = false;
    for (const r of reps) if (s.live & (1 << r)) {
      groups++;
      if (!anyEscape && puzzle.group[r].every(m => puzzle.clear(s, m, puzzle.group[r]))) anyEscape = true;
    }
    return groups + (anyEscape ? 0 : 1);
  };
}

// A* identical to Mechanics.solveAStar except that a node with an enabled group escape expands only that escape
// (lowest representative). Research prototype for the dominance pruning; not used by production.
function prunedAStar(puzzle, limit = 100000) {
  const heuristic = heuristicFor(puzzle);
  const nodes = [{ state: puzzle.initial, g: 0, f: heuristic(puzzle.initial), parent: -1, action: null }];
  const bestG = new Map([[prodKey(puzzle.initial), 0]]);
  const heap = [0];
  const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g);
  const push = v => {
    let i = heap.length; heap.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let b = i;
        if (l < heap.length && less(heap[l], heap[b])) b = l;
        if (r < heap.length && less(heap[r], heap[b])) b = r;
        if (b === i) break; [heap[i], heap[b]] = [heap[b], heap[i]]; i = b;
      }
    }
    return top;
  };
  while (heap.length) {
    const idx = pop(), cur = nodes[idx];
    if (cur.g > bestG.get(prodKey(cur.state))) continue;
    if (!cur.state.live) {
      const actions = [];
      for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
      actions.reverse();
      const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
      if (end.live) throw Error('Witness replay failed');
      return { status: 'solved', actions, visited: bestG.size };
    }
    let moves = null;
    for (let id = 0; id < puzzle.count && !moves; id++) {
      if (!(cur.state.live & (1 << id)) || id !== Math.min(...puzzle.group[id])) continue;
      const next = puzzle.step(cur.state, { type: 'escape', id });
      if (next) moves = [[{ type: 'escape', id }, next]];
    }
    if (!moves) {
      moves = [];
      for (let id = 0; id < puzzle.count; id++) if (cur.state.live & (1 << id)) for (const type of ['rotate', 'reverse']) {
        const next = puzzle.step(cur.state, { type, id });
        if (next) moves.push([{ type, id }, next]);
      }
    }
    for (const [action, next] of moves) {
      const k = prodKey(next), ng = cur.g + 1;
      if (ng < (bestG.has(k) ? bestG.get(k) : INF)) {
        if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
        bestG.set(k, ng);
        nodes.push({ state: next, g: ng, f: ng + heuristic(next), parent: idx, action });
        push(nodes.length - 1);
      }
    }
  }
  return { status: 'deadlock', visited: bestG.size };
}

function analyzeProd(spec, C, refInfo, subsetRnd) {
  let puzzle;
  try { puzzle = M.compile(spec); } catch (err) {
    C.prodRejected++; C.prodRejectReasons[err.message] = (C.prodRejectReasons[err.message] || 0) + 1; return null;
  }
  C.prodCompiled++;
  const P = C.prod, count = puzzle.count, rep = id => Math.min(...puzzle.group[id]);
  const states = new Map(), out = new Map(), order = [];
  const k0 = prodKey(puzzle.initial); states.set(k0, puzzle.initial); order.push(k0);
  for (let i = 0; i < order.length; i++) {
    const s = states.get(order[i]), edges = [];
    for (let id = 0; id < count; id++) for (const type of ['escape', 'rotate', 'reverse']) {
      const ns = puzzle.step(s, { type, id });
      if (!ns) continue;
      const k = prodKey(ns);
      edges.push({ type, id, k });
      if (!states.has(k)) { states.set(k, ns); order.push(k); }
    }
    out.set(order[i], edges);
  }
  const isGoal = k => states.get(k).live === 0;
  const hs = reverseBfs(order, isGoal, predsOf(order, out));
  const H = k => hs.has(k) ? hs.get(k) : INF;
  P.states += states.size;
  // Cross-model agreement with the reference graph (state count and h* per state).
  if (refInfo) {
    if (refInfo.size !== states.size) { P.crossModelStateCountMismatch++; example(C, 'crossCount', { spec, ref: refInfo.size, prod: states.size }); }
    for (const [k, s] of states) {
      const rk = refInfo.ref.canon({ live: Array.from({ length: count }, (_, i) => Boolean(s.live & (1 << i))), turns: s.turns, rev: s.reversed.map(Boolean) });
      const rh = refInfo.H(rk);
      if (rh !== H(k)) { P.crossModelHstarMismatch++; example(C, 'crossH', { spec, state: k, ref: rh, prod: H(k) }); }
    }
  }
  const escapesOf = k => {
    const seen = new Set(), list = [];
    for (const e of out.get(k)) if (e.type === 'escape' && !seen.has(rep(e.id))) { seen.add(rep(e.id)); list.push(e); }
    return list;
  };
  for (const k of order) {
    const s = states.get(k), edges = out.get(k), h = H(k);
    P.edges += edges.length;
    for (let id = 0; id < count; id++) if (s.live & (1 << id)) {
      const b = puzzle.blockerFor(s, id);
      if (b === -2) P.rayPortalCycleBlocks++;
      else if (b === id) P.raySelfBlocks++;
    }
    if (isGoal(k)) continue;
    const esc = escapesOf(k), rr = edges.filter(e => e.type !== 'escape');
    if (esc.length) P.statesWithEscape++;
    for (const e of esc) {
      P.escapePairs++;
      const he = H(e.k);
      if ((h < INF) !== (he < INF)) { P.T1_solvabilityViolations++; example(C, 'T1_prod', { spec, state: k, escape: e, h, he }); }
      if (h < INF) {
        P.escapePairsFromSolvable++;
        if (he !== h - 1) { P.T2_distanceViolations++; example(C, 'T2_prod', { spec, state: k, escape: e, h, he }); }
      }
      const G = puzzle.group[e.id];
      for (const r of rr) if (G.includes(r.id)) {
        P.C1_rotRevOfEscapableGroupChecks++;
        if (h < INF && H(r.k) === h - 1) { P.C1_rotRevOfEscapableGroupOptimal++; example(C, 'C1_prod', { spec, state: k, move: r }); }
      }
      // L1 with production step: clear arbitrary subsets of other live arrows (orientations reset like an escape).
      const others = []; for (let x = 0; x < count; x++) if ((s.live & (1 << x)) && !G.includes(x)) others.push(x);
      const masks = [];
      if (others.length <= 5) for (let m = 1; m < (1 << others.length); m++) masks.push(m);
      else for (let t = 0; t < 31; t++) masks.push(1 + pick(subsetRnd, (1 << others.length) - 1));
      for (const m of masks) {
        const red = { live: s.live, turns: s.turns.slice(), reversed: s.reversed.slice() };
        others.forEach((x, b) => { if (m & (1 << b)) { red.live &= ~(1 << x); red.turns[x] = 0; red.reversed[x] = false; } });
        P.L1_monotoneSubsetChecks++;
        if (!puzzle.step(red, { type: 'escape', id: e.id })) { P.L1_monotoneSubsetViolations++; example(C, 'L1_prod', { spec, state: k, escape: e, removedMask: m }); }
      }
    }
    for (const r of rr) {
      P.C2_rotRevChecks++;
      if ((h < INF) !== (H(r.k) < INF)) P.C2_rotRevChangesSolvability++;
    }
    // Plan exchange replayed move by move through production Mechanics.step.
    if (h < INF && esc.length) {
      const pi = [];
      for (let cur = k; !isGoal(cur);) { const nx = out.get(cur).find(f => H(f.k) === H(cur) - 1); pi.push(nx); cur = nx.k; }
      for (const e of esc) {
        const G = puzzle.group[e.id];
        const plan = [e, ...pi.filter(m => !G.includes(m.id))];
        let cur = s, ok = true;
        for (const m of plan) { cur = puzzle.step(cur, { type: m.type, id: m.id }); if (!cur) { ok = false; break; } }
        P.X_exchangeReplays++;
        if (!ok || cur.live !== 0 || plan.length !== h) { P.X_exchangeReplayFailures++; example(C, 'X_prod', { spec, state: k, escape: e, pi, ok }); }
      }
    }
  }
  // Pruned A* versus exact h* and versus production solveAStar from the initial state.
  const a = M.solveAStar(puzzle, 200000), p = prunedAStar(puzzle, 200000), h0 = H(k0);
  P.prunedAStarRuns++; P.aStarVisited += a.visited; P.prunedAStarVisited += p.visited;
  if ((p.status === 'solved') !== (h0 < INF) || (a.status === 'solved') !== (h0 < INF)) { P.prunedAStarStatusMismatch++; example(C, 'prunedStatus', { spec, a: a.status, p: p.status, h0 }); }
  else if (p.status === 'solved' && (p.actions.length !== h0 || a.actions.length !== h0)) { P.prunedAStarLengthMismatch++; example(C, 'prunedLen', { spec, a: a.actions.length, p: p.actions.length, h0 }); }
  return { size: states.size };
}

function runSet(name, specs) {
  const C = newCounters();
  const t0 = performance.now();
  const subsetRnd = splitmix32(SEEDS.subsets ^ name.length);
  for (const spec of specs) {
    C.specs++;
    if (!spec) { C.nullSpecs++; continue; }
    for (const m of MECHS) if (spec[m] && spec[m].length) C.withMechanic[m]++;
    const refInfo = analyzeRef(spec, C, subsetRnd);
    C.refAnalyzed++;
    analyzeProd(spec, C, refInfo, subsetRnd);
  }
  C.ms = Number((performance.now() - t0).toFixed(1));
  return C;
}

function bench(trials, seed) {
  const rnd = splitmix32(seed);
  const r = { trials, compiled: 0, bothSolved: 0, bothDeadlock: 0, budgetSkipped: 0, statusMismatch: 0, lengthMismatch: 0,
    aStarVisited: 0, prunedVisited: 0, aStarMs: 0, prunedMs: 0, maxArrows: 0, examples: {} };
  for (let t = 0; t < trials; t++) {
    const spec = randomSpec(rnd, 8, 7, [6, 7]);
    if (!spec) continue;
    let puzzle; try { puzzle = M.compile(spec); } catch { continue; }
    r.compiled++; r.maxArrows = Math.max(r.maxArrows, puzzle.count);
    let t1 = performance.now(); const a = M.solveAStar(puzzle, 400000); r.aStarMs += performance.now() - t1;
    t1 = performance.now(); const p = prunedAStar(puzzle, 400000); r.prunedMs += performance.now() - t1;
    if (a.status === 'budget' || p.status === 'budget') { r.budgetSkipped++; continue; }
    r.aStarVisited += a.visited; r.prunedVisited += p.visited;
    if (a.status !== p.status) { r.statusMismatch++; if (!r.examples.status) r.examples.status = { spec, a: a.status, p: p.status }; continue; }
    if (a.status === 'solved') {
      r.bothSolved++;
      if (a.actions.length !== p.actions.length) { r.lengthMismatch++; if (!r.examples.len) r.examples.len = { spec, a: a.actions.length, p: p.actions.length }; }
    } else r.bothDeadlock++;
  }
  r.aStarMs = Number(r.aStarMs.toFixed(1)); r.prunedMs = Number(r.prunedMs.toFixed(1));
  r.visitedRatio = r.aStarVisited ? Number((r.prunedVisited / r.aStarVisited).toFixed(4)) : null;
  return r;
}

const gen = (n, seed, f) => { const rnd = splitmix32(seed); return Array.from({ length: n }, () => f(rnd)); };
const studioLevels = Studio.ADVENTURE_CHAPTERS.flatMap(ch => ch.levels).filter(l => l.rules === 2);
const T0 = performance.now();
let commit = 'not available';
try { commit = execSync('git rev-parse HEAD', { cwd: path.resolve(__dirname, '../..'), stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* read-only probe */ }
const result = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  headCommit: commit,
  command: 'node research/r002/r002_04a_dominance.cjs ' + argv.join(' '),
  seeds: Object.fromEntries(Object.entries(SEEDS).map(([k, v]) => [k, '0x' + v.toString(16).toUpperCase()])),
  sets: {
    studio_rules2: { description: 'Studio ADVENTURE_CHAPTERS levels with rules 2', names: studioLevels.map(l => l.name) },
    set1: { description: `randomSpec(rnd, 2, 6, [4, 5]) x ${SET1}` },
    set2: { description: `randomSpec(rnd, 3, 7, [5, 6]) x ${SET2}` },
    set3: { description: `adversarialSpec(rnd) x ${SET3} (dense locks/links/portals/gates, keys inside own group, self-locks)` },
    set4: { description: `adversarialSpec(rnd, 2, 4) x ${SET4} (2-4 portal pairs: exercises portal loops)` }
  }
};
result.sets.studio_rules2.counters = runSet('studio', studioLevels.map(l => ({ rules: 2, n: l.n, paths: l.paths, locks: l.locks, links: l.links, rotating: l.rotating, reversible: l.reversible, portals: l.portals, gates: l.gates })));
console.log('studio done', result.sets.studio_rules2.counters.ms, 'ms');
result.sets.set1.counters = runSet('set1', gen(SET1, SEEDS.set1, rnd => randomSpec(rnd, 2, 6, [4, 5])));
console.log('set1 done', result.sets.set1.counters.ms, 'ms');
result.sets.set2.counters = runSet('set2', gen(SET2, SEEDS.set2, rnd => randomSpec(rnd, 3, 7, [5, 6])));
console.log('set2 done', result.sets.set2.counters.ms, 'ms');
result.sets.set3.counters = runSet('set3', gen(SET3, SEEDS.set3, adversarialSpec));
console.log('set3 done', result.sets.set3.counters.ms, 'ms');
result.sets.set4.counters = runSet('set4', gen(SET4, SEEDS.set4, rnd => adversarialSpec(rnd, 2, 4)));
console.log('set4 done', result.sets.set4.counters.ms, 'ms');
result.bench_prunedAStar_medium = bench(BENCH, SEEDS.bench);
console.log('bench done');
{
  const C = newCounters(), t1 = performance.now(), subsetRnd = splitmix32(SEEDS.subsets);
  const specs = gen(MUTANT, SEEDS.set3, adversarialSpec).filter(s => s && s.gates && s.gates.length);
  for (const spec of specs) { C.specs++; analyzeRef(spec, C, subsetRnd, closingGateModel); }
  result.mutation_closingGate = {
    description: `closingGateModel (gate blocks once its key has left) on the gated specs among the first ${MUTANT} set3 specs; expected to violate the lemmas`,
    specs: C.specs, states: C.ref.states, escapePairs: C.ref.escapePairs,
    T1_solvabilityViolations: C.ref.T1_solvabilityViolations, T2_distanceViolations: C.ref.T2_distanceViolations,
    L1_monotoneSubsetChecks: C.ref.L1_monotoneSubsetChecks, L1_monotoneSubsetViolations: C.ref.L1_monotoneSubsetViolations,
    L2_diamondViolations: C.ref.L2_diamondViolations, P_prunedFirstMismatch: C.ref.P_prunedFirstMismatch,
    example: C.examples.T2_ref || C.examples.T1_ref || null, ms: Number((performance.now() - t1).toFixed(1))
  };
  console.log('mutation done', result.mutation_closingGate.ms, 'ms');
}
{
  const t1 = performance.now();
  result.portalLoopProbe = portalLoopProbe(Number(opt('probe', 200000)), 0xA04A0100);
  result.portalLoopProbe.ms = Number((performance.now() - t1).toFixed(1));
  console.log('portal probe done', result.portalLoopProbe.ms, 'ms');
}

// Totals over all sets (true claims must have zero violations).
const sum = (sel) => Object.values(result.sets).reduce((a, s) => a + sel(s.counters), 0);
const T = {};
for (const sec of ['ref', 'prod']) for (const key of Object.keys(newCounters()[sec])) T[sec + '.' + key] = sum(c => c[sec][key]);
T['ref.maxStates'] = Math.max(...Object.values(result.sets).map(s => s.counters.ref.maxStates));
T.specs = sum(c => c.specs); T.nullSpecs = sum(c => c.nullSpecs); T.refAnalyzed = sum(c => c.refAnalyzed);
T.prodCompiled = sum(c => c.prodCompiled); T.prodRejected = sum(c => c.prodRejected);
for (const f of Object.keys(newCounters().falseClaims)) {
  for (const key of Object.keys(newCounters().falseClaims[f])) T[f + '.' + key] = sum(c => c.falseClaims[f][key]);
}
result.totals = T;
const violationKeys = [
  'ref.T1_solvabilityViolations', 'ref.T2_distanceViolations', 'ref.L1_monotoneSubsetViolations', 'ref.L2_diamondViolations',
  'ref.L3_orientationCommuteViolations', 'ref.C1_rotRevOfEscapableGroupOptimal', 'ref.C2_rotRevChangesSolvability',
  'ref.C3_deadEndsInSolvableRoots', 'ref.X_exchangeReplayFailures', 'ref.X_optimalPlanTouchesGroupBeforeEscape',
  'ref.P_prunedFirstMismatch', 'ref.P_prunedLastMismatch',
  'prod.T1_solvabilityViolations', 'prod.T2_distanceViolations', 'prod.C1_rotRevOfEscapableGroupOptimal',
  'prod.C2_rotRevChangesSolvability', 'prod.L1_monotoneSubsetViolations', 'prod.X_exchangeReplayFailures',
  'prod.crossModelStateCountMismatch', 'prod.crossModelHstarMismatch', 'prod.prunedAStarStatusMismatch', 'prod.prunedAStarLengthMismatch'
];
result.trueClaimViolations = Object.fromEntries(violationKeys.map(k => [k, T[k]]));
result.trueClaimViolations['portalLoopProbe.cycleReturns'] = result.portalLoopProbe.cycleReturns;
result.verdict = Object.values(result.trueClaimViolations).every(v => v === 0) && result.bench_prunedAStar_medium.statusMismatch === 0 && result.bench_prunedAStar_medium.lengthMismatch === 0
  ? 'NO COUNTEREXAMPLE: theorem, lemmas and pruned search agree with exact h* on every enumerated state'
  : 'COUNTEREXAMPLE FOUND: see examples';
result.totalMs = Number((performance.now() - T0).toFixed(1));
if (OUT_ARG !== 'none') fs.writeFileSync(path.resolve(OUT_ARG), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ totals: T, trueClaimViolations: result.trueClaimViolations, bench: result.bench_prunedAStar_medium, mutation: { ...result.mutation_closingGate, example: undefined }, portalLoopProbe: result.portalLoopProbe, verdict: result.verdict, totalMs: result.totalMs }, null, 1));
