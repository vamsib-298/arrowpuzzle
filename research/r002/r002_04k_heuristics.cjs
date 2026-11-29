'use strict';
/**
 * R002-04K — stronger admissible + consistent heuristics for rules-2 A* (research only).
 *
 * Heuristics under test (implemented in research/r002/alt/mechanics_h2.js, a modified copy of mechanics.js):
 *   prod        production h = live linked groups + (no enabled escape ? 1 : 0)
 *   relaxed     h2 = sum over live groups G of (1 + sum_{m in G} d_m), d_m = fewest rotate/reverse moves on m
 *               until m's ray is clear on the relaxed board where only G is live (table lookup, 8 orientations).
 *   relaxedMax  max(h2, prod) = h2 + [h2 == live groups and no enabled escape]
 *   pdb         additive pair pattern database (disjoint pairs of groups, exact relaxed distance) + h2 singles
 *   pdbMax      max(pdb, prod)
 * Part 1: exhaustive admissibility + consistency against exact h* of the independent reference model
 *         (research/r002/r002_02_proof_audit.cjs referenceModel) on random small specs, dense-mechanic specs
 *         and the 9 Studio rules-2 levels; plus A* optimality from sampled states.
 * Part 2: A* benchmark (expansions, visited, time, plan length) on Studio, medium and stress specs at budgets
 *         20,000 and 50,000. Part 3: precompute + per-state evaluation cost.
 * Reproduce: node .work\swarm\slot.cjs cpu --tag A04K --timeout 40 -- node research\r002\r002_04k_heuristics.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { referenceModel, randomSpec, splitmix32, productionHeuristic } = require('./r002_02_proof_audit.cjs');
const M = require('../../app/src/main/assets/mechanics.js');
const MH = require('./alt/mechanics_h2.js');
const STUDIO = require('../../app/src/main/assets/studio.js');

const KINDS = ['prod', 'relaxed', 'relaxedMax', 'pdb', 'pdbMax'];
const pick = (rnd, k) => Math.floor(rnd() * k);
const studioLevels = () => {
  const out = [];
  for (const ch of STUDIO.ADVENTURE_CHAPTERS) for (const l of ch.levels || []) if (l.rules === 2) out.push(l);
  return out;
};
const specOf = l => {
  const s = { rules: 2, n: l.n, paths: l.paths };
  for (const k of ['locks', 'links', 'rotating', 'reversible', 'portals', 'gates']) if (l[k]) s[k] = l[k];
  return s;
};

// Denser mechanics on top of randomSpec: many rotating/reversible arrows, links of 2-3 arrows, 0-3 locks
// (keys inside the same linked group and rare self-locks allowed), 0-2 gates (often keyed by a group member).
function denseSpec(rnd) {
  const base = randomSpec(rnd, 2, 4, [4, 5]);
  if (!base) return null;
  const A = base.paths.length;
  const spec = { rules: 2, n: base.n, paths: base.paths };
  const used = new Set(base.paths.flat());
  const empties = []; for (let c = 0; c < base.n * base.n; c++) if (!used.has(c)) empties.push(c);
  const take = () => empties.splice(pick(rnd, empties.length), 1)[0];
  const ids = [...Array(A).keys()];
  for (let i = ids.length - 1; i > 0; i--) { const j = pick(rnd, i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const rot = ids.filter(() => rnd() < 0.55), rev = ids.filter(() => rnd() < 0.45);
  if (rot.length) spec.rotating = rot;
  if (rev.length) spec.reversible = rev;
  let link = null;
  if (A >= 2 && rnd() < 0.55) { link = ids.slice(0, A >= 3 && rnd() < 0.4 ? 3 : 2); spec.links = [link]; }
  const locks = [];
  for (let k = pick(rnd, 4); k > 0; k--) {
    let a = pick(rnd, A), key = pick(rnd, A);
    if (link && rnd() < 0.3) { a = link[0]; key = link[1]; }
    if (key === a && rnd() > 0.1) continue;
    locks.push([a, key]);
  }
  if (locks.length) spec.locks = locks;
  if (rnd() < 0.35 && empties.length >= 2) spec.portals = [[take(), take()]];
  const gates = [];
  for (let k = pick(rnd, 3); k > 0 && empties.length; k--) gates.push([take(), link && rnd() < 0.4 ? link[pick(rnd, link.length)] : pick(rnd, A)]);
  if (gates.length) spec.gates = gates;
  return spec;
}

// ---------------------------------------------------------------------------------------------
// Part 1 — exhaustive admissibility / consistency against exact h*
// ---------------------------------------------------------------------------------------------
function newVerify(label) {
  const per = {};
  for (const k of KINDS) per[k] = { admissibilityViolations: 0, consistencyViolations: 0, infiniteButSolvable: 0, infiniteStates: 0,
    exactStates: 0, gapSum: 0, gapCount: 0, maxGap: 0, aStarRuns: 0, aStarNonOptimal: 0, aStarStatusMismatch: 0 };
  return { label, specs: 0, compileRejected: 0, skippedTooLarge: 0, solvableInitial: 0, unsolvableInitial: 0, states: 0, edges: 0,
    deadStates: 0, largestStateSpace: 0, prodCopyMismatch: 0, relaxedStrictlyAboveProd: 0, relaxedBelowProd: 0, relaxedMaxStrictlyAboveProd: 0,
    pdbMaxStrictlyAboveRelaxedMax: 0, pdbMaxBelowRelaxedMax: 0, relaxedMaxBelowProd: 0, pdbBelowSinglesInTables: 0, pdbPartsUsed: 0,
    withMechanic: { rotating: 0, reversible: 0, locks: 0, links: 0, portals: 0, gates: 0, sameGroupKey: 0, selfLock: 0 },
    per, examples: {} };
}

function verifySpec(r, spec, opts = {}) {
  let puzzle, prodPuzzle;
  try { puzzle = MH.compile(spec); prodPuzzle = M.compile(spec); } catch { r.compileRejected++; return; }
  const ref = referenceModel(spec);
  const states = new Map(), edges = new Map(), order = [];
  const k0 = ref.canon(ref.initial); states.set(k0, ref.initial); order.push(k0);
  for (let i = 0; i < order.length; i++) {
    if (order.length > (opts.maxStates || 60000)) { r.skippedTooLarge++; return; }
    const s = states.get(order[i]), outs = [];
    for (const e of ref.successors(s)) {
      const k = ref.canon(e.s); outs.push(k);
      if (!states.has(k)) { states.set(k, e.s); order.push(k); }
    }
    edges.set(order[i], outs);
  }
  r.specs++;
  for (const k of ['rotating', 'reversible', 'locks', 'links', 'portals', 'gates']) if (spec[k] && spec[k].length) r.withMechanic[k]++;
  if ((spec.locks || []).some(([a, key]) => a !== key && puzzle.group[a].includes(key))) r.withMechanic.sameGroupKey++;
  if ((spec.locks || []).some(([a, key]) => a === key)) r.withMechanic.selfLock++;
  r.largestStateSpace = Math.max(r.largestStateSpace, states.size);
  const preds = new Map(); for (const k of order) preds.set(k, []);
  for (const [k, outs] of edges) for (const t of outs) preds.get(t).push(k);
  const hstar = new Map(), q = [];
  for (const [k, s] of states) if (!s.live.includes(true)) { hstar.set(k, 0); q.push(k); }
  for (let i = 0; i < q.length; i++) for (const p of preds.get(q[i])) if (!hstar.has(p)) { hstar.set(p, hstar.get(q[i]) + 1); q.push(p); }
  const H = k => hstar.has(k) ? hstar.get(k) : Infinity;
  H(k0) < Infinity ? r.solvableInitial++ : r.unsolvableInitial++;
  const toRaw = s => {
    let live = 0; s.live.forEach((l, i) => { if (l) live |= 1 << i; });
    return { live, turns: s.turns.map((v, i) => s.live[i] ? v : 0), reversed: s.rev.map((v, i) => s.live[i] ? v : false) };
  };
  const fns = {};
  for (const kind of KINDS) {
    const info = {};
    fns[kind] = MH.makeHeuristic(puzzle, kind, info);
    if (kind === 'pdb') { r.pdbBelowSinglesInTables += info.pdbBelowSingles; r.pdbPartsUsed += info.pdbParts; }
  }
  const hv = {}; for (const kind of KINDS) hv[kind] = new Map();
  for (const [k, s] of states) {
    const raw = toRaw(s);
    for (const kind of KINDS) hv[kind].set(k, fns[kind](raw));
    if (hv.prod.get(k) !== productionHeuristic(prodPuzzle, raw)) r.prodCopyMismatch++;
  }
  for (const [k] of states) {
    r.states++;
    const hs = H(k);
    if (hs === Infinity) r.deadStates++;
    r.edges += edges.get(k).length;
    const hp = hv.prod.get(k), hr = hv.relaxed.get(k), hrm = hv.relaxedMax.get(k), hpm = hv.pdbMax.get(k);
    if (hr > hp) r.relaxedStrictlyAboveProd++;
    if (hr < hp) r.relaxedBelowProd++;
    if (hrm > hp) r.relaxedMaxStrictlyAboveProd++;
    if (hrm < hp) r.relaxedMaxBelowProd++;
    if (hpm > hrm) r.pdbMaxStrictlyAboveRelaxedMax++;
    if (hpm < hrm) r.pdbMaxBelowRelaxedMax++;
    for (const kind of KINDS) {
      const c = r.per[kind], h = hv[kind].get(k);
      if (h === Infinity) { c.infiniteStates++; if (hs < Infinity) c.infiniteButSolvable++; }
      if (h > hs) { c.admissibilityViolations++; if (!r.examples[kind + 'Adm']) r.examples[kind + 'Adm'] = { spec, state: k, h, hs }; }
      if (hs < Infinity) {
        const gap = hs - h;
        c.gapSum += gap; c.gapCount++; c.maxGap = Math.max(c.maxGap, gap);
        if (gap === 0) c.exactStates++;
      }
      for (const t of edges.get(k)) {
        const h2 = hv[kind].get(t);
        if (h > 1 + h2) { c.consistencyViolations++; if (!r.examples[kind + 'Con']) r.examples[kind + 'Con'] = { spec, from: k, to: t, h, h2 }; }
      }
    }
  }
  // A* optimality and status from the initial state plus a deterministic sample of other states.
  const sample = order.filter((_, i) => i === 0 || i % Math.max(1, Math.floor(order.length / (opts.aStarSamples || 6))) === 0);
  for (const k of sample) {
    const raw = toRaw(states.get(k)), hs = H(k);
    const from = Object.assign(Object.create(Object.getPrototypeOf(puzzle)), puzzle, { initial: raw });
    for (const kind of ['prod', 'relaxed', 'relaxedMax', 'pdbMax']) {
      const c = r.per[kind];
      const a = MH.solveAStar(from, 200000, { heuristic: kind }); c.aStarRuns++;
      if ((a.status === 'solved') !== (hs < Infinity) || a.status === 'budget') c.aStarStatusMismatch++;
      else if (a.status === 'solved' && a.actions.length !== hs) { c.aStarNonOptimal++; if (!r.examples[kind + 'AStar']) r.examples[kind + 'AStar'] = { spec, state: k, got: a.actions.length, hs }; }
    }
  }
}

function finishVerify(r) {
  for (const k of KINDS) {
    const c = r.per[k];
    c.meanGap = c.gapCount ? Number((c.gapSum / c.gapCount).toFixed(4)) : 0;
    c.exactFraction = c.gapCount ? Number((c.exactStates / c.gapCount).toFixed(4)) : 0;
  }
  return r;
}

function part1() {
  const out = {};
  let t0 = performance.now();
  const rv = newVerify('randomSpec default (2..7 arrows, n 4-5), seed 0x04C1');
  const rnd = splitmix32(0x04C1);
  const randomTrials = Number(process.env.K_RANDOM || 3000);
  for (let t = 0; t < randomTrials; t++) { const spec = randomSpec(rnd); if (spec) verifySpec(rv, spec); else rv.compileRejected++; }
  rv.trials = randomTrials; rv.ms = Math.round(performance.now() - t0);
  out.random = finishVerify(rv);
  t0 = performance.now();
  const dv = newVerify('denseSpec (2..5 arrows, n 4-5, dense rotate/reverse/links/locks/gates), seed 0x04C2');
  const rnd2 = splitmix32(0x04C2);
  const denseTrials = Number(process.env.K_DENSE || 1500);
  for (let t = 0; t < denseTrials; t++) { const spec = denseSpec(rnd2); if (spec) verifySpec(dv, spec); else dv.compileRejected++; }
  dv.trials = denseTrials; dv.ms = Math.round(performance.now() - t0);
  out.dense = finishVerify(dv);
  t0 = performance.now();
  const sv = newVerify('Studio ADVENTURE_CHAPTERS rules-2 levels');
  const levels = studioLevels();
  for (const l of levels) verifySpec(sv, specOf(l), { aStarSamples: 1000 });
  sv.trials = levels.length; sv.ms = Math.round(performance.now() - t0);
  out.studio = finishVerify(sv);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Part 2 — A* benchmark
// ---------------------------------------------------------------------------------------------
const BENCH = [
  { kind: 'prod' }, { kind: 'relaxed' }, { kind: 'relaxedMax' }, { kind: 'pdbMax' },
  { kind: 'relaxedMax', tieBreak: 'highG', label: 'relaxedMax+highG' }
];
// Supplementary hard set (K_ONLY=hard): separates the tie-break effect from the heuristic effect.
const BENCH_HARD = [
  { kind: 'prod' }, { kind: 'relaxed' }, { kind: 'relaxedMax' }, { kind: 'pdbMax' },
  { kind: 'prod', tieBreak: 'highG', label: 'prod+highG' },
  { kind: 'relaxedMax', tieBreak: 'highG', label: 'relaxedMax+highG' },
  { kind: 'pdbMax', tieBreak: 'highG', label: 'pdbMax+highG' }
];
const labelOf = b => b.label || b.kind;
const TIMING_REPS = Number(process.env.K_REPS || 2);

// Stress spec with many more rotating/reversible arrows so the 20,000 / 50,000 budgets actually bind.
function hardSpec(rnd) {
  const s = randomSpec(rnd, 10, 9, [8, 9]);
  if (!s) return null;
  const ids = [...Array(s.paths.length).keys()];
  s.rotating = [...new Set([...(s.rotating || []), ...ids.filter(() => rnd() < 0.3)])];
  s.reversible = [...new Set([...(s.reversible || []), ...ids.filter(() => rnd() < 0.2)])];
  return s;
}

// Per set / budget / heuristic: sums split by the production outcome class of the same spec.
function splitSummary(bench) {
  const out = {};
  for (const [name, b] of Object.entries(bench)) {
    out[name] = {};
    for (const budget of Object.keys(b.agg)) {
      const rows = b.rows.filter(r => String(r.budget) === String(budget));
      out[name][budget] = {};
      for (const cls of ['solved', 'deadlock', 'budget']) {
        const sub = rows.filter(r => r.res.prod.status === cls);
        if (!sub.length) continue;
        const c = out[name][budget][cls] = { specs: sub.length };
        for (const k of Object.keys(sub[0].res)) {
          const st = { solved: 0, deadlock: 0, budget: 0 };
          for (const r of sub) st[r.res[k].status]++;
          c[k] = { expanded: sub.reduce((a, r) => a + r.res[k].expanded, 0), visited: sub.reduce((a, r) => a + r.res[k].visited, 0),
            ms: Number(sub.reduce((a, r) => a + r.res[k].ms, 0).toFixed(1)),
            geoMeanExpandedRatioVsProd: Number(Math.exp(sub.reduce((a, r) => a + Math.log(Math.max(1, r.res[k].expanded) / Math.max(1, r.res.prod.expanded)), 0) / sub.length).toFixed(4)),
            ...st };
        }
      }
    }
  }
  return out;
}

function benchSet(name, specs, budgets, bench = BENCH) {
  const agg = {}, rows = [];
  let prodCopyMismatch = 0, lengthMismatch = 0, statusConflict = 0;
  for (const budget of budgets) {
    agg[budget] = {};
    for (const b of bench) agg[budget][labelOf(b)] = { runs: 0, solved: 0, deadlock: 0, budget: 0, expanded: 0, visited: 0, ms: 0,
      heuristicCalls: 0, clearCallsInH: 0, pruned: 0, precomputeMs: 0, commonCompleted: 0, commonExpanded: 0, commonExpandedProd: 0,
      commonVisited: 0, commonVisitedProd: 0, commonMs: 0, commonMsProd: 0, completedOnlyHere: 0, completedOnlyProd: 0, logRatioSum: 0, logRatioCount: 0 };
  }
  specs.forEach((spec, si) => {
    let prodPuzzle, puzzle;
    try { prodPuzzle = M.compile(spec); puzzle = MH.compile(spec); } catch { return; }
    if (puzzle.count > 18) return;
    for (const budget of budgets) {
      const row = { set: name, i: si, budget, count: puzzle.count, n: spec.n, res: {} };
      // Wall times are the minimum of TIMING_REPS identical runs (shared, busy machine); counters come from run 1.
      const timed = fn => { let best = Infinity, out; for (let k = 0; k < TIMING_REPS; k++) { const t0 = performance.now(); const v = fn(); best = Math.min(best, performance.now() - t0); if (!k) out = v; } return [out, best]; };
      const [prodReal, prodMs] = timed(() => M.solveAStar(prodPuzzle, budget));
      row.productionMs = Number(prodMs.toFixed(2));
      for (const b of bench) {
        const info = {};
        const [h, pre] = timed(() => MH.makeHeuristic(puzzle, b.kind, info));
        const [a, ms] = timed(() => MH.solveAStar(puzzle, budget, { heuristic: h, tieBreak: b.tieBreak }));
        info.clearCalls = info.clearCalls / TIMING_REPS; // identical deterministic runs
        row.res[labelOf(b)] = { status: a.status, len: a.actions ? a.actions.length : null, expanded: a.expanded, visited: a.visited,
          ms: Number(ms.toFixed(2)), pre: Number(pre.toFixed(2)), clearCallsInH: info.clearCalls, heuristicCalls: a.heuristicCalls, pruned: a.pruned,
          pdbParts: info.pdbParts, pdbStepCalls: info.pdbStepCalls };
        if (b.kind === 'prod' && !b.tieBreak && JSON.stringify([prodReal.status, prodReal.visited, prodReal.actions]) !== JSON.stringify([a.status, a.visited, a.actions])) prodCopyMismatch++;
        const g = agg[budget][labelOf(b)];
        g.runs++; g[a.status]++; g.expanded += a.expanded; g.visited += a.visited; g.ms += ms; g.heuristicCalls += a.heuristicCalls;
        g.clearCallsInH += info.clearCalls; g.pruned += a.pruned; g.precomputeMs += pre;
      }
      const P = row.res.prod;
      const lens = Object.values(row.res).filter(x => x.status === 'solved').map(x => x.len);
      if (new Set(lens).size > 1) { lengthMismatch++; row.lengthMismatch = true; }
      const done = Object.values(row.res).filter(x => x.status !== 'budget').map(x => x.status);
      if (new Set(done).size > 1) { statusConflict++; row.statusConflict = true; }
      for (const b of bench) {
        const x = row.res[labelOf(b)], g = agg[budget][labelOf(b)];
        const xd = x.status !== 'budget', pd = P.status !== 'budget';
        if (xd && pd) {
          g.commonCompleted++; g.commonExpanded += x.expanded; g.commonExpandedProd += P.expanded;
          g.commonVisited += x.visited; g.commonVisitedProd += P.visited; g.commonMs += x.ms; g.commonMsProd += P.ms;
          g.logRatioSum += Math.log(Math.max(1, x.expanded) / Math.max(1, P.expanded)); g.logRatioCount++;
        } else if (xd) g.completedOnlyHere++;
        else if (pd) g.completedOnlyProd++;
      }
      rows.push(row);
    }
  });
  for (const budget of budgets) for (const k of Object.keys(agg[budget])) {
    const g = agg[budget][k];
    g.geoMeanExpandedRatioVsProd = g.logRatioCount ? Number(Math.exp(g.logRatioSum / g.logRatioCount).toFixed(4)) : null;
    g.sumExpandedRatioVsProd = g.commonExpandedProd ? Number((g.commonExpanded / g.commonExpandedProd).toFixed(4)) : null;
    delete g.logRatioSum; delete g.logRatioCount;
    for (const f of ['ms', 'precomputeMs', 'commonMs', 'commonMsProd']) g[f] = Number(g[f].toFixed(1));
  }
  return { name, specs: specs.length, prodCopyMismatch, lengthMismatch, statusConflict, agg, rows };
}

function part2() {
  const budgets = [20000, 50000];
  const studio = studioLevels().map(specOf);
  const rndM = splitmix32(0xC0FFEE), medium = [];
  for (let t = 0; t < Number(process.env.K_MEDIUM || 300); t++) { const s = randomSpec(rndM, 8, 7, [6, 7]); if (s) medium.push(s); }
  const rndS = splitmix32(0x5EED04), stress = [];
  for (let t = 0; t < Number(process.env.K_STRESS || 200); t++) { const s = randomSpec(rndS, 10, 9, [8, 9]); if (s) stress.push(s); }
  const out = {};
  benchSet('warmup', medium.slice(0, 20), [20000]); // JIT warm-up, discarded
  for (const [name, specs] of [['studio', studio], ['medium', medium], ['stress', stress]]) {
    const t0 = performance.now();
    out[name] = benchSet(name, specs, budgets);
    out[name].ms = Math.round(performance.now() - t0);
    console.error('bench', name, out[name].ms, 'ms');
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Part 3 — precompute and per-state cost
// ---------------------------------------------------------------------------------------------
function part3() {
  const rnd = splitmix32(0xC057);
  const kinds = ['prod', 'relaxed', 'relaxedMax', 'pdbMax'];
  const r = { specs: 0, states: 0 };
  for (const k of kinds) r[k] = { precomputeMs: 0, precomputeClearCalls: 0, precomputeStepCalls: 0, evals: 0, evalMs: 0, clearCalls: 0 };
  for (let t = 0; t < Number(process.env.K_COST || 60); t++) {
    const spec = randomSpec(rnd, 10, 9, [8, 9]);
    if (!spec) continue;
    let puzzle; try { puzzle = MH.compile(spec); } catch { continue; }
    // Collect up to 3000 reachable states by BFS.
    const seen = new Set([MH.stateKey(puzzle.initial)]), q = [puzzle.initial];
    for (let i = 0; i < q.length && q.length < 3000; i++) for (let id = 0; id < puzzle.count; id++) for (const type of ['escape', 'rotate', 'reverse']) {
      const ns = puzzle.step(q[i], { type, id });
      if (ns && !seen.has(MH.stateKey(ns))) { seen.add(MH.stateKey(ns)); q.push(ns); }
    }
    r.specs++; r.states += q.length;
    for (const k of kinds) {
      const info = {};
      let t0 = performance.now();
      const h = MH.makeHeuristic(puzzle, k, info);
      r[k].precomputeMs += performance.now() - t0;
      r[k].precomputeClearCalls += info.tableClearCalls || 0;
      r[k].precomputeStepCalls += info.pdbStepCalls || 0;
      info.clearCalls = 0;
      t0 = performance.now();
      let sink = 0;
      for (let rep = 0; rep < 3; rep++) for (const s of q) sink += h(s) === Infinity ? 1 : 0;
      r[k].evalMs += performance.now() - t0; r[k].evals += 3 * q.length; r[k].clearCalls += info.clearCalls;
      r[k].sink = (r[k].sink || 0) + sink;
    }
  }
  for (const k of kinds) {
    const c = r[k];
    c.nsPerEval = Number((c.evalMs * 1e6 / c.evals).toFixed(1));
    c.clearCallsPerEval = Number((c.clearCalls / c.evals).toFixed(3));
    c.precomputeMsPerPuzzle = Number((c.precomputeMs / r.specs).toFixed(3));
    c.precomputeMs = Number(c.precomputeMs.toFixed(1)); c.evalMs = Number(c.evalMs.toFixed(1));
  }
  return r;
}

const T0 = performance.now();
const OUT = path.join(__dirname, 'results_r002_04k_heuristics.json');
if (process.env.K_ONLY === 'hard') {
  // Supplementary run: keeps parts 1-3 of the main run and adds the hard stress set + split summary.
  const result = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const rnd = splitmix32(0x4A2D), specs = [];
  for (let t = 0; t < Number(process.env.K_HARD || 30); t++) { const s = hardSpec(rnd); if (s) specs.push(s); }
  const hard = benchSet('stressHard', specs, [20000, 50000], BENCH_HARD);
  hard.ms = Math.round(performance.now() - T0);
  hard.generator = 'hardSpec: randomSpec(rnd, 10, 9, [8, 9]) + rotating p=0.3, reversible p=0.2 per arrow; seed 0x4A2D; TIMING_REPS=' + TIMING_REPS;
  result.part2_bench.stressHard = hard;
  result.part2_split = splitSummary(result.part2_bench);
  result.hardCommand = '$env:K_ONLY="hard"; $env:K_REPS="1"; node .work\\swarm\\slot.cjs cpu --tag A04K --timeout 40 -- node research\\r002\\r002_04k_heuristics.cjs';
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ hard: { specs: hard.specs, prodCopyMismatch: hard.prodCopyMismatch, lengthMismatch: hard.lengthMismatch, statusConflict: hard.statusConflict, ms: hard.ms, agg: hard.agg }, split: result.part2_split.stressHard }, null, 1));
  return;
}
const result = { generatedAt: new Date().toISOString(), node: process.version, command: 'node .work\\swarm\\slot.cjs cpu --tag A04K --timeout 40 -- node research\\r002\\r002_04k_heuristics.cjs' };
result.part1_verify = part1();
console.error('part1 done', Math.round(performance.now() - T0), 'ms');
result.part2_bench = part2();
result.part2_split = splitSummary(result.part2_bench);
result.part3_cost = part3();
result.totalMs = Math.round(performance.now() - T0);
fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
const brief = JSON.parse(JSON.stringify(result));
for (const k of Object.keys(brief.part1_verify)) brief.part1_verify[k].examples = Object.keys(brief.part1_verify[k].examples);
for (const k of Object.keys(brief.part2_bench)) {
  const b = brief.part2_bench[k];
  b.rows = b.name === 'studio' ? b.rows.filter(r => r.budget === 20000).map(r => [r.i, r.count, ...Object.entries(r.res).map(([l, x]) => l + ':' + x.status + '/' + x.len + '/e' + x.expanded + '/v' + x.visited)].join(' ')) : b.rows.length;
}
console.log(JSON.stringify(brief, null, 1));
