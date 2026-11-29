'use strict';
/**
 * R002-08 economy, entitlement and ad-cadence verification (isolated research experiment).
 *
 *   node research/r002/r002_08_economy.cjs
 *   $env:ECON_SERVICES='<path to services.js>'; $env:ECON_LABEL='baseline_c7cf9c8'; node research/r002/r002_08_economy.cjs
 *
 * Writes research/r002/results_r002_08_economy_<label>.json. Deterministic (mulberry32 seeds).
 */
const fs = require('node:fs');
const path = require('node:path');

const servicesPath = path.resolve(process.env.ECON_SERVICES || path.join(__dirname, '../../app/src/main/assets/services.js'));
const label = process.env.ECON_LABEL || 'current';
const S = require(servicesPath);

function mulberry32(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x);
const eq = (x, y) => canon(x) === canon(y);
const realNow = Date.now;
function withClock(t, fn) {
  Date.now = () => t;
  try { return fn(); } finally { Date.now = realNow; }
}
const SKUS = ['remove_ads', 'theme_bundle', 'founder_pass'];
const adFreeSku = sku => sku === 'remove_ads' || sku === 'founder_pass';
const entitled = (ent, sku) => ent?.owned?.[sku]?.state === 'owned';

// ---------- 1. Deterministic scenarios (expected = correct store-authoritative behaviour) ----------
function scenarios() {
  const out = {};
  const run = (name, fn) => {
    try { out[name] = fn(); } catch (e) { out[name] = { pass: false, error: String(e.message || e) }; }
  };
  run('S1_lateCommitAfterRefund', () => {
    const book = {}; const pm = S.createPurchaseStateMachine(book);
    withClock(1000, () => pm.commitPurchase('remove_ads', 't1', 'tok'));
    withClock(2000, () => pm.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    const res = withClock(3000, () => pm.commitPurchase('remove_ads', 't1', 'tok'));
    return { pass: !entitled(book.entitlements, 'remove_ads') && !book.entitlements.adFree, status: res.status, state: book.entitlements.owned.remove_ads.state };
  });
  run('S1b_restoreStaleOwnedAfterRefund', () => {
    const book = {}; const pm = S.createPurchaseStateMachine(book);
    withClock(1000, () => pm.commitPurchase('theme_bundle', 't1', 'tok'));
    withClock(2000, () => pm.revokePurchase('theme_bundle', 't1', 'refund', 'r1'));
    withClock(3000, () => pm.restore([{ sku: 'theme_bundle', txnId: 't1', state: 'owned', token: 'tok' }]));
    return { pass: !pm.hasThemeEntitlement(), state: book.entitlements.owned.theme_bundle.state };
  });
  run('S2a_refundKeepsPurchaseTxnId', () => {
    const book = {}; const pm = S.createPurchaseStateMachine(book);
    withClock(1000, () => pm.commitPurchase('remove_ads', 't1', 'tok'));
    withClock(2000, () => pm.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    return { pass: book.entitlements.owned.remove_ads.txnId === 't1', txnId: book.entitlements.owned.remove_ads.txnId };
  });
  run('S2a_shopCallKeepsPurchaseTxnId', () => {
    // The c7cf9c8 shop passed 'refund-<time>' as the second argument (game.js shopModal).
    const book = {}; const pm = S.createPurchaseStateMachine(book);
    withClock(1000, () => pm.commitPurchase('remove_ads', 't1', 'tok'));
    const rec = book.entitlements.owned.remove_ads;
    const shopArgs = process.env.ECON_SHOP_CALL === 'legacy' ? ['remove_ads', 'refund-2000', 'refund'] : ['remove_ads', rec.txnId, 'refund', 'refund-2000'];
    withClock(2000, () => pm.revokePurchase(...shopArgs));
    return { pass: book.entitlements.owned.remove_ads.txnId === 't1' && book.entitlements.owned.remove_ads.state === 'refunded', txnId: book.entitlements.owned.remove_ads.txnId, shopCall: process.env.ECON_SHOP_CALL || 'fixed' };
  });
  run('S2b_staleRefundAfterRepurchase', () => {
    const book = {}; const pm = S.createPurchaseStateMachine(book);
    withClock(1000, () => pm.commitPurchase('remove_ads', 't1', 'tok1'));
    withClock(2000, () => pm.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    withClock(3000, () => pm.commitPurchase('remove_ads', 't2', 'tok2'));
    const res = withClock(4000, () => pm.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    return { pass: entitled(book.entitlements, 'remove_ads') && book.entitlements.adFree, status: res.status, current: book.entitlements.owned.remove_ads };
  });
  run('S3_clockSkewSameTxnRefund', () => {
    const A = {}; const pmA = S.createPurchaseStateMachine(A);
    withClock(2_000_000, () => pmA.commitPurchase('remove_ads', 't1', 'tok'));
    const B = { entitlements: S.mergeEntitlements({}, A.entitlements) }; const pmB = S.createPurchaseStateMachine(B);
    withClock(1_000_000, () => pmB.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    const m = S.mergeEntitlements(A.entitlements, B.entitlements);
    return { pass: !entitled(m, 'remove_ads') && !m.adFree, state: m.owned.remove_ads.state };
  });
  run('S3b_causalRepurchaseAfterSeenRefund', () => {
    // Device C (clock +10 min) refunds t1; device B (clock -10 min) syncs C, then re-purchases t2.
    const C = {}; const pmC = S.createPurchaseStateMachine(C);
    withClock(1_600_000, () => pmC.commitPurchase('remove_ads', 't1', 'tok'));
    withClock(1_700_000, () => pmC.revokePurchase('remove_ads', 't1', 'refund', 'r1'));
    const B = { entitlements: S.mergeEntitlements({}, C.entitlements) }; const pmB = S.createPurchaseStateMachine(B);
    withClock(500_000, () => pmB.commitPurchase('remove_ads', 't2', 'tok2'));
    const m = S.mergeEntitlements(C.entitlements, B.entitlements);
    return { pass: entitled(m, 'remove_ads'), current: m.owned.remove_ads };
  });
  run('S4_pendingResurrectedAfterCommit', () => {
    const A = {}; const pmA = S.createPurchaseStateMachine(A);
    withClock(1000, () => pmA.startPending('remove_ads', 't1'));
    const B = { entitlements: S.mergeEntitlements({}, A.entitlements) }; const pmB = S.createPurchaseStateMachine(B);
    withClock(2000, () => pmB.commitPurchase('remove_ads', 't1', 'tok'));
    const m = S.mergeEntitlements(A.entitlements, B.entitlements);
    return { pass: !Object.hasOwn(m.pendingTxns || {}, 't1'), pending: Object.keys(m.pendingTxns || {}) };
  });
  run('S4b_pendingResurrectedAfterCancel', () => {
    const A = {}; const pmA = S.createPurchaseStateMachine(A);
    withClock(1000, () => pmA.startPending('theme_bundle', 't1'));
    const B = { entitlements: S.mergeEntitlements({}, A.entitlements) }; const pmB = S.createPurchaseStateMachine(B);
    withClock(2000, () => pmB.cancelPurchase('t1'));
    const m = S.mergeEntitlements(A.entitlements, B.entitlements);
    return { pass: !Object.hasOwn(m.pendingTxns || {}, 't1'), pending: Object.keys(m.pendingTxns || {}) };
  });
  run('S4c_lateCommitAfterCancelHonoursStore', () => {
    // A store-confirmed purchase must still be granted even if a cancel was seen first (store is authority).
    const A = {}; const pmA = S.createPurchaseStateMachine(A);
    withClock(1000, () => pmA.startPending('theme_bundle', 't1'));
    withClock(2000, () => pmA.cancelPurchase('t1'));
    withClock(3000, () => pmA.commitPurchase('theme_bundle', 't1', 'tok'));
    return { pass: pmA.hasThemeEntitlement() };
  });
  run('S6_equalKeyDifferentTokenCommutes', () => {
    const a = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't1', state: 'owned', token: 'sandbox-ok', updatedAt: 100 } } };
    const b = { owned: { remove_ads: { sku: 'remove_ads', txnId: 't1', state: 'owned', token: 'restored-sandbox', updatedAt: 100 } } };
    return { pass: eq(S.mergeEntitlements(a, b), S.mergeEntitlements(b, a)) };
  });
  const syncedProjection = p => ({ wins: p.wins, ledger: p.ledger, achievements: p.achievements, silhouettes: p.silhouettes, dailyDates: p.dailyDates, xp: p.xp, mastery: p.mastery });
  run('S5_ledgerTimestampCommutes', () => {
    const a = { ledger: { 'win:classic/0': { xp: 15, ts: 1 } } };
    const b = { ledger: { 'win:classic/0': { xp: 15, ts: 2 } } };
    return { pass: eq(syncedProjection(S.mergeProfiles(a, b)), syncedProjection(S.mergeProfiles(b, a))) };
  });
  run('S5b_masteryKeptWhenServerHasNone', () => {
    // tools/local-backend.cjs calls mergeProfiles(serverCopy || {}, incoming): first sync has no server mastery.
    const m = S.mergeProfiles({}, { mastery: { solved: 3, mistakes: 1 } });
    return { pass: m.mastery?.solved === 3 && m.mastery?.mistakes === 1, mastery: m.mastery ?? null };
  });
  run('S5c_achievementTimestampCommutes', () => {
    const a = { achievements: { first: 10 } }, b = { achievements: { first: 20 } };
    return { pass: eq(syncedProjection(S.mergeProfiles(a, b)), syncedProjection(S.mergeProfiles(b, a))) };
  });
  return out;
}

// ---------- 2. Algebraic laws on raw random states (heavy key/timestamp collisions) ----------
function entitlementLaws(trials, seed) {
  const rnd = mulberry32(seed);
  const int = n => Math.floor(rnd() * n);
  const states = ['owned', 'refunded', 'revoked'];
  const gen = () => {
    // Carries both the v1 (settledTxns) and v2 (txns) side tables so every version sees the same inputs.
    const owned = {}, pendingTxns = {}, settledTxns = {}, txns = {};
    const all = ['canceled', 'owned', 'refunded', 'revoked'];
    for (const sku of SKUS) if (rnd() < 0.7) owned[sku] = { sku, txnId: 'tx' + int(3), state: states[int(3)], token: 'k' + int(2), updatedAt: 100 + int(2) };
    for (let i = 0; i < 2; i++) if (rnd() < 0.4) { const sku = SKUS[int(3)]; pendingTxns['tx' + int(3)] = { sku, state: 'pending', ts: 1 + int(2) }; }
    if (rnd() < 0.3) { const sku = SKUS[int(3)]; settledTxns[sku] = { ['tx' + int(3)]: all[int(4)] }; }
    for (let i = 0; i < 2; i++) {
      if (rnd() < 0.4) {
        const sku = SKUS[int(3)], txnId = 'tx' + int(3);
        (txns[sku] ??= {})[txnId] = { sku, txnId, state: all[int(4)], token: 'k' + int(2), updatedAt: 100 + int(2) };
      }
    }
    return { adFree: false, owned, pendingTxns, settledTxns, txns, restoredAt: int(5) };
  };
  const r = { trials, commutativity: 0, associativity: 0, idempotence: 0, firstCommExample: null };
  for (let i = 0; i < trials; i++) {
    const a = gen(), b = gen(), c = gen();
    if (!eq(S.mergeEntitlements(a, b), S.mergeEntitlements(b, a))) { r.commutativity++; r.firstCommExample ??= { a, b }; }
    if (!eq(S.mergeEntitlements(S.mergeEntitlements(a, b), c), S.mergeEntitlements(a, S.mergeEntitlements(b, c)))) r.associativity++;
    const aa = S.mergeEntitlements(a, a);
    if (!eq(S.mergeEntitlements(aa, aa), aa) || !eq(S.mergeEntitlements(aa, {}), aa)) r.idempotence++;
  }
  return r;
}

function profileLaws(trials, seed) {
  const rnd = mulberry32(seed);
  const int = n => Math.floor(rnd() * n);
  const XP = { 'win:a': 15, 'win:b': 30, 'daily:d1': 40, 'shape:s': 35 };
  const gen = () => {
    const p = { wins: {}, ledger: {}, achievements: {}, silhouettes: {}, dailyDates: [] };
    for (const k of Object.keys(XP)) if (rnd() < 0.5) { p.ledger[k] = { xp: XP[k], ts: 1 + int(3) }; if (k.startsWith('win:')) p.wins[k.slice(4)] = true; }
    for (const k of ['first', 'streak']) if (rnd() < 0.4) p.achievements[k] = 1 + int(3);
    for (const k of ['cat', 'owl']) if (rnd() < 0.5) p.silhouettes[k] = int(4);
    for (const d of ['2026-01-01', '2026-01-02']) if (rnd() < 0.5) p.dailyDates.push(d);
    if (rnd() < 0.6) p.mastery = { solved: int(5), mistakes: int(5), bentSolved: int(3), deepSolved: int(3) };
    return p;
  };
  const proj = p => ({ wins: p.wins, ledger: p.ledger, achievements: p.achievements, silhouettes: p.silhouettes, dailyDates: p.dailyDates, xp: p.xp, mastery: p.mastery ?? null });
  const r = { trials, commutativity: 0, associativity: 0, idempotence: 0, xpLedgerMismatch: 0, ledgerXpLost: 0 };
  const sumLedger = p => Object.values(p.ledger || {}).reduce((s, e) => s + (e.xp || 0), 0);
  for (let i = 0; i < trials; i++) {
    const a = gen(), b = gen(), c = gen();
    const ab = S.mergeProfiles(a, b), ba = S.mergeProfiles(b, a);
    if (!eq(proj(ab), proj(ba))) r.commutativity++;
    if (!eq(proj(S.mergeProfiles(ab, c)), proj(S.mergeProfiles(a, S.mergeProfiles(b, c))))) r.associativity++;
    if (!eq(proj(S.mergeProfiles(a, a)), proj(S.mergeProfiles(S.mergeProfiles(a, a), a)))) r.idempotence++;
    if (ab.xp !== sumLedger(ab)) r.xpLedgerMismatch++;
    const keys = new Set([...Object.keys(a.ledger), ...Object.keys(b.ledger)]);
    if (ab.xp !== [...keys].reduce((s, k) => s + XP[k], 0)) r.ledgerXpLost++;
  }
  return r;
}

// ---------- 3. Multi-device simulation against an authoritative store ----------
function simulate(seed, { steps = 80, skewMs = 0, redeliver = 0 } = {}) {
  const rnd = mulberry32(seed);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const D = 3, skew = [-skewMs, 0, skewMs];
  let T = 1_000_000, n = 0;
  const store = new Map(); // txnId -> { sku, state: pending|canceled|owned|refunded, device }
  const dev = Array.from({ length: D }, () => ({ book: {} }));
  for (const d of dev) d.pm = S.createPurchaseStateMachine(d.book);
  const at = (i, fn) => withClock(T + skew[i], fn);
  for (let step = 0; step < steps; step++) {
    T += 1000 + Math.floor(rnd() * 5000);
    const i = Math.floor(rnd() * D), r = rnd();
    if (r < 0.2) {
      const sku = pick(SKUS);
      if ([...store.values()].some(x => x.sku === sku && (x.state === 'owned' || x.state === 'pending'))) continue;
      const t = 'p' + (++n);
      store.set(t, { sku, state: 'pending', device: i });
      at(i, () => dev[i].pm.startPending(sku, t));
    } else if (r < 0.35) {
      const pend = [...store].filter(([, x]) => x.state === 'pending');
      if (!pend.length) continue;
      const [t, x] = pick(pend);
      if (rnd() < 0.2) { x.state = 'canceled'; at(x.device, () => dev[x.device].pm.cancelPurchase(t)); }
      else { x.state = 'owned'; at(x.device, () => dev[x.device].pm.commitPurchase(x.sku, t, 'tok-' + t)); }
    } else if (r < 0.45) {
      const owned = [...store].filter(([, x]) => x.state === 'owned');
      if (!owned.length) continue;
      const [t, x] = pick(owned);
      x.state = 'refunded';
      at(i, () => dev[i].pm.revokePurchase(x.sku, t, 'refund', 'r-' + t));
    } else if (r < 0.45 + redeliver) {
      const done = [...store].filter(([, x]) => x.state === 'owned' || x.state === 'refunded');
      if (!done.length) continue;
      const [t, x] = pick(done);
      if (rnd() < 0.5) at(i, () => dev[i].pm.commitPurchase(x.sku, t, 'tok-' + t));
      else if (x.state === 'refunded') at(i, () => dev[i].pm.revokePurchase(x.sku, t, 'refund', 'r-' + t));
    } else {
      const j = (i + 1 + Math.floor(rnd() * (D - 1))) % D;
      dev[i].book.entitlements = S.mergeEntitlements(dev[i].book.entitlements, dev[j].book.entitlements);
      dev[i].pm = S.createPurchaseStateMachine(dev[i].book);
    }
  }
  const ents = dev.map(d => d.book.entitlements);
  const m1 = ents.reduce((acc, e) => S.mergeEntitlements(acc, e));
  const m2 = [...ents].reverse().reduce((acc, e) => S.mergeEntitlements(acc, e));
  const m3 = S.mergeEntitlements(ents[1], S.mergeEntitlements(ents[2], ents[0]));
  const res = { converged: eq(m1, m2) && eq(m1, m3), falsePositive: 0, falseNegative: 0, adFreeWrong: 0, stalePending: 0 };
  let truthAdFree = false;
  for (const sku of SKUS) {
    const truth = [...store.values()].some(x => x.sku === sku && x.state === 'owned');
    if (truth && adFreeSku(sku)) truthAdFree = true;
    const got = entitled(m1, sku);
    if (got && !truth) res.falsePositive++;
    if (!got && truth) res.falseNegative++;
  }
  if (Boolean(m1.adFree) !== truthAdFree) res.adFreeWrong++;
  for (const k of Object.keys(m1.pendingTxns || {})) if (store.get(k)?.state !== 'pending') res.stalePending++;
  return res;
}

function simulationSuite(runs) {
  const configs = {
    noSkew_noRedelivery: { skewMs: 0, redeliver: 0 },
    noSkew_redelivery10pct: { skewMs: 0, redeliver: 0.1 },
    skew10min_noRedelivery: { skewMs: 600000, redeliver: 0 },
    skew10min_redelivery10pct: { skewMs: 600000, redeliver: 0.1 }
  };
  const out = {};
  for (const [name, cfg] of Object.entries(configs)) {
    const agg = { runs, notConverged: 0, runsWithFalsePositive: 0, runsWithFalseNegative: 0, runsWithAdFreeWrong: 0, runsWithStalePending: 0, errors: 0 };
    for (let s = 1; s <= runs; s++) {
      try {
        const r = simulate(s * 7919, cfg);
        if (!r.converged) agg.notConverged++;
        if (r.falsePositive) agg.runsWithFalsePositive++;
        if (r.falseNegative) agg.runsWithFalseNegative++;
        if (r.adFreeWrong) agg.runsWithAdFreeWrong++;
        if (r.stalePending) agg.runsWithStalePending++;
      } catch (e) { agg.errors++; agg.firstError ??= String(e.message || e); }
    }
    out[name] = agg;
  }
  return out;
}

// ---------- 4. Ad adapter cap invariants and cadence Monte Carlo ----------
function adInvariants(trials, seed) {
  const rnd = mulberry32(seed);
  const r = { trials, impressions: 0, cooldownViolations: 0, hourlyViolations: 0, boundaryChecks: {} };
  for (let i = 0; i < trials; i++) {
    const ads = S.createAdAdapter({ cooldownMs: 180000, maxPerHour: 4 });
    ads.setConsent('personalized');
    let t = 0; const shown = [];
    for (let k = 0; k < 200; k++) {
      t += Math.floor(-Math.log(1 - rnd()) * 90000);
      const boundary = rnd() < 0.85 ? 'level_complete' : 'gameplay';
      if (ads.recordInterstitial(boundary, t).shown) shown.push(t);
    }
    r.impressions += shown.length;
    for (let k = 1; k < shown.length; k++) if (shown[k] - shown[k - 1] < 180000) r.cooldownViolations++;
    for (let k = 0; k < shown.length; k++) if (shown.filter(x => x <= shown[k] && x >= shown[k] - 3600000).length > 4) r.hourlyViolations++;
  }
  const b = S.createAdAdapter({ cooldownMs: 180000, maxPerHour: 4 });
  b.setConsent('personalized');
  b.recordInterstitial('level_complete', 0);
  r.boundaryChecks.atCooldownMinus1 = b.canShowInterstitial('level_complete', 179999).reason || 'allowed';
  r.boundaryChecks.atCooldownExact = b.canShowInterstitial('level_complete', 180000).allowed ? 'allowed' : 'blocked';
  const h = S.createAdAdapter({ cooldownMs: 180000, maxPerHour: 4 });
  h.setConsent('personalized');
  for (const t of [0, 180000, 360000, 540000]) h.recordInterstitial('level_complete', t);
  r.boundaryChecks.fifthAt3600000 = h.canShowInterstitial('level_complete', 3600000).reason || 'allowed';
  r.boundaryChecks.fifthAt3600001 = h.canShowInterstitial('level_complete', 3600001).reason || 'allowed';
  const rw = S.createAdAdapter();
  rw.requestRewarded('rw-1');
  const rw2 = S.createAdAdapter();
  r.boundaryChecks.rewardedDedupAcrossAdapterRestart = rw2.requestRewarded('rw-1').status;
  return r;
}

function adCadenceMonteCarlo(sessions, seed) {
  const rnd = mulberry32(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const out = {};
  for (const medianSec of [30, 60, 120, 240, 480]) {
    let ads = 0, completions = 0, max15 = 0, sumMax15 = 0, firstHourAds = 0;
    const hours = 3;
    for (let s = 0; s < sessions; s++) {
      const a = S.createAdAdapter({ cooldownMs: 180000, maxPerHour: 4 });
      a.setConsent('non_personalized');
      let t = 0; const shown = [];
      while (true) {
        t += Math.max(5000, Math.round(medianSec * 1000 * Math.exp(0.6 * normal())));
        if (t > hours * 3600000) break;
        completions++;
        if (a.recordInterstitial('level_complete', t).shown) shown.push(t);
      }
      ads += shown.length;
      firstHourAds += shown.filter(x => x <= 3600000).length;
      let m = 0;
      for (const x of shown) m = Math.max(m, shown.filter(y => y >= x && y < x + 900000).length);
      max15 = Math.max(max15, m); sumMax15 += m;
    }
    out['median' + medianSec + 's'] = {
      levelsPerHour: +(completions / sessions / hours).toFixed(2),
      adsPerHour: +(ads / sessions / hours).toFixed(3),
      adsFirstHour: +(firstHourAds / sessions).toFixed(3),
      shareOfCompletionsWithAd: +(ads / Math.max(1, completions)).toFixed(4),
      meanMaxAdsIn15min: +(sumMax15 / sessions).toFixed(3),
      worstMaxAdsIn15min: max15
    };
  }
  out.analyticUpperBoundPerHour = Math.min(4, 3600000 / 180000);
  return out;
}

// Sensitivity of ad exposure to the cooldown, for short and long sessions (same 4/hour cap).
function adCadenceSensitivity(sessions, seed) {
  const rnd = mulberry32(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const out = {};
  for (const cooldownMs of [180000, 600000, 900000]) {
    for (const minutes of [10, 30, 180]) {
      for (const medianSec of [60, 240]) {
        let ads = 0, sumMax15 = 0, worst15 = 0, completions = 0, sumMinGap = 0, gapSessions = 0;
        for (let s = 0; s < sessions; s++) {
          const a = S.createAdAdapter({ cooldownMs, maxPerHour: 4 });
          a.setConsent('non_personalized');
          let t = 0; const shown = [];
          while (true) {
            t += Math.max(5000, Math.round(medianSec * 1000 * Math.exp(0.6 * normal())));
            if (t > minutes * 60000) break;
            completions++;
            if (a.recordInterstitial('level_complete', t).shown) shown.push(t);
          }
          ads += shown.length;
          let m = 0;
          for (const x of shown) m = Math.max(m, shown.filter(y => y >= x && y < x + 900000).length);
          sumMax15 += m; worst15 = Math.max(worst15, m);
          if (shown.length > 1) { sumMinGap += Math.min(...shown.slice(1).map((x, k) => x - shown[k])); gapSessions++; }
        }
        out[`cooldown${cooldownMs / 1000}s_session${minutes}min_median${medianSec}s`] = {
          adsPerSession: +(ads / sessions).toFixed(3),
          shareOfCompletionsWithAd: +(ads / Math.max(1, completions)).toFixed(4),
          meanMaxAdsIn15min: +(sumMax15 / sessions).toFixed(3),
          worstMaxAdsIn15min: worst15,
          meanMinGapSec: gapSessions ? +(sumMinGap / gapSessions / 1000).toFixed(1) : null
        };
      }
    }
  }
  return out;
}

const t0 = realNow();
const result = {
  label,
  servicesPath: path.relative(path.join(__dirname, '../..'), servicesPath),
  node: process.version,
  scenarios: scenarios(),
  entitlementLaws: entitlementLaws(3000, 20260),
  profileLaws: profileLaws(3000, 20261),
  simulation: simulationSuite(400),
  adInvariants: adInvariants(400, 20262),
  adCadence: adCadenceMonteCarlo(400, 20263),
  adCadenceSensitivity: adCadenceSensitivity(300, 20264)
};
result.scenarioPassCount = Object.values(result.scenarios).filter(x => x.pass).length + '/' + Object.keys(result.scenarios).length;
result.ms = Math.round(realNow() - t0);
const file = path.join(__dirname, 'results_r002_08_economy_' + label + '.json');
fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ label, scenarioPassCount: result.scenarioPassCount, failed: Object.entries(result.scenarios).filter(([, v]) => !v.pass).map(([k]) => k), entitlementLaws: result.entitlementLaws.commutativity + '/' + result.entitlementLaws.associativity + '/' + result.entitlementLaws.idempotence, profileLaws: result.profileLaws, simulation: result.simulation, ms: result.ms }, null, 1));
