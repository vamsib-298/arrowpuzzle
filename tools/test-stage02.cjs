'use strict';
const assert = require('node:assert/strict');
const E = require('../app/src/main/assets/engine.js');
const G = require('../app/src/main/assets/generator.js');
const W = require('../app/src/main/assets/workshop.js');
const { handleWorkerMessage } = require('../app/src/main/assets/worker.js');

// 1. Occupancy row/col insert + remove + nearest + all blocker consistency
const b10 = G.generateBoard(1234, { width: 10, height: 10, count: 22, template: 'cascade' });
const rc = E.buildRowColIndex(b10.n, b10.arrows);
const live = b10.arrows.map(() => true);
for (let id = 0; id < b10.arrows.length; id++) {
  assert.equal(E.queryRowColBlockers(rc, b10.n, b10.arrows[id], id, live, false), E.referenceBlocker(b10, id, live.flatMap((v, i) => v ? [i] : [])));
  assert.deepEqual(E.queryRowColBlockers(rc, b10.n, b10.arrows[id], id, live, true), b10.blockers[id]);
}
const removedId = E.solve(b10).order[0];
for (const c of b10.arrows[removedId]) rc.removeCell(c, removedId);
live[removedId] = false;
for (let id = 0; id < b10.arrows.length; id++) {
  if (!live[id]) continue;
  assert.equal(E.queryRowColBlockers(rc, b10.n, b10.arrows[id], id, live, false), E.referenceBlocker(b10, id, live.flatMap((v, i) => v ? [i] : [])));
}
for (const c of b10.arrows[removedId]) rc.insertCell(c, removedId);
live[removedId] = true;

// 2. Incremental DAG vs full solve across long chain & dense 48x48
const longChain = G.generateBoard(888, { width: 12, height: 12, count: 28, template: 'cascade' });
const inc = E.createIncrementalGraph(longChain);
let st = E.initial(longChain);
for (let step = 0; step < 12; step++) {
  const id = E.hint(longChain, st);
  assert.ok(id >= 0);
  assert.equal(inc.remove(id), true);
  st = E.dispatch(longChain, st, { seq: st.serial + 1, type: 'attempt', id }).state;
  const expectLegal = longChain.arrows.filter((_, k) => st.live[k] && longChain.blockers[k].every(b => !st.live[b])).length;
  assert.equal(inc.getLegalCount(), expectLegal);
}
const lastRemoved = st.history.at(-1).id;
assert.equal(inc.undo(lastRemoved), true);
st = E.dispatch(longChain, st, { seq: st.serial + 1, type: 'undo' }).state;
const expectAfterUndo = longChain.arrows.filter((_, k) => st.live[k] && longChain.blockers[k].every(b => !st.live[b])).length;
assert.equal(inc.getLegalCount(), expectAfterUndo);

// 3. Generator LRU cache & eviction & strategy compare
G.clearCandidateCache();
for (let s = 1; s <= 135; s++) {
  G.generateBoard(s, { width: 8, height: 8, count: 10, template: 'gateway' });
}
const stAfter = G.getCacheStats();
assert.ok(stAfter.entries <= stAfter.maxEntries);
assert.ok(stAfter.evictions >= 1);
const hitTest = G.generateBoard(135, { width: 8, height: 8, count: 10, template: 'gateway' });
assert.ok(hitTest && E.solve(hitTest).solved);
const strat = G.compareStrategies(5000, 18, 10, 10);
assert.ok(strat.graph_cascade.accepted >= 1 && strat.graph_knot.accepted >= 1);

// 4. Background generation contract, cancellation, stale suppression, & repeated failure resilience
(async () => {
  const r1 = await W.background.requestAsync(4201, { width: 10, height: 10, count: 18, template: 'cascade' }, { isActive: true });
  assert.equal(r1.status, 'ok');
  assert.equal(r1.stale, false);
  assert.ok(r1.board && E.verifyOrder(r1.board, r1.solution));

  // Stale request superseded by newer active request
  const pOld = W.background.requestAsync(4202, { width: 8, height: 8, count: 10 }, { isActive: true });
  const pNew = W.background.requestAsync(4203, { width: 8, height: 8, count: 10 }, { isActive: true });
  const [oldRes, newRes] = await Promise.all([pOld, pNew]);
  assert.equal(oldRes.stale, true);
  assert.equal(newRes.stale, false);

  // Explicit cancellation & invalid capacity failure recovery
  const pCancel = W.background.requestAsync(4204, { width: 8, height: 8, count: 10 }, { isActive: false });
  const qStats = W.background.stats();
  assert.ok(qStats.activeReqId >= 3);
  const badRes = await W.background.requestAsync(4205, { width: 4, height: 4, count: 999 }, { isActive: false });
  assert.equal(badRes.status, 'exhausted');
  W.background.cancelAsync(qStats.activeReqId + 999); // no-op safe cancel
  await pCancel;
  handleWorkerMessage({ type: 'cancel', requestId: 'x1' });
  console.log('PASS Stage 02: RowCol occupancy, IncrementalDAG, Generator LRU cache, and BackgroundGen worker contracts');
})();
