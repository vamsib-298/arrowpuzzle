'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const D = require('../app/src/main/assets/dna.js');
const W = require('../app/src/main/assets/workshop.js');
const M = require('../app/src/main/assets/mechanics.js');
const { certify, canonical } = require('./content.cjs');
const { brute } = require('./lab.cjs');

function summary(values) {
  if (!values.length) return { '0.5': 0, '0.95': 0, '0.99': 0, '1': 0 };
  const s = values.slice().sort((a, b) => a - b);
  return Object.fromEntries([0.5, 0.95, 0.99, 1].map(q => [q, Number(s[Math.ceil(q * s.length) - 1].toFixed(4))]));
}

// =========================================================================
// 1. TASK 03 — MULTIDIMENSIONAL GENERATOR STRESS TEST (7 CATEGORIES)
// =========================================================================
function runGeneratorMatrix(batchPerCategory = 40) {
  const categories = [
    { name: '3-8', low: 3, high: 8, wRange: [5, 8], hRange: [5, 8] },
    { name: '9-20', low: 9, high: 20, wRange: [8, 12], hRange: [8, 12] },
    { name: '21-40', low: 21, high: 40, wRange: [12, 17], hRange: [12, 16] },
    { name: '41-80', low: 41, high: 80, wRange: [17, 24], hRange: [17, 24] },
    { name: '81-150', low: 81, high: 150, wRange: [23, 32], hRange: [23, 32] },
    { name: '151-300', low: 151, high: 300, wRange: [30, 42], hRange: [30, 42] },
    { name: 'max-1152', low: 1152, high: 1152, wRange: [48, 48], hRange: [48, 48] }
  ];
  const templates = ['cascade', 'gateway', 'knot', 'island', 'maze', 'spiral', 'breather'];
  const bendBiases = ['balanced', 'straight', 'L', 'U', 'zigzag', 'long'];
  const masks = G.SILHOUETTES;
  const fallback = E.compile(5, [[12, 7], [10, 11], [16, 21, 22], [4, 3]]);
  // Exercise the production selector after both candidate generators reject.
  const rejecting = {...G,generate:()=>null,generateBoard:()=>null};
  const selector=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/src/main/assets/workshop.js'),'utf8')+';Workshop',
    {Engine:E,Generator:rejecting,PuzzleDNA:D,Mechanics:M});
  const results = [];

  for (const cat of categories) {
    const iters = cat.low === 1152 ? Math.min(8, batchPerCategory) : batchPerCategory;
    const genMs = [], solveMs = [], depths = [];
    const rejections = {};
    let accepted = 0, exhausted = 0;

    for (let i = 0; i < iters; i++) {
      const count = cat.low === cat.high ? cat.low : cat.low + Math.round(i * (cat.high - cat.low) / Math.max(1,iters-1));
      const width = cat.wRange[0] + (i % (cat.wRange[1] - cat.wRange[0] + 1));
      const height = cat.hRange[0] + ((i * 3) % (cat.hRange[1] - cat.hRange[0] + 1));
      const mask = cat.low === 1152 ? 'rectangle' : masks[i % masks.length];
      const template = templates[i % templates.length];
      const bendBias = bendBiases[i % bendBiases.length];
      const trace = {};

      const t0 = performance.now();
      const b = G.generateBoard(80000 + i + count * 17, { width, height, count, mask, template, bendBias, allowDenseFallback: true, budget: Math.max(600, count * 28) }, trace);
      genMs.push(performance.now() - t0);

      if (!b) {
        exhausted++;
        const reason = trace.reason || 'budget_exhausted';
        rejections[reason] = (rejections[reason] || 0) + 1;
        // Verify fallback behavior for rejected generation
        const recovery=selector.choose(80000+i,2,'cascade',fallback,1);
        assert.equal(recovery.source,'packaged');
        assert.strictEqual(recovery.board,fallback);
        assert.ok(E.verifyOrder(recovery.board,E.solve(recovery.board).order));
        continue;
      }

      const ts = performance.now();
      const sol = certify(b);
      solveMs.push(performance.now() - ts);
      assert.equal(b.arrows.length, count);
      assert.ok(E.checkInvariants(b, E.initial(b)).length === 0);
      depths.push(sol.depth);
      accepted++;
    }
    results.push({
      category: cat.name,
      attempts: iters,
      accepted,
      exhausted,
      acceptanceRate: Number((accepted / iters).toFixed(3)),
      rejectionReasons: rejections,
      generationMs: summary(genMs),
      solverMs: summary(solveMs),
      depthMean: depths.length ? Number((depths.reduce((a, b) => a + b, 0) / depths.length).toFixed(2)) : 0
    });
  }
  return results;
}

// =========================================================================
// 2. TASK 04 & 05 — ADVERSARIAL + 250,000 STATE TRANSITIONS INVARIANT SWEEP
// =========================================================================
function runAdversarialAndInvariants() {
  const checks = {};

  // Twenty-four adjacent east-facing dominoes form an exact chain on a single row.
  const chain=E.compile(48,Array.from({length:24},(_,i)=>[2*i,2*i+1]));
  assert.equal(E.solve(chain).depth,24);
  assert.ok(E.verifyOrder(chain,E.solve(chain).order));
  checks.constructedChainDepth=24;
  const deepB = G.generateBoard(777, { width: 18, height: 18, count: 40, template: 'cascade', maxLength: 6 });
  assert.ok(deepB && E.solve(deepB).depth >= 8);
  checks.longDependencyChainDepth = E.solve(deepB).depth;

  // A vertical shaft spans the exit rays of 47 horizontal arrows.
  const broadPaths = [Array.from({length:48},(_,y)=>y*48)];
  for (let y = 0; y < 47; y++) broadPaths.push([y * 48 + 2, y * 48 + 1]); // faces left into col 0!
  const broadBoard = E.compile(48, broadPaths);
  assert.equal(broadBoard.unlocks[0].length, 47);
  checks.broadFanoutUnlocks = broadBoard.unlocks[0].length;

  // 04.03 Cyclic dependencies
  const cycle4 = E.compile(4, [[0, 1], [3, 2], [4, 8], [12, 13]]);
  assert.equal(E.solve(cycle4).solved, false);
  assert.ok(E.scc(cycle4).some(g => g.length >= 2));

  // 04.04 Max density 48x48 = 1152 arrows
  const maxPaths = [];
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x += 2) maxPaths.push(x < 24 ? [y * 48 + x + 1, y * 48 + x] : [y * 48 + x, y * 48 + x + 1]);
  const maxBoard = E.compile(48, maxPaths);
  assert.equal(maxBoard.arrows.length, 1152);
  assert.equal(E.solve(maxBoard).solved, true);
  checks.maxDensityArrows = 1152;

  // 04.05 Nearly empty 48x48 (1 arrow)
  const sparse = E.compile(48, [[0, 1]]);
  assert.equal(E.solve(sparse).solved, true);

  // 04.06 Max-length snake arrow (2304 cells on 48x48!)
  const snake = [];
  for (let y = 0; y < 48; y++) for (let col = 0; col < 48; col++) snake.push(y * 48 + (y % 2 ? 47 - col : col));
  const snakeBoard = E.compile(48, [snake]);
  assert.equal(snakeBoard.arrows[0].length, 2304);
  assert.equal(E.solve(snakeBoard).solved, true);
  checks.maxLengthArrowCells = 2304;

  // 04.07-04.18 Adversarial rejections
  const invalidCases = [
    () => E.compile(5, [[0, 0]]),                          // repeated cell
    () => E.compile(5, [[0, 1, 6, 5, 0]]),                 // self-intersecting loop
    () => E.compile(5, [[0, 6]]),                          // diagonal jump
    () => E.compile(5, [[0, 5, 6, 7, 2, 1]]),              // arrow faces own forward escape ray
    () => E.compile(1, [[0, 1]]),                          // unsupported size 1
    () => E.compile(49, [[0, 1]]),                         // unsupported size 49
    () => E.compile(5, []),                                // empty arrows
    () => E.compile(5, [[0, 1], [1, 2]]),                  // overlapping arrows
    () => E.compile(5, [[-1, 0]]),                         // negative coord
    () => E.compile(5, [[24, 25]]),                        // out-of-bounds wrap
    () => W.decode('{broken json'),                        // malformed serialization
    () => W.decode(JSON.stringify({ rules: 1, n: 4, paths: [[0, 1], [3, 2]] })), // unsolvable import
    () => M.compile({ rules: 2, n: 5, paths: [[0, 1], [2, 3]], links: [[0, 1], [1]] }), // duplicate link
    () => M.compile({ rules: 2, n: 5, paths: [[0, 1]], portals: [[0, 2]] }) // portal on occupied cell
  ];
  for (const fn of invalidCases) assert.throws(fn);
  checks.invalidCasesRejected = invalidCases.length;

  // 04.19 Budget exhaustion
  const trace={};
  assert.equal(G.generate(42794,4,trace),null);
  const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/testing/evidence/audit001/seed.log'),'utf8'));
  const occupied=new Set(fixture.paths.flat()), extensions=[];
  assert.equal(occupied.size,trace.occupied);
  for(let tail=0;tail<fixture.n**2;tail++) {
    if(occupied.has(tail))continue;
    for(const [dx,dy] of E.directions){
      const x=tail%fixture.n+dx,y=Math.floor(tail/fixture.n)+dy;
      if(!E.inGrid(fixture.n,x,y))continue;
      const head=y*fixture.n+x;
      if(occupied.has(head))continue;
      const candidate=E.compile(fixture.n,[...fixture.paths,[tail,head]]);
      if(!candidate.blockers.at(-1).length && E.verifyOrder(candidate,E.solve(candidate).order))
        extensions.push([tail,head]);
    }
  }
  assert.deepEqual(extensions,[[67,68],[68,69],[88,89],[91,90]]);
  checks.failedSeedTwoCellExtensions=extensions;
  const backup=E.compile(5,[[0,1]]);
  checks.currentSeedSelector=W.choose(42794,4,'cascade',backup,1).source;
  assert.equal(checks.currentSeedSelector,'generated');
  assert.equal(M.solve(M.compile({ rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]] }), 1).status, 'budget');

  // 05.01-05.15 Mathematical invariants across 1,000,000 random state transitions
  const rnd = G.random(445511);
  const testBoard = G.generateBoard(1234, { width: 10, height: 10, count: 14, template: 'cascade' });
  const totalTransitions = 1000000;
  let applied=0;
  let s = E.initial(testBoard), mirror = E.initial(testBoard);
  const cmdTypes = ['attempt', 'attempt', 'attempt', 'undo', 'pause', 'resume', 'restart', 'bogus'];
  for (let step = 0; step < totalTransitions; step++) {
    const type = cmdTypes[rnd(cmdTypes.length)];
    const badSeq = rnd(10) === 0;
    const seq = badSeq ? s.serial : s.serial + 1;
    const id = rnd(testBoard.arrows.length + 2) - 1;
    const cmd = { seq, type, id };
    const before = s;
    const r = E.dispatch(testBoard, s, cmd);
    const rMirror = E.dispatch(testBoard, mirror, cmd);
    assert.deepEqual(r, rMirror); // 05.08 determinism
    s = r.state;
    mirror = rMirror.state;
    assert.ok(s.lives >= 0 && s.lives <= 3); // 05.11
    if (r.event === 'ignored') assert.equal(s, before); // 05.13
    if (r.event!=='ignored'){
      applied++;
      assert.deepEqual(E.checkInvariants(testBoard,s),[]);
      if(r.event==='removed'){
        assert.equal(before.live[id],true);
        assert.deepEqual(s.live,before.live.map((v,k)=>k===id?false:v));
      }
    }
  }
  checks.invariantTransitionsVerified = totalTransitions;
  checks.appliedCommands=applied;
  checks.ignoredCommands=totalTransitions-applied;
  return checks;
}

// =========================================================================
// 3. TASK 06 — METAMORPHIC & MUTATION TESTING
// =========================================================================
function runMetamorphicAndMutation() {
  // Metamorphic across 50 boards x 7 transformations
  let metamorphicChecks = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const b = G.generateBoard(seed + 900, { width: 8, height: 8, count: 10, template: 'cascade' });
    const sol = E.solve(b);
    for (let k = 0; k < 7; k++) {
      const n = k === 4 ? b.n + 2 : b.n;
      let paths = b.arrows.map(p => p.map(c => {
        const x = c % b.n, y = Math.floor(c / b.n);
        const [nx, ny] = [
          [b.n - 1 - y, x], // rot 90
          [b.n - 1 - x, b.n - 1 - y], // rot 180
          [b.n - 1 - x, y], // flip H
          [x, b.n - 1 - y], // flip V
          [x + 1, y + 1],   // translate
          [x, y],           // reverse ID order
          [x, y]            // shuffle storage order
        ][k];
        return ny * n + nx;
      }));
      const perm = Array.from(paths.keys());
      if (k === 5) perm.reverse();
      if (k === 6) { for (let i = perm.length - 1; i > 0; i--) { const j = (i * 7 + seed) % (i + 1); [perm[i], perm[j]] = [perm[j], perm[i]]; } }
      if (k >= 5) paths = perm.map(oldId => paths[oldId]);
      const invPerm = [];
      perm.forEach((oldId, newId) => { invPerm[oldId] = newId; });

      const tb = E.compile(n, paths);
      const tSol = E.solve(tb);
      assert.equal(tSol.solved, true);
      assert.equal(tSol.depth, sol.depth);
      for (let oldId = 0; oldId < b.arrows.length; oldId++) {
        const newId = invPerm[oldId];
        assert.deepEqual(tb.blockers[newId], b.blockers[oldId].map(x => invPerm[x]));
      }
      assert.ok(E.verifyOrder(tb, sol.order.map(x => invPerm[x])));
      metamorphicChecks++;
    }
  }

  // Apply one source mutation at a time. Only an assertion failure from the
  // unchanged contract counts as a kill. Syntax and harness errors propagate.
  const assets = path.resolve(__dirname, '../app/src/main/assets');
  const engine = fs.readFileSync(path.join(assets, 'engine.js'), 'utf8');
  const touch = fs.readFileSync(path.join(assets, 'touch.js'), 'utf8');
  const ui = fs.readFileSync(path.join(assets, 'game.js'), 'utf8');
  const rewardBody = ui.slice(ui.indexOf('function grantReward('), ui.indexOf('function checkAchievements('));
  const reward = 'const book={xp:0,ledger:{}};\n' + rewardBody + '\nmodule.exports={book,grantReward};';
  const pair = api => api.compile(5, [[0,1],[7,2]]);
  const mutants = [
    ['M1_collision_backwards_ray',engine,'delta(path[path.length-2],head,n)','delta(head,path[path.length-2],n)',
      api => assert.equal(api.ray(5,[0,1]).join(','),'2,3,4')],
    ['M2_collision_skip_adjacent_cell',engine,'head%n + dx, y = Math.floor(head/n) + dy','head%n + 2*dx, y = Math.floor(head/n) + 2*dy',
      api => assert.equal(pair(api).blockers[0][0],1)],
    ['M3_reversed_dependency_edge',engine,'unlocks[b].push(i)','unlocks[i].push(b)',
      api => assert.equal(api.solve(pair(api)).solved,true)],
    ['M4_duplicate_reward_ledger',reward,'!txnId || book.ledger[txnId]','!txnId',
      api => {api.grantReward('win',15);api.grantReward('win',15);assert.equal(api.book.xp,15);}],
    ['M5_skip_serial_replay_guard',engine,'cmd.seq!==s.serial+1 || ','',
      api => {const b=pair(api),cmd={seq:1,type:'attempt',id:0};const s=api.dispatch(b,api.initial(b),cmd).state;
        assert.equal(api.dispatch(b,s,cmd).state.lives,2);}],
    ['M6_touch_drop_ambiguity_guard',touch,'hits.length > 1 &&','false &&',
      api => assert.equal(api.pick(2,10,[[0,[[[0,0],[4,0]]]],[1,[[[0,20],[4,20]]]]],15,4),-2)],
    ['M7_accept_attempt_after_loss',engine,"type==='attempt' && status(s)==='playing'","type==='attempt' && !s.paused",
      api => {const b=pair(api);let s=api.initial(b);
        for(let seq=1;seq<=3;seq++)s=api.dispatch(b,s,{seq,type:'attempt',id:0}).state;
        assert.equal(s.lives,0);assert.equal(api.dispatch(b,s,{seq:4,type:'attempt',id:0}).event,'ignored');}]
  ];
  function loadCopy(source){
    const context={module:{exports:{}}};
    vm.runInNewContext(source,context);
    return context.module.exports;
  }
  const outcomes=[];
  for(const [name,source,from,to,check] of mutants){
    assert.equal(source.split(from).length,2,'Expected one mutation site for '+name);
    check(loadCopy(source));
    const changed=loadCopy(source.replace(from,to));
    let detected=false;
    try { check(changed); }
    catch(error){if(!(error instanceof assert.AssertionError))throw error;detected=true;}
    outcomes.push({name,detected});
  }
  const killed=outcomes.filter(o=>o.detected).length;
  return {metamorphicChecks,mutantsTested:outcomes.length,mutantsKilled:killed,survivingMutants:outcomes.length-killed,mutantNames:outcomes.map(o=>o.name),outcomes};
}

// =========================================================================
// 4. TASK 08 — MAP-ELITES & V1 vs V2 GENERATOR BENCHMARK
// =========================================================================
function runQualityBenchmark() {
  const binsV1 = new Set(), binsV2 = new Set();
  const v1Depths = [], v2Depths = [], v1Clean = [], v2Clean = [], v1Q = [], v2Q = [];
  for (let s = 1; s <= 150; s++) {
    const b1 = G.generate(s, 4);
    if (b1) {
      const q1 = D.scoreQuality(b1);
      v1Depths.push(q1.dna.depth); v1Clean.push(q1.dna.endgame.cleanupRatio); v1Q.push(q1.quality);
      binsV1.add(`${Math.min(8, q1.dna.depth)}-${Math.floor(q1.dna.initialLegalRatio * 5)}-${Math.floor(q1.dna.bends.mean * 2)}`);
    }
    const b2 = W.choose(s + 5000, 4, ['cascade', 'gateway', 'knot', 'maze', 'symphony'][s % 5], E.compile(5, [[12, 7], [10, 11], [16, 21, 22], [4, 3]]), 4).board;
    const q2 = D.scoreQuality(b2);
    v2Depths.push(q2.dna.depth); v2Clean.push(q2.dna.endgame.cleanupRatio); v2Q.push(q2.quality);
    binsV2.add(`${Math.min(8, q2.dna.depth)}-${Math.floor(q2.dna.initialLegalRatio * 5)}-${Math.floor(q2.dna.bends.mean * 2)}`);
  }
  const avg = a => Number((a.reduce((x, y) => x + y, 0) / a.length).toFixed(3));
  return {
    sample: 150,
    v1Baseline: { avgDepth: avg(v1Depths), avgCleanupRatio: avg(v1Clean), avgQuality: avg(v1Q), mapElitesCellsCovered: binsV1.size },
    v2Optimized: { avgDepth: avg(v2Depths), avgCleanupRatio: avg(v2Clean), avgQuality: avg(v2Q), mapElitesCellsCovered: binsV2.size }
  };
}

const batch = Number(process.argv[2] || 40);
const out = {
  batchPerCategory: batch,
  generatorMatrix: runGeneratorMatrix(batch),
  adversarialAndInvariants: runAdversarialAndInvariants(),
  metamorphicAndMutation: runMetamorphicAndMutation(),
  qualityComparison: runQualityBenchmark(),
  peakRssKiB: process.resourceUsage().maxRSS
};
fs.writeFileSync('docs/testing/evidence/audit001/audit-suite.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));

if(out.metamorphicAndMutation.survivingMutants) process.exitCode=1;
