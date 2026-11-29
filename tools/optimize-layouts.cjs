'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const W = require('../app/src/main/assets/workshop.js');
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

function buildRecord(id, b, seed, tier, role, fallbackName, prevHash, revision = 3) {
  const sol = E.solve(b);
  if (!sol.solved || !E.verifyOrder(b, sol.order)) throw Error('Uncertified optimization at ' + id);
  const dna = D.extract(b);
  const pers = D.classify(b, dna);
  const key = canonical(b);
  const bHash = boardHash(key);
  return {
    id,
    name: fallbackName,
    contentRevision: revision,
    previousHashes: prevHash && prevHash !== bHash ? [prevHash] : undefined,
    boardHash: bHash,
    generatorVersion,
    rules: 1,
    seed,
    n: b.n,
    paths: b.arrows.map(a => a.slice()),
    solution: sol.order,
    depth: sol.depth,
    tier,
    family: pers.primary,
    traits: pers.traits,
    difficulty: D.difficultyScore(b, dna),
    minTipSpacingCells: minTipDist(b),
    role: role || 'standard',
    cleanupRatio: Number(dna.endgame.cleanupRatio.toFixed(3)),
    singletons: dna.endgame.singletons
  };
}

function searchSpaciousCandidate(slot, cfg, seenCanonical, sigCounts) {
  let best = null, bestScore = -Infinity, bestSeed = null;
  const templates = ['cascade', 'gateway', 'knot', 'maze', 'spiral', 'symphony'];
  for (let attempt = 0; attempt < 36; attempt++) {
    const seed = ((slot + 1) * 161803 + 700001 + attempt * 265443) >>> 0;
    const tpl = attempt % 5 === 0 ? 'breather' : (cfg.template || templates[(slot + attempt) % templates.length]);
    const b = generateBoard(seed, {
      width: cfg.n,
      height: cfg.n,
      count: cfg.count,
      maxLength: cfg.maxLength,
      bendBias: cfg.bendBias || 'balanced',
      template: tpl,
      budget: Math.max(560, cfg.count * 26)
    });
    if (!b) continue;
    const sol = E.solve(b);
    if (!sol.solved || !E.verifyOrder(b, sol.order)) continue;
    const key = canonical(b);
    if (seenCanonical.has(key)) continue;
    const dna = D.extract(b);
    if (dna.depth < cfg.minDepth) continue;
    if (cfg.maxCleanup !== undefined && dna.endgame.cleanupRatio > cfg.maxCleanup && attempt < 26) continue;
    const tipDist = minTipDist(b);
    if (cfg.minTip !== undefined && tipDist < cfg.minTip && attempt < 28) continue;
    if ((sigCounts.get(dna.structuralSignature) || 0) >= 3 && attempt < 28) continue;
    const diag = D.diagnoseUsability(b, 390);
    if (cfg.maxLegacyClutter !== undefined && diag.clutterScore > cfg.maxLegacyClutter && attempt < 30) continue;

    const q = D.scoreQuality(b, tpl, seenCanonical);
    const tipBonus = Math.min(2.0, tipDist) * 0.25;
    const clutterPenalty = diag.device.clutterScore * 0.45;
    const score = q.quality + tipBonus - clutterPenalty;
    if (score > bestScore) { bestScore = score; best = b; bestSeed = seed; }
  }
  return best ? { board: best, seed: bestSeed } : null;
}

const seenCanonical = new Set();
const sigCounts = new Map();
const prevSnapshots = [];
let expandedCount = 0, regeneratedCount = 0, enrichedOnly = 0;
const out = [];

for (let i = 0; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const origBoard = E.compile(lv.n, lv.paths);
  const origDiag = D.diagnoseUsability(origBoard, 390);
  const origDna = D.extract(origBoard);
  const origHash = lv.boardHash || boardHash(canonical(origBoard));
  prevSnapshots.push({ id: lv.id, n: lv.n, paths: lv.paths, boardHash: origHash });

  let finalBoard = origBoard;
  let finalSeed = lv.seed ?? null;
  let tier = lv.tier !== undefined ? lv.tier : Math.min(4, Math.floor(i / 180));
  let changed = false;

  // Keep Puzzle 01 identical for tutorial & test suite guarantees
  if (i > 0) {
    if (i < 100) {
      // Levels 2..100: zero high-risk, zero zoom, push toward 'low' risk & clean tip spacing >= 1.41
      const minD = i < 10 ? 2 : i < 30 ? 2 : 3;
      if (origDiag.clutterScore >= 0.45 || origDiag.minTipSpacingPx < 24 || origDna.depth < minD) {
        const exp = W.optimizeLayout(origBoard, { targetN: Math.min(10, Math.max(origBoard.n, 8)), maxClutter: 0.44 });
        const expDiag = D.diagnoseUsability(exp, 390);
        const expKey = canonical(exp);
        if (exp.n !== origBoard.n && expDiag.clutterScore <= 0.44 && !seenCanonical.has(expKey) && D.extract(exp).depth >= minD) {
          finalBoard = exp; expandedCount++; changed = true;
        } else {
          const targetCount = i < 10 ? Math.min(7, origBoard.arrows.length) : i < 30 ? Math.min(8, origBoard.arrows.length) : Math.min(9, origBoard.arrows.length);
          const targetN = i < 10 ? Math.max(6, origBoard.n) : i < 30 ? Math.max(8, origBoard.n) : 10;
          const res = searchSpaciousCandidate(i, {
            n: targetN, count: targetCount, maxLength: i < 30 ? 4 : 5, minDepth: minD,
            maxCleanup: 0.34, minTip: 1.41, maxLegacyClutter: 0.445
          }, seenCanonical, sigCounts);
          if (res) { finalBoard = res.board; finalSeed = res.seed; regeneratedCount++; changed = true; }
        }
      }
    } else if (i < 600) {
      // Levels 101..600: ZERO mandatory zoom & ZERO legacy 'high' risk (<0.72), improve depth/cleanup tails
      tier = i < 200 ? 2 : i < 420 ? 3 : 4;
      const needsFix = origDiag.clutterScore >= 0.72 || origDiag.requiresZoomAt390px || origDna.depth < 4 || origDna.endgame.cleanupRatio > 0.32 || origBoard.arrows.length > 18;
      if (needsFix) {
        const exp = origBoard.arrows.length <= 18 ? W.expandBoard(origBoard, Math.min(12, Math.max(11, origBoard.n + 1))) : null;
        if (exp && !seenCanonical.has(canonical(exp)) && D.diagnoseUsability(exp, 390).clutterScore < 0.72 && D.extract(exp).depth >= 4 && D.extract(exp).endgame.cleanupRatio <= 0.32) {
          finalBoard = exp; expandedCount++; changed = true;
        } else {
          const cnt = Math.min(18, Math.max(13, Math.min(origBoard.arrows.length, 15 + Math.floor((i - 100) / 140))));
          const res = searchSpaciousCandidate(i, {
            n: cnt >= 17 ? 12 : 11, count: cnt, maxLength: 6, minDepth: 4,
            maxCleanup: 0.25, minTip: 1.41, maxLegacyClutter: 0.715
          }, seenCanonical, sigCounts);
          if (res) { finalBoard = res.board; finalSeed = res.seed; regeneratedCount++; changed = true; }
        }
      }
    } else if (i < 750) {
      // Levels 601..750: High mastery at 1x mobile fit (n=12, 18-19 deep arrows -> 0 mandatory zoom, legacy <0.72!)
      tier = 4;
      if (origDiag.requiresZoomAt390px || origDiag.clutterScore >= 0.72 || origDna.depth < 5) {
        const res = searchSpaciousCandidate(i, {
          n: 12, count: 18 + (i % 2), maxLength: 7, minDepth: 5,
          maxCleanup: 0.24, minTip: 1.41, maxLegacyClutter: 0.718
        }, seenCanonical, sigCounts);
        if (res) { finalBoard = res.board; finalSeed = res.seed; regeneratedCount++; changed = true; }
      }
    } else {
      // Levels 751..1000: Expert Pinnacle showcases (cap n<=15 for >=24px rendered pitch, ensure clean tip separation!)
      tier = 4;
      const td = minTipDist(origBoard);
      if (origBoard.n >= 16 || td < 1.41 || origDna.depth < 5 || origDna.endgame.cleanupRatio > 0.30) {
        const targetN = i < 900 ? 13 : i < 960 ? 14 : 15;
        const targetCnt = targetN === 13 ? 21 : targetN === 14 ? 24 : 26;
        const res = searchSpaciousCandidate(i, {
          n: targetN, count: targetCnt, maxLength: 7, minDepth: 5,
          maxCleanup: 0.24, minTip: 1.41
        }, seenCanonical, sigCounts);
        if (res) { finalBoard = res.board; finalSeed = res.seed; regeneratedCount++; changed = true; }
      }
    }
  }

  // Ensure uniqueness unconditionally
  let key = canonical(finalBoard);
  if (i > 0 && seenCanonical.has(key)) {
    const res = searchSpaciousCandidate(i + 5000, {
      n: Math.min(12, Math.max(8, finalBoard.n)), count: Math.min(18, finalBoard.arrows.length),
      maxLength: 6, minDepth: i < 30 ? 2 : 4, minTip: 1.41
    }, seenCanonical, sigCounts);
    if (res) { finalBoard = res.board; finalSeed = res.seed; regeneratedCount++; changed = true; key = canonical(finalBoard); }
  }

  seenCanonical.add(key);
  const fdna = D.extract(finalBoard);
  sigCounts.set(fdna.structuralSignature, (sigCounts.get(fdna.structuralSignature) || 0) + 1);
  if (!changed) enrichedOnly++;
  out.push(buildRecord(lv.id, finalBoard, finalSeed, tier, lv.role, lv.name, origHash, changed ? 3 : (lv.contentRevision || 2)));
}

fs.writeFileSync(levelsPath, 'const LEVELS = ' + JSON.stringify(out) + ';\n');
const auditDir = path.resolve(__dirname, '../docs/testing/evidence/audit003');
fs.mkdirSync(auditDir, { recursive: true });
fs.writeFileSync(path.join(auditDir, 'levels-audit002-snapshots.json'), JSON.stringify(prevSnapshots.filter((s, idx) => out[idx].boardHash !== s.boardHash)));
console.log(JSON.stringify({ total: out.length, expandedCount, regeneratedCount, unchangedWithEnrichedMeta: enrichedOnly, changedTotal: expandedCount + regeneratedCount }));
