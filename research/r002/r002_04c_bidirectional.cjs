'use strict';
/**
 * R002-04c (agent A04C) — bidirectional breadth-first search for rules-2 puzzles.
 * Isolated research script; it only reads production modules (mechanics.js, studio.js) and the
 * R002-02 reference model. Nothing here is imported by production code.
 *
 * Reproduce:  node .work\swarm\slot.cjs cpu --tag A04C -- node --expose-gc research\r002\r002_04c_bidirectional.cjs
 * Env knobs:  A04C_SEEDS (comma list, default 0xA04C01,0xA04C02,0xA04C03)
 *             A04C_SMALL / A04C_MEDIUM / A04C_LARGE (trials per seed, default 120 / 60 / 15)
 *             A04C_LIMIT (state budget for every solver, default 400000)
 *             A04C_UNIVERSE_CAP (max canonical states for the exhaustive inverse proof, default 200000)
 *
 * Part 1  Backward model + exhaustive inverse proof on every instance whose canonical state universe
 *         U fits the cap: for every u in U, preds(u) == { s in U : u in succ(s) } where succ is the
 *         production Mechanics step relation, and succ(production) == succ(referenceModel) on all of U.
 *         Additionally every forward edge s->t reachable from the initial state is checked to have
 *         s in preds(t), and every reachable predecessor p in preds(t) to have t in succ(p).
 * Part 2  Search comparison on the same instances: production Mechanics.solveAStar, production
 *         Mechanics.solve (forward BFS), a layered forward BFS (this file) and layered bidirectional BFS
 *         (this file, expands the smaller frontier layer). Measures generated states, expansions,
 *         stored states, approximate peak heap, wall time and optimal length equality.
 */
const fs = require('node:fs');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');
const { referenceModel, randomSpec, splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

if (typeof global.gc !== 'function') { v8.setFlagsFromString('--expose-gc'); global.gc = vm.runInNewContext('gc'); }

const SEEDS = (process.env.A04C_SEEDS || '0xA04C01,0xA04C02,0xA04C03').split(',').map(s => Number(s.trim()));
const TRIALS = { small: Number(process.env.A04C_SMALL || 120), medium: Number(process.env.A04C_MEDIUM || 60), large: Number(process.env.A04C_LARGE || 15) };
const LIMIT = Number(process.env.A04C_LIMIT || 400000);
const UNIVERSE_CAP = Number(process.env.A04C_UNIVERSE_CAP || 200000);
const TIERS = {
  small: { minArrows: 2, spread: 6, sizes: [4, 5] },
  medium: { minArrows: 6, spread: 7, sizes: [5, 6] },
  large: { minArrows: 8, spread: 7, sizes: [6, 7] } // same generator settings as R002-02 part A2 (scaling tier)
};
const TYPES = ['escape', 'rotate', 'reverse'];

// Identical to the private stateKey in mechanics.js:119-121 (not exported).
const stateKey = s => s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');

// ------------------------------------------------------------------------------------------------
// Heap sampler (approximate: heapUsed includes not-yet-collected garbage). Only active during the
// separate memory pass (a forced full GC costs ~300 ms on this shared machine, so it is not run per
// instance); counting and timing passes leave it off.
// ------------------------------------------------------------------------------------------------
const heap = { on: false, base: 0, peak: 0, tick: 0 };
function heapStart() { global.gc(); heap.on = true; heap.base = process.memoryUsage().heapUsed; heap.peak = heap.base; heap.tick = 0; }
function heapSample(force) {
  if (!heap.on || (!force && (++heap.tick & 255))) return;
  const h = process.memoryUsage().heapUsed; if (h > heap.peak) heap.peak = h;
}
const heapPeakKB = () => { heapSample(true); heap.on = false; return Math.round((heap.peak - heap.base) / 1024); };

// Instrumented puzzle: counts generated (non-null step results) and expansions (distinct consecutive
// source states) for production solvers, and removes the trailing witness-replay calls exactly.
function instrument(puzzle) {
  const RING = 4096;
  const c = { calls: 0, generated: 0, expansions: 0, lastRef: null, chg: new Uint8Array(RING), gen: new Uint8Array(RING) };
  const w = { ...puzzle };
  w.step = (s, a) => {
    const changed = s !== c.lastRef;
    if (changed) { c.expansions++; c.lastRef = s; }
    const r = puzzle.step(s, a);
    if (r) c.generated++;
    c.chg[c.calls % RING] = changed ? 1 : 0; c.gen[c.calls % RING] = r ? 1 : 0; c.calls++;
    heapSample(false);
    return r;
  };
  const finish = replayCalls => {
    if (replayCalls > RING) throw Error('replay longer than ring');
    for (let k = 1; k <= replayCalls; k++) { const j = (c.calls - k) % RING; c.expansions -= c.chg[j]; c.generated -= c.gen[j]; }
    return { generated: c.generated, expansions: c.expansions, stepCalls: c.calls - replayCalls };
  };
  return { w, finish };
}

// ------------------------------------------------------------------------------------------------
// Backward model on the production state representation.
// Canonical states: removed arrows have turns 0 and reversed false (mechanics.js:108 resets them on
// escape; mechanics.js:60 starts at 0/false; rotate/reverse require a live id). Hence the goal
// "all arrows removed" is the single state { live: 0, turns: 0..0, reversed: false..false }.
// ------------------------------------------------------------------------------------------------
function backwardModel(puzzle, mutation = null) {
  const A = puzzle.count;
  const reps = [], seenRep = new Set();
  for (let i = 0; i < A; i++) { const r = Math.min(...puzzle.group[i]); if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); } }
  const groupMask = reps.map(r => puzzle.group[r].reduce((m, a) => m | (1 << a), 0));
  const domain = i => {
    const out = [];
    for (const t of (puzzle.turnable.has(i) ? [0, 1, 2, 3] : [0])) for (const r of (puzzle.flippable.has(i) ? [false, true] : [false])) out.push([t, r]);
    return out;
  };
  // Every orientation assignment of a group's members (the orientation at removal time is unknown).
  // Mutation 'orientZero' (deliberately wrong, used only to show the checker has teeth) re-adds at 0/false only.
  const combos = reps.map(r => {
    let acc = [[]];
    for (const m of puzzle.group[r]) { const d = mutation === 'orientZero' ? [[0, false]] : domain(m), nx = []; for (const a of acc) for (const o of d) nx.push([...a, o]); acc = nx; }
    return acc;
  });
  const goal = { live: 0, turns: Array(A).fill(0), reversed: Array(A).fill(false) };
  // preds(t): every s with t in succ(s); action is the FORWARD action that maps s to t.
  function preds(t) {
    const out = [];
    for (let i = 0; i < A; i++) {
      if (!(t.live & (1 << i))) continue;
      if (puzzle.turnable.has(i)) { const turns = t.turns.slice(); turns[i] = (turns[i] + 3) % 4; out.push({ action: { type: 'rotate', id: i }, s: { live: t.live, turns, reversed: t.reversed.slice() } }); }
      if (puzzle.flippable.has(i)) { const reversed = t.reversed.slice(); reversed[i] = !reversed[i]; out.push({ action: { type: 'reverse', id: i }, s: { live: t.live, turns: t.turns.slice(), reversed } }); }
    }
    for (let gi = 0; gi < reps.length; gi++) {
      const r = reps[gi];
      if (t.live & (1 << r)) continue;
      const g = puzzle.group[r];
      for (const combo of combos[gi]) {
        const turns = t.turns.slice(), reversed = t.reversed.slice();
        for (let j = 0; j < g.length; j++) { turns[g[j]] = combo[j][0]; reversed[g[j]] = combo[j][1]; }
        const s = { live: t.live | groupMask[gi], turns, reversed };
        let ok = true;
        // Mutation 'noClearCheck' (deliberately wrong) skips the "escape was enabled" condition.
        for (let j = 0; j < g.length && ok && mutation !== 'noClearCheck'; j++) ok = puzzle.clear(s, g[j], g);
        if (ok) out.push({ action: { type: 'escape', id: r }, s });
      }
    }
    heapSample(false);
    return out;
  }
  const universeSize = combos.reduce((p, c) => p * (1 + c.length), 1);
  function* universe() {
    const G = reps.length;
    for (let mask = 0; mask < (1 << G); mask++) {
      const lg = []; let live = 0;
      for (let gi = 0; gi < G; gi++) if (mask & (1 << gi)) { lg.push(gi); live |= groupMask[gi]; }
      const idx = Array(lg.length).fill(0);
      for (;;) {
        const turns = Array(A).fill(0), reversed = Array(A).fill(false);
        for (let j = 0; j < lg.length; j++) {
          const g = puzzle.group[reps[lg[j]]], combo = combos[lg[j]][idx[j]];
          for (let k = 0; k < g.length; k++) { turns[g[k]] = combo[k][0]; reversed[g[k]] = combo[k][1]; }
        }
        yield { live, turns, reversed };
        let j = 0;
        while (j < idx.length) { if (++idx[j] < combos[lg[j]].length) break; idx[j] = 0; j++; }
        if (j === idx.length) break;
      }
    }
  }
  return { reps, groupMask, combos, goal, preds, universe, universeSize };
}

// Production forward relation, every id x every action type (as Mechanics.solve enumerates).
function fwdSucc(step, A, s) {
  const out = [];
  for (let id = 0; id < A; id++) for (const type of TYPES) { const ns = step(s, { type, id }); if (ns) out.push({ action: { type, id }, s: ns }); }
  return out;
}
const toRef = s => ({ live: Array.from({ length: s.turns.length }, (_, i) => Boolean(s.live & (1 << i))), turns: s.turns, rev: s.reversed });

// ------------------------------------------------------------------------------------------------
// Part 1 — exhaustive inverse proof per instance.
// ------------------------------------------------------------------------------------------------
function proveInverse(spec, puzzle, B) {
  const A = puzzle.count, step = puzzle.step;
  const r = { universe: B.universeSize, checked: false, statesChecked: 0, edgesChecked: 0, predMissing: 0, predExtra: 0,
    predActionWrong: 0, nonCanonicalSuccessor: 0, refSuccMismatch: 0, reachEdgesChecked: 0, reachPredMissing: 0, reachPredWrong: 0,
    fwdReachable: 0, bwdReachable: 0, hStar: -1, outDegInitial: 0, inDegGoal: 0, inDegGoalGroups: 0, avgOutReach: 0, avgInCoreach: 0, maxIn: 0, maxOut: 0 };
  const ref = referenceModel(spec);
  // Reachable-from-initial enumeration (always done; it also yields h*).
  const dist = new Map([[stateKey(puzzle.initial), 0]]), q = [puzzle.initial], succCache = new Map();
  let outSum = 0;
  for (let i = 0; i < q.length; i++) {
    const s = q[i], ks = stateKey(s), d = dist.get(ks);
    if (!s.live && r.hStar < 0) r.hStar = d;
    const succ = s.live ? fwdSucc(step, A, s) : [];
    const keys = new Set(succ.map(e => stateKey(e.s)));
    succCache.set(ks, keys); outSum += keys.size; r.maxOut = Math.max(r.maxOut, keys.size);
    if (i === 0) r.outDegInitial = keys.size;
    for (const e of succ) { const k = stateKey(e.s); if (!dist.has(k)) { dist.set(k, d + 1); q.push(e.s); } }
  }
  r.fwdReachable = dist.size; r.avgOutReach = outSum / dist.size;
  // Edge check s->t: s in preds(t); and every reachable p in preds(t) has t in succ(p).
  const byKey = new Map(q.map(s => [stateKey(s), s]));
  const predCache = new Map();
  const predKeysOf = kt => { if (!predCache.has(kt)) predCache.set(kt, new Set(B.preds(byKey.get(kt)).map(e => stateKey(e.s)))); return predCache.get(kt); };
  for (const [ks, succKeys] of succCache) for (const kt of succKeys) {
    r.reachEdgesChecked++;
    if (!predKeysOf(kt).has(ks)) r.reachPredMissing++;
  }
  for (const kt of byKey.keys()) for (const kp of predKeysOf(kt)) if (byKey.has(kp) && !succCache.get(kp).has(kt)) r.reachPredWrong++;
  // Backward (co-reachable) enumeration from the goal via preds.
  const bd = new Map([[stateKey(B.goal), 0]]), bq = [B.goal];
  let inSum = 0;
  for (let i = 0; i < bq.length; i++) {
    const ps = B.preds(bq[i]), keys = new Set();
    for (const e of ps) { const k = stateKey(e.s); keys.add(k); if (!bd.has(k)) { bd.set(k, bd.get(stateKey(bq[i])) + 1); bq.push(e.s); } }
    inSum += keys.size; r.maxIn = Math.max(r.maxIn, keys.size);
    if (i === 0) { r.inDegGoal = keys.size; r.inDegGoalGroups = new Set(ps.filter(e => e.action.type === 'escape').map(e => e.action.id)).size; }
  }
  r.bwdReachable = bd.size; r.avgInCoreach = inSum / bd.size;
  const k0 = stateKey(puzzle.initial);
  r.backwardDistInitial = bd.has(k0) ? bd.get(k0) : -1;
  // Full-universe exactness.
  if (B.universeSize <= UNIVERSE_CAP) {
    r.checked = true;
    const U = new Map();
    for (const u of B.universe()) U.set(stateKey(u), u);
    if (U.size !== B.universeSize) throw Error('universe size mismatch');
    const rev = new Map();
    for (const [ku, u] of U) {
      if (!u.live) continue;
      const succ = fwdSucc(step, A, u), sk = new Set();
      for (const e of succ) {
        const k = stateKey(e.s); sk.add(k); r.edgesChecked++;
        if (!U.has(k)) { r.nonCanonicalSuccessor++; continue; }
        if (!rev.has(k)) rev.set(k, new Set()); rev.get(k).add(ku);
      }
      const refKeys = new Set(ref.successors(toRef(u)).map(e => ref.canon(e.s)));
      const prodKeys = new Set(succ.map(e => ref.canon(toRef(e.s))));
      if (refKeys.size !== prodKeys.size || [...refKeys].some(k => !prodKeys.has(k))) r.refSuccMismatch++;
    }
    const mutants = { orientZero: backwardModel(puzzle, 'orientZero'), noClearCheck: backwardModel(puzzle, 'noClearCheck') };
    r.mutantStatesWrong = { orientZero: 0, noClearCheck: 0 };
    for (const [ku, u] of U) {
      r.statesChecked++;
      const ps = B.preds(u), pk = new Set();
      for (const e of ps) {
        const k = stateKey(e.s); pk.add(k);
        const fwd = step(e.s, e.action);
        if (!fwd || stateKey(fwd) !== ku) r.predActionWrong++;
      }
      const want = rev.get(ku) || new Set();
      for (const k of want) if (!pk.has(k)) r.predMissing++;
      for (const k of pk) if (!want.has(k)) r.predExtra++;
      for (const [name, Bm] of Object.entries(mutants)) {
        const mk = new Set(Bm.preds(u).map(e => stateKey(e.s)));
        if (mk.size !== want.size || [...mk].some(k => !want.has(k))) r.mutantStatesWrong[name]++;
      }
    }
  }
  r.avgOutReach = Number(r.avgOutReach.toFixed(3)); r.avgInCoreach = Number(r.avgInCoreach.toFixed(3));
  return r;
}

// ------------------------------------------------------------------------------------------------
// Part 2 — solvers under test (layered BFS and layered bidirectional BFS, this file).
// Escape is generated once per linked group (by its smallest id), like Mechanics.solveAStar.
// ------------------------------------------------------------------------------------------------
function expandFwd(puzzle, step, s, visit) {
  for (let id = 0; id < puzzle.count; id++) {
    if (!(s.live & (1 << id))) continue;
    const rep = Math.min(...puzzle.group[id]);
    for (const type of TYPES) {
      if (type === 'escape' && id !== rep) continue;
      const action = { type, id }, ns = step(s, action);
      if (ns && visit(ns, action)) return true;
    }
  }
  return false;
}

function replay(puzzle, actions) {
  const end = actions.reduce((s, a) => { const t = puzzle.step(s, a); if (!t) throw Error('witness step invalid'); return t; }, puzzle.initial);
  if (end.live) throw Error('witness does not clear the board');
}

function forwardBFS(puzzle, step, limit) {
  const st = { generated: 0, expansions: 0, stored: 1 };
  if (!puzzle.initial.live) return { status: 'solved', actions: [], ...st };
  const k0 = stateKey(puzzle.initial);
  const F = new Map([[k0, { parent: null, action: null }]]);
  let front = [puzzle.initial], found = null, budget = false;
  while (front.length && !found && !budget) {
    const next = [];
    for (const s of front) {
      st.expansions++;
      const ks = stateKey(s);
      if (expandFwd(puzzle, step, s, (ns, action) => {
        st.generated++;
        const k = stateKey(ns);
        if (F.has(k)) return false;
        F.set(k, { parent: ks, action });
        if (!ns.live) { found = k; return true; }
        if (F.size >= limit) { budget = true; return true; }
        next.push(ns); return false;
      })) break;
    }
    front = next;
  }
  st.stored = F.size;
  if (budget) return { status: 'budget', ...st };
  if (!found) return { status: 'deadlock', ...st };
  const actions = [];
  for (let k = found; F.get(k).parent !== null; k = F.get(k).parent) actions.push(F.get(k).action);
  actions.reverse();
  return { status: 'solved', actions, ...st };
}

function bidirectionalBFS(puzzle, B, step, limit) {
  const st = { generated: 0, expansions: 0, stored: 2, fwdExpansions: 0, bwdExpansions: 0, fwdGenerated: 0, bwdGenerated: 0, fwdLayers: 0, bwdLayers: 0, fwdStored: 1, bwdStored: 1,
    fwdByType: { escape: 0, rotate: 0, reverse: 0 }, bwdByType: { escape: 0, rotate: 0, reverse: 0 }, bwdUnescapeGroupSlots: 0 };
  if (!puzzle.initial.live) return { status: 'solved', actions: [], ...st };
  const k0 = stateKey(puzzle.initial), kg = stateKey(B.goal);
  const F = new Map([[k0, { parent: null, action: null, d: 0 }]]);
  const R = new Map([[kg, { next: null, action: null, d: 0 }]]);
  let fFront = [puzzle.initial], bFront = [B.goal], df = 0, db = 0, meet = null, budget = false;
  while (fFront.length && bFront.length && !meet && !budget) {
    if (fFront.length <= bFront.length) {
      const next = [];
      for (const s of fFront) {
        st.fwdExpansions++;
        const ks = stateKey(s);
        if (expandFwd(puzzle, step, s, (ns, action) => {
          st.fwdGenerated++; st.fwdByType[action.type]++;
          const k = stateKey(ns);
          if (F.has(k)) return false;
          F.set(k, { parent: ks, action, d: df + 1 });
          if (R.has(k)) { meet = k; return true; }
          if (F.size + R.size >= limit) { budget = true; return true; }
          next.push(ns); return false;
        })) break;
      }
      fFront = next; df++; st.fwdLayers++;
    } else {
      const next = [];
      outer: for (const t of bFront) {
        st.bwdExpansions++;
        const kt = stateKey(t), ps = B.preds(t), slots = new Set();
        for (const e of ps) if (e.action.type === 'escape') slots.add(e.action.id);
        st.bwdUnescapeGroupSlots += slots.size;
        for (const e of ps) {
          st.bwdGenerated++; st.bwdByType[e.action.type]++;
          const k = stateKey(e.s);
          if (R.has(k)) continue;
          R.set(k, { next: kt, action: e.action, d: db + 1 });
          if (F.has(k)) { meet = k; break outer; }
          if (F.size + R.size >= limit) { budget = true; break outer; }
          next.push(e.s);
        }
      }
      bFront = next; db++; st.bwdLayers++;
    }
  }
  st.fwdStored = F.size; st.bwdStored = R.size; st.stored = F.size + R.size;
  st.generated = st.fwdGenerated + st.bwdGenerated; st.expansions = st.fwdExpansions + st.bwdExpansions;
  if (budget) return { status: 'budget', ...st };
  if (!meet) return { status: 'deadlock', ...st, exhaustedSide: fFront.length ? 'backward' : 'forward' };
  const head = [];
  for (let k = meet; F.get(k).parent !== null; k = F.get(k).parent) head.push(F.get(k).action);
  head.reverse();
  const tail = [];
  for (let k = meet; R.get(k).next !== null; k = R.get(k).next) tail.push(R.get(k).action);
  const actions = head.concat(tail);
  if (actions.length !== F.get(meet).d + R.get(meet).d) throw Error('bidirectional length bookkeeping');
  return { status: 'solved', actions, ...st };
}

// ------------------------------------------------------------------------------------------------
// Runner
// ------------------------------------------------------------------------------------------------
const sampledStep = puzzle => (s, a) => { heapSample(false); return puzzle.step(s, a); };
// Each runner takes (puzzle, B, instrumented) and returns { res, counts }.
const RUNNERS = {
  aStar: (puzzle, B, inst) => {
    if (!inst) return { res: M.solveAStar(puzzle, LIMIT) };
    const { w, finish } = instrument(puzzle); const res = M.solveAStar(w, LIMIT);
    return { res, counts: { ...finish(res.status === 'solved' ? res.actions.length : 0), stored: res.visited } };
  },
  prodBFS: (puzzle, B, inst) => {
    if (!inst) return { res: M.solve(puzzle, LIMIT) };
    const { w, finish } = instrument(puzzle); const res = M.solve(w, LIMIT);
    return { res, counts: { ...finish(res.status === 'solved' ? res.actions.length : 0), stored: res.visited } };
  },
  fwdBFS: (puzzle, B, inst) => {
    const res = forwardBFS(puzzle, inst ? sampledStep(puzzle) : puzzle.step, LIMIT);
    return { res, counts: { generated: res.generated, expansions: res.expansions, stored: res.stored } };
  },
  biBFS: (puzzle, B, inst) => {
    const res = bidirectionalBFS(puzzle, B, inst ? sampledStep(puzzle) : puzzle.step, LIMIT);
    return { res, counts: { generated: res.generated, expansions: res.expansions, stored: res.stored } };
  }
};
const ALGS = Object.keys(RUNNERS);

function runSolvers(puzzle, B) {
  const out = {};
  // Counting pass (instrumented) + witness replay through production step.
  for (const k of ALGS) {
    const { res, counts } = RUNNERS[k](puzzle, B, true);
    if (res.status === 'solved') replay(puzzle, res.actions);
    const { actions, ...rest } = res;
    out[k] = { ...rest, ...counts, status: res.status, length: actions ? actions.length : -1 };
  }
  // Timing pass: un-instrumented, algorithms interleaved, min over repetitions (robust to load spikes).
  const times = Object.fromEntries(ALGS.map(k => [k, []]));
  const tStart = performance.now();
  for (let rep = 0; rep < 15 && (rep < 3 || performance.now() - tStart < 40); rep++) {
    for (const k of ALGS) { const t = performance.now(); RUNNERS[k](puzzle, B, false); times[k].push(performance.now() - t); }
  }
  for (const k of ALGS) {
    const v = times[k].slice().sort((a, b) => a - b);
    out[k].ms = v[0]; out[k].msMedian = v[v.length >> 1]; out[k].reps = v.length;
  }
  return out;
}

// Memory pass: forced GC before each solver, heapUsed sampled every 256 step/preds calls.
function memoryPass(spec) {
  const puzzle = M.compile(spec), B = backwardModel(puzzle), out = {};
  for (const k of ALGS) { heapStart(); RUNNERS[k](puzzle, B, true); out[k] = heapPeakKB(); }
  return out;
}

function newAgg() {
  const a = { instances: 0, solvable: 0, unsolvable: 0, budget: 0, maxArrows: 0, statusMismatch: 0, lengthMismatch: 0, hStarMismatch: 0,
    proof: { universeChecked: 0, universeSkipped: 0, statesChecked: 0, edgesChecked: 0, predMissing: 0, predExtra: 0, predActionWrong: 0,
      nonCanonicalSuccessor: 0, refSuccMismatch: 0, reachEdgesChecked: 0, reachPredMissing: 0, reachPredWrong: 0, maxUniverse: 0,
      instancesWithOrientation: 0, mutantStatesWrong: { orientZero: 0, noClearCheck: 0 }, mutantInstancesCaught: { orientZero: 0, noClearCheck: 0 } },
    space: { fwdReachableSum: 0, bwdReachableSum: 0, fwdReachableMax: 0, bwdReachableMax: 0, bwdOverFwdGeoMeanLog: 0,
      outDegInitialSum: 0, inDegGoalSum: 0, inDegGoalGroupsSum: 0, avgOutReachSum: 0, avgInCoreachSum: 0, maxIn: 0, maxOut: 0 },
    bi: { fwdGenerated: 0, bwdGenerated: 0, fwdExpansions: 0, bwdExpansions: 0, fwdStored: 0, bwdStored: 0, exhaustedForward: 0, exhaustedBackward: 0,
      fwdByType: { escape: 0, rotate: 0, reverse: 0 }, bwdByType: { escape: 0, rotate: 0, reverse: 0 }, bwdUnescapeGroupSlots: 0 },
    wins: { biFewerExpansionsThanAStar: 0, biFewerGeneratedThanAStar: 0, biFasterThanAStar: 0, biFewerExpansionsThanFwdBFS: 0, biFewerGeneratedThanFwdBFS: 0, biFewerStoredThanFwdBFS: 0, biFasterThanFwdBFS: 0 },
    algs: Object.fromEntries(ALGS.map(k => [k, { generated: 0, expansions: 0, stored: 0, ms: 0, storedMax: 0, msMax: 0, solvedOnly: { generated: 0, expansions: 0, stored: 0, ms: 0 } }])),
    perInstance: {}
  };
  return a;
}

function evaluate(spec, label, agg, keep) {
  let puzzle; try { puzzle = M.compile(spec); } catch (e) { return null; }
  const B = backwardModel(puzzle);
  const proof = proveInverse(spec, puzzle, B);
  const sol = runSolvers(puzzle, B);
  agg.instances++; agg.maxArrows = Math.max(agg.maxArrows, puzzle.count);
  const solvable = proof.hStar >= 0;
  solvable ? agg.solvable++ : agg.unsolvable++;
  for (const k of ALGS) {
    if (sol[k].status === 'budget') agg.budget++;
    if ((sol[k].status === 'solved') !== solvable) agg.statusMismatch++;
    if (sol[k].status === 'solved' && sol[k].length !== proof.hStar) agg.hStarMismatch++;
    const A = agg.algs[k];
    A.generated += sol[k].generated; A.expansions += sol[k].expansions; A.stored += sol[k].stored; A.ms += sol[k].ms;
    A.storedMax = Math.max(A.storedMax, sol[k].stored); A.msMax = Math.max(A.msMax, sol[k].ms);
    if (solvable) { A.solvedOnly.generated += sol[k].generated; A.solvedOnly.expansions += sol[k].expansions; A.solvedOnly.stored += sol[k].stored; A.solvedOnly.ms += sol[k].ms; }
  }
  for (const [name, x, y] of [['expansions_biOverAStar', sol.biBFS.expansions, sol.aStar.expansions], ['generated_biOverAStar', sol.biBFS.generated, sol.aStar.generated],
    ['ms_biOverAStar', sol.biBFS.ms, sol.aStar.ms], ['expansions_biOverFwdBFS', sol.biBFS.expansions, sol.fwdBFS.expansions],
    ['generated_biOverFwdBFS', sol.biBFS.generated, sol.fwdBFS.generated], ['stored_biOverFwdBFS', sol.biBFS.stored, sol.fwdBFS.stored], ['ms_biOverFwdBFS', sol.biBFS.ms, sol.fwdBFS.ms]]) {
    if (y > 0) (agg.perInstance[name] = agg.perInstance[name] || []).push(x / y);
  }
  const lens = new Set(ALGS.map(k => sol[k].length));
  if (lens.size !== 1) agg.lengthMismatch++;
  const p = agg.proof;
  if (proof.checked) p.universeChecked++; else p.universeSkipped++;
  p.maxUniverse = Math.max(p.maxUniverse, proof.universe);
  for (const k of ['statesChecked', 'edgesChecked', 'predMissing', 'predExtra', 'predActionWrong', 'nonCanonicalSuccessor', 'refSuccMismatch', 'reachEdgesChecked', 'reachPredMissing', 'reachPredWrong']) p[k] += proof[k];
  if (proof.mutantStatesWrong) for (const [k, v] of Object.entries(proof.mutantStatesWrong)) { p.mutantStatesWrong[k] += v; if (v) p.mutantInstancesCaught[k]++; }
  if ((spec.rotating || []).length || (spec.reversible || []).length) p.instancesWithOrientation++;
  const sp = agg.space;
  sp.fwdReachableSum += proof.fwdReachable; sp.bwdReachableSum += proof.bwdReachable;
  sp.fwdReachableMax = Math.max(sp.fwdReachableMax, proof.fwdReachable); sp.bwdReachableMax = Math.max(sp.bwdReachableMax, proof.bwdReachable);
  sp.bwdOverFwdGeoMeanLog += Math.log(proof.bwdReachable / proof.fwdReachable);
  sp.outDegInitialSum += proof.outDegInitial; sp.inDegGoalSum += proof.inDegGoal; sp.avgOutReachSum += proof.avgOutReach; sp.avgInCoreachSum += proof.avgInCoreach;
  sp.maxIn = Math.max(sp.maxIn, proof.maxIn); sp.maxOut = Math.max(sp.maxOut, proof.maxOut);
  const bi = sol.biBFS, bs = agg.bi;
  for (const k of ['fwdGenerated', 'bwdGenerated', 'fwdExpansions', 'bwdExpansions', 'fwdStored', 'bwdStored', 'bwdUnescapeGroupSlots']) bs[k] += bi[k];
  for (const t of TYPES) { bs.fwdByType[t] += bi.fwdByType[t]; bs.bwdByType[t] += bi.bwdByType[t]; }
  sp.inDegGoalGroupsSum += proof.inDegGoalGroups;
  if (bi.exhaustedSide === 'forward') bs.exhaustedForward++; if (bi.exhaustedSide === 'backward') bs.exhaustedBackward++;
  const w = agg.wins, a = sol.aStar, f = sol.fwdBFS;
  if (bi.expansions < a.expansions) w.biFewerExpansionsThanAStar++;
  if (bi.generated < a.generated) w.biFewerGeneratedThanAStar++;
  if (bi.ms < a.ms) w.biFasterThanAStar++;
  if (bi.expansions < f.expansions) w.biFewerExpansionsThanFwdBFS++;
  if (bi.generated < f.generated) w.biFewerGeneratedThanFwdBFS++;
  if (bi.stored < f.stored) w.biFewerStoredThanFwdBFS++;
  if (bi.ms < f.ms) w.biFasterThanFwdBFS++;
  const rec = { label, spec, arrows: puzzle.count, n: spec.n, groups: B.reps.length,
    mechanics: ['locks', 'links', 'rotating', 'reversible', 'portals', 'gates'].filter(k => spec[k] && spec[k].length),
    hStar: proof.hStar, proof, solvers: Object.fromEntries(ALGS.map(k => [k, sol[k]])) };
  if (keep) keep.push(rec);
  return rec;
}

function finalize(agg) {
  const n = agg.instances || 1;
  const sp = agg.space;
  sp.bwdOverFwdGeoMean = Number(Math.exp(sp.bwdOverFwdGeoMeanLog / n).toFixed(3)); delete sp.bwdOverFwdGeoMeanLog;
  sp.meanOutDegInitial = Number((sp.outDegInitialSum / n).toFixed(3)); sp.meanInDegGoal = Number((sp.inDegGoalSum / n).toFixed(3));
  sp.meanInDegGoalDistinctGroups = Number((sp.inDegGoalGroupsSum / n).toFixed(3));
  sp.meanAvgOutDegreeOverReachable = Number((sp.avgOutReachSum / n).toFixed(3)); sp.meanAvgInDegreeOverCoreachable = Number((sp.avgInCoreachSum / n).toFixed(3));
  for (const k of ['outDegInitialSum', 'inDegGoalSum', 'inDegGoalGroupsSum', 'avgOutReachSum', 'avgInCoreachSum']) delete sp[k];
  const bs = agg.bi;
  bs.fwdBranching = Number((bs.fwdGenerated / Math.max(1, bs.fwdExpansions)).toFixed(3));
  bs.bwdBranching = Number((bs.bwdGenerated / Math.max(1, bs.bwdExpansions)).toFixed(3));
  bs.bwdUnescapePerExpansion = Number((bs.bwdByType.escape / Math.max(1, bs.bwdExpansions)).toFixed(3));
  bs.bwdUnescapeGroupsPerExpansion = Number((bs.bwdUnescapeGroupSlots / Math.max(1, bs.bwdExpansions)).toFixed(3));
  bs.bwdOrientationMultiplicity = Number((bs.bwdByType.escape / Math.max(1, bs.bwdUnescapeGroupSlots)).toFixed(3));
  bs.fwdEscapePerExpansion = Number((bs.fwdByType.escape / Math.max(1, bs.fwdExpansions)).toFixed(3));
  for (const k of ALGS) { const A = agg.algs[k]; A.ms = Number(A.ms.toFixed(2)); A.msMax = Number(A.msMax.toFixed(2)); A.solvedOnly.ms = Number(A.solvedOnly.ms.toFixed(2)); }
  const q = (v, p) => Number(v[Math.min(v.length - 1, Math.floor(p * v.length))].toFixed(3));
  agg.perInstanceRatioQuantiles = Object.fromEntries(Object.entries(agg.perInstance).map(([k, v]) => {
    v.sort((a, b) => a - b);
    return [k, { n: v.length, min: q(v, 0), p10: q(v, 0.1), median: q(v, 0.5), p90: q(v, 0.9), max: q(v, 1), countBelow1: v.filter(x => x < 1).length }];
  }));
  delete agg.perInstance;
  const r = (x, y) => (y > 0 ? Number((x / y).toFixed(3)) : null);
  const al = agg.algs;
  agg.ratios = {
    biOverAStar: { generated: r(al.biBFS.generated, al.aStar.generated), expansions: r(al.biBFS.expansions, al.aStar.expansions), stored: r(al.biBFS.stored, al.aStar.stored), ms: r(al.biBFS.ms, al.aStar.ms) },
    biOverFwdBFS: { generated: r(al.biBFS.generated, al.fwdBFS.generated), expansions: r(al.biBFS.expansions, al.fwdBFS.expansions), stored: r(al.biBFS.stored, al.fwdBFS.stored), ms: r(al.biBFS.ms, al.fwdBFS.ms) },
    biOverProdBFS: { generated: r(al.biBFS.generated, al.prodBFS.generated), expansions: r(al.biBFS.expansions, al.prodBFS.expansions), stored: r(al.biBFS.stored, al.prodBFS.stored), ms: r(al.biBFS.ms, al.prodBFS.ms) },
    solvedOnly_biOverAStar: { generated: r(al.biBFS.solvedOnly.generated, al.aStar.solvedOnly.generated), expansions: r(al.biBFS.solvedOnly.expansions, al.aStar.solvedOnly.expansions), ms: r(al.biBFS.solvedOnly.ms, al.aStar.solvedOnly.ms) },
    solvedOnly_biOverFwdBFS: { generated: r(al.biBFS.solvedOnly.generated, al.fwdBFS.solvedOnly.generated), expansions: r(al.biBFS.solvedOnly.expansions, al.fwdBFS.solvedOnly.expansions), ms: r(al.biBFS.solvedOnly.ms, al.fwdBFS.solvedOnly.ms) }
  };
  return agg;
}

if (require.main === module) {
  const t0 = performance.now();
  const result = { generatedAt: new Date().toISOString(), node: process.version, seeds: SEEDS.map(s => '0x' + s.toString(16)), trialsPerSeed: TRIALS, limit: LIMIT, universeCap: UNIVERSE_CAP, tiers: TIERS };
  // Rules 1: Engine.solve is Kahn's topological sort (engine.js:38-47); every move removes exactly one arrow,
  // so every solution has exactly A moves and no search is needed. Checked on the 1,000 shipped levels.
  { const t1 = performance.now(), r1 = { levels: 0, solved: 0, orderIsPermutation: 0, orderReplays: 0 };
    for (const L of LEVELS) {
      if (L.rules !== 1) continue;
      r1.levels++;
      const board = E.compile(L.n, L.paths), sol = E.solve(board), A = board.arrows.length;
      if (sol.solved) r1.solved++;
      if (sol.order.length === A && new Set(sol.order).size === A) r1.orderIsPermutation++;
      const live = new Array(A).fill(true);
      if (sol.order.every(id => { const ok = board.blockers[id].every(b => !live[b]); live[id] = false; return ok; })) r1.orderReplays++;
    }
    r1.ms = Number((performance.now() - t1).toFixed(1));
    result.rules1 = r1; }
  // Warm-up (JIT) on a few random specs; results discarded.
  { const rnd = splitmix32(1); const scratch = newAgg(); for (let i = 0; i < 20; i++) { const s = randomSpec(rnd, 2, 6, [4, 5]); if (s) evaluate(s, 'warm', scratch, null); } }
  // Studio rules-2 levels
  const studioAgg = newAgg(), studioRecs = [];
  for (const ch of Studio.ADVENTURE_CHAPTERS) for (const lv of ch.levels) if (lv.rules === 2) evaluate(lv, lv.name, studioAgg, studioRecs);
  result.studio = { summary: finalize(studioAgg), levels: studioRecs };
  // Random tiers
  result.random = {};
  for (const [tier, cfg] of Object.entries(TIERS)) {
    const agg = newAgg(), recs = [];
    const tt = performance.now();
    for (const seed of SEEDS) {
      const rnd = splitmix32(seed);
      for (let t = 0; t < TRIALS[tier]; t++) {
        const spec = randomSpec(rnd, cfg.minArrows, cfg.spread, cfg.sizes);
        if (!spec) continue;
        evaluate(spec, tier + ':' + '0x' + seed.toString(16) + ':' + t, agg, recs);
      }
    }
    finalize(agg);
    agg.wallMs = Number((performance.now() - tt).toFixed(1));
    // Exemplars: the 8 instances with the largest forward reachable set, plus a memory pass on each.
    const exemplar = rec => ({
      label: rec.label, spec: rec.spec, arrows: rec.arrows, n: rec.n, groups: rec.groups, mechanics: rec.mechanics, hStar: rec.hStar,
      fwdReachable: rec.proof.fwdReachable, bwdReachable: rec.proof.bwdReachable, universe: rec.proof.universe, outDegInitial: rec.proof.outDegInitial, inDegGoal: rec.proof.inDegGoal,
      solvers: Object.fromEntries(ALGS.map(k => [k, { status: rec.solvers[k].status, length: rec.solvers[k].length, generated: rec.solvers[k].generated, expansions: rec.solvers[k].expansions, stored: rec.solvers[k].stored, ms: Number(rec.solvers[k].ms.toFixed(3)), msMedian: Number(rec.solvers[k].msMedian.toFixed(3)), reps: rec.solvers[k].reps }])),
      biSplit: { fwdExpansions: rec.solvers.biBFS.fwdExpansions, bwdExpansions: rec.solvers.biBFS.bwdExpansions, fwdGenerated: rec.solvers.biBFS.fwdGenerated, bwdGenerated: rec.solvers.biBFS.bwdGenerated, fwdStored: rec.solvers.biBFS.fwdStored, bwdStored: rec.solvers.biBFS.bwdStored, fwdLayers: rec.solvers.biBFS.fwdLayers, bwdLayers: rec.solvers.biBFS.bwdLayers, exhaustedSide: rec.solvers.biBFS.exhaustedSide || null },
      heapPeakKB_approx: memoryPass(rec.spec)
    });
    const top = recs.sort((a, b) => b.proof.fwdReachable - a.proof.fwdReachable).slice(0, 8).map(exemplar);
    // Also the instance where bidirectional did worst and best against A* (by expansions).
    const byRatio = recs.filter(r => r.solvers.aStar.expansions > 0).sort((a, b) => b.solvers.biBFS.expansions / b.solvers.aStar.expansions - a.solvers.biBFS.expansions / a.solvers.aStar.expansions);
    const extremes = byRatio.length ? { worstForBiVsAStar: exemplar(byRatio[0]), bestForBiVsAStar: exemplar(byRatio[byRatio.length - 1]) } : {};
    result.random[tier] = { summary: agg, largestInstances: top, ...extremes };
  }
  // Trim studio level records to the essentials.
  result.studio.levels = result.studio.levels.map(rec => ({ label: rec.label, arrows: rec.arrows, n: rec.n, mechanics: rec.mechanics, hStar: rec.hStar,
    proof: { universe: rec.proof.universe, checked: rec.proof.checked, predMissing: rec.proof.predMissing, predExtra: rec.proof.predExtra, refSuccMismatch: rec.proof.refSuccMismatch,
      fwdReachable: rec.proof.fwdReachable, bwdReachable: rec.proof.bwdReachable, outDegInitial: rec.proof.outDegInitial, inDegGoal: rec.proof.inDegGoal },
    solvers: Object.fromEntries(ALGS.map(k => [k, { status: rec.solvers[k].status, length: rec.solvers[k].length, generated: rec.solvers[k].generated, expansions: rec.solvers[k].expansions, stored: rec.solvers[k].stored, ms: Number(rec.solvers[k].ms.toFixed(4)) }])) }));
  result.totalMs = Number((performance.now() - t0).toFixed(1));
  const outFile = path.join(__dirname, 'results_r002_04c_bidirectional.json');
  if (!process.env.A04C_NO_WRITE) fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');
  const line = (name, s) => {
    console.log(`[${name}] instances=${s.instances} solvable=${s.solvable} unsolvable=${s.unsolvable} maxArrows=${s.maxArrows} budget=${s.budget} statusMismatch=${s.statusMismatch} lengthMismatch=${s.lengthMismatch} hStarMismatch=${s.hStarMismatch}` + (s.wallMs ? ` wallMs=${s.wallMs}` : ''));
    console.log(`[${name}] proof ` + JSON.stringify(s.proof));
    console.log(`[${name}] space ` + JSON.stringify(s.space));
    console.log(`[${name}] bi ` + JSON.stringify(s.bi));
    for (const k of ALGS) console.log(`[${name}] ${k} ` + JSON.stringify({ generated: s.algs[k].generated, expansions: s.algs[k].expansions, stored: s.algs[k].stored, storedMax: s.algs[k].storedMax, ms: s.algs[k].ms, msMax: s.algs[k].msMax }));
    console.log(`[${name}] ratios ` + JSON.stringify(s.ratios));
    console.log(`[${name}] perInstance ` + JSON.stringify(s.perInstanceRatioQuantiles));
  };
  console.log(`totalMs=${result.totalMs}`);
  console.log('[rules1] ' + JSON.stringify(result.rules1));
  line('studio', result.studio.summary);
  for (const [k, v] of Object.entries(result.random)) line(k, v.summary);
  console.log(process.env.A04C_NO_WRITE ? 'not written (A04C_NO_WRITE)' : 'wrote ' + path.relative(process.cwd(), outFile));
}

module.exports = { backwardModel, bidirectionalBFS, forwardBFS, stateKey };
