'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');

const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'levels.js'), 'utf8');
const LEVELS = vm.runInNewContext(src + '; LEVELS;');

function canonicalD4(board) {
  const n = board.n;
  let best = null;
  for (let flip = 0; flip < 2; flip++) {
    for (let rot = 0; rot < 4; rot++) {
      const transformed = board.arrows.map(p => p.map(c => {
        let x = c % n, y = Math.floor(c / n);
        if (flip) x = n - 1 - x;
        for (let r = 0; r < rot; r++) [x, y] = [n - 1 - y, x];
        return [x, y];
      }));
      let minX = Infinity, minY = Infinity;
      for (const p of transformed) for (const [x, y] of p) { if (x < minX) minX = x; if (y < minY) minY = y; }
      const norm = transformed.map(p => p.map(([x, y]) => (y - minY) * n + (x - minX))).sort((a, b) => a[0] - b[0]);
      const key = n + ':' + JSON.stringify(norm);
      if (best === null || key < best) best = key;
    }
  }
  return best;
}

const exactSet = new Set(), symSet = new Set(), structSigSet = new Set(), structCounts = {};
let exactDupes = 0, symDupes = 0, consecutiveSameFamily = 0;
const familyDist = {}, depthDist = {}, weakRegister = [], difficultyBy100 = Array(10).fill(0);
let prevFam = null, sumOpening = 0, sumCleanup = 0, sumBreak = 0, sumDepth = 0;

for (let i = 0; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const board = E.compile(lv.n, lv.paths);
  const dna = D.extract(board);
  const cls = D.classify(board, dna);
  const q = D.scoreQuality(board, cls.primary.toLowerCase(), structSigSet);
  structSigSet.add(dna.structuralSignature);
  const exactKey = lv.n + ':' + JSON.stringify(lv.paths);
  if (exactSet.has(exactKey)) exactDupes++;
  exactSet.add(exactKey);
  const symKey = canonicalD4(board);
  if (symSet.has(symKey)) symDupes++;
  symSet.add(symKey);

  structCounts[dna.structuralSignature] = (structCounts[dna.structuralSignature] || 0) + 1;
  familyDist[cls.primary] = (familyDist[cls.primary] || 0) + 1;
  depthDist[dna.depth] = (depthDist[dna.depth] || 0) + 1;
  if (i > 0 && cls.primary === prevFam) consecutiveSameFamily++;
  prevFam = cls.primary;

  sumOpening += dna.initialLegalRatio;
  sumCleanup += dna.endgame.cleanupRatio;
  sumBreak += dna.unlocking.breakthroughs;
  sumDepth += dna.depth;
  difficultyBy100[Math.floor(i / 100)] += D.difficultyScore(board, dna);

  // Flag weak levels (excluding intentional onboarding tutorials 0..9)
  const weaknessScore = (i >= 10)
    ? (dna.depth <= 2 ? 3 : dna.depth === 3 ? 1 : 0)
      + (dna.endgame.cleanupRatio >= 0.40 ? 2 : dna.endgame.cleanupRatio >= 0.30 ? 1 : 0)
      + (dna.initialLegalRatio >= 0.65 ? 2 : 0)
      + (structCounts[dna.structuralSignature] > 1 ? 1 : 0)
    : 0;
  if (weaknessScore >= 2) {
    weakRegister.push({
      index: i,
      id: lv.id || ('L' + (i + 1)),
      name: lv.name,
      n: lv.n,
      arrows: dna.arrows,
      depth: dna.depth,
      openingRatio: Number(dna.initialLegalRatio.toFixed(3)),
      cleanupRatio: Number(dna.endgame.cleanupRatio.toFixed(3)),
      family: cls.primary,
      quality: Number(q.quality.toFixed(3)),
      weaknessScore,
      reasons: [
        ...(dna.depth <= 2 ? ['shallow_depth'] : dna.depth === 3 ? ['depth_3'] : []),
        ...(dna.endgame.cleanupRatio >= 0.30 ? ['high_cleanup_tail'] : []),
        ...(dna.initialLegalRatio >= 0.65 ? ['high_initial_freedom'] : []),
        ...(structCounts[dna.structuralSignature] > 1 ? ['approx_structural_repeat'] : [])
      ]
    });
  }
}

weakRegister.sort((a, b) => b.weaknessScore - a.weaknessScore || a.quality - b.quality);
const summary = {
  total: LEVELS.length,
  exactDuplicates: exactDupes,
  symmetryDuplicates: symDupes,
  approxStructuralRepeats: Object.values(structCounts).filter(c => c > 1).reduce((s, c) => s + (c - 1), 0),
  consecutiveSameFamilyCount: consecutiveSameFamily,
  averages: {
    depth: Number((sumDepth / LEVELS.length).toFixed(3)),
    openingRatio: Number((sumOpening / LEVELS.length).toFixed(3)),
    cleanupRatio: Number((sumCleanup / LEVELS.length).toFixed(3)),
    breakthroughs: Number((sumBreak / LEVELS.length).toFixed(3))
  },
  difficultyByHundred: difficultyBy100.map(v => Number((v / 100).toFixed(2))),
  familyDist,
  depthDist,
  weakCandidatesCount: weakRegister.length,
  top20WeakCandidates: weakRegister.slice(0, 20)
};

fs.writeFileSync(path.join(__dirname, '..', 'docs', 'level-generation', 'WEAK_LEVEL_REGISTER.json'), JSON.stringify({ summary, weakRegister }, null, 2));
console.log(JSON.stringify(summary, null, 2));
