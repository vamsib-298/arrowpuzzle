'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const Campaign = require('../app/src/main/assets/campaign.js');
const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const D = require('../app/src/main/assets/dna.js');
const { canonical } = require('./content.cjs');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'docs', 'testing', 'evidence', 'v5', 'campaign-generation.json');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sha = text => createHash('sha256').update(text).digest('hex');
const catalogFile = 'app/src/main/assets/levels.js';
const inputs = ['tools/measure-campaign.cjs', 'tools/content.cjs',
  ...['campaign', 'generator', 'engine', 'dna'].map(name => `app/src/main/assets/${name}.js`), catalogFile];
const levels = JSON.parse(vm.runInNewContext(read(catalogFile) + ';JSON.stringify(LEVELS)'));
const u32 = 2n ** 32n, unsafe = 2n ** 53n, u64 = 2n ** 64n, last = 10n ** 60n;
const bands = [2000n, 10000n, 100000n, 1000000n, u32, unsafe, u64, last];
const anchors = new Set([1n, 10n, 50n, 100n, 500n, 1000n, 1001n, 2000n, 2001n, 10000n, 10001n,
  100000n, 1000000n, ...[u32, unsafe].flatMap(b => [b - 1n, b, b + 1n, b + 2n]), u64, u64 + 1n, 10n ** 30n, last]);
const round = value => Number(value.toFixed(3));

function samplingPlan() {
  const rows = new Set(anchors);
  for (let l = 1n; l <= 1000n; l++) rows.add(l);
  let base = 1000n;
  for (const end of bands) {
    const blocks = (end - base) / 8n;
    for (let bin = 0n; bin < 32n; bin++) {
      const lo = blocks * bin / 32n, hi = blocks * (bin + 1n) / 32n;
      const random = BigInt('0x' + sha(`classic-v1:${base}:${bin}`));
      const block = lo + ((hi - lo) * random >> 256n);
      for (let j = 1n; j <= 8n; j++) rows.add(base + block * 8n + j);
    }
    base = end;
  }
  return [...rows].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

// Independent rules-1 certificate checker: takes only dimensions, paths and a claimed order.
// No production ray, dependency graph, solver, dispatch, or legality predicate.
function replay(n, paths, order) {
  assert.ok(Number.isInteger(n) && n >= 2 && n <= 48 && paths.length > 0);
  assert.equal(order.length, paths.length, 'incomplete witness');
  const grid = new Int32Array(n * n).fill(-1);
  const steps = paths.map((p, id) => {
    assert.ok(p.length >= 2);
    let dx, dy;
    for (const [j, c] of p.entries()) {
      assert.ok(Number.isInteger(c) && c >= 0 && c < grid.length && grid[c] === -1, 'invalid occupancy');
      grid[c] = id;
      if (j) {
        dx = c % n - p[j - 1] % n;
        dy = Math.floor(c / n) - Math.floor(p[j - 1] / n);
        assert.equal(Math.abs(dx) + Math.abs(dy), 1, 'disconnected path');
      }
    }
    return [dx, dy];
  });
  for (const id of order) {
    assert.ok(Number.isInteger(id) && id >= 0 && id < paths.length && grid[paths[id][0]] === id, 'not a live arrow');
    const head = paths[id].at(-1), [dx, dy] = steps[id];
    for (let x = head % n + dx, y = Math.floor(head / n) + dy;
      x >= 0 && y >= 0 && x < n && y < n; x += dx, y += dy) {
      assert.equal(grid[n * y + x], -1, 'blocked escape ray');
    }
    for (const cell of paths[id]) grid[cell] = -1;
  }
  assert.ok(grid.every(c => c === -1), 'board not cleared');
}

function stats(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const q = f => round(sorted[Math.ceil(sorted.length * f) - 1]);
  return { min: round(sorted[0]), p50: q(0.5), p95: q(0.95), max: q(1) };
}
function groups(rows, key, summarize) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(r);
  }
  return Object.fromEntries([...map].map(([k, rs]) => [k, summarize(rs)]));
}
const metrics = ['side', 'arrows', 'depth', 'width', 'opening', 'density', 'cleanupRatio'];
const summary = rs => ({ count: rs.length, ...Object.fromEntries(metrics.map(k => [k, stats(rs.map(r => r[k]))])) });
function repeats(rows, key) {
  const seen = new Map(), examples = [];
  let repeated = 0;
  for (const row of rows) {
    if (seen.has(row[key])) {
      repeated++;
      if (examples.length < 5) examples.push([seen.get(row[key]), row.level]);
    } else seen.set(row[key], row.level);
  }
  return { distinct: seen.size, repeated, examples };
}

function load(l) {
  const level = String(l), index = Campaign.fromLevel(level);
  assert.equal(BigInt(index), l - 1n);
  assert.equal(Campaign.level(index), level);
  const before = performance.now();
  if (l <= 1000n) {
    const entry = levels[index], board = E.compile(entry.n, entry.paths);
    return { board, source: 'catalog', id: entry.id, order: entry.solution, ms: performance.now() - before };
  }
  const spec = Campaign.describe(index), { board, source } = Campaign.generate(spec, levels);
  const ms = performance.now() - before;
  assert.ok(source === 'generated' || source === 'packaged');
  assert.ok(Number.isInteger(spec.fallbackIndex) && spec.fallbackIndex >= 0 && spec.fallbackIndex < levels.length);
  let order;
  if (source === 'packaged') {
    const backup = levels[spec.fallbackIndex];
    assert.equal(board.n, backup.n);
    assert.deepEqual(board.arrows, backup.paths);
    order = backup.solution;
  } else {
    assert.equal(board.n, spec.config.n);
    assert.equal(board.arrows.length, spec.config.count);
    order = E.solve(board).order;
  }
  return { board, source, spec, id: spec.id, order, ms };
}

function measure() {
  assert.equal(Campaign.packaged, 1000);
  assert.equal(levels.length, Campaign.packaged);
  const fixture = [[0, 1], [2, 5]];
  replay(3, fixture, [1, 0]);
  assert.throws(() => replay(3, fixture, [0, 1]), /blocked escape ray/);
  assert.throws(() => replay(3, fixture, [1, 1]), /not a live arrow/);
  assert.throws(() => replay(3, fixture, [1]), /incomplete witness/);

  const plan = samplingPlan(), rows = [], ids = new Set(), digest = createHash('sha256');
  for (const l of plan) {
    try {
      const { board, source, spec, id, order, ms } = load(l);
      assert.ok(!ids.has(id), 'duplicate level identity');
      ids.add(id);
      replay(board.n, board.arrows, order);
      const d = D.extract(board), exact = sha(JSON.stringify([board.n, board.arrows]));
      assert.ok(d.solved && d.poset.height === d.depth);
      const identity = sha(JSON.stringify([String(l), id, spec ?? null, source, exact, order]));
      digest.update(identity + '\n');
      rows.push({ level: String(l), id, source, ...(spec ? { seed: spec.seed, template: spec.config.template } : {}),
        ...(source === 'packaged' ? { fallbackLevel: spec.fallbackIndex + 1 } : {}),
        band: spec ? 'to-' + bands.find(end => l <= end) : 'catalog',
        side: board.n, arrows: d.arrows, depth: d.depth, width: d.poset.width,
        opening: d.availablePerMove[0], density: round(d.density), cleanupRatio: round(d.endgame.cleanupRatio),
        exact, equivalent: sha(canonical(board)), structure: d.structuralSignature, identity, ms });
    } catch (error) {
      throw new Error(`Level ${l}: ${error.message}`, { cause: error });
    }
  }
  const generated = rows.filter(r => r.source !== 'catalog');
  for (const row of generated) {
    G.clearCandidateCache();
    const { board, source, id, spec, order } = load(BigInt(row.level));
    const exact = sha(JSON.stringify([board.n, board.arrows]));
    assert.equal(sha(JSON.stringify([row.level, id, spec, source, exact, order])), row.identity,
      `cold regeneration mismatch at ${row.level}`);
  }

  const counts = rs => groups(rs, 'source', xs => xs.length);
  return {
    measurement: {
      schema: 1, inputSha256LF: Object.fromEntries(inputs.map(p => [p, sha(read(p).replace(/\r\n/g, '\n'))])),
      plan: { catalogCensus: 1000, generatedBandUpperInclusive: bands.map(String), binsPerBand: 32, slotsPerBin: 8,
        explicitLevels: [...anchors].map(String) },
      witnesses: rows.length, witnessMoves: rows.reduce((a, r) => a + r.arrows, 0),
      coldRegenerations: generated.length, sources: counts(rows),
      packagedFallbacks: generated.filter(r => r.source === 'packaged').map(r => ({
        level: r.level, seed: r.seed, template: r.template, catalogLevel: r.fallbackLevel, catalogId: levels[r.fallbackLevel - 1].id
      })),
      sampleSha256: digest.digest('hex'), catalog: summary(rows.filter(r => r.source === 'catalog')),
      continuation: summary(generated), byContinuationBand: groups(generated, 'band', summary),
      byRequestedTemplate: groups(generated, 'template', summary),
      duplicates: { exact: repeats(rows, 'exact'), equivalent: repeats(rows, 'equivalent'),
        structuralSignature: repeats(rows, 'structure'), continuationSeed: repeats(generated, 'seed') },
      representatives: rows.filter(r => anchors.has(BigInt(r.level))).map(r => ({
        level: r.level, id: r.id, source: r.source, ...(r.template ? { seed: r.seed, template: r.template } : {}),
        ...Object.fromEntries(metrics.map(k => [k, r[k]])), orderedLayoutSha256: r.exact
      }))
    },
    observation: {
      node: process.version, platform: process.platform, arch: process.arch,
      firstPassMillisecondsByBand: groups(rows, 'band', rs => stats(rs.map(r => r.ms))),
      continuationMilliseconds: stats(generated.map(r => r.ms)),
      representativeMilliseconds: Object.fromEntries(rows.filter(r => anchors.has(BigInt(r.level))).map(r => [r.level, round(r.ms)]))
    }
  };
}

const mode = process.argv[2] ?? '--check';
assert.ok(process.argv.length <= 3 && ['--check', '--write'].includes(mode), 'use --check or --write');
const report = measure();
if (mode === '--write') fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
else assert.deepEqual(report.measurement, JSON.parse(fs.readFileSync(output, 'utf8')).measurement);
console.log(`${mode}: ${report.measurement.witnesses} verified; ${report.measurement.coldRegenerations} ` +
  `cold regenerations matched; sample SHA-256 ${report.measurement.sampleSha256}`);
