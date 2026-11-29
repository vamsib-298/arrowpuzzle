'use strict';
const assert = require('node:assert/strict');
const E = require('../app/src/main/assets/engine.js');
const M = require('../app/src/main/assets/mechanics.js');
const Studio = require('../app/src/main/assets/studio.js');
const W = require('../app/src/main/assets/workshop.js');

// 1. Verify ALL Adventure chapters (Rules 1 & Rules 2) solve cleanly from initial state via Solver/A*
let chaptersChecked = 0;
for (const ch of Studio.ADVENTURE_CHAPTERS) {
  for (const lv of ch.levels) {
    chaptersChecked++;
    if (lv.rules === 2) {
      const p = M.compile(lv);
      const astar = M.solveAStar(p, 50000);
      assert.equal(astar.status, 'solved', 'Chapter level unsolved: ' + lv.name);
      const sess = M.createSession(p, false);
      for (const act of astar.actions) {
        const res = sess.dispatch({ seq: sess.getState().serial + 1, type: act.type === 'escape' ? 'attempt' : act.type, id: act.id });
        assert.ok(['removed', 'rotated', 'reversed'].includes(res.event), lv.name + ' failed step');
      }
      assert.equal(sess.getState().live.some(Boolean), false);
    } else {
      const b = E.compile(lv.n, lv.paths);
      const sol = E.solve(b);
      assert.equal(sol.solved, true);
      assert.equal(E.verifyOrder(b, sol.order), true);
    }
  }
}

// 2. Exhaustive reachable-state solvability & recoverable dead-end classification across all 7 mechanics
const clockwork = M.compile({
  rules: 2, n: 6,
  paths: [[6, 7], [14, 8], [26, 27], [30, 31]],
  rotating: [0], reversible: [2], locks: [[1, 0]], gates: [[28, 1]]
});
const analysis = M.analyzeSolvability(clockwork, 8000);
assert.equal(analysis.hasSolution, true);
assert.ok(analysis.exploredStates >= 4);
assert.equal(analysis.allReachableSolvable, true);

// Dead-end classification: mutual lock cycle (0 blocked by 1, 1 locked by 0) -> deadlocked puzzle
const deadlocked = M.compile({ rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], locks: [[1, 0]] });
const branchAnalysis = M.analyzeSolvability(deadlocked, 8000);
assert.equal(branchAnalysis.hasSolution, false);
assert.ok(branchAnalysis.deadEndCount >= 1);
assert.equal(branchAnalysis.deadEndCount, branchAnalysis.exploredStates, 'an exhaustively unsolvable puzzle has only dead ends');
assert.equal(branchAnalysis.truncated, false);

// A state budget cut must never invent dead ends: unexpanded frontier states are undetermined, not dead.
const spinners = M.compile({ rules: 2, n: 6, paths: [[0, 1], [12, 13], [24, 25]], rotating: [0, 1, 2] });
const spinnersFull = M.analyzeSolvability(spinners, 1e6);
assert.equal(spinnersFull.exploredStates, 125);
assert.equal(spinnersFull.deadEndCount, 0);
assert.equal(spinnersFull.truncated, false);
assert.equal(spinnersFull.allReachableSolvable, true);
const spinnersCut = M.analyzeSolvability(spinners, 40);
assert.equal(spinnersCut.hasSolution, true);
assert.equal(spinnersCut.truncated, true);
assert.equal(spinnersCut.deadEndCount, 0, 'truncation reported false dead ends');
assert.ok(spinnersCut.undeterminedStates > 0);
assert.equal(spinnersCut.allReachableSolvable, false, 'a truncated search cannot prove all states solvable');
const spinnersBudget = M.analyzeSolvability(spinners, 5);
assert.equal(spinnersBudget.truncated, true);
assert.equal(spinnersBudget.deadEndCount, 0);

// Linked group partial-failure safety (if one link is blocked, neither exits nor changes lives unfairly inconsistently)
const linked = M.compile({ rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], links: [[0, 2]] });
const ls = M.createSession(linked, false);
const blkRes = ls.dispatch({ seq: 1, type: 'attempt', id: 0 });
assert.equal(blkRes.event, 'blocked');
assert.equal(ls.getState().lives, 2);
// Removing key #2 allows twin group [0,2] together cleanly -> check both removed cleanly by unlocking #1 first
ls.dispatch({ seq: 2, type: 'attempt', id: 1 });
const grpOk = ls.dispatch({ seq: 3, type: 'attempt', id: 0 });
assert.equal(grpOk.event, 'removed');
assert.equal(grpOk.state.live[0], false);
assert.equal(grpOk.state.live[2], false);

// Flow unlimited lives in Rules 2: locked arrow returns 'blocked' advancing serial cleanly; non-rotating rotate returns 'ignored'
const flowMech = M.createSession(clockwork, true);
assert.equal(flowMech.dispatch({ seq: 1, type: 'attempt', id: 1 }).event, 'blocked');
assert.equal(flowMech.getState().serial, 1);
assert.equal(flowMech.dispatch({ seq: 2, type: 'rotate', id: 1 }).event, 'ignored');
assert.equal(flowMech.getState().serial, 1);
const unlockedBlocked = M.createSession(M.compile({ rules: 2, n: 5, paths: [[10, 11], [12, 7]], reversible: [0] }), true);
for (let k = 1; k <= 5; k++) {
  const b = unlockedBlocked.dispatch({ seq: k, type: 'attempt', id: 0 });
  assert.equal(b.event, 'blocked');
  assert.equal(unlockedBlocked.getState().serial, k);
}
assert.equal(unlockedBlocked.getState().lives, 3, 'Flow unlimited preserves infinite life safety');

// Portal cycle / self-tail deadlock detection
const cyclePortal = M.compile({ rules: 2, n: 5, paths: [[11, 12]], portals: [[13, 10]] });
assert.equal(M.solve(cyclePortal, 5000).status, 'deadlock');

// Puzzle share/import roundtrip & invalid rejection parity (Workshop.decode + Studio)
const encodedR2 = JSON.stringify({ rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], rotating: [0], locks: [[1, 0]], name: 'Shared Mech' });
const decodedR2 = W.decode(encodedR2);
assert.equal(decodedR2.rules, 2);
assert.ok(Array.isArray(decodedR2.solution) && decodedR2.solution.length > 0);
assert.throws(() => W.decode('{"rules":1,"n":5,"paths":[[0,1],[1,2]]}'));
assert.throws(() => W.decode('x'.repeat(270000)));

console.log(JSON.stringify({ chaptersChecked, clockworkExploredStates: analysis.exploredStates, deadEndBranchesCaught: branchAnalysis.deadEndCount, linkedGroupVerified: true, flowRules2Unlimited: true, portalDeadlockDetected: true, shareDecodeVerified: true }));
