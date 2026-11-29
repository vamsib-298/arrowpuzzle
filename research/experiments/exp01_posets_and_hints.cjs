'use strict';
/**
 * EXP-01 (Poset Theory: Dilworth Width, Hasse Transitive Reduction, Critical-Path Slack,
 * Linear Extension DP) & EXP-02 (Hint Strategy Benchmark) across all 1,000 certified levels.
 * Isolated laboratory experiment — does NOT modify production code.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const G = require('../../app/src/main/assets/generator.js');

const ctx = {};
vm.runInNewContext(
  fs.readFileSync(path.resolve(__dirname, '../../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;',
  ctx
);
const LEVELS = ctx.LEVELS;

/** Compute transitive closure bitsets (using BigInt for arbitrary A) of a DAG in topological order. */
function transitiveClosure(board) {
  const A = board.arrows.length;
  const sol = E.solve(board);
  if (!sol.solved) return null;
  const reach = new Array(A).fill(0n);
  // Reverse topological order: reach[u] = all strict descendants of u
  for (let i = A - 1; i >= 0; i--) {
    const u = sol.order[i];
    let mask = 0n;
    for (const v of board.unlocks[u]) {
      mask |= (1n << BigInt(v)) | reach[v];
    }
    reach[u] = mask;
  }
  return { order: sol.order, reach };
}

/**
 * Dilworth's Theorem (1950) + Konig/Hopcroft-Karp (1973):
 * Width w(P) = |V| - maxMatching(split bipartite graph of transitive closure).
 */
function dilworthWidth(board, tc) {
  const A = board.arrows.length;
  const adj = Array.from({ length: A }, (_, u) => {
    const list = [];
    let m = tc.reach[u];
    for (let v = 0; v < A; v++) {
      if ((m >> BigInt(v)) & 1n) list.push(v);
    }
    return list;
  });
  const pairU = new Int32Array(A).fill(-1);
  const pairV = new Int32Array(A).fill(-1);
  const dist = new Int32Array(A);
  const queue = new Int32Array(A);

  function bfs() {
    let head = 0, tail = 0;
    let foundAug = false;
    for (let u = 0; u < A; u++) {
      if (pairU[u] === -1) { dist[u] = 0; queue[tail++] = u; }
      else dist[u] = -1;
    }
    while (head < tail) {
      const u = queue[head++];
      for (const v of adj[u]) {
        const pu = pairV[v];
        if (pu === -1) foundAug = true;
        else if (dist[pu] === -1) {
          dist[pu] = dist[u] + 1;
          queue[tail++] = pu;
        }
      }
    }
    return foundAug;
  }

  function dfs(u) {
    for (const v of adj[u]) {
      const pu = pairV[v];
      if (pu === -1 || (dist[pu] === dist[u] + 1 && dfs(pu))) {
        pairU[u] = v;
        pairV[v] = u;
        return true;
      }
    }
    dist[u] = -1;
    return false;
  }

  let matching = 0;
  while (bfs()) {
    for (let u = 0; u < A; u++) {
      if (pairU[u] === -1 && dfs(u)) matching++;
    }
  }
  return A - matching;
}

/**
 * Aho-Garey-Ullman (1972) Transitive Reduction (Hasse diagram) for a DAG:
 * Edge (u -> v) is a Hasse cover edge iff no intermediate w exists with u -> w and w ->* v.
 */
function hasseReduction(board, tc) {
  const A = board.arrows.length;
  let totalEdges = 0, coverEdges = 0;
  const reducedUnlocks = Array.from({ length: A }, () => []);
  for (let u = 0; u < A; u++) {
    let indirect = 0n;
    for (const w of board.unlocks[u]) indirect |= tc.reach[w];
    for (const v of board.unlocks[u]) {
      totalEdges++;
      if (!((indirect >> BigInt(v)) & 1n)) {
        coverEdges++;
        reducedUnlocks[u].push(v);
      }
    }
  }
  return { totalEdges, coverEdges, redundantEdges: totalEdges - coverEdges, reducedUnlocks };
}

/** Critical-path analysis (CPM: earliest start, latest start, total float/slack, critical fraction). */
function criticalPathAnalysis(board, order) {
  const A = board.arrows.length;
  const es = new Int32Array(A); // earliest removal layer (0-based)
  for (const u of order) {
    for (const v of board.unlocks[u]) {
      if (es[u] + 1 > es[v]) es[v] = es[u] + 1;
    }
  }
  let maxDepth = 0;
  for (let i = 0; i < A; i++) if (es[i] > maxDepth) maxDepth = es[i];
  const ls = new Int32Array(A).fill(maxDepth);
  for (let i = A - 1; i >= 0; i--) {
    const u = order[i];
    for (const v of board.unlocks[u]) {
      if (ls[v] - 1 < ls[u]) ls[u] = ls[v] - 1;
    }
  }
  let criticalNodes = 0, slackSum = 0;
  const slack = new Int32Array(A);
  for (let i = 0; i < A; i++) {
    slack[i] = ls[i] - es[i];
    slackSum += slack[i];
    if (slack[i] === 0) criticalNodes++;
  }
  return {
    height: maxDepth + 1,
    criticalNodes,
    criticalFraction: criticalNodes / A,
    meanSlack: slackSum / A,
    es, ls, slack
  };
}

/** Exact count of linear extensions e(P) via order-ideal bitmask DP (bounded to A <= 16). */
function countLinearExtensions(board) {
  const A = board.arrows.length;
  if (A > 16) return null;
  const blockerMask = new Int32Array(A);
  for (let i = 0; i < A; i++) {
    let m = 0;
    for (const b of board.blockers[i]) m |= (1 << b);
    blockerMask[i] = m;
  }
  const N = 1 << A;
  const dp = new Float64Array(N); // exact up to 2^53 (~9e15, A<=16 has 16! ~ 2.09e13)
  dp[0] = 1;
  for (let mask = 0; mask < N; mask++) {
    const ways = dp[mask];
    if (ways === 0) continue;
    for (let i = 0; i < A; i++) {
      if ((mask & (1 << i)) === 0 && (blockerMask[i] & mask) === blockerMask[i]) {
        dp[mask | (1 << i)] += ways;
      }
    }
  }
  return dp[N - 1];
}

// --- EXP-01A: Run Poset Analysis on all 1,000 levels ---
const tPosetStart = performance.now();
let totalEdgesAll = 0, coverEdgesAll = 0, redundantEdgesAll = 0;
let widthSum = 0, heightSum = 0, critFracSum = 0, slackSumAll = 0;
let exactExtCounted = 0, minLogExt = Infinity, maxLogExt = -Infinity;
const widthByTier = { 0: [], 1: [], 2: [], 3: [], 4: [] };
const heightByTier = { 0: [], 1: [], 2: [], 3: [], 4: [] };
const redundantRateByTier = { 0: [], 1: [], 2: [], 3: [], 4: [] };

for (let i = 0; i < LEVELS.length; i++) {
  const lvl = LEVELS[i];
  const b = E.compile(lvl.n, lvl.paths);
  const tc = transitiveClosure(b);
  const w = dilworthWidth(b, tc);
  const hasse = hasseReduction(b, tc);
  const cpm = criticalPathAnalysis(b, tc.order);
  totalEdgesAll += hasse.totalEdges;
  coverEdgesAll += hasse.coverEdges;
  redundantEdgesAll += hasse.redundantEdges;
  widthSum += w;
  heightSum += cpm.height;
  critFracSum += cpm.criticalFraction;
  slackSumAll += cpm.meanSlack;
  const tier = lvl.tier ?? 0;
  widthByTier[tier].push(w);
  heightByTier[tier].push(cpm.height);
  redundantRateByTier[tier].push(hasse.totalEdges ? hasse.redundantEdges / hasse.totalEdges : 0);

  if (b.arrows.length <= 14 && i < 150) {
    const ext = countLinearExtensions(b);
    if (ext !== null) {
      exactExtCounted++;
      const lg = Math.log10(ext);
      if (lg < minLogExt) minLogExt = lg;
      if (lg > maxLogExt) maxLogExt = lg;
    }
  }
}
const posetMs = performance.now() - tPosetStart;

// --- EXP-01B: Benchmark Hasse Transitive Reduction cost vs IncrementalGraph savings ---
function benchHasseRuntime() {
  const configs = [
    ['small_6x6_9', 6, 9],
    ['med_10x10_20', 10, 20],
    ['large_20x20_90', 20, 90],
    ['extreme_32x32_280', 32, 280]
  ];
  const rows = [];
  for (const [label, n, count] of configs) {
    const b = G.generateBoard(777, { width: n, height: n, count, template: 'cascade', cache: false });
    if (!b) continue;
    const t0 = performance.now();
    const tc = transitiveClosure(b);
    const hasse = hasseReduction(b, tc);
    const reduceMs = performance.now() - t0;

    // Build reduced board copy for IncrementalGraph
    const reducedBlockers = Array.from({ length: b.arrows.length }, () => []);
    hasse.reducedUnlocks.forEach((vs, u) => vs.forEach(v => reducedBlockers[v].push(u)));
    const bReduced = { ...b, blockers: reducedBlockers, unlocks: hasse.reducedUnlocks };

    const reps = 200;
    const tRaw = performance.now();
    for (let r = 0; r < reps; r++) {
      const ig = E.createIncrementalGraph(b);
      for (const id of tc.order) ig.remove(id);
    }
    const rawPlayMs = (performance.now() - tRaw) / reps;

    const tRed = performance.now();
    for (let r = 0; r < reps; r++) {
      const ig = E.createIncrementalGraph(bReduced);
      for (const id of tc.order) ig.remove(id);
    }
    const redPlayMs = (performance.now() - tRed) / reps;

    rows.push({
      label, n, arrows: b.arrows.length,
      totalEdges: hasse.totalEdges, coverEdges: hasse.coverEdges,
      redundantPct: Number((100 * hasse.redundantEdges / Math.max(1, hasse.totalEdges)).toFixed(2)),
      reduceCostMs: Number(reduceMs.toFixed(4)),
      rawFullPlayMs: Number(rawPlayMs.toFixed(5)),
      reducedFullPlayMs: Number(redPlayMs.toFixed(5)),
      breakEvenPlays: rawPlayMs > redPlayMs ? Math.ceil(reduceMs / (rawPlayMs - redPlayMs)) : Infinity
    });
  }
  return rows;
}

// --- EXP-02: Hint Strategy Comparison on all 1,000 levels ---
function remainingHeights(board, live) {
  const A = board.arrows.length;
  const h = new Int32Array(A); // height[u] = longest directed path starting at u in remaining live DAG
  const indeg = new Int32Array(A);
  for (let u = 0; u < A; u++) if (live[u]) {
    for (const v of board.unlocks[u]) if (live[v]) indeg[v]++;
  }
  const order = [];
  for (let u = 0; u < A; u++) if (live[u] && indeg[u] === 0) order.push(u);
  for (let i = 0; i < order.length; i++) {
    const u = order[i];
    for (const v of board.unlocks[u]) if (live[v] && --indeg[v] === 0) order.push(v);
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const u = order[i];
    let best = 1;
    for (const v of board.unlocks[u]) if (live[v] && h[v] + 1 > best) best = h[v] + 1;
    h[u] = best;
  }
  return h;
}

function pickHintBaseline(board, live) {
  let best = -1, score = -1;
  for (let id = 0; id < live.length; id++) {
    if (!live[id] || !board.blockers[id].every(b => !live[b])) continue;
    let unlocks = 0;
    for (const next of board.unlocks[id]) {
      if (live[next] && board.blockers[next].every(b => b === id || !live[b])) unlocks++;
    }
    if (unlocks > score) { score = unlocks; best = id; }
  }
  return best;
}

function pickHintCriticalTiebreak(board, live) {
  const heights = remainingHeights(board, live);
  let best = -1, bestUnlocks = -1, bestHeight = -1;
  for (let id = 0; id < live.length; id++) {
    if (!live[id] || !board.blockers[id].every(b => !live[b])) continue;
    let unlocks = 0;
    for (const next of board.unlocks[id]) {
      if (live[next] && board.blockers[next].every(b => b === id || !live[b])) unlocks++;
    }
    const h = heights[id];
    if (unlocks > bestUnlocks || (unlocks === bestUnlocks && h > bestHeight)) {
      bestUnlocks = unlocks;
      bestHeight = h;
      best = id;
    }
  }
  return best;
}

function pickHintPureCritical(board, live) {
  const heights = remainingHeights(board, live);
  let best = -1, bestHeight = -1, bestUnlocks = -1;
  for (let id = 0; id < live.length; id++) {
    if (!live[id] || !board.blockers[id].every(b => !live[b])) continue;
    let unlocks = 0;
    for (const next of board.unlocks[id]) {
      if (live[next] && board.blockers[next].every(b => b === id || !live[b])) unlocks++;
    }
    const h = heights[id];
    if (h > bestHeight || (h === bestHeight && unlocks > bestUnlocks)) {
      bestHeight = h;
      bestUnlocks = unlocks;
      best = id;
    }
  }
  return best;
}

function pickHintTwoStep(board, live) {
  let best = -1, bestScore = -1;
  for (let id = 0; id < live.length; id++) {
    if (!live[id] || !board.blockers[id].every(b => !live[b])) continue;
    let u1 = 0, u2 = 0;
    for (const next of board.unlocks[id]) {
      if (live[next] && board.blockers[next].every(b => b === id || !live[b])) {
        u1++;
        for (const n2 of board.unlocks[next]) if (live[n2]) u2++;
      }
    }
    const sc = u1 * 10 + u2;
    if (sc > bestScore) { bestScore = sc; best = id; }
  }
  return best;
}

function evalHintPolicy(name, fn, boards) {
  let totalCalls = 0, breakthroughs = 0, singletonMovesWhileLockedExists = 0, midDepthSum = 0, cleanupLenSum = 0;
  const t0 = performance.now();
  for (const b of boards) {
    const A = b.arrows.length;
    const live = new Array(A).fill(true);
    let rem = A;
    const availPerMove = [];
    for (let step = 0; step < A; step++) {
      let legalCount = 0;
      for (let i = 0; i < A; i++) if (live[i] && b.blockers[i].every(x => !live[x])) legalCount++;
      availPerMove.push(legalCount);
      const id = fn(b, live);
      totalCalls++;
      let imm = 0;
      for (const nxt of b.unlocks[id]) if (live[nxt] && b.blockers[nxt].every(x => x === id || !live[x])) imm++;
      if (imm >= 2) breakthroughs++;
      const hasLiveDesc = b.unlocks[id].some(nxt => live[nxt]);
      if (!hasLiveDesc && legalCount < rem) singletonMovesWhileLockedExists++;
      live[id] = false;
      rem--;
      if (step === Math.floor(A / 2)) {
        const hs = remainingHeights(b, live);
        let mh = 0;
        for (let i = 0; i < A; i++) if (live[i] && hs[i] > mh) mh = hs[i];
        midDepthSum += mh;
      }
    }
    let cleanup = 0;
    for (let j = A - 1; j >= 0 && availPerMove[j] === A - j; j--) cleanup++;
    cleanupLenSum += cleanup;
  }
  const ms = performance.now() - t0;
  return {
    policy: name,
    boards: boards.length,
    totalCalls,
    usPerCall: Number(((ms * 1000) / totalCalls).toFixed(2)),
    breakthroughs,
    wastedLeafHintsBeforeUnlocks: singletonMovesWhileLockedExists,
    meanMidgameRemainingDepth: Number((midDepthSum / boards.length).toFixed(3)),
    meanCleanupTailLength: Number((cleanupLenSum / boards.length).toFixed(3))
  };
}

const sampleBoards = LEVELS.map(l => E.compile(l.n, l.paths));
const hintBench = [
  evalHintPolicy('baseline_immediate_unlocks', pickHintBaseline, sampleBoards),
  evalHintPolicy('critical_path_tiebreak', pickHintCriticalTiebreak, sampleBoards),
  evalHintPolicy('pure_critical_path', pickHintPureCritical, sampleBoards),
  evalHintPolicy('two_step_unlock', pickHintTwoStep, sampleBoards)
];

const mean = arr => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)) : 0;
const report = {
  exp01_poset_corpus_1000: {
    levels: LEVELS.length,
    computeMs: Number(posetMs.toFixed(1)),
    totalEdges: totalEdgesAll,
    hasseCoverEdges: coverEdgesAll,
    redundantTransitiveEdges: redundantEdgesAll,
    redundantEdgeSharePct: Number((100 * redundantEdgesAll / Math.max(1, totalEdgesAll)).toFixed(2)),
    meanDilworthWidth: Number((widthSum / LEVELS.length).toFixed(3)),
    meanPosetHeight: Number((heightSum / LEVELS.length).toFixed(3)),
    meanCriticalFraction: Number((critFracSum / LEVELS.length).toFixed(3)),
    meanSlack: Number((slackSumAll / LEVELS.length).toFixed(3)),
    exactLinearExtSampled: exactExtCounted,
    exactLinearExtLog10Range: [Number(minLogExt.toFixed(2)), Number(maxLogExt.toFixed(2))],
    byTier: Object.fromEntries([0, 1, 2, 3, 4].map(t => [
      'tier_' + t,
      {
        count: widthByTier[t].length,
        meanWidth: mean(widthByTier[t]),
        meanHeight: mean(heightByTier[t]),
        meanRedundantEdgePct: Number((mean(redundantRateByTier[t]) * 100).toFixed(2))
      }
    ]))
  },
  exp01_hasse_runtime_tradeoff: benchHasseRuntime(),
  exp02_hint_policies_1000: hintBench
};

fs.writeFileSync(path.join(__dirname, 'results_exp01_exp02.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
