'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Campaign = require('../app/src/main/assets/campaign.js');
const Engine = require('../app/src/main/assets/engine.js');
const Generator = require('../app/src/main/assets/generator.js');
const Journal = require('../app/src/main/assets/journal.js');
const { background } = require('../app/src/main/assets/workshop.js');
const levels = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/src/main/assets/levels.js'), 'utf8') + ';LEVELS');
const sha = text => createHash('sha256').update(text).digest('hex');

test('preserves the 1,000 catalog records except their corrected generator label', () => {
  const content = levels.map(({ generatorVersion, ...rest }) => rest);
  assert.equal(levels.length, Campaign.packaged);
  // SHA-256 of these serialized records at c7cf9c8, not a hash of generated replacements.
  assert.equal(sha(JSON.stringify(content)), '10f28188aa1f7fd8e9b04cc77a0fdb7fece4c012068cdee93793b9d3a9e0f66a');
});

test('Next and JSON saves stay exact across numeric boundaries, including seed collisions', () => {
  for (const text of ['1', '999', '1000', '4294967295', '4294967296', '9007199254740991',
    '9007199254740992', '9007199254740993', '9'.repeat(80)]) {
    const index = Campaign.fromLevel(text);
    assert.ok(Campaign.validIndex(index));
    assert.equal(typeof index, BigInt(text) - 1n <= BigInt(Number.MAX_SAFE_INTEGER) ? 'number' : 'string');
    assert.equal(Campaign.level(JSON.parse(JSON.stringify(index))), text);
    assert.equal(Campaign.level(Campaign.next(index)), String(BigInt(text) + 1n));
  }
  for (const invalid of [-1, 1.5, 2 ** 53, '01', '1000', '1e100', '']) assert.equal(Campaign.validIndex(invalid), false);
  assert.equal(Campaign.fromLevel('0001001'), 1000);
  for (const invalid of [2 ** 53, '0', '-1', '1.5', '1e3', '']) assert.throws(() => Campaign.fromLevel(invalid), /whole puzzle number/);
  const a = Campaign.describe(3799018846), b = Campaign.describe(140357111);
  assert.equal(a.seed, b.seed);
  assert.notEqual(a.id, b.id);
});

test('puzzle 1001 pins its revision; exhaustion uses only the designated checked witness', () => {
  const spec = Campaign.describe(1000);
  const normal = Campaign.generate(spec, levels);
  assert.equal(normal.source, 'generated');
  assert.equal(sha(Journal.signature(normal.board)), 'b1cb711d922f0f2acd5e65f7ebe7d088900dd1fa0416c499cb64b9a70787e012');
  const exhausted = { ...spec, config: { ...spec.config, budget: 0, allowDenseFallback: false } };
  const fallback = Campaign.generate(exhausted, levels);
  assert.equal(fallback.source, 'packaged');
  assert.equal(JSON.stringify(fallback.board.arrows), JSON.stringify(levels[spec.fallbackIndex].paths));
  assert.ok(Engine.verifyOrder(fallback.board, levels[spec.fallbackIndex].solution));
  assert.throws(() => Campaign.generate(exhausted, { [spec.fallbackIndex]: { ...levels[spec.fallbackIndex], solution: [] } }), /Invalid campaign fallback/);
});

test('generator and background caches do not alias masks, budgets or unsupported revisions', async () => {
  const n = 8, a = Generator.maskCells(n, n, 'steps');
  const b = a.map(c => Math.floor(c / n) * n + n - 1 - c % n);
  const cfg = { n, count: 6, mask: a };
  const original = await background.requestAsync(77, cfg);
  const mirrored = await background.requestAsync(77, { ...cfg, mask: b });
  assert.equal(original.status, 'ok');
  assert.equal(mirrored.status, 'ok');
  assert.notDeepEqual(original.board.arrows, mirrored.board.arrows);
  assert.ok(mirrored.board.arrows.flat().every(c => b.includes(c)));
  assert.deepEqual(mirrored.board.arrows, Generator.generateBoard(77, { ...cfg, mask: b, cache: false }).arrows);
  assert.equal((await background.requestAsync(77, { ...cfg, budget: 0, allowDenseFallback: false })).status, 'exhausted');
  assert.match((await background.requestAsync(77, { ...cfg, version: 3 })).error, /Unsupported generator version/);
  const ctrl = new AbortController();
  const pending = background.requestAsync(78, cfg, { signal: ctrl.signal });
  ctrl.abort();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(background.stats().queued, 0);
});

test('a late worker cannot publish after abort or timeout; a bad witness cannot enter the cache', async t => {
  const workers = [];
  class HeldWorker {
    constructor() { workers.push(this); }
    postMessage(msg) { this.id = msg.requestId; }
    terminate() { this.stopped = true; }
    deliver(solution) { this.onmessage({ data: { requestId: this.id, status: 'ok', n: 4, paths: [[0, 1]], solution } }); }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: HeldWorker });
  t.after(() => previous ? Object.defineProperty(globalThis, 'Worker', previous) : delete globalThis.Worker);
  const cfg = { n: 4, count: 1 };
  const ctrl = new AbortController(), first = background.requestAsync(801, cfg, { signal: ctrl.signal });
  ctrl.abort();
  assert.equal((await first).status, 'cancelled');
  assert.ok(workers[0].stopped);
  const second = background.requestAsync(802, cfg, { timeoutMs: 1 });
  workers[0].deliver([0]);
  workers[0].onerror({ message: 'late error from the terminated worker' });
  assert.equal((await second).status, 'timeout');
  assert.ok(workers[1].stopped);
  const third = background.requestAsync(801, cfg);
  workers[2].deliver([]);
  assert.equal((await third).status, 'invalid');
  const fourth = background.requestAsync(801, cfg);
  workers[2].deliver([0]);
  assert.equal((await fourth).status, 'ok');
  assert.equal(background.stats().queued, 0);
});

test('Normal teaches two free moves then raises the average board load', () => {
  const tutorial = Campaign.normalLevel(levels,0);
  assert.equal(tutorial.paths.length,2);
  assert.ok(Engine.compile(tutorial.n,tutorial.paths).blockers.every(b => !b.length));
  const seen = new Set(), means = [];
  for (let first=0; first<1000;first+=100) {
    let sum=0;
    for(let i=first;i<first+100;i++) {
      const b=Campaign.normalLevel(levels,i);
      const compiled=Engine.compile(b.n,b.paths);
      assert.ok(Engine.verifyOrder(compiled,b.solution));
      seen.add(JSON.stringify(b.paths));
      sum += b.paths.length;
    }
    means.push(sum/100);
  }
  assert.equal(seen.size,1000);
  assert.ok(means[9] > means[0]*2);
  console.log('Normal arrows per hundred',means);
  let last=0;
  for (const start of [1000,1500,2500,5000,10000]) {
    let sum=0;
    for(let i=start;i<start+80;i++) {
      const {board}=Campaign.generate(Campaign.describe(i),levels);
      assert.ok(Engine.verifyOrder(board,Engine.solve(board).order));
      sum+=board.arrows.length;
    }
    assert.ok(sum>last);last=sum;
  }
});
