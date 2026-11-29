'use strict';
/**
 * R002-04D — Do graph dominators have a real use in Arrow Atlas?
 * Isolated research script; it only reads production modules.
 *
 * Part 1 (rules 1, 1,000 shipped LEVELS): blocker DAG (b -> a when b is in blockers[a]; a may leave only after
 *   ALL its blockers are gone = AND precedence) with a virtual root (-> every unblocked arrow) and a virtual sink
 *   (<- every arrow that blocks nothing). Cooper-Harvey-Kennedy iterative dominators are checked against the
 *   definitional O(V*(V+E)) test (d dom v  <=>  v unreachable from root once d is deleted) on three graphs that
 *   share one partial order: raw blocker graph, Hasse diagram (transitive reduction) and transitive closure.
 *   Strict arrow dominators are compared with the true prerequisite set anc(a) (transitive closure).
 *   The rules-1 state graph (order ideals) is also enumerated (<= 20,000 states) to compare its goal dominators
 *   with the predicted "series cuts" (ideals I with x < y for all x in I, y not in I).
 *   explainHint is replayed and compared with dominator-subtree and descendant-count rankings.
 * Part 2 (rules 2): full reachable state graphs (referenceModel from r002_02_proof_audit.cjs) for the 9 Studio
 *   rules-2 levels and random specs. Forward dominators of the goal (states / moves every solution passes),
 *   post-dominators (from every state), label-level mandatory orientation moves (rotate:i / reverse:i deleted ->
 *   goal unreachable) and their cost against state-space size.
 *
 * Reproduce: node research\r002\r002_04d_dominators.cjs
 *   (heavy: node .work\swarm\slot.cjs cpu --tag A04D -- node research\r002\r002_04d_dominators.cjs)
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');
const { referenceModel, randomSpec, splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const SMALL_TRIALS = Number(process.env.D_SMALL || 1500), SMALL_SEED = 0x4D0D;
const MEDIUM_TRIALS = Number(process.env.D_MEDIUM || 300), MEDIUM_SEED = 0x4D0E;
const LEVEL_LIMIT = Number(process.env.D_LEVELS || 1000);
const IDEAL_CAP = 20000, IDEAL_NAIVE_CAP = 1000, NAIVE_FULL_CAP = 3000, NAIVE_GOAL_CAP = 8000, STATE_CAP = 300000;

// ---------------------------------------------------------------------------------------------
// Generic dominator machinery
// ---------------------------------------------------------------------------------------------
// Cooper, Harvey & Kennedy, "A Simple, Fast Dominance Algorithm": iterate idom over reverse postorder,
// intersect() walks two fingers up the current idom tree comparing postorder numbers.
function chkDominators(N, root, succ, pred) {
  const po = new Int32Array(N).fill(-1), order = [], seen = new Uint8Array(N);
  const stN = [root], stI = [0]; seen[root] = 1;
  while (stN.length) {
    const top = stN.length - 1, v = stN[top], i = stI[top];
    if (i < succ[v].length) { stI[top]++; const w = succ[v][i]; if (!seen[w]) { seen[w] = 1; stN.push(w); stI.push(0); } }
    else { po[v] = order.length; order.push(v); stN.pop(); stI.pop(); }
  }
  const idom = new Int32Array(N).fill(-1); idom[root] = root;
  const intersect = (a, b) => {
    while (a !== b) { while (po[a] < po[b]) a = idom[a]; while (po[b] < po[a]) b = idom[b]; }
    return a;
  };
  let changed = true, passes = 0;
  while (changed) {
    changed = false; passes++;
    for (let k = order.length - 2; k >= 0; k--) {
      const b = order[k]; let nd = -1;
      for (const p of pred[b]) { if (idom[p] === -1) continue; nd = nd === -1 ? p : intersect(p, nd); }
      if (idom[b] !== nd) { idom[b] = nd; changed = true; }
    }
  }
  return { idom, reachable: order.length, passes, seen };
}

// Pre/post numbering of the dominator tree so that "d dominates v" is an O(1) interval test.
function domTree(N, root, idom) {
  const kids = Array.from({ length: N }, () => []);
  for (let v = 0; v < N; v++) if (v !== root && idom[v] >= 0) kids[idom[v]].push(v);
  const pre = new Int32Array(N).fill(-1), post = new Int32Array(N).fill(-1); let t = 0;
  const st = [root], it = [0]; pre[root] = t++;
  while (st.length) {
    const v = st[st.length - 1], i = it[it.length - 1];
    if (i < kids[v].length) { it[it.length - 1]++; const w = kids[v][i]; pre[w] = t++; st.push(w); it.push(0); }
    else { post[v] = t++; st.pop(); it.pop(); }
  }
  const dom = (d, v) => pre[d] >= 0 && pre[v] >= 0 && pre[d] <= pre[v] && post[v] <= post[d];
  return { kids, pre, post, dom };
}

function reachAvoiding(N, root, succ, banned) {
  const seen = new Uint8Array(N);
  if (root === banned) return seen;
  const q = [root]; seen[root] = 1;
  for (let i = 0; i < q.length; i++) for (const w of succ[q[i]]) if (w !== banned && !seen[w]) { seen[w] = 1; q.push(w); }
  return seen;
}

// Definition check: d dom v <=> v reachable and (d === v or v unreachable once d is deleted). O(V*(V+E)).
function naiveCheckAll(N, root, succ, tree, reachable) {
  let pairs = 0, mismatches = 0;
  for (let d = 0; d < N; d++) {
    if (!reachable[d]) continue;
    const r = reachAvoiding(N, root, succ, d);
    for (let v = 0; v < N; v++) {
      if (!reachable[v]) continue;
      const naive = v === d || !r[v];
      pairs++;
      if (naive !== tree.dom(d, v)) mismatches++;
    }
  }
  return { pairs, mismatches };
}
function naiveCheckTarget(N, root, succ, tree, reachable, target) {
  let pairs = 0, mismatches = 0;
  for (let d = 0; d < N; d++) {
    if (!reachable[d]) continue;
    const naive = d === target || !reachAvoiding(N, root, succ, d)[target];
    pairs++;
    if (naive !== tree.dom(d, target)) mismatches++;
  }
  return { pairs, mismatches };
}

const ratio = (a, b) => b ? Number((a / b).toFixed(4)) : null;
const pct = (a, b) => b ? Number((100 * a / b).toFixed(2)) : null;
const quant = (arr, q) => { if (!arr.length) return null; const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]; };

// ---------------------------------------------------------------------------------------------
// Part 1 — rules-1 blocker DAG of the shipped levels
// ---------------------------------------------------------------------------------------------
function closureOf(board, order) {
  const A = board.arrows.length, less = Array.from({ length: A }, () => new Uint8Array(A));
  for (const v of order) for (const b of board.blockers[v]) { less[b][v] = 1; for (let x = 0; x < A; x++) if (less[x][b]) less[x][v] = 1; }
  return less;
}
// Graph with root = A, sink = A + 1; arcs[u] lists arrow successors (u must leave before them).
function rootedGraph(A, arcs) {
  const N = A + 2, root = A, sink = A + 1;
  const succ = Array.from({ length: N }, () => []), pred = Array.from({ length: N }, () => []);
  const add = (u, v) => { succ[u].push(v); pred[v].push(u); };
  for (let u = 0; u < A; u++) for (const v of arcs[u]) add(u, v);
  for (let v = 0; v < A; v++) if (!pred[v].length) add(root, v);
  for (let u = 0; u < A; u++) if (!arcs[u].length) add(u, sink);
  return { N, root, sink, succ, pred };
}
function analyseVariant(A, arcs, less) {
  const g = rootedGraph(A, arcs);
  const chk = chkDominators(g.N, g.root, g.succ, g.pred);
  const tree = domTree(g.N, g.root, chk.idom);
  const naive = naiveCheckAll(g.N, g.root, g.succ, tree, chk.seen);
  let prereqPairs = 0, domPairs = 0, subsetViolations = 0, withPrereq = 0, fully = 0, zero = 0;
  const sdom = [];
  for (let a = 0; a < A; a++) {
    const ds = [];
    for (let d = 0; d < A; d++) if (d !== a && tree.dom(d, a)) { ds.push(d); if (!less[d][a]) subsetViolations++; }
    sdom.push(ds);
    let anc = 0; for (let x = 0; x < A; x++) if (less[x][a]) anc++;
    prereqPairs += anc; domPairs += ds.length;
    if (anc) { withPrereq++; if (ds.length === anc) fully++; if (!ds.length) zero++; }
  }
  const goal = []; for (let d = 0; d < A; d++) if (tree.dom(d, g.sink)) goal.push(d);
  return { chk, tree, naive, prereqPairs, domPairs, subsetViolations, withPrereq, fully, zero, sdom, goal };
}

// rules-1 state graph (order ideals as removed-masks) and its goal dominators versus predicted series cuts.
function idealStateGraph(board, less, solOrder) {
  const A = board.arrows.length;
  if (A > 30) return null;
  const full = (1 << A) - 1;
  const has = (m, i) => ((m >>> i) & 1) === 1;
  const index = new Map([[0, 0]]), masks = [0], succ = [[]], pred = [[]];
  for (let i = 0; i < masks.length; i++) {
    const m = masks[i];
    for (let a = 0; a < A; a++) {
      if (has(m, a)) continue;
      let ok = true; for (const b of board.blockers[a]) if (!has(m, b)) { ok = false; break; }
      if (!ok) continue;
      const nm = m | (1 << a);
      let j = index.get(nm);
      if (j === undefined) {
        if (masks.length >= IDEAL_CAP) return { truncated: true, states: masks.length };
        j = masks.length; index.set(nm, j); masks.push(nm); succ.push([]); pred.push([]);
      }
      succ[i].push(j); pred[j].push(i);
    }
  }
  const goal = index.get(full);
  const chk = chkDominators(masks.length, 0, succ, pred);
  const tree = domTree(masks.length, 0, chk.idom);
  const domMasks = new Set(); for (let v = goal; ; v = chk.idom[v]) { domMasks.add(masks[v]); if (v === 0) break; }
  // predicted: prefixes P_k of any linear extension with x < y for every x in P_k, y outside
  const predicted = new Set();
  for (let k = 0; k <= A; k++) {
    const inP = new Uint8Array(A); for (let i = 0; i < k; i++) inP[solOrder[i]] = 1;
    let cut = true;
    for (let x = 0; x < A && cut; x++) if (inP[x]) for (let y = 0; y < A; y++) if (!inP[y] && !less[x][y]) { cut = false; break; }
    if (cut) predicted.add(solOrder.slice(0, k).reduce((m, i) => m | (1 << i), 0));
  }
  let goalNaive = null;
  if (masks.length <= IDEAL_NAIVE_CAP) goalNaive = naiveCheckTarget(masks.length, 0, succ, tree, chk.seen, goal);
  const same = domMasks.size === predicted.size && [...domMasks].every(m => predicted.has(m));
  return { truncated: false, states: masks.length, goalDominatorStates: domMasks.size, predictedCuts: predicted.size, same, goalNaive };
}

// Live-subgraph helpers for the hint replay.
function liveDominatorScores(board, live) {
  const A = board.arrows.length;
  const arcs = board.unlocks.map((us, u) => live[u] ? us.filter(v => live[v]) : []);
  const g = rootedGraph(A, arcs);
  // dead arrows must not be attached to the root
  g.succ[g.root] = g.succ[g.root].filter(v => live[v]);
  for (let v = 0; v < A; v++) if (!live[v]) { g.pred[v] = []; g.succ[v] = []; }
  for (const k of [g.sink]) g.pred[k] = g.pred[k].filter(u => live[u]);
  const chk = chkDominators(g.N, g.root, g.succ, g.pred);
  const tree = domTree(g.N, g.root, chk.idom);
  const sub = new Int32Array(A), desc = new Int32Array(A);
  for (let d = 0; d < A; d++) if (live[d]) {
    for (let v = 0; v < A; v++) if (v !== d && live[v] && tree.dom(d, v)) sub[d]++;
  }
  // descendants (AND-correct "prerequisite of k live arrows")
  for (let d = 0; d < A; d++) if (live[d]) {
    const seen = new Uint8Array(A), q = [d]; seen[d] = 1;
    for (let i = 0; i < q.length; i++) for (const w of arcs[q[i]]) if (!seen[w]) { seen[w] = 1; q.push(w); }
    desc[d] = q.length - 1;
  }
  return { sub, desc, idom: chk.idom };
}

function part1() {
  const t0 = performance.now();
  const r = {
    levels: LEVELS.length, rules1: 0, unsolved: 0, maxArrows: 0, arrows: 0,
    chkPassesMax: 0, naivePairs: 0, naiveMismatches: 0, subsetViolations: 0,
    raw: { prereqPairs: 0, domPairs: 0, arrowsWithPrereq: 0, arrowsFullyCaptured: 0, arrowsZeroCaptured: 0, levelsFullyCaptured: 0, levelsWithGoalKeystone: 0, goalKeystones: 0 },
    hasse: { prereqPairs: 0, domPairs: 0, arrowsWithPrereq: 0, arrowsFullyCaptured: 0, arrowsZeroCaptured: 0, levelsFullyCaptured: 0, levelsWithGoalKeystone: 0, goalKeystones: 0 },
    closure: { prereqPairs: 0, domPairs: 0, arrowsWithPrereq: 0, arrowsFullyCaptured: 0, arrowsZeroCaptured: 0, levelsFullyCaptured: 0, levelsWithGoalKeystone: 0, goalKeystones: 0 },
    monotoneViolations: 0, levelsRawDiffersFromHasse: 0, levelsClosureDiffersFromRaw: 0,
    hasseCharacterisationChecks: 0, hasseCharacterisationMismatches: 0, sinkCharacterisationMismatches: 0,
    stateGraph: { checked: 0, truncatedOverCap: 0, cutPredictionMismatch: 0, levelsWithNontrivialCut: 0, goalNaivePairs: 0, goalNaiveMismatches: 0, maxStates: 0 },
    hint: { states: 0, unlockPairs: 0, unlockNotIdomChild: 0, forcedSteps: 0, keystoneNotForced: 0, keystoneSteps: 0, domSignalEmpty: 0, agreeDomPick: 0, agreeDescPick: 0, hintHasMaxDesc: 0, hintHasMaxSub: 0 },
    examples: {}, perLevel: []
  };
  for (const L of LEVELS.slice(0, LEVEL_LIMIT)) {
    if (L.rules !== 1) continue;
    r.rules1++;
    const board = E.compile(L.n, L.paths), A = board.arrows.length;
    r.maxArrows = Math.max(r.maxArrows, A); r.arrows += A;
    const sol = E.solve(board);
    if (!sol.solved) { r.unsolved++; continue; }
    const less = closureOf(board, sol.order);
    const hasseArcs = board.unlocks.map((us, u) => us.filter(v => !us.some(w => w !== v && less[w][v])));
    const closArcs = Array.from({ length: A }, (_, u) => { const o = []; for (let v = 0; v < A; v++) if (less[u][v]) o.push(v); return o; });
    const V = { raw: analyseVariant(A, board.unlocks, less), hasse: analyseVariant(A, hasseArcs, less), closure: analyseVariant(A, closArcs, less) };
    for (const [k, x] of Object.entries(V)) {
      const s = r[k];
      s.prereqPairs += x.prereqPairs; s.domPairs += x.domPairs; s.arrowsWithPrereq += x.withPrereq;
      s.arrowsFullyCaptured += x.fully; s.arrowsZeroCaptured += x.zero;
      if (x.fully === x.withPrereq) s.levelsFullyCaptured++;
      if (x.goal.length) s.levelsWithGoalKeystone++;
      s.goalKeystones += x.goal.length;
      r.naivePairs += x.naive.pairs; r.naiveMismatches += x.naive.mismatches; r.subsetViolations += x.subsetViolations;
      r.chkPassesMax = Math.max(r.chkPassesMax, x.chk.passes);
    }
    // more edges (same order) can only remove dominators: closure <= raw <= hasse
    let rawVsHasse = false, closVsRaw = false;
    for (let a = 0; a < A; a++) {
      const h = new Set(V.hasse.sdom[a]), rw = new Set(V.raw.sdom[a]);
      if (V.raw.sdom[a].some(d => !h.has(d)) || V.closure.sdom[a].some(d => !rw.has(d))) r.monotoneViolations++;
      if (h.size !== rw.size) rawVsHasse = true;
      if (rw.size !== V.closure.sdom[a].length) closVsRaw = true;
    }
    if (rawVsHasse) r.levelsRawDiffersFromHasse++;
    if (closVsRaw) r.levelsClosureDiffersFromRaw++;
    // Hasse characterisation: d sdom a <=> d in anc(a) and d comparable with every x in anc(a)
    const comp = (x, y) => x === y || less[x][y] || less[y][x];
    for (let a = 0; a < A; a++) {
      const hs = new Set(V.hasse.sdom[a]);
      for (let d = 0; d < A; d++) {
        if (d === a) continue;
        let pred = !!less[d][a];
        for (let x = 0; x < A && pred; x++) if (less[x][a] && !comp(x, d)) pred = false;
        r.hasseCharacterisationChecks++;
        if (pred !== hs.has(d)) r.hasseCharacterisationMismatches++;
      }
    }
    const allComparable = []; for (let d = 0; d < A; d++) { let ok = true; for (let x = 0; x < A && ok; x++) if (!comp(x, d)) ok = false; if (ok) allComparable.push(d); }
    if (allComparable.length !== V.hasse.goal.length || allComparable.some(d => !V.hasse.goal.includes(d))) r.sinkCharacterisationMismatches++;
    // first example of AND vs OR divergence: arrow with >= 2 prerequisites but no strict dominator in raw graph
    if (!r.examples.andVsOr) {
      for (let a = 0; a < A; a++) {
        const anc = []; for (let x = 0; x < A; x++) if (less[x][a]) anc.push(x);
        if (anc.length >= 2 && !V.raw.sdom[a].length && board.blockers[a].length >= 2) {
          r.examples.andVsOr = { level: L.id, n: L.n, arrows: A, arrow: a, blockers: board.blockers[a].slice(), ancestors: anc, rawStrictDominators: V.raw.sdom[a],
            blockerPaths: Object.fromEntries([a, ...board.blockers[a]].map(i => [i, board.arrows[i]])) };
          break;
        }
      }
    }
    if (!r.examples.redundantEdgeHidesDominator && rawVsHasse) {
      for (let a = 0; a < A; a++) {
        const extra = V.hasse.sdom[a].filter(d => !V.raw.sdom[a].includes(d));
        if (extra.length) { r.examples.redundantEdgeHidesDominator = { level: L.id, arrow: a, hasseOnly: extra, blockers: board.blockers[a].slice(), hasseBlockers: hasseArcs.map((us, u) => us.includes(a) ? u : -1).filter(u => u >= 0) }; break; }
      }
    }
    // state graph (order ideals) cross-check
    const sg = idealStateGraph(board, less, sol.order);
    if (sg && sg.truncated) r.stateGraph.truncatedOverCap++;
    else if (sg) {
      r.stateGraph.checked++; r.stateGraph.maxStates = Math.max(r.stateGraph.maxStates, sg.states);
      if (!sg.same) r.stateGraph.cutPredictionMismatch++;
      if (sg.goalDominatorStates > 2) r.stateGraph.levelsWithNontrivialCut++;
      if (sg.goalNaive) { r.stateGraph.goalNaivePairs += sg.goalNaive.pairs; r.stateGraph.goalNaiveMismatches += sg.goalNaive.mismatches; }
    }
    // explainHint replay
    let s = E.initial(board);
    const keystones = new Set(V.hasse.goal);
    while (E.status(s) === 'playing') {
      const legal = []; for (let i = 0; i < A; i++) if (s.live[i] && board.blockers[i].every(b => !s.live[b])) legal.push(i);
      if (!legal.length) break;
      const h = E.explainHint(board, s).id;
      const { sub, desc, idom } = liveDominatorScores(board, s.live);
      for (const i of legal) for (const v of board.unlocks[i]) if (s.live[v] && board.blockers[v].every(b => b === i || !s.live[b])) { r.hint.unlockPairs++; if (idom[v] !== i) r.hint.unlockNotIdomChild++; }
      r.hint.states++;
      if (legal.length === 1) r.hint.forcedSteps++;
      let domPick = legal[0], descPick = legal[0];
      for (const i of legal) { if (sub[i] > sub[domPick]) domPick = i; if (desc[i] > desc[descPick]) descPick = i; }
      if (legal.every(i => sub[i] === 0)) r.hint.domSignalEmpty++;
      if (domPick === h) r.hint.agreeDomPick++;
      if (descPick === h) r.hint.agreeDescPick++;
      if (sub[h] === sub[domPick]) r.hint.hintHasMaxSub++;
      if (desc[h] === desc[descPick]) r.hint.hintHasMaxDesc++;
      if (keystones.has(h)) { r.hint.keystoneSteps++; if (legal.length !== 1) r.hint.keystoneNotForced++; }
      s = E.dispatch(board, s, { type: 'attempt', id: h, seq: s.serial + 1 }).state;
    }
    r.perLevel.push([L.id, A, V.raw.prereqPairs, V.raw.domPairs, V.hasse.domPairs, V.closure.domPairs, V.hasse.goal.length, sg ? (sg.truncated ? -1 : sg.goalDominatorStates) : 'na'].join(','));
  }
  for (const k of ['raw', 'hasse', 'closure']) {
    const s = r[k];
    s.domToPrereqRatio = ratio(s.domPairs, s.prereqPairs);
    s.underApproximatedArrowsPct = pct(s.arrowsWithPrereq - s.arrowsFullyCaptured, s.arrowsWithPrereq);
    s.zeroCapturedArrowsPct = pct(s.arrowsZeroCaptured, s.arrowsWithPrereq);
    s.levelsUnderApproximatedPct = pct(r.rules1 - r.unsolved - s.levelsFullyCaptured, r.rules1 - r.unsolved);
  }
  const h = r.hint;
  h.agreeDomPickPct = pct(h.agreeDomPick, h.states); h.agreeDescPickPct = pct(h.agreeDescPick, h.states);
  h.domSignalEmptyPct = pct(h.domSignalEmpty, h.states); h.forcedStepsPct = pct(h.forcedSteps, h.states);
  h.hintHasMaxSubPct = pct(h.hintHasMaxSub, h.states); h.hintHasMaxDescPct = pct(h.hintHasMaxDesc, h.states);
  r.perLevelColumns = ['id', 'arrows', 'prereqPairs', 'rawDomPairs', 'hasseDomPairs', 'closureDomPairs', 'hasseGoalKeystones', 'idealGoalDominatorStates(-1=over cap)'];
  r.ms = Number((performance.now() - t0).toFixed(1));
  return r;
}

// ---------------------------------------------------------------------------------------------
// Part 2 — rules-2 reachable state graphs
// ---------------------------------------------------------------------------------------------
function buildStateGraph(spec) {
  const ref = referenceModel(spec);
  const index = new Map(), states = [], moveFrom = [], moveTo = [], moveLabels = [], outMoves = [];
  const k0 = ref.canon(ref.initial); index.set(k0, 0); states.push(ref.initial); outMoves.push([]);
  let truncated = false;
  for (let i = 0; i < states.length; i++) {
    const byTarget = new Map();
    for (const e of ref.successors(states[i])) {
      const k = ref.canon(e.s);
      let j = index.get(k);
      if (j === undefined) {
        if (states.length >= STATE_CAP) { truncated = true; continue; }
        j = states.length; index.set(k, j); states.push(e.s); outMoves.push([]);
      }
      const label = e.type === 'escape' ? 'escape:' + Math.min(...ref.groupOf[e.id]) : e.type + ':' + e.id;
      let m = byTarget.get(j);
      if (m === undefined) { m = moveFrom.length; byTarget.set(j, m); moveFrom.push(i); moveTo.push(j); moveLabels.push(new Set()); outMoves[i].push(m); }
      moveLabels[m].add(label);
    }
  }
  let goal = -1; for (let i = 0; i < states.length; i++) if (!states[i].live.includes(true)) { goal = i; break; }
  return { ref, states, moveFrom, moveTo, moveLabels, outMoves, goal, truncated };
}

function analyseRules2(spec, { naive = true } = {}) {
  const t0 = performance.now();
  const G = buildStateGraph(spec);
  const tBuild = performance.now() - t0;
  const S = G.states.length, Mv = G.moveFrom.length, N = S + Mv;
  const out = { arrows: G.ref.A, states: S, moves: Mv, solvable: G.goal >= 0, truncated: G.truncated, buildMs: Number(tBuild.toFixed(2)) };
  if (G.goal < 0 || G.truncated) return out;
  // augmented graph H: state -> move-node -> state
  const succ = Array.from({ length: N }, () => []), pred = Array.from({ length: N }, () => []);
  for (let m = 0; m < Mv; m++) { const mn = S + m; succ[G.moveFrom[m]].push(mn); pred[mn].push(G.moveFrom[m]); succ[mn].push(G.moveTo[m]); pred[G.moveTo[m]].push(mn); }
  const t1 = performance.now();
  const fwd = chkDominators(N, 0, succ, pred);
  const fTree = domTree(N, 0, fwd.idom);
  const tFwd = performance.now() - t1;
  const chain = []; for (let v = G.goal; ; v = fwd.idom[v]) { chain.push(v); if (v === 0) break; }
  const domStates = chain.filter(v => v < S && v !== 0 && v !== G.goal);
  const domMoves = chain.filter(v => v >= S).map(v => [...G.moveLabels[v - S]].join('|'));
  out.goalDominatorStatesNontrivial = domStates.length;
  out.goalDominatorMoves = domMoves;
  out.goalDominatorOrientationMoves = domMoves.filter(l => !l.startsWith('escape')).length;
  out.chkPassesFwd = fwd.passes;
  if (naive) {
    if (N <= NAIVE_FULL_CAP) { const c = naiveCheckAll(N, 0, succ, fTree, fwd.seen); out.naiveFull = c; }
    else if (N <= NAIVE_GOAL_CAP) { const c = naiveCheckTarget(N, 0, succ, fTree, fwd.seen, G.goal); out.naiveGoal = c; }
  }
  // post-dominators: dominators of the reversed graph rooted at goal (only co-reachable nodes get an idom)
  const t2 = performance.now();
  const bwd = chkDominators(N, G.goal, pred, succ);
  const tBwd = performance.now() - t2;
  let coreach = 0, forcedNow = 0, forcedNowDespiteAlternatives = 0, withWaypoint = 0, withOrientEdge = 0;
  const memoWay = new Int8Array(N).fill(-1), memoOri = new Int8Array(N).fill(-1);
  // ancestor flags along the post-dominator tree, filled iteratively
  const flag = (v, memo, test) => {
    const stack = [];
    let u = bwd.idom[v];
    while (u !== G.goal && memo[u] === -1) { stack.push(u); u = bwd.idom[u]; }
    let val = u === G.goal ? 0 : memo[u];
    while (stack.length) { const w = stack.pop(); val = val || (test(w) ? 1 : 0); memo[w] = val; }
    return val;
  };
  const isWay = w => w < S && w !== G.goal;
  const isOri = w => w >= S && [...G.moveLabels[w - S]].some(l => !l.startsWith('escape'));
  for (let s = 0; s < S; s++) {
    if (s === G.goal || bwd.idom[s] < 0) continue;
    coreach++;
    const ip = bwd.idom[s];
    if (ip >= S) {
      forcedNow++;
      if (G.outMoves[s].length > 1) {
        forcedNowDespiteAlternatives++;
        if (!out.exampleForcedDespiteAlternatives) out.exampleForcedDespiteAlternatives = { state: G.ref.canon(G.states[s]), forced: [...G.moveLabels[ip - S]], alternatives: G.outMoves[s].filter(m => S + m !== ip).map(m => [...G.moveLabels[m]].join('|')) };
      }
    }
    if (flag(s, memoWay, isWay)) withWaypoint++;
    if (flag(s, memoOri, isOri)) withOrientEdge++;
  }
  // label-level mandatory orientation moves (one reverse BFS per label)
  const t3 = performance.now();
  const labels = new Set(); for (const ls of G.moveLabels) for (const l of ls) if (!l.startsWith('escape')) labels.add(l);
  const mandatoryAt = new Int32Array(S); const initialMandatory = []; let edgeImpliesLabelViolations = 0;
  const labelMandatory = new Map();
  for (const L of labels) {
    const seen = new Uint8Array(N), q = [G.goal]; seen[G.goal] = 1;
    for (let i = 0; i < q.length; i++) for (const w of pred[q[i]]) {
      if (seen[w]) continue;
      if (w >= S && G.moveLabels[w - S].has(L) && G.moveLabels[w - S].size === 1) continue;
      seen[w] = 1; q.push(w);
    }
    const set = new Uint8Array(S);
    for (let s = 0; s < S; s++) if (s !== G.goal && bwd.idom[s] >= 0 && !seen[s]) { mandatoryAt[s]++; set[s] = 1; }
    if (set[0]) initialMandatory.push(L);
    labelMandatory.set(L, set);
  }
  // consistency: a post-dominating move with label L must make L label-mandatory at that state
  for (let s = 0; s < S; s++) {
    if (s === G.goal || bwd.idom[s] < 0) continue;
    for (let u = bwd.idom[s]; u !== G.goal; u = bwd.idom[u]) if (u >= S) for (const l of G.moveLabels[u - S]) if (!l.startsWith('escape') && !labelMandatory.get(l)[s]) edgeImpliesLabelViolations++;
  }
  const tLabels = performance.now() - t3;
  let withMandatoryLabel = 0; for (let s = 0; s < S; s++) if (mandatoryAt[s]) withMandatoryLabel++;
  Object.assign(out, {
    coreachable: coreach + 1, deadStates: S - coreach - 1, orientationLabels: labels.size,
    postdom: { forcedNow, forcedNowDespiteAlternatives, withWaypoint, withOrientEdge },
    labelMandatory: { initial: initialMandatory, statesWithMandatoryOrientationLabel: withMandatoryLabel },
    edgeImpliesLabelViolations,
    ms: { build: Number(tBuild.toFixed(2)), chkForward: Number(tFwd.toFixed(2)), chkPostdom: Number(tBwd.toFixed(2)), labels: Number(tLabels.toFixed(2)), total: Number((performance.now() - t0).toFixed(2)) }
  });
  return out;
}

function aggregate(rows) {
  const solv = rows.filter(r => r.solvable && !r.truncated);
  const a = {
    specs: rows.length, solvable: solv.length, unsolvable: rows.filter(r => !r.solvable).length, truncated: rows.filter(r => r.truncated).length,
    maxStates: Math.max(0, ...rows.map(r => r.states)), statesP50: quant(rows.map(r => r.states), 0.5), statesP95: quant(rows.map(r => r.states), 0.95),
    over4000: rows.filter(r => r.states > 4000).length, over20000: rows.filter(r => r.states > 20000).length,
    withOrientationMechanic: solv.filter(r => r.orientationLabels > 0).length,
    withNontrivialGoalDominatorState: solv.filter(r => r.goalDominatorStatesNontrivial > 0).length,
    withGoalDominatorMove: solv.filter(r => r.goalDominatorMoves.length > 0).length,
    withGoalDominatorOrientationMove: solv.filter(r => r.goalDominatorOrientationMoves > 0).length,
    withInitialMandatoryOrientationLabel: solv.filter(r => r.labelMandatory.initial.length > 0).length,
    labelMandatoryButNoDominatorMove: solv.filter(r => r.labelMandatory.initial.length > 0 && r.goalDominatorOrientationMoves === 0).length,
    coreachableStates: 0, deadStates: 0, forcedNow: 0, forcedNowDespiteAlternatives: 0, withWaypoint: 0, withOrientEdge: 0, withMandatoryLabel: 0,
    naiveFullPairs: 0, naiveFullMismatches: 0, naiveGoalPairs: 0, naiveGoalMismatches: 0, edgeImpliesLabelViolations: 0,
    msTotal: 0, msMax: 0, msPerState: null
  };
  let st = 0;
  for (const r of solv) {
    a.coreachableStates += r.coreachable - 1; a.deadStates += r.deadStates;
    a.forcedNow += r.postdom.forcedNow; a.forcedNowDespiteAlternatives += r.postdom.forcedNowDespiteAlternatives;
    a.withWaypoint += r.postdom.withWaypoint; a.withOrientEdge += r.postdom.withOrientEdge;
    a.withMandatoryLabel += r.labelMandatory.statesWithMandatoryOrientationLabel;
    if (r.naiveFull) { a.naiveFullPairs += r.naiveFull.pairs; a.naiveFullMismatches += r.naiveFull.mismatches; }
    if (r.naiveGoal) { a.naiveGoalPairs += r.naiveGoal.pairs; a.naiveGoalMismatches += r.naiveGoal.mismatches; }
    a.edgeImpliesLabelViolations += r.edgeImpliesLabelViolations;
    a.msTotal += r.ms.total; a.msMax = Math.max(a.msMax, r.ms.total); st += r.states;
  }
  a.msTotal = Number(a.msTotal.toFixed(1)); a.msMax = Number(a.msMax.toFixed(1));
  a.msPerState = st ? Number((a.msTotal / st).toFixed(4)) : null;
  const pc = a.coreachableStates;
  a.pctOfNonGoalCoreachable = { forcedNow: pct(a.forcedNow, pc), forcedNowDespiteAlternatives: pct(a.forcedNowDespiteAlternatives, pc), withWaypoint: pct(a.withWaypoint, pc), withOrientEdge: pct(a.withOrientEdge, pc), withMandatoryLabel: pct(a.withMandatoryLabel, pc) };
  // largest solvable instance timing
  const big = solv.slice().sort((x, y) => y.states - x.states)[0];
  if (big) a.largestSolvable = { states: big.states, moves: big.moves, arrows: big.arrows, ms: big.ms };
  return a;
}

function part2() {
  const t0 = performance.now();
  const studio = [];
  for (const ch of Studio.ADVENTURE_CHAPTERS) for (const lv of ch.levels) {
    if (lv.rules !== 2) continue;
    const spec = { ...lv }; delete spec.name;
    const row = analyseRules2(spec);
    const puzzle = M.compile(spec);
    const prodHint = M.createSession(puzzle).hint();
    const solv = M.analyzeSolvability(puzzle, 5000);
    studio.push({ name: lv.name, productionHintAtStart: prodHint, productionAnalyze: { deadEndCount: solv.deadEndCount, exploredStates: solv.exploredStates, truncated: solv.truncated }, ...row });
  }
  const small = [], medium = [];
  let rnd = splitmix32(SMALL_SEED);
  for (let t = 0; t < SMALL_TRIALS; t++) { const spec = randomSpec(rnd); if (!spec) continue; try { M.compile(spec); } catch { continue; } small.push(analyseRules2(spec)); }
  rnd = splitmix32(MEDIUM_SEED);
  for (let t = 0; t < MEDIUM_TRIALS; t++) { const spec = randomSpec(rnd, 8, 7, [6, 7]); if (!spec) continue; try { M.compile(spec); } catch { continue; } medium.push(analyseRules2(spec)); }
  return {
    studio,
    studioSummary: aggregate(studio),
    randomSmall: { generator: 'randomSpec(rnd) n in {4,5}, 2..7 arrows', seed: SMALL_SEED, trials: SMALL_TRIALS, ...aggregate(small) },
    randomMedium: { generator: 'randomSpec(rnd, 8, 7, [6, 7]) 8..14 arrows', seed: MEDIUM_SEED, trials: MEDIUM_TRIALS, ...aggregate(medium) },
    ms: Number((performance.now() - t0).toFixed(1))
  };
}

const t0 = performance.now();
const result = { generatedAt: new Date().toISOString(), node: process.version, caps: { IDEAL_CAP, IDEAL_NAIVE_CAP, NAIVE_FULL_CAP, NAIVE_GOAL_CAP, STATE_CAP }, part1: part1(), part2: part2() };
result.totalMs = Number((performance.now() - t0).toFixed(1));
fs.writeFileSync(path.join(__dirname, 'results_r002_04d_dominators.json'), JSON.stringify(result, null, 1));
const brief = JSON.parse(JSON.stringify(result));
delete brief.part1.perLevel;
console.log(JSON.stringify(brief, null, 1));
