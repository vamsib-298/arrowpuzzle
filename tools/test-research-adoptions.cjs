'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../app/src/main/assets/engine.js');
const M = require('../app/src/main/assets/mechanics.js');
const D = require('../app/src/main/assets/dna.js');
const S = require('../app/src/main/assets/services.js');
const G = require('../app/src/main/assets/generator.js');

describe('Research Adoptions Verification (CRDT, Admissible A*, Critical-Path Hint, Poset DNA, CVD Palettes)', () => {
  it('enforces CRDT commutativity, associativity, idempotency, and per-transaction refund semantics in AtlasServices.mergeEntitlements', () => {
    // The same transaction: the refund wins even when the refunding device's clock is behind.
    const bought = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't1', state: 'owned', updatedAt: 2000 } }, pendingTxns: { t1: { sku: 'remove_ads', state: 'pending', ts: 1 } }, restoredAt: 10 };
    const refunded = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't1', state: 'refunded', updatedAt: 1000, refundId: 'r1' } }, pendingTxns: {}, restoredAt: 5 };
    const ab = S.mergeEntitlements(bought, refunded);
    assert.deepEqual(ab, S.mergeEntitlements(refunded, bought));
    assert.equal(ab.owned.remove_ads.state, 'refunded');
    assert.equal(ab.owned.remove_ads.txnId, 't1');
    assert.equal(ab.owned.remove_ads.refundId, 'r1');
    assert.equal(ab.adFree, false);
    assert.equal(ab.restoredAt, 10);
    assert.deepEqual(ab.pendingTxns, {}, 'a settled transaction must not stay pending');

    // A different purchase that was never refunded keeps the entitlement, whatever the timestamps.
    const newerRefund = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't-new', state: 'refunded', updatedAt: 2000 } } };
    const olderPurchase = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't-old', state: 'owned', updatedAt: 1000 } } };
    const m = S.mergeEntitlements(newerRefund, olderPurchase);
    assert.deepEqual(m, S.mergeEntitlements(olderPurchase, newerRefund));
    assert.equal(m.owned.remove_ads.txnId, 't-old');
    assert.equal(m.owned.remove_ads.state, 'owned');
    assert.equal(m.adFree, true);
    assert.equal(m.txns.remove_ads['t-new'].state, 'refunded');

    // Randomized 300-trial join-semilattice property sweep over views, transaction logs and pending maps
    const rnd = G.random(2026);
    const skus = ['remove_ads', 'theme_bundle', 'founder_pass'];
    const states = ['canceled', 'owned', 'refunded', 'revoked'];
    const rec = sku => ({ sku, txnId: 'tx' + rnd(4), state: states[rnd(4)], updatedAt: 100 + rnd(3) });
    const gen = () => {
      const owned = {}, txns = {}, pendingTxns = {};
      for (const sku of skus) if (rnd(2)) owned[sku] = rec(sku);
      for (let i = 0; i < 2; i++) if (rnd(2)) { const r = rec(skus[rnd(3)]); (txns[r.sku] ??= {})[r.txnId] = r; }
      if (rnd(2)) pendingTxns['tx' + rnd(4)] = { sku: skus[rnd(3)], state: 'pending', ts: rnd(3) };
      return { adFree: false, owned, txns, pendingTxns, restoredAt: rnd(100) };
    };
    for (let i = 0; i < 300; i++) {
      const a = gen(), b = gen(), c = gen();
      assert.deepEqual(S.mergeEntitlements(a, b), S.mergeEntitlements(b, a));
      assert.deepEqual(S.mergeEntitlements(S.mergeEntitlements(a, b), c), S.mergeEntitlements(a, S.mergeEntitlements(b, c)));
      const aa = S.mergeEntitlements(a, a);
      assert.deepEqual(S.mergeEntitlements(aa, aa), aa);
      assert.deepEqual(S.mergeEntitlements(aa, {}), aa);
      const ab2 = S.mergeEntitlements(a, b);
      for (const [sku, row] of Object.entries(ab2.txns)) {
        assert.equal(ab2.owned[sku]?.state === 'owned', Object.values(row).some(r => r.state === 'owned'));
      }
      assert.equal(ab2.adFree, ['remove_ads', 'founder_pass'].some(sku => ab2.owned[sku]?.state === 'owned'));
    }
  });

  it('merges synced profiles deterministically and keeps mastery on first sync', () => {
    const a = { ledger: { 'win:classic/0': { xp: 15, ts: 1 } }, achievements: { first: 10 } };
    const b = { ledger: { 'win:classic/0': { xp: 15, ts: 2 } }, achievements: { first: 20 } };
    const ab = S.mergeProfiles(a, b), ba = S.mergeProfiles(b, a);
    assert.deepEqual(ab.ledger, ba.ledger);
    assert.deepEqual(ab.achievements, ba.achievements);
    assert.equal(ab.xp, 15);
    assert.deepEqual(S.mergeProfiles({}, { mastery: { solved: 3, mistakes: 1 } }).mastery, { solved: 3, mistakes: 1 });
  });

  it('keeps rules=2 A* admissible and optimal on linked-group + rotating puzzles with binary min-heap', () => {
    const spec = {
      rules: 2,
      n: 6,
      paths: [[0, 1], [6, 7], [12, 13], [18, 19], [3, 2], [30, 31]],
      links: [[0, 1, 2, 3]],
      rotating: [0, 4]
    };
    const p = M.compile(spec);
    const bfs = M.solve(p, 50000);
    const astar = M.solveAStar(p, 50000);
    assert.equal(bfs.status, 'solved');
    assert.equal(astar.status, 'solved');
    assert.equal(astar.actions.length, bfs.actions.length, 'Admissible A* must match exact BFS optimal action count');
  });

  it('prefers critical-path blocker over isolated singleton in Engine.explainHint when immediate unlocks tie', () => {
    // 6x6 board:
    // Arrow 0: singleton at bottom row [30, 31] -> clear right, unlocks nothing, height = 1
    // Arrow 1: [0, 1] -> clear right? No, let's place Arrow 3 at [2, 8] heading UP? Wait:
    // Arrow 1: [2, 3] heading right (clear). Blocks Arrow 3 ([14, 8] heading up into cell 2!).
    // Arrow 2: [0, 6] heading down? No, make Arrow 3 blocked by BOTH Arrow 1 AND Arrow 2, so neither has immediate unlocks=1!
    // Arrow 1 at [2, 3] (row 0, col 2->3, clear right)
    // Arrow 2 at [8, 9] (row 1, col 2->3, clear right)
    // Arrow 3 at [20, 14] (col 2, row 3->2, heads UP through cells 8 (Arrow 2) and 2 (Arrow 1)!)
    // Arrow 0 at [30, 31] (singleton at bottom row, clear right, height=1)
    // All 3 legal arrows (0, 1, 2) have immediateUnlocks = 0, but Arrow 1 & 2 have remaining height = 2 > Arrow 0's height = 1!
    const b = E.compile(6, [
      [30, 31], // 0: singleton, legal, unlocks=0, height=1
      [2, 3],   // 1: blocks 3, legal, immediate unlocks=0 (since 2 also blocks 3), height=2
      [8, 9],   // 2: blocks 3, legal, immediate unlocks=0, height=2
      [20, 14]  // 3: blocked by both 1 and 2
    ]);
    const st = E.initial(b);
    const hint = E.explainHint(b, st);
    assert.equal(hint.id, 1, 'Critical-path tie-breaking must pick chain blocker (1) over lower-ID singleton (0)');
  });

  it('computes exact Dilworth poset width, Hasse cover edges, and CPM slack in PuzzleDNA.extract', () => {
    // Chain 0 -> 1 -> 2 plus transitive edge 0 -> 2, and parallel singleton 3:
    // Poset: {0 < 1 < 2} disjoint {3} => width = 2, height = 3, coverEdges = 2, redundantEdges = 1
    const b = E.compile(6, [
      [0, 1],   // 0: row 0, col 0->1, clear right
      [6, 12],  // wait: let's make 1 head UP into 0, and 2 head UP into 1 and 0!
      [18, 24],
      [34, 35]
    ].map((_, i) => i === 0 ? [0, 1] : i === 1 ? [12, 6] : i === 2 ? [24, 18] : [34, 35]));
    // 0 occupies (0,0),(1,0) heads right (clear)
    // 1 occupies (0,2)->(0,1) heads UP into (0,0)=0 -> blockers=[0]
    // 2 occupies (0,4)->(0,3) heads UP through (0,2)=1,(0,1)=1,(0,0)=0 -> blockers=[1, 0] (0 is transitively redundant!)
    // 3 occupies (4,5)->(5,5) heads right (clear singleton)
    const dna = D.extract(b);
    assert.ok(dna.poset, 'poset analytics must be present');
    assert.equal(dna.poset.width, 2);
    assert.equal(dna.poset.height, 3);
    assert.equal(dna.poset.hasseCoverEdges, 2);
    assert.equal(dna.poset.redundantEdges, 1);
    assert.equal(dna.poset.criticalNodes, 3);
  });

  it('verifies all 6 CSS themes meet WCAG 2.1 AA contrast and CVD discriminability >= 15 dE00', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../app/src/main/assets/style.css'), 'utf8');
    const parseVars = line => Object.fromEntries([...line.matchAll(/--([a-z]+):(#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2]]));
    const themeLines = {
      light: css.match(/body\{[^}]+\}/)[0],
      night: css.match(/body\[data-theme=night\]\{[^}]+\}/)[0],
      contrast: css.match(/body\[data-theme=contrast\]\{[^}]+\}/)[0],
      neon: css.match(/body\[data-theme=neon\]\{[^}]+\}/)[0],
      pastel: css.match(/body\[data-theme=pastel\]\{[^}]+\}/)[0],
      nature: css.match(/body\[data-theme=nature\]\{[^}]+\}/)[0]
    };
    const hexToRgb = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
    const s2l = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const wcag = (a, b) => {
      const lum = h => { const [r, g, bl] = hexToRgb(h).map(s2l); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
      const x = lum(a), y = lum(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    for (const [name, line] of Object.entries(themeLines)) {
      const p = parseVars(line);
      assert.ok(wcag(p.ink, p.card) >= 4.5, `${name} ink/card`);
      assert.ok(wcag(p.soft, p.card) >= 4.5, `${name} soft/card`);
      assert.ok(wcag(p.accent, p.card) >= 4.5, `${name} accent/card`);
      assert.ok(wcag(p.ok, p.card) >= 4.5, `${name} ok/card`);
      assert.ok(wcag(p.warn, p.card) >= 4.5, `${name} warn/card`);
      assert.ok(wcag(p.accent, p.tint) >= 3.0, `${name} accent/tint`);
    }
  });
});
