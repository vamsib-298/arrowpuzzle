'use strict';
const fs = require('node:fs');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const { generate, random, certify, familyOf } = require('./content.cjs');

function components(board) {
  return E.scc(board);
}

function metrics(b) {
  const dna = D.extract(b);
  const pers = D.classify(b, dna);
  const pacing = D.analyzePacing(b);
  const n = b.arrows.length;
  const lengths = b.arrows.map(p => p.length);
  const bends = b.arrows.map(p => D.classifyArrowShape(p, b.n).bends);
  const steps = dna.availablePerMove;
  const cycles = components(b).filter(g => g.length > 1);
  return {
    arrows: n,
    density: dna.density,
    lengths,
    bends,
    directionCounts: dna.directions.counts,
    directionEntropy: dna.directions.entropy,
    edges: dna.unlocking.edges,
    edgeDensity: dna.unlocking.edgeDensity,
    depth: dna.solved ? dna.depth : null,
    initialLegalRatio: dna.initialLegalRatio,
    availablePerMove: steps,
    solved: steps.length === n,
    maxUnlock: dna.unlocking.maxUnlock,
    breakthroughs: dna.unlocking.breakthroughs,
    visualSearchComplexity: dna.visualSearchComplexity,
    touchAccessibility: dna.touchAccessibility,
    cleanupLength: dna.endgame.cleanupLength,
    cleanupRatio: dna.endgame.cleanupRatio,
    singletons: dna.endgame.singletons,
    components: dna.endgame.components,
    nonTrivialComponents: dna.endgame.nonTrivialComponents,
    structuralSignature: dna.structuralSignature,
    pacingScore: pacing.pacingScore,
    family: pers.primary,
    traits: pers.traits,
    cycles
  };
}

function brute(b) {
  if (b.arrows.length > 12) throw Error('Reference search limit is 12 arrows');
  const failed = new Set();
  function visit(live) {
    if (!live.length) return [];
    const key = live.join(',');
    if (failed.has(key)) return null;
    for (const id of live) if (E.referenceBlocker(b, id, live) === -1) {
      const tail = visit(live.filter(v => v !== id));
      if (tail) return [id, ...tail];
    }
    failed.add(key);
    return null;
  }
  return visit(Array.from(b.arrows.keys()));
}

function simulate(b, model, seed) {
  const randomInt = random(seed);
  let s = E.initial(b), effort = 0, hints = 0, errors = 0;
  const cap = 3 * b.arrows.length + 4;
  for (let turn = 0; turn < cap && E.status(s) === 'playing'; turn++) {
    const live = s.live.flatMap((on, id) => on ? [id] : []);
    let ids = live.slice();
    const edge = id => { const c = b.arrows[id].at(-1), x = c % b.n, y = Math.floor(c / b.n); return Math.min(x, y, b.n - 1 - x, b.n - 1 - y); };
    if (model === 'edge') ids.sort((a, c) => edge(a) - edge(c));
    else if (model === 'scanner') ids.sort((a, c) => b.arrows[a].at(-1) - b.arrows[c].at(-1));
    else for (let i = ids.length - 1; i > 0; i--) { const j = randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }

    let id = ids[0];
    if (model === 'solver' || model === 'assisted') {
      id = E.hint(b, s);
      if (model === 'assisted') hints++;
      effort++;
    } else if (model === 'expert') {
      // Strategic expert: picks the legal move minimizing remaining chain depth + maximizing 2-step unlocks
      const legal = live.filter(x => E.referenceBlocker(b, x, live) === -1);
      effort += Math.min(live.length, 4);
      id = legal.reduce((best, cand) => {
        const twoStep = b.unlocks[cand].reduce((sum, u) => sum + (s.live[u] ? 1 + b.unlocks[u].length : 0), 0);
        const bestScore = b.unlocks[best].reduce((sum, u) => sum + (s.live[u] ? 1 + b.unlocks[u].length : 0), 0);
        return twoStep > bestScore ? cand : best;
      }, legal[0]);
    } else if (model !== 'random') {
      const budget = model === 'impatient' ? 2 : ids.length;
      for (const candidate of ids.slice(0, budget)) {
        effort++;
        if (E.referenceBlocker(b, candidate, live) === -1) { id = candidate; break; }
      }
      if (model === 'imprecise' && randomInt(10) === 0) id = ids[randomInt(ids.length)];
    } else effort++;

    const r = E.dispatch(b, s, { type: 'attempt', id, seq: s.serial + 1 });
    s = r.state;
    if (r.event === 'blocked') errors++;
  }
  return { outcome: E.status(s), effort, hints, errors };
}

const models = ['solver', 'random', 'edge', 'scanner', 'impatient', 'expert', 'assisted', 'imprecise'];

function experiment(limit) {
  const report = {
    sample: limit,
    exhausted: 0,
    generated: 0,
    families: {},
    models: Object.fromEntries(models.map(k => [k, { won: 0, lost: 0, effort: 0, hints: 0, errors: 0 }]))
  };
  for (let seed = 1; seed <= limit; seed++) {
    const b = generate(seed, seed % 5);
    if (!b) { report.exhausted++; continue; }
    certify(b);
    report.generated++;
    const dna = metrics(b);
    report.families[dna.family] = (report.families[dna.family] || 0) + 1;
    for (const m of models) {
      const run = simulate(b, m, seed);
      const row = report.models[m];
      row[run.outcome]++;
      for (const k of ['errors', 'effort', 'hints']) row[k] += run[k];
    }
  }
  return report;
}

if (require.main === module) {
  const [cmd, value, tier = '2'] = process.argv.slice(2);
  if (cmd === 'compare') {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 100000) throw Error('Choose 1–100000 seeds');
    console.log(JSON.stringify(experiment(n), null, 2));
  } else {
    let b;
    if (cmd === 'inspect') {
      if (fs.statSync(value).size > 1024 * 1024) throw Error('File must be under 1 MiB');
      const data = require('../app/src/main/assets/workshop').decode(fs.readFileSync(value, 'utf8'));
      b = E.compile(data.n, data.paths);
    } else if (cmd === 'seed') {
      const n = Number(value), t = Number(tier);
      if (!Number.isInteger(n) || !Number.isInteger(t) || t < 0 || t > 4) throw Error('Choose an integer seed and tier 0–4');
      b = generate(n, t);
      if (!b) throw Error('Candidate budget exhausted');
    } else throw Error('Use seed SEED TIER, compare COUNT, or inspect FILE');
    const graph = E.solve(b);
    console.log(JSON.stringify({ rules: 1, n: b.n, paths: b.arrows, blockers: b.blockers, solution: graph.order, verified: graph.solved && E.verifyOrder(b, graph.order), metrics: metrics(b) }, null, 2));
  }
}

module.exports = { metrics, components, brute, simulate, experiment };
