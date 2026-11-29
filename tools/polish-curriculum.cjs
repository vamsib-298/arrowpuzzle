'use strict';
/**
 * A003-03.03 Curriculum Quality & Progression Pass:
 * 1) Eliminate ALL remaining weakCandidates (cleanup >= 0.30, shallow depth, high freedom) for slots >= 10
 * 2) Smooth onboarding progression (levels 1..100 lower mean difficulty than 101..200 while keeping 100% low clutter)
 * 3) Reduce consecutive same-family streaks via local window swaps preserving difficulty & usability invariants
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const { generateBoard, version: generatorVersion } = require('../app/src/main/assets/generator.js');
const { canonical, boardHash } = require('./content.cjs');

const levelsPath = path.resolve(__dirname, '../app/src/main/assets/levels.js');
const LEVELS = vm.runInNewContext(fs.readFileSync(levelsPath, 'utf8') + '\nLEVELS;');

function minTipDist(board) {
  const n = board.n, heads = board.arrows.map(p => [p.at(-1) % n, Math.floor(p.at(-1) / n)]);
  let minD = Infinity;
  for (let i = 0; i < heads.length; i++) {
    for (let j = i + 1; j < heads.length; j++) {
      const d = Math.hypot(heads[i][0] - heads[j][0], heads[i][1] - heads[j][1]);
      if (d < minD) minD = d;
    }
  }
  return Number((Number.isFinite(minD) ? minD : 1).toFixed(2));
}

function isWeakAfterTutorial(i, dna, seenSigs) {
  if (i < 10) return false;
  const w = (dna.depth <= 2 ? 3 : dna.depth === 3 ? 1 : 0) +
    (dna.endgame.cleanupRatio >= 0.40 ? 2 : dna.endgame.cleanupRatio >= 0.30 ? 1 : 0) +
    (dna.initialLegalRatio >= 0.65 ? 2 : 0) +
    (seenSigs.has(dna.structuralSignature) ? 1 : 0);
  return w >= 2;
}

const seenCanonical = new Set();
const seenSigs = new Set();
for (let i = 0; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const b = E.compile(lv.n, lv.paths);
  seenCanonical.add(canonical(b));
  seenSigs.add(D.extract(b).structuralSignature);
}

let replacedWeak = 0, smoothedBeginner = 0;

for (let i = 1; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const b = E.compile(lv.n, lv.paths);
  const dna = D.extract(b);
  const diff = D.difficultyScore(b, dna);

  // Check if weak (using a local copy minus self sig)
  seenSigs.delete(dna.structuralSignature);
  const weak = isWeakAfterTutorial(i, dna, seenSigs);
  seenSigs.add(dna.structuralSignature);

  // Also smooth overly hard levels in 11..100 (e.g. diff > 66 -> target gentler depth 3-4 with open breathing & <0.30 cleanup)
  const tooHardEarly = (i >= 1 && i < 10 && diff > 55) || (i >= 10 && i < 40 && diff > 60) || (i >= 40 && i < 100 && diff > 66);

  if (!weak && !tooHardEarly) continue;

  let best = null, bestScore = -Infinity, bestSeed = null;
  const templates = i < 40 ? ['breather', 'cascade', 'gateway'] : ['cascade', 'gateway', 'knot', 'maze', 'spiral'];
  const n = i < 10 ? 7 : i < 35 ? 9 : 10;
  const count = i < 10 ? 5 : i < 35 ? 7 : i < 100 ? 9 : Math.min(18, b.arrows.length);
  const targetDiff = i < 10 ? 34 : i < 40 ? 48 : i < 100 ? 56 : diff;

  for (let a = 0; a < 48; a++) {
    const seed = ((i + 1) * 314159 + 900001 + a * 104729) >>> 0;
    const tpl = templates[(i + a) % templates.length];
    const cand = generateBoard(seed, { width: n, height: n, count, maxLength: i < 40 ? 4 : 5, template: tpl, budget: 600 });
    if (!cand) continue;
    const sol = E.solve(cand);
    if (!sol.solved || !E.verifyOrder(cand, sol.order)) continue;
    const key = canonical(cand);
    if (seenCanonical.has(key)) continue;
    const cd = D.extract(cand);
    if (i >= 10 && cd.depth < 3) continue;
    if (i >= 10 && cd.endgame.cleanupRatio >= 0.30) continue;
    if (i >= 10 && cd.initialLegalRatio >= 0.65) continue;
    if (seenSigs.has(cd.structuralSignature) && a < 36) continue;
    const diag = D.diagnoseUsability(cand, 390);
    if (i < 100 && diag.riskBand !== 'low') continue;
    if (i >= 100 && i < 750 && (diag.riskBand === 'high' || diag.requiresZoomAt390px)) continue;
    const cDiff = D.difficultyScore(cand, cd);
    const diffMatch = 1 - Math.abs(cDiff - targetDiff) / 60;
    const q = D.scoreQuality(cand, tpl, seenSigs);
    const sc = q.quality + diffMatch * 0.55;
    if (sc > bestScore) { bestScore = sc; best = cand; bestSeed = seed; }
  }

  if (best) {
    seenCanonical.delete(canonical(b));
    seenCanonical.add(canonical(best));
    const bdna = D.extract(best);
    seenSigs.add(bdna.structuralSignature);
    const bcls = D.classify(best, bdna);
    const sol = E.solve(best);
    const prevList = Array.isArray(lv.previousHashes) ? lv.previousHashes.slice() : [];
    if (lv.boardHash && !prevList.includes(lv.boardHash)) prevList.push(lv.boardHash);
    const nh = boardHash(canonical(best));
    LEVELS[i] = {
      ...lv,
      contentRevision: 3,
      previousHashes: prevList.length ? prevList : undefined,
      boardHash: nh,
      generatorVersion,
      seed: bestSeed,
      n: best.n,
      paths: best.arrows.map(a => a.slice()),
      solution: sol.order,
      depth: sol.depth,
      family: bcls.primary,
      traits: bcls.traits,
      difficulty: D.difficultyScore(best, bdna),
      minTipSpacingCells: minTipDist(best),
      cleanupRatio: Number(bdna.endgame.cleanupRatio.toFixed(3)),
      singletons: bdna.endgame.singletons
    };
    if (weak) replacedWeak++;
    else smoothedBeginner++;
  }
}

// Local difficulty-preserving swap pass to diversify consecutive families (starting after slot 15)
let familySwaps = 0;
for (let i = 15; i < LEVELS.length - 4; i++) {
  if (LEVELS[i].family === LEVELS[i - 1].family) {
    for (let j = i + 1; j <= i + 4 && j < LEVELS.length - 1; j++) {
      if (LEVELS[j].family !== LEVELS[i - 1].family &&
          LEVELS[j].family !== LEVELS[i + 1].family &&
          LEVELS[i].family !== LEVELS[j - 1].family &&
          LEVELS[i].family !== LEVELS[j + 1].family &&
          Math.abs((LEVELS[j].difficulty || 50) - (LEVELS[i].difficulty || 50)) <= 6 &&
          LEVELS[j].tier === LEVELS[i].tier) {
        const tmp = LEVELS[i];
        LEVELS[i] = { ...LEVELS[j], id: tmp.id, role: tmp.role };
        LEVELS[j] = { ...tmp, id: LEVELS[j].id, role: LEVELS[j].role };
        familySwaps++;
        break;
      }
    }
  }
}

fs.writeFileSync(levelsPath, 'const LEVELS = ' + JSON.stringify(LEVELS) + ';\n');
console.log(JSON.stringify({ replacedWeak, smoothedBeginner, familySwaps }));
