'use strict';
const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const W = require('../app/src/main/assets/workshop.js');

function heapMB() { return Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2)); }

function makeBoards() {
  return {
    small: G.generateBoard(101, { width: 5, height: 5, count: 6, template: 'cascade' }),
    medium: G.generateBoard(202, { width: 10, height: 10, count: 24, template: 'gateway' }),
    large: G.generateBoard(303, { width: 24, height: 24, count: 140, template: 'cascade' }),
    extreme: W.layout(404, { width: 48, height: 48, count: 1152, maxLength: 2 })
  };
}

function benchOccupancyBaseline(boards) {
  const out = {};
  for (const [label, b] of Object.entries(boards)) {
    const t0 = performance.now();
    let checksum = 0;
    const iters = label === 'extreme' ? 80 : label === 'large' ? 400 : 2500;
    for (let k = 0; k < iters; k++) {
      const c = E.compile(b.n, b.arrows);
      checksum += c.blockers[0].length;
    }
    const elapsedMs = performance.now() - t0;
    const t1 = performance.now();
    const live = new Uint8Array(b.arrows.length).fill(1);
    for (let k = 0; k < iters * 5; k++) {
      const id = k % b.arrows.length;
      const hit = b.blockers[id].find(x => live[x]) ?? -1;
      checksum += hit;
    }
    const queryMs = performance.now() - t1;
    out[label] = {
      n: b.n,
      arrows: b.arrows.length,
      compileMsPerBoard: Number((elapsedMs / iters).toFixed(4)),
      queryNsPerCall: Number(((queryMs * 1e6) / (iters * 5)).toFixed(1)),
      checksum
    };
  }
  return out;
}

function benchGraphBaseline(boards) {
  const out = {};
  for (const [label, b] of Object.entries(boards)) {
    const iters = label === 'extreme' ? 40 : label === 'large' ? 200 : 1500;
    const t0 = performance.now();
    let moves = 0;
    for (let k = 0; k < iters; k++) {
      const sol = E.solve(b);
      let s = E.initial(b);
      for (let m = 0; m < Math.min(20, sol.order.length); m++) {
        // Simulating naive per-move solve reconstruction vs cached
        E.solve(b);
        s = E.dispatch(b, s, { seq: s.serial + 1, type: 'attempt', id: sol.order[m] }).state;
        moves++;
      }
    }
    out[label] = { n: b.n, arrows: b.arrows.length, naiveMsPerOp: Number(((performance.now() - t0) / moves).toFixed(4)) };
  }
  return out;
}

function benchGeneratorBaseline() {
  const configs = [
    { name: 'med_20', width: 10, height: 10, count: 20, template: 'cascade', runs: 40 },
    { name: 'large_100', width: 20, height: 20, count: 100, template: 'gateway', runs: 25 },
    { name: 'dense_1152', width: 48, height: 48, count: 1152, template: 'auto', maxLength: 2, runs: 8 }
  ];
  const out = {};
  const heapBefore = heapMB();
  for (const cfg of configs) {
    let ok = 0;
    const t0 = performance.now();
    for (let s = 1; s <= cfg.runs; s++) {
      const b = G.generateBoard(9000 + s, cfg);
      if (b) ok++;
    }
    const ms = performance.now() - t0;
    out[cfg.name] = { runs: cfg.runs, ok, msPerSeed: Number((ms / cfg.runs).toFixed(3)) };
  }
  if (typeof G.getCacheStats === 'function') {
    let hitOk = 0;
    const tCache = performance.now();
    for (let s = 1; s <= 40; s++) {
      const b = G.generateBoard(9000 + s, configs[0]);
      if (b) hitOk++;
    }
    out.cached_med_20 = { runs: 40, ok: hitOk, msPerSeed: Number(((performance.now() - tCache) / 40).toFixed(4)), cacheStats: G.getCacheStats() };
  }
  return { heapBeforeMB: heapBefore, heapAfterMB: heapMB(), configs: out };
}

const boards = makeBoards();
const result = {
  phase: process.argv[2] || 'baseline',
  occupancy: benchOccupancyBaseline(boards),
  graph: benchGraphBaseline(boards),
  generator: benchGeneratorBaseline()
};
if (typeof E.benchmarkRepresentations === 'function') {
  result.representations = E.benchmarkRepresentations(boards);
}
if (typeof E.createIncrementalGraph === 'function') {
  const inc = {};
  for (const [label, b] of Object.entries(boards)) {
    const sol = E.solve(b);
    const iters = label === 'extreme' ? 40 : label === 'large' ? 200 : 1500;
    const t0 = performance.now();
    let ops = 0;
    for (let k = 0; k < iters; k++) {
      const g = E.createIncrementalGraph(b);
      for (let m = 0; m < Math.min(20, sol.order.length); m++) {
        g.remove(sol.order[m]);
        ops++;
      }
    }
    inc[label] = { incMsPerOp: Number(((performance.now() - t0) / ops).toFixed(4)) };
  }
  result.incrementalGraph = inc;
}
console.log(JSON.stringify(result, null, 2));
