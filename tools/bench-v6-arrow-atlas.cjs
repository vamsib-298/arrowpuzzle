'use strict';

const Generator = require('../app/src/main/assets/generator.js');
const Engine = require('../app/src/main/assets/engine.js');
const DNA = require('../app/src/main/assets/dna.js');

const cases = [
  {
    name: 'small_5x5_6',
    config: { width: 5, height: 5, count: 6, template: 'cascade', budget: 480 },
    runs: 60
  },
  {
    name: 'medium_10x10_20',
    config: { width: 10, height: 10, count: 20, template: 'cascade', budget: 600 },
    runs: 60
  },
  {
    name: 'large_24x24_140',
    config: { width: 24, height: 24, count: 140, template: 'cascade', budget: 3200 },
    runs: 40
  },
  {
    name: 'dense_48x48_1152',
    config: { width: 48, height: 48, count: 1152, maxLength: 2, template: 'auto', budget: 25344 },
    runs: 12
  }
];

function percentile(samples, p) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)].toFixed(3));
}

function range(values) {
  return values.length
    ? { min: Math.min(...values), median: percentile(values, 0.5), max: Math.max(...values) }
    : null;
}

const output = {
  node: process.version,
  platform: process.platform,
  method: 'Cold generator cache per seed; performance.now measures generateBoard only; certify witness after stopping timer; nearest-rank percentiles.',
  cases: {}
};

for (const testCase of cases) {
  const samplesMs = [];
  const depths = [];
  const widths = [];
  const openings = [];
  const densities = [];
  const samples = [];
  let certified = 0;
  let invalidWitness = 0;

  for (let i = 0; i < testCase.runs; i++) {
    const seed = 0x6a09e667 + i;
    Generator.clearCandidateCache();
    const trace = {};
    const start = performance.now();
    const board = Generator.generateBoard(seed, testCase.config, trace);
    const elapsedMs = performance.now() - start;
    samplesMs.push(elapsedMs);

    if (!board) {
      samples.push({ seed, ms: Number(elapsedMs.toFixed(3)), attempts: trace.attempts, placed: trace.placed });
      continue;
    }

    const solution = Engine.solve(board);
    if (!solution.solved || !Engine.verifyOrder(board, solution.order)) {
      invalidWitness++;
      samples.push({ seed, ms: Number(elapsedMs.toFixed(3)), attempts: trace.attempts, placed: trace.placed, certified: false });
      continue;
    }

    certified++;
    samples.push({ seed, ms: Number(elapsedMs.toFixed(3)), attempts: trace.attempts, placed: trace.placed, certified: true });
    depths.push(solution.depth);
    openings.push(board.arrows.filter((_, id) => board.blockers[id].length === 0).length);
    densities.push(Number(
      (board.arrows.reduce((cells, path) => cells + path.length, 0) / (board.n * board.n)).toFixed(4)
    ));

    if (board.arrows.length <= 128) {
      const poset = DNA.extract(board).poset;
      if (poset) widths.push(poset.width);
    }
  }

  const latency = {
    p50: percentile(samplesMs, 0.5),
    p95: percentile(samplesMs, 0.95),
    p99: percentile(samplesMs, 0.99),
    max: Number(Math.max(...samplesMs).toFixed(3))
  };
  output.cases[testCase.name] = {
    config: testCase.config,
    runs: testCase.runs,
    certified,
    failedOrInvalid: testCase.runs - certified,
    invalidWitness,
    successRate: Number((certified / testCase.runs).toFixed(4)),
    generationMs: latency,
    slowestSamples: [...samples].sort((a, b) => b.ms - a.ms).slice(0, 5),
    depth: range(depths),
    width: range(widths),
    opening: range(openings),
    occupiedDensity: range(densities)
  };
}

console.log(JSON.stringify(output, null, 2));
