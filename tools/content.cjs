'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const W = require('../app/src/main/assets/workshop.js');
const output = path.join(__dirname, '../app/src/main/assets/levels.js');
const { random, generate, generateBoard, version: generatorVersion } = require('../app/src/main/assets/generator.js');

function certify(b) {
  const solution = E.solve(b), reverse = Array.from(b.arrows.keys()).reverse();
  if (!solution.solved || !E.verifyOrder(b, solution.order) || !E.verifyOrder(b, reverse)) {
    throw Error('Certification failed');
  }
  return solution;
}

function canonical(b) {
  const signatures = [];
  for (let k = 0; k < 8; k++) {
    const paths = b.arrows.map(p => p.map(c => {
      let x = c % b.n, y = Math.floor(c / b.n);
      if (k & 1) x = -x;
      if (k & 2) y = -y;
      return k & 4 ? [y, x] : [x, y];
    }));
    const coords = paths.flat();
    const mx = Math.min(...coords.map(p => p[0])), my = Math.min(...coords.map(p => p[1]));
    signatures.push(paths.map(p => p.map(([x, y]) => [x - mx, y - my].join(',')).join('/')).sort().join('|'));
  }
  return signatures.sort()[0];
}

function familyOf(b, graph = E.solve(b)) {
  const dna = D.extract(b);
  return D.classify(b, dna).primary;
}

function curriculumConfig(slot) {
  if (slot < 10) {
    return {
      n: slot < 3 ? 5 : 6,
      count: 4 + Math.floor(slot / 2),
      maxLength: 3,
      bendBias: slot < 3 ? 'straight' : 'L',
      template: slot < 5 ? 'breather' : 'cascade',
      tier: 0,
      minDepth: 2,
      role: slot < 3 ? 'tutorial' : 'standard'
    };
  }
  if (slot < 30) {
    return {
      n: slot < 20 ? 7 : 8,
      count: slot < 20 ? 7 : 9,
      maxLength: 4,
      bendBias: slot % 3 === 0 ? 'zigzag' : 'balanced',
      template: ['breather', 'cascade', 'gateway', 'maze'][slot % 4],
      tier: 1,
      minDepth: 2,
      role: 'standard'
    };
  }
  const progress = (slot - 30) / 970; // 0..1
  let n, count, tier, minDepth;
  if (slot < 150) { n = 8 + (slot % 2); count = 9 + Math.floor((slot - 30) / 30); tier = 2; minDepth = 3; }
  else if (slot < 350) { n = 9 + (slot % 2); count = 12 + Math.floor((slot - 150) / 50); tier = 3; minDepth = 4; }
  else if (slot < 600) { n = 10 + (slot % 3 === 0 ? 1 : 0); count = 16 + Math.floor((slot - 350) / 42); tier = 4; minDepth = 4; }
  else if (slot < 850) { n = 12 + (slot % 2); count = 21 + Math.floor((slot - 600) / 42); tier = 4; minDepth = 5; }
  else { n = 14 + (slot % 3 === 0 ? 2 : slot % 2); count = 27 + Math.floor((slot - 850) / 20); tier = 4; minDepth = 6; }

  const rotation = ['breather', 'cascade', 'gateway', 'knot', 'island', 'maze', 'spiral', 'symphony', 'masterpiece'];
  const template = rotation[(slot - 30) % rotation.length];
  let role = 'standard';
  if ((slot - 30) % 32 === 5 || template === 'masterpiece') role = 'milestone';
  else if (template === 'breather') role = 'recovery';

  return {
    n,
    count: Math.min(Math.floor(n * n * 0.36), count),
    maxLength: template === 'breather' ? 3 : 4 + Math.floor(progress * 4),
    bendBias: template === 'maze' ? 'zigzag' : template === 'spiral' ? 'U' : template === 'breather' ? 'L' : 'balanced',
    template,
    tier,
    minDepth: template === 'breather' ? 2 : minDepth,
    role
  };
}

function boardHash(canonicalStr) {
  return crypto.createHash('sha256').update(canonicalStr).digest('hex').slice(0, 12);
}

function build() {
  const records = [], seenCanonical = new Set(), sigCounts = new Map();
  let rejected = 0, duplicates = 0, qualitySkips = 0, seed = 10000;

  // First board (Puzzle 01 / classic/0) stays identical to preserve tutorial & existing save/test assumptions.
  const tutorial = E.compile(5, [[12, 7], [10, 11], [16, 21, 22], [4, 3]]);

  const add = (b, s, cfg, forcedFamily = null) => {
    const key = canonical(b);
    if (seenCanonical.has(key)) { duplicates++; return false; }
    const graph = E.solve(b);
    if (!graph.solved || !E.verifyOrder(b, graph.order)) throw Error('Uncertified level');
    const dna = D.extract(b);
    const pers = D.classify(b, dna);
    const family = forcedFamily || pers.primary;
    const difficulty = D.difficultyScore(b, dna);
    const slot = records.length;

    // Enforce structural novelty: reject exact degree-depth signature if over-represented (>4 times)
    if (slot >= 10 && (sigCounts.get(dna.structuralSignature) || 0) >= 4) {
      qualitySkips++;
      return false;
    }

    seenCanonical.add(key);
    sigCounts.set(dna.structuralSignature, (sigCounts.get(dna.structuralSignature) || 0) + 1);
    records.push({
      id: 'atlas-' + String(slot + 1).padStart(4, '0'),
      boardHash: boardHash(key),
      generatorVersion,
      rules: 1,
      seed: s,
      n: b.n,
      paths: b.arrows,
      solution: graph.order,
      depth: graph.depth,
      tier: cfg.tier,
      family,
      traits: pers.traits,
      difficulty,
      role: cfg.role,
      cleanupRatio: Number(dna.endgame.cleanupRatio.toFixed(3)),
      singletons: dna.endgame.singletons
    });
    return true;
  };

  add(tutorial, null, { tier: 0, role: 'tutorial' }, 'Breather');

  while (records.length < 1000 && seed < 250000) {
    const slot = records.length;
    const cfg = curriculumConfig(slot);
    let bestBoard = null, bestScore = -Infinity, bestSeed = seed;

    // Bounded multi-candidate + mutation optimization (up to 5 candidates + 1 mutant)
    const candCount = slot < 30 ? 3 : 5;
    for (let c = 0; c < candCount; c++) {
      seed++;
      const b = generateBoard(seed, {
        width: cfg.n,
        height: cfg.n,
        count: cfg.count,
        maxLength: cfg.maxLength,
        bendBias: cfg.bendBias,
        template: cfg.template,
        budget: Math.max(420, cfg.count * 22)
      });
      if (!b) { rejected++; continue; }
      certify(b);
      const q = D.scoreQuality(b, cfg.template, seenCanonical);
      if (!q.valid) { qualitySkips++; continue; }
      const exactMatch = q.personality.primary.toLowerCase() === cfg.template ? 0.35 : (q.personality.traits.some(t => t.toLowerCase() === cfg.template) ? 0.15 : 0);
      const rankScore = q.quality + exactMatch;
      if (rankScore > bestScore) { bestBoard = b; bestScore = rankScore; bestSeed = seed; }
    }

    // Try bounded mutation on best candidate to reduce singletons & deepen chains
    if (bestBoard && slot >= 10) {
      const mutant = W.mutate(bestBoard, (bestSeed ^ 0x517cc1b7) >>> 0);
      if (mutant) {
        certify(mutant);
        const mq = D.scoreQuality(mutant, cfg.template, seenCanonical);
        if (mq.valid && mq.quality > bestScore) { bestBoard = mutant; bestScore = mq.quality; }
      }
    }

    if (!bestBoard) continue;
    const dna = D.extract(bestBoard);
    if (dna.depth < cfg.minDepth && seed < 200000) { qualitySkips++; continue; }

    add(bestBoard, bestSeed, cfg);
  }

  if (records.length !== 1000) throw Error('Insufficient unique boards: ' + records.length);

  const body = 'const LEVELS = ' + JSON.stringify(records) + ';\n';
  fs.writeFileSync(output, body);
  const manifest = {
    generator: 2,
    rules: 1,
    certified: records.length,
    proceduralSeeds: seed - 10000,
    rejected,
    duplicates,
    qualitySkips,
    families: records.reduce((c, r) => { c[r.family] = (c[r.family] || 0) + 1; return c; }, {}),
    sha256: crypto.createHash('sha256').update(body).digest('hex')
  };
  console.log(JSON.stringify(manifest));
}

if (require.main === module) build();
module.exports = { generate, generateBoard, certify, canonical, random, familyOf, curriculumConfig, boardHash };
