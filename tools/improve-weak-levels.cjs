'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const D = require('../app/src/main/assets/dna.js');
const W = require('../app/src/main/assets/workshop.js');

const levelsPath = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'levels.js');
const src = fs.readFileSync(levelsPath, 'utf8');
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

const symSet = new Set();
const sigSet = new Set();
let upgraded = 0;

for (let i = 0; i < LEVELS.length; i++) {
  const lv = LEVELS[i];
  const board = E.compile(lv.n, lv.paths);
  const dna = D.extract(board);
  const cls = D.classify(board, dna);
  const sym = canonicalD4(board);
  const weak = (i >= 20) && (
    dna.depth <= 2 ||
    (dna.depth === 3 && (dna.endgame.cleanupRatio >= 0.38 || dna.initialLegalRatio >= 0.65)) ||
    dna.endgame.cleanupRatio >= 0.45 ||
    sigSet.has(dna.structuralSignature)
  );
  if (!weak) {
    symSet.add(sym);
    sigSet.add(dna.structuralSignature);
    continue;
  }

  let bestCand = null, bestScore = -1, bestDna = null, bestSym = null, bestCls = null;
  const templates = ['cascade', 'gateway', 'knot', 'maze', 'spiral', 'symphony'];
  const count = Math.max(lv.paths.length, Math.min(Math.floor(lv.n * lv.n * 0.45), dna.arrows + 2));
  for (let t = 0; t < 28; t++) {
    const seed = (i * 7919 + 400001 + t * 104729) >>> 0;
    const tpl = templates[(i + t) % templates.length];
    const cand = G.generateBoard(seed, { width: lv.n, height: lv.n, count, template: tpl, maxLength: 5, budget: 520, cache: false });
    if (!cand) continue;
    const sol = E.solve(cand);
    if (!sol.solved || !E.verifyOrder(cand, sol.order)) continue;
    const cSym = canonicalD4(cand);
    if (symSet.has(cSym)) continue;
    const cDna = D.extract(cand);
    if (cDna.depth < 4 || cDna.endgame.cleanupRatio > 0.30 || sigSet.has(cDna.structuralSignature)) continue;
    const cCls = D.classify(cand, cDna);
    const q = D.scoreQuality(cand, tpl, sigSet).quality;
    if (q > bestScore) { bestScore = q; bestCand = cand; bestDna = cDna; bestSym = cSym; bestCls = cCls; }
  }
  if (bestCand) {
    const sol = E.solve(bestCand);
    const boardHash = crypto.createHash('sha256').update(bestCand.n + ':' + JSON.stringify(bestCand.arrows)).digest('hex').slice(0, 16);
    LEVELS[i] = {
      id: lv.id,
      name: lv.name,
      role: lv.role,
      family: bestCls.primary,
      n: bestCand.n,
      paths: bestCand.arrows.map(a => a.slice()),
      solution: sol.order,
      depth: bestDna.depth,
      boardHash
    };
    symSet.add(bestSym);
    sigSet.add(bestDna.structuralSignature);
    upgraded++;
  } else {
    symSet.add(sym);
    sigSet.add(dna.structuralSignature);
  }
}

const output = 'const LEVELS = ' + JSON.stringify(LEVELS) + ';';
fs.writeFileSync(levelsPath, output);
const sha = crypto.createHash('sha256').update(output).digest('hex');
console.log(JSON.stringify({ upgraded, total: LEVELS.length, sha256: sha }));
