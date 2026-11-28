'use strict';
/**
 * A003-03.02 Generation Strategy Comparison Benchmark:
 * 1) Random/Balanced single-shot (G.generateBoard)
 * 2) Graph-First Serpentine Dependency Layout (Workshop.layout)
 * 3) Reverse Construction + Bounded Mutation (G.generateBoard + Workshop.mutate)
 * 4) MAP-Elites Diversity Archive Search across (depthBin, openingBin)
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const G = require('../app/src/main/assets/generator.js');
const W = require('../app/src/main/assets/workshop.js');

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))].toFixed(3));
}

function summarize(name, results, mapBins) {
  const ok = results.filter(r => r.solved);
  const times = results.map(r => r.ms);
  const mean = a => a.length ? Number((a.reduce((s, v) => s + v, 0) / a.length).toFixed(4)) : 0;
  const fails = {};
  for (const r of results) if (!r.solved) fails[r.reason] = (fails[r.reason] || 0) + 1;
  return {
    strategy: name,
    trials: results.length,
    solvedCount: ok.length,
    solveRate: Number((ok.length / results.length).toFixed(3)),
    p50Ms: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    meanQuality: mean(ok.map(r => r.quality)),
    meanComplexity: mean(ok.map(r => r.complexity)),
    meanSpacing: mean(ok.map(r => r.spacing)),
    meanDepth: mean(ok.map(r => r.depth)),
    meanClutterDevice: mean(ok.map(r => r.deviceClutter)),
    mapElitesBinsCovered: mapBins ? mapBins.size : undefined,
    mapElitesCoveragePct: mapBins ? Number(((mapBins.size / 16) * 100).toFixed(1)) : undefined,
    failureReasons: fails
  };
}

function recordOk(b, ms) {
  const q = D.scoreQuality(b, null);
  const dev = D.diagnoseUsability(b, 390).device;
  return {
    solved: q.valid,
    reason: q.valid ? null : (q.hardReasons[0] || 'invalid'),
    ms,
    quality: q.quality,
    complexity: q.subscores.complexity,
    spacing: q.subscores.spacingAndTouch,
    depth: q.dna.depth,
    opening: q.dna.initialLegalRatio,
    deviceClutter: dev.clutterScore
  };
}

function binKey(depth, opening) {
  const dBin = Math.min(3, Math.max(0, Math.floor((depth - 2) / 2)));
  const oBin = Math.min(3, Math.max(0, Math.floor(opening * 4)));
  return dBin + ':' + oBin;
}

function run() {
  const n = 10, count = 15, trials = 30;
  const rRandom = [], rGraph = [], rMutate = [], rMap = [];
  const binsRandom = new Set(), binsGraph = new Set(), binsMutate = new Set(), binsMap = new Map();

  for (let i = 0; i < trials; i++) {
    const seed = 91000 + i * 97;

    // 1. Random single-shot generation
    let t0 = performance.now();
    const b1 = G.generateBoard(seed, { width: n, height: n, count, maxLength: 5, template: 'balanced', budget: 480 });
    let t1 = performance.now();
    if (b1 && E.solve(b1).solved) {
      const m = recordOk(b1, t1 - t0);
      rRandom.push(m);
      binsRandom.add(binKey(m.depth, m.opening));
    } else rRandom.push({ solved: false, reason: b1 ? 'unsolved' : 'budget_exhausted', ms: t1 - t0 });

    // 2. Graph-First Serpentine Dependency Layout
    t0 = performance.now();
    const b2 = W.layout(seed, { width: n, height: n, count, maxLength: 5 });
    t1 = performance.now();
    if (b2 && E.solve(b2).solved) {
      const m = recordOk(b2, t1 - t0);
      rGraph.push(m);
      binsGraph.add(binKey(m.depth, m.opening));
    } else rGraph.push({ solved: false, reason: 'capacity_or_invalid', ms: t1 - t0 });

    // 3. Reverse Construction + Bounded Mutation (cascading template + mutant polish)
    t0 = performance.now();
    const b3Base = G.generateBoard(seed, { width: n, height: n, count, maxLength: 5, template: i % 2 ? 'cascade' : 'knot', budget: 520 });
    const b3Mut = b3Base ? W.mutate(b3Base, (seed ^ 0x517cc1b7) >>> 0) : null;
    const b3 = b3Mut && D.scoreQuality(b3Mut).quality >= D.scoreQuality(b3Base).quality ? b3Mut : b3Base;
    t1 = performance.now();
    if (b3 && E.solve(b3).solved) {
      const m = recordOk(b3, t1 - t0);
      rMutate.push(m);
      binsMutate.add(binKey(m.depth, m.opening));
    } else rMutate.push({ solved: false, reason: 'budget_exhausted', ms: t1 - t0 });

    // 4. MAP-Elites Diversity Archive Search (6 candidates per trial, storing bin elites)
    t0 = performance.now();
    let bestCand = null, bestScore = -1;
    for (let k = 0; k < 6; k++) {
      const s = (seed + Math.imul(k + 1, 2654435761)) >>> 0;
      const tpls = ['breather', 'gateway', 'cascade', 'knot', 'maze', 'spiral'];
      const c = G.generateBoard(s, { width: n, height: n, count, maxLength: 6, template: tpls[k], budget: 520 });
      if (!c) continue;
      const cm = recordOk(c, 0);
      if (!cm.solved) continue;
      const bk = binKey(cm.depth, cm.opening);
      const prev = binsMap.get(bk);
      if (!prev || cm.quality > prev.quality) binsMap.set(bk, { quality: cm.quality, board: c });
      if (cm.quality > bestScore) { bestScore = cm.quality; bestCand = c; }
    }
    t1 = performance.now();
    if (bestCand) {
      rMap.push(recordOk(bestCand, t1 - t0));
    } else rMap.push({ solved: false, reason: 'no_elite_found', ms: t1 - t0 });
  }

  const out = {
    gridSize: n,
    arrowCount: count,
    trialsPerStrategy: trials,
    strategies: [
      summarize('random_single_shot', rRandom, binsRandom),
      summarize('graph_first_serpentine_layout', rGraph, binsGraph),
      summarize('reverse_construction_plus_mutation', rMutate, binsMutate),
      summarize('map_elites_diversity_archive', rMap, new Set(binsMap.keys()))
    ]
  };
  const outPath = path.resolve(__dirname, '../docs/level-generation/GENERATION_BENCHMARK_003.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

if (require.main === module) run();
