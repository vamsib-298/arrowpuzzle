'use strict';
/**
 * R002-04H compact state representations for the rules-2 solver.
 * Compares production mechanics.js solveAStar (string stateKey, Map, array binary heap) with the
 * research copy research/r002/alt/mechanics_packed_keys.js:
 *   key-full      packed Number key, 4 bits per arrow (live, 2 turn bits, reverse bit); two-Number string if > 53 bits
 *   key-compact   packed Number key, live mask + 2 bits per rotating arrow + 1 bit per reversible arrow
 *   typed-map     compact key + typed-array nodes + Int32Array heap + Map<key, stateIndex>, state decoded on expansion
 *   typed-zobrist as typed-map but closed set = open addressing on a 64-bit Zobrist hash, verified by exact packed key
 * Every case checks: identical result JSON (status, actions, visited), identical step() call sequence digest
 * (same expansions in the same order), and bijection string key <-> packed keys on every generated state.
 * Usage: node --expose-gc research/r002/r002_04h_state_keys.cjs [--quick | --budget-probe]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');

const ROOT = path.resolve(__dirname, '../..');
const PROD_PATH = path.join(ROOT, 'app/src/main/assets/mechanics.js');
const ALT_PATH = path.join(__dirname, 'alt/mechanics_packed_keys.js');
const M = require(PROD_PATH);
const A = require(ALT_PATH);
const Studio = require(path.join(ROOT, 'app/src/main/assets/studio.js'));
const { randomSpec, splitmix32 } = require('./r002_02_proof_audit.cjs');

const QUICK = process.argv.includes('--quick');
const BUDGETS = [20000, 50000];
const VARIANTS = ['prod', 'key-full', 'key-compact', 'typed-map', 'typed-zobrist'];
const N_RANDOM = QUICK ? 10 : 100, N_STRESS = QUICK ? 3 : 20;
const LARGE = 1000; // 'large' summary = cases whose production run stored >= LARGE states (memory numbers below this are allocator noise)
const SEED_RANDOM = 0x04a01, SEED_STRESS = 0x04a02;
const HAS_GC = typeof global.gc === 'function';
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
let sink = null;

function specSets() {
  const studio = Studio.ADVENTURE_CHAPTERS.flatMap(c => c.levels).filter(l => l.rules === 2).map(l => ({ name: l.name, spec: l }));
  const take = (seed, n, args, accept) => {
    const rnd = splitmix32(seed), out = [];
    let tries = 0, rejected = 0;
    while (out.length < n && tries < n * 50) {
      tries++;
      const spec = randomSpec(rnd, ...args);
      if (!spec) { rejected++; continue; }
      let p; try { p = M.compile(spec); } catch { rejected++; continue; }
      if (!accept(p)) { rejected++; continue; }
      out.push({ name: 'seed' + seed + '#' + tries, spec });
    }
    return { out, tries, rejected };
  };
  const random = take(SEED_RANDOM, N_RANDOM, [], () => true);
  const stress = take(SEED_STRESS, N_STRESS, [10, 9, [8, 9]], p => p.count >= 10 && p.count <= 18);
  return {
    sets: { studio, random: random.out, stress: stress.out },
    generation: {
      random: { seed: SEED_RANDOM, call: 'randomSpec(rnd) defaults (n 4-5, 2-7 arrows)', tries: random.tries, rejected: random.rejected },
      stress: { seed: SEED_STRESS, call: 'randomSpec(rnd, 10, 9, [8, 9]) keep 10 <= count <= 18', tries: stress.tries, rejected: stress.rejected }
    }
  };
}

// Wrapped puzzle: digest of every step() call (source state values + action), call count, runs of equal
// source states (expansions), optional gc() sample of live heap at one call index, optional bijection check.
function wrap(p, opt) {
  const T = { escape: 0, rotate: 1, reverse: 2 };
  const st = { calls: 0, runs: 0, digest: 0x811c9dc5 >>> 0, prevState: -1, mem: null, base: 0, sampleAt: opt.sampleAt || -1,
    bij: opt.bij ? { s2c: new Map(), c2s: new Map(), s2f: new Map(), f2s: new Map(), mismatches: 0, lens: new Map(), states: 0 } : null };
  const pkC = A.makePacker(p, 'compact'), pkF = A.makePacker(p, 'full');
  const check = s => {
    const b = st.bij, sk = M_stateKey(s), ck = pkC.key(s), fk = pkF.key(s);
    const c = b.s2c.get(sk);
    if (c === undefined) {
      b.s2c.set(sk, ck); b.s2f.set(sk, fk); b.states++;
      b.lens.set(sk.length, (b.lens.get(sk.length) || 0) + 1);
      if (b.c2s.has(ck) && b.c2s.get(ck) !== sk) b.mismatches++;
      if (b.f2s.has(fk) && b.f2s.get(fk) !== sk) b.mismatches++;
      b.c2s.set(ck, sk); b.f2s.set(fk, sk);
      const d = pkC.decode && pkC.decode(pkC.lo(s), pkC.words === 2 ? pkC.hi(s) : 0);
      if (d && M_stateKey(d) !== sk) b.mismatches++;
    } else if (c !== ck || b.s2f.get(sk) !== fk) b.mismatches++;
  };
  if (st.bij) check(p.initial);
  const step = (s, a) => {
    st.calls++;
    if (st.calls === st.sampleAt && HAS_GC) {
      global.gc();
      const m = process.memoryUsage();
      st.mem = m.heapUsed + m.arrayBuffers - st.base;
    }
    let h = 0x811c9dc5 >>> 0;
    const mix = v => { h = Math.imul(h ^ v, 16777619) >>> 0; };
    mix(s.live);
    for (let i = 0; i < s.turns.length; i++) mix(s.turns[i]);
    for (let i = 0; i < s.reversed.length; i++) mix(s.reversed[i] ? 1 : 0);
    if (h !== st.prevState) { st.runs++; st.prevState = h; }
    let d = st.digest;
    d = Math.imul(d ^ h, 16777619) >>> 0;
    d = Math.imul(d ^ T[a.type], 16777619) >>> 0;
    d = Math.imul(d ^ a.id, 16777619) >>> 0;
    st.digest = d;
    const out = p.step(s, a);
    if (out && st.bij) check(out);
    return out;
  };
  return { puzzle: Object.assign({}, p, { step }), st };
}
const M_stateKey = s => s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');

const runner = (v, p, budget, stats) => v === 'prod' ? M.solveAStar(p, budget) : A.solveAStarVariant(p, budget, v, stats);
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]; };
const r3 = x => x === null || x === undefined ? x : Number(x.toFixed(3));

function timeIt(fn, k) {
  const t0 = performance.now();
  for (let i = 0; i < k; i++) sink = fn();
  return (performance.now() - t0) / k;
}

function runCase(set, item, budget) {
  const p = M.compile(item.spec);
  const rec = { set, name: item.name, n: item.spec.n, count: p.count, rotating: p.turnable.size, reversible: p.flippable.size,
    compactBits: A.makePacker(p, 'compact').bits, fullBits: A.makePacker(p, 'full').bits, budget };
  // 1. production reference run with bijection check
  const w0 = wrap(p, { bij: true });
  const r0 = M.solveAStar(w0.puzzle, budget);
  const ref = JSON.stringify(r0);
  const replay = r0.status === 'solved' ? r0.actions.length : 0;
  Object.assign(rec, { status: r0.status, visited: r0.visited, planLength: r0.actions ? r0.actions.length : null,
    stepCalls: w0.st.calls, expansions: w0.st.runs - replay, digest: w0.st.digest.toString(16),
    keyBijectionMismatches: w0.st.bij.mismatches, keyStatesChecked: w0.st.bij.states, keyLengthHistogram: Object.fromEntries([...w0.st.bij.lens].sort((a, b) => a[0] - b[0])) });
  const sampleAt = Math.max(1, w0.st.calls - replay);
  // 2. identity + memory run for every variant
  rec.identical = {}; rec.memBytes = {}; rec.zobrist = null;
  for (const v of VARIANTS) {
    const w = wrap(p, { sampleAt });
    const stats = v === 'typed-zobrist' ? { checkHash: true } : (v === 'typed-map' ? {} : null);
    if (HAS_GC) global.gc();
    const m = process.memoryUsage(); w.st.base = m.heapUsed + m.arrayBuffers;
    const r = runner(v, w.puzzle, budget, stats);
    rec.identical[v] = JSON.stringify(r) === ref && w.st.digest === w0.st.digest && w.st.calls === w0.st.calls;
    rec.memBytes[v] = w.st.mem;
    if (v === 'typed-zobrist') rec.zobrist = { fullHashCollisions: stats.fullHashCollisions, probes: stats.probes, states: stats.states, nodes: stats.nodes, tableCapacity: stats.tableCapacity };
  }
  // 3. timing: k inner iterations calibrated on production, 3 interleaved repetitions, median
  const t1 = performance.now(); sink = M.solveAStar(p, budget); const once = performance.now() - t1;
  const k = Math.max(1, Math.min(500, Math.ceil(3 / Math.max(once, 1e-3))));
  const times = Object.fromEntries(VARIANTS.map(v => [v, []]));
  for (let rep = 0; rep < 3; rep++) {
    for (let j = 0; j < VARIANTS.length; j++) {
      const v = VARIANTS[(j + rep) % VARIANTS.length];
      times[v].push(timeIt(() => runner(v, p, budget, null), k));
    }
  }
  rec.innerIterations = k;
  rec.msMedian = Object.fromEntries(VARIANTS.map(v => [v, r3(median(times[v]))]));
  rec.msAll = Object.fromEntries(VARIANTS.map(v => [v, times[v].map(r3)]));
  return rec;
}

function analyzeCase(set, item) {
  const p = M.compile(item.spec);
  const a0 = JSON.stringify(M.analyzeSolvability(p, 5000)), a1 = JSON.stringify(A.analyzeSolvability(p, 5000));
  const b0 = JSON.stringify(M.solve(p, 20000)), b1 = JSON.stringify(A.solve(p, 20000));
  const t1 = performance.now(); sink = M.analyzeSolvability(p, 5000); const once = performance.now() - t1;
  const k = Math.max(1, Math.min(500, Math.ceil(3 / Math.max(once, 1e-3))));
  const tp = [], ta = [];
  for (let rep = 0; rep < 3; rep++) {
    if (rep % 2) { ta.push(timeIt(() => A.analyzeSolvability(p, 5000), k)); tp.push(timeIt(() => M.analyzeSolvability(p, 5000), k)); }
    else { tp.push(timeIt(() => M.analyzeSolvability(p, 5000), k)); ta.push(timeIt(() => A.analyzeSolvability(p, 5000), k)); }
  }
  return { set, name: item.name, count: p.count, analyzeIdentical: a0 === a1, bfsIdentical: b0 === b1, exploredStates: JSON.parse(a0).exploredStates,
    prodMs: r3(median(tp)), altMs: r3(median(ta)), speedup: r3(median(tp) / median(ta)) };
}

function summarize(cases) {
  const out = {};
  for (const set of ['studio', 'random', 'stress', 'large', 'all']) {
    for (const budget of BUDGETS) {
      const cs = cases.filter(c => (set === 'all' || c.set === set || (set === 'large' && c.visited >= LARGE)) && c.budget === budget);
      if (!cs.length) continue;
      const s = { cases: cs.length, statuses: {}, visitedP50: pct(cs.map(c => c.visited), 0.5), visitedMax: Math.max(...cs.map(c => c.visited)),
        allIdentical: cs.every(c => VARIANTS.every(v => c.identical[v])), bijectionMismatches: cs.reduce((a, c) => a + c.keyBijectionMismatches, 0),
        zobristFullHashCollisions: cs.reduce((a, c) => a + c.zobrist.fullHashCollisions, 0), variants: {} };
      for (const c of cs) s.statuses[c.status] = (s.statuses[c.status] || 0) + 1;
      for (const v of VARIANTS) {
        const ms = cs.map(c => c.msMedian[v]);
        const sp = cs.map(c => c.msMedian.prod / c.msMedian[v]);
        const mem = cs.map(c => c.memBytes[v]).filter(x => x !== null);
        const memRatio = cs.filter(c => c.memBytes[v] > 0 && c.memBytes.prod > 0).map(c => c.memBytes.prod / c.memBytes[v]);
        s.variants[v] = { msP50: r3(pct(ms, 0.5)), msP95: r3(pct(ms, 0.95)), msTotal: r3(ms.reduce((a, b) => a + b, 0)),
          speedupP50: r3(pct(sp, 0.5)), speedupP95: r3(pct(sp, 0.95)), speedupMin: r3(Math.min(...sp)), speedupMax: r3(Math.max(...sp)),
          speedupOfTotals: r3(cs.reduce((a, c) => a + c.msMedian.prod, 0) / ms.reduce((a, b) => a + b, 0)),
          memBytesP50: pct(mem, 0.5), memBytesP95: pct(mem, 0.95), memBytesMax: mem.length ? Math.max(...mem) : null,
          memReductionP50: r3(pct(memRatio, 0.5)), memReductionP95: r3(pct(memRatio, 0.95)) };
      }
      out[set + '@' + budget] = s;
    }
  }
  return out;
}

function main() {
  const t0 = performance.now();
  const { sets, generation } = specSets();
  const cases = [], analyze = [];
  for (const [set, items] of Object.entries(sets)) {
    const ts = performance.now();
    for (const item of items) {
      for (const budget of BUDGETS) {
        const c = runCase(set, item, budget);
        cases.push(c);
        if (set === 'stress') console.log(`  ${item.name} A=${c.count} b=${budget} ${c.status} visited=${c.visited} ms`, JSON.stringify(c.msMedian), 'mem', JSON.stringify(c.memBytes));
      }
      analyze.push(analyzeCase(set, item));
    }
    console.log(`set ${set}: ${items.length} specs, ${((performance.now() - ts) / 1000).toFixed(1)} s`);
  }
  // Birthday bound for a 64-bit hash over m distinct states: P(any collision) <= C(m,2) / 2^64.
  const birthday = Object.fromEntries([20000, 50000, 100000].map(m => [m, (m * (m - 1) / 2) / 2 ** 64]));
  const summary = summarize(cases);
  const keyLens = {};
  for (const c of cases.filter(c => c.budget === 50000)) {
    const h = keyLens[c.set] || (keyLens[c.set] = {});
    for (const [len, n] of Object.entries(c.keyLengthHistogram)) h[len] = (h[len] || 0) + n;
  }
  const an = {};
  for (const set of ['studio', 'random', 'stress']) {
    const xs = analyze.filter(a => a.set === set);
    an[set] = { cases: xs.length, allAnalyzeIdentical: xs.every(a => a.analyzeIdentical), allBfsIdentical: xs.every(a => a.bfsIdentical),
      speedupP50: r3(pct(xs.map(a => a.speedup), 0.5)), speedupP95: r3(pct(xs.map(a => a.speedup), 0.95)),
      prodMsP50: r3(pct(xs.map(a => a.prodMs), 0.5)), prodMsP95: r3(pct(xs.map(a => a.prodMs), 0.95)), exploredMax: Math.max(...xs.map(a => a.exploredStates)) };
  }
  const result = {
    id: 'R002-04H', generatedAt: new Date().toISOString(), quick: QUICK, node: process.version, exposeGc: HAS_GC,
    cpu: os.cpus()[0].model, cpus: os.cpus().length,
    files: { prod: { path: 'app/src/main/assets/mechanics.js', sha256: sha(PROD_PATH) }, alt: { path: 'research/r002/alt/mechanics_packed_keys.js', sha256: sha(ALT_PATH) } },
    budgets: BUDGETS, variants: VARIANTS, generation, birthdayBound64: birthday,
    memoryMethod: 'gc() + process.memoryUsage().heapUsed + arrayBuffers sampled inside the wrapped step() at the last search call, minus the same after gc() just before the solve call',
    timingMethod: 'median of 3 interleaved repetitions; each repetition averages k inner calls (k calibrated so a production repetition takes >= 3 ms, k <= 500)',
    summary, keyLengthHistogramAt50000: keyLens, analyzeSolvability5000: an,
    totalSeconds: r3((performance.now() - t0) / 1000), cases, analyzeCases: analyze
  };
  const outFile = path.join(__dirname, 'results_r002_04h_state_keys.json');
  if (!QUICK) fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
  const line = (k, s) => console.log(k.padEnd(14), 'cases', s.cases, 'identical', s.allIdentical, 'bij', s.bijectionMismatches, 'zobColl', s.zobristFullHashCollisions,
    `prod p50 ${s.variants.prod.msP50}ms p95 ${s.variants.prod.msP95}ms`,
    VARIANTS.slice(1).map(v => `${v} x${s.variants[v].speedupP50}/p95 x${s.variants[v].speedupP95} mem/${s.variants[v].memReductionP50}`).join(' | '));
  for (const [k, s] of Object.entries(summary)) line(k, s);
  console.log('analyze5000', JSON.stringify(an));
  console.log('birthday', JSON.stringify(birthday));
  console.log(QUICK ? 'quick mode: no file written' : 'wrote ' + path.relative(ROOT, outFile), 'in', result.totalSeconds, 's');
  console.log('reproduce: node --expose-gc research/r002/r002_04h_state_keys.cjs' + (QUICK ? ' --quick' : ''));
}

// --budget-probe: the main sets never reach 20,000 stored states, so this adds stress specs (seed 40405) whose
// production run at 50,000 stores >= 20,000 states, i.e. the budget exit fires at 20,000. Merged into the JSON.
function budgetProbe() {
  const t0 = performance.now(), seed = 40405, rnd = splitmix32(seed), items = [], skipped = [];
  let tries = 0, valid = 0;
  while (items.length < 2 && valid < 8 && tries < 400) {
    tries++;
    const spec = randomSpec(rnd, 10, 9, [8, 9]);
    if (!spec) continue;
    let p; try { p = M.compile(spec); } catch { continue; }
    if (p.count < 10 || p.count > 18) continue;
    valid++;
    const v = M.solveAStar(p, 50000).visited;
    if (v >= 20000) items.push({ name: 'seed' + seed + '#' + tries, spec }); else skipped.push({ name: 'seed' + seed + '#' + tries, visitedAt50000: v });
  }
  const cases = [];
  for (const item of items) for (const budget of BUDGETS) {
    const c = runCase('probe', item, budget);
    cases.push(c);
    console.log(`  ${item.name} A=${c.count} b=${budget} ${c.status} visited=${c.visited} ident`, JSON.stringify(c.identical), 'bij', c.keyBijectionMismatches,
      'zc', c.zobrist.fullHashCollisions, 'ms', JSON.stringify(c.msMedian), 'mem', JSON.stringify(c.memBytes));
  }
  const outFile = path.join(__dirname, 'results_r002_04h_state_keys.json');
  const result = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  result.budgetProbe = { generatedAt: new Date().toISOString(), seed, call: 'randomSpec(rnd, 10, 9, [8, 9]) keep 10 <= count <= 18 and prod visited@50000 >= 20000',
    tries, validSpecs: valid, skipped, specs: items, summary: summarize(cases.map(c => Object.assign({}, c, { set: 'stress' }))), cases,
    totalSeconds: r3((performance.now() - t0) / 1000) };
  fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
  console.log('budgetProbe written', result.budgetProbe.totalSeconds, 's; specs', items.map(i => i.name).join(','), 'skipped', JSON.stringify(skipped));
}

if (process.argv.includes('--budget-probe')) budgetProbe(); else main();
