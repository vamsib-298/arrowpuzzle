'use strict';
const assert = require('node:assert/strict');
const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const D = require('../app/src/main/assets/dna.js');
const W = require('../app/src/main/assets/workshop.js');

// 1. Expert mode up to 24x24 scaling & quality validation
const fallback = E.compile(5, [[12, 7], [10, 11], [16, 21, 22], [4, 3]]);
const exp0 = W.chooseExpert(8801, 0, fallback);
const exp6 = W.chooseExpert(8807, 6, fallback);
assert.equal(exp0.source, 'expert');
assert.equal(exp0.board.n, 12);
assert.equal(exp6.source, 'expert');
assert.equal(exp6.board.n, 24);
assert.equal(E.solve(exp6.board).solved, true);
assert.ok(D.extract(exp6.board).depth >= 5);

// 2. Custom text puzzles (A-Z, 0-9, isolated component pruning, full solve verification, safe error handling)
const maskAtlas = G.textToMask('ATLAS');
assert.equal(maskAtlas.text, 'ATLAS');
assert.ok(maskAtlas.cells.length > 20);
const txtRes = G.generateTextPuzzle('GO 1', 707);
assert.equal(txtRes.valid, true);
assert.equal(E.verifyOrder(txtRes.board, txtRes.solution), true);
assert.ok(txtRes.paths.length >= 2 && txtRes.n <= 48);
// All arrows must lie strictly inside glyph mask
const allowedSet = new Set(txtRes.mask);
for (const a of txtRes.paths) for (const c of a) assert.equal(allowedSet.has(c), true);
// Unsupported characters or empty input reject safely
assert.throws(() => G.textToMask(''), /1-8 characters/);
assert.throws(() => G.textToMask('bad@char'), /Unsupported character/);

console.log('PASS Stage 03: Quality upgrades, Expert mode (up to 24x24), and Text glyph puzzle generation');
