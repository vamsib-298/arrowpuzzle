'use strict';
// Incremental DAG (engine.js createIncrementalGraph) versus recompute-from-scratch after every operation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../app/src/main/assets/engine.js');

function expected(board, liveMask) {
  const live = [], free = [];
  for (let i = 0; i < board.arrows.length; i++) if (liveMask[i]) live.push(i);
  const pending = board.blockers.map(bs => bs.filter(b => liveMask[b]).length);
  for (const i of live) if (pending[i] === 0) free.push(i);
  return { pending, free };
}
function check(board, g, liveMask, label) {
  assert.deepEqual(Array.from(g.live, Boolean), liveMask.map(Boolean), label + ': live');
  const want = expected(board, liveMask);
  assert.deepEqual(g.available(), want.free, label + ': available');
  assert.equal(g.getLegalCount(), want.free.length, label + ': legalCount');
  for (let i = 0; i < liveMask.length; i++) if (liveMask[i]) assert.equal(g.pending[i], want.pending[i], label + ': pending ' + i);
  const rem = g.solveRemaining();
  assert.equal(rem.solved, true, label + ': solveRemaining');
  assert.equal(rem.order.length, liveMask.filter(Boolean).length, label + ': order length');
}

// Board from test-engine.cjs: arrow 1 blocks arrows 0 and 2.
const b = E.compile(5, [[0, 1], [7, 2], [23, 22, 17]]);
assert.deepEqual(b.blockers.map(x => x.slice()), [[1], [], [1]]);

// 1. restoreFromLive then undo a dead arrow whose blocker is live: the arrow must stay blocked.
{
  const g = E.createIncrementalGraph(b);
  g.restoreFromLive([false, true, true]);
  check(b, g, [false, true, true], 'restore {1,2}');
  assert.equal(g.undo(0), true);
  check(b, g, [true, true, true], 'restore {1,2} + undo 0');
  assert.equal(g.remove(0), false, 'blocked arrow 0 must not be removable');
}

// 2. restoreFromLive, remove the blocker, then undo a dependent: the dependent must become free.
{
  const g = E.createIncrementalGraph(b);
  g.restoreFromLive([false, true, false]);
  assert.equal(g.remove(1), true);
  check(b, g, [false, false, false], 'restore {1} + remove 1');
  assert.equal(g.undo(0), true);
  check(b, g, [true, false, false], 'restore {1} + remove 1 + undo 0');
  assert.equal(g.remove(0), true, 'free arrow 0 must be removable');
}

// 3. Undo past the start (empty history pop) and other non-integer ids are rejected without throwing or mutating.
{
  const g = E.createIncrementalGraph(b);
  for (const id of [[].pop(), NaN, 1.5, -1, 3, 1]) {
    assert.equal(g.undo(id), false, 'undo(' + String(id) + ')');
    assert.equal(g.remove(id === 1 ? 0 : id), false, 'remove(' + String(id) + ')');
    check(b, g, [true, true, true], 'after undo(' + String(id) + ')');
  }
  assert.equal(Object.keys(g.live).length, 3, 'no stray keys on live mask');
}

// 4. Single-arrow board and a zero-arrow board object.
{
  const one = E.compile(5, [[0, 1]]);
  const g = E.createIncrementalGraph(one);
  check(one, g, [true], 'single');
  assert.equal(g.remove(0), true); check(one, g, [false], 'single removed');
  assert.equal(g.remove(0), false); assert.equal(g.undo(0), true); assert.equal(g.undo(0), false);
  check(one, g, [true], 'single undone');
  const empty = E.createIncrementalGraph({ n: 5, arrows: [], blockers: [], unlocks: [] });
  assert.equal(empty.getLegalCount(), 0);
  assert.deepEqual(empty.solveRemaining(), { solved: true, order: [] });
}

// 5. Seeded random differential over shipped levels: remove, blocked attempt, LIFO/arbitrary undo, redo, restart, restore.
{
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
  let s = 0x04D7;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  let ops = 0;
  for (const L of ctx.LEVELS.slice(0, 120)) {
    if (L.rules !== 1) continue;
    const board = E.compile(L.n, L.paths), A = board.arrows.length, g = E.createIncrementalGraph(board);
    let mask = Array(A).fill(true), hist = [], redo = [];
    for (let k = 0; k < 80; k++, ops++) {
      const want = expected(board, mask), live = mask.flatMap((v, i) => v ? [i] : []);
      const blocked = live.filter(i => !want.free.includes(i)), dead = mask.flatMap((v, i) => v ? [] : [i]);
      const r = rnd();
      if (r < 0.35 && want.free.length) { const id = pick(want.free); assert.equal(g.remove(id), true); mask[id] = false; hist.push(id); redo = []; }
      else if (r < 0.45 && blocked.length) assert.equal(g.remove(pick(blocked)), false);
      else if (r < 0.6 && hist.length) { const id = hist.pop(); assert.equal(g.undo(id), true); mask[id] = true; redo.push(id); }
      else if (r < 0.7 && dead.length) { const id = pick(dead); assert.equal(g.undo(id), true); mask[id] = true; hist = hist.filter(x => x !== id); redo = []; }
      else if (r < 0.8 && redo.length) { const id = redo.pop(); assert.equal(g.remove(id), true); mask[id] = false; hist.push(id); }
      else if (r < 0.9) { mask = mask.map(() => rnd() < 0.5); g.restoreFromLive(mask); hist = []; redo = []; }
      else { g.reset(); mask = Array(A).fill(true); hist = []; redo = []; }
      check(board, g, mask, 'level ' + L.id + ' op ' + k);
    }
  }
  assert.ok(ops >= 9000);
}
console.log('PASS incremental graph: restore+undo, restore+remove+undo, undo past start, single/empty boards, seeded differential');
