'use strict';
// R002-08 research snapshot, not production code. Origin: R002-08 v1 (per-SKU time selection + settledTxns).
/**
 * Locally executable Online, Competitive, Advertisement-Abstraction, and Entitlement/Purchase Services.
 * Explicitly separates local test-double / sandbox behavior from external production credentials (AdMob, Play Billing, live cloud server).
 */
const AtlasServices = (() => {
  const E = typeof module === 'undefined' ? (typeof Engine !== 'undefined' ? Engine : null) : require('../../../app/src/main/assets/engine.js');

  const CATALOG = Object.freeze({
    remove_ads: { id: 'remove_ads', type: 'non_consumable', priceUsd: 2.99, title: 'Permanent Ad Removal (Sandbox)' },
    theme_bundle: { id: 'theme_bundle', type: 'non_consumable', priceUsd: 1.99, title: 'Premium Palette Bundle (Sandbox)' },
    founder_pass: { id: 'founder_pass', type: 'non_consumable', priceUsd: 4.99, title: 'Founder Edition All-Unlock (Sandbox)' }
  });

  // Purchase-transaction states ordered so that refund and revocation are terminal.
  const TXN_RANK = Object.freeze({ canceled: 1, owned: 2, refunded: 3, revoked: 4 });
  const isTerminal = st => st === 'refunded' || st === 'revoked';
  const stable = o => JSON.stringify(o && typeof o === 'object' ? Object.keys(o).sort().map(k => [k, o[k]]) : o);
  function compareKeys(x, y) {
    for (let i = 0; i < x.length; i++) {
      if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    }
    return 0;
  }
  // Deterministic choice between two values for the same key, independent of argument order.
  const pickStable = (x, y) => (stable(x) >= stable(y) ? x : y);
  function joinMaps(x, y, choose) {
    const out = {};
    for (const k of [...new Set([...Object.keys(x || {}), ...Object.keys(y || {})])].sort()) {
      if (k === '__proto__') continue;
      const hx = Object.hasOwn(x || {}, k), hy = Object.hasOwn(y || {}, k);
      out[k] = hx && hy ? choose(x[k], y[k]) : hx ? x[k] : y[k];
    }
    return out;
  }
  const ownRecord = (obj, k) => (obj && typeof obj === 'object' && Object.hasOwn(obj, k) && obj[k] && typeof obj[k] === 'object' ? obj[k] : undefined);
  function settledState(settled, sku, txnId) {
    const row = settled?.[sku];
    return row && typeof txnId === 'string' && Object.hasOwn(row, txnId) ? row[txnId] : undefined;
  }
  function joinSettled(into, sku, txnId, st) {
    if (!Object.hasOwn(CATALOG, sku) || typeof txnId !== 'string' || !txnId || txnId === '__proto__' || !Object.hasOwn(TXN_RANK, st)) return;
    const row = Object.hasOwn(into, sku) ? into[sku] : (into[sku] = {});
    if (!Object.hasOwn(row, txnId) || TXN_RANK[st] > TXN_RANK[row[txnId]]) row[txnId] = st;
  }

  function mergeProfiles(local, remote) {
    const base = structuredClone(local || {});
    const other = remote || {};
    base.wins = joinMaps(local?.wins, other.wins, pickStable);
    // The first grant of a reward transaction wins, so merged ledgers are identical on every device.
    base.ledger = joinMaps(local?.ledger, other.ledger, (x, y) => {
      const c = compareKeys([Number(x?.ts) || 0, stable(x)], [Number(y?.ts) || 0, stable(y)]);
      return c <= 0 ? x : y;
    });
    base.achievements = joinMaps(local?.achievements, other.achievements, (x, y) =>
      (Number.isFinite(x) && Number.isFinite(y) ? Math.min(x, y) : pickStable(x, y)));
    base.silhouettes = { ...(other.silhouettes || {}) };
    for (const [k, v] of Object.entries(local?.silhouettes || {})) {
      base.silhouettes[k] = Math.max(base.silhouettes[k] || 0, v || 0);
    }
    const dates = new Set([...(other.dailyDates || []), ...(base.dailyDates || [])]);
    base.dailyDates = [...dates].sort();
    // Recompute XP authoritatively from idempotent ledger entries
    base.xp = Object.values(base.ledger).reduce((s, e) => s + (Number.isInteger(e?.xp) && e.xp > 0 ? e.xp : 0), 0);
    base.entitlements = mergeEntitlements(local?.entitlements, other.entitlements);
    if (other.mastery || local?.mastery) {
      base.mastery = joinMaps(local?.mastery, other.mastery, (x, y) => Math.max(Number(x) || 0, Number(y) || 0));
    }
    return base;
  }

  function mergeEntitlements(a, b) {
    // Join-semilattice (commutative, associative, idempotent) with store-style terminal refunds:
    // settledTxns keeps, per purchase transaction, the highest state in canceled < owned < refunded < revoked,
    // so a refund never depends on device clocks. owned[sku] is the newest record by
    // (updatedAt, txnId, other fields); its state is then read from settledTxns.
    const settledTxns = {};
    for (const side of [a, b]) {
      for (const [sku, row] of Object.entries(side?.settledTxns || {})) {
        for (const [txnId, st] of Object.entries(row || {})) joinSettled(settledTxns, sku, txnId, st);
      }
      for (const [sku, rec] of Object.entries(side?.owned || {})) {
        if (rec && typeof rec === 'object') joinSettled(settledTxns, sku, rec.txnId, rec.state);
      }
    }
    const recordKey = r => {
      const { state, ...rest } = r;
      return [Number(r.updatedAt) || 0, String(r.txnId || ''), stable(rest), TXN_RANK[state] || 0, String(state)];
    };
    const skus = new Set([...Object.keys(a?.owned || {}), ...Object.keys(b?.owned || {})]);
    const owned = {};
    for (const sku of [...skus].sort()) {
      if (sku === '__proto__') continue;
      const ra = ownRecord(a?.owned, sku), rb = ownRecord(b?.owned, sku);
      const pick = ra && rb ? (compareKeys(recordKey(ra), recordKey(rb)) >= 0 ? ra : rb) : (ra || rb);
      if (!pick) continue;
      const st = settledState(settledTxns, sku, pick.txnId);
      owned[sku] = st ? { ...pick, state: st } : { ...pick };
    }
    const activeOwned = Object.values(owned).filter(r => r && r.state === 'owned');
    const adFree = activeOwned.some(r => r.sku === 'remove_ads' || r.sku === 'founder_pass');
    const settledIds = new Set(Object.values(settledTxns).flatMap(row => Object.keys(row)));
    const pKeys = new Set([...Object.keys(a?.pendingTxns || {}), ...Object.keys(b?.pendingTxns || {})]);
    const pendingTxns = {};
    for (const k of [...pKeys].sort()) {
      if (k === '__proto__' || settledIds.has(k)) continue;
      const pa = ownRecord(a?.pendingTxns, k), pb = ownRecord(b?.pendingTxns, k);
      const p = pa && pb ? (compareKeys([Number(pa.ts) || 0, stable(pa)], [Number(pb.ts) || 0, stable(pb)]) >= 0 ? pa : pb) : (pa || pb);
      if (p) pendingTxns[k] = { ...p };
    }
    const sortedSettled = {};
    for (const sku of Object.keys(settledTxns).sort()) {
      sortedSettled[sku] = {};
      for (const t of Object.keys(settledTxns[sku]).sort()) sortedSettled[sku][t] = settledTxns[sku][t];
    }
    return {
      adFree,
      owned,
      pendingTxns,
      restoredAt: Math.max(a?.restoredAt || 0, b?.restoredAt || 0),
      settledTxns: sortedSettled
    };
  }

  function createPurchaseStateMachine(bookRef) {
    if (!bookRef.entitlements || typeof bookRef.entitlements !== 'object') {
      bookRef.entitlements = { adFree: false, owned: {}, pendingTxns: {}, restoredAt: 0 };
    }
    const ent = bookRef.entitlements;
    if (!ent.settledTxns || typeof ent.settledTxns !== 'object') ent.settledTxns = {};
    if (!ent.pendingTxns || typeof ent.pendingTxns !== 'object') ent.pendingTxns = {};
    if (!ent.owned || typeof ent.owned !== 'object') ent.owned = {};
    // Never stamp a change earlier than a record this device has already seen (Lamport-style),
    // so a later local action wins a merge even when another device's clock runs ahead.
    const stamp = () => Object.values(ent.owned).reduce((m, r) => Math.max(m, (Number(r?.updatedAt) || 0) + 1), Date.now());

    function recomputeFlags() {
      const active = Object.values(ent.owned).filter(r => r && r.state === 'owned');
      ent.adFree = active.some(r => r.sku === 'remove_ads' || r.sku === 'founder_pass');
    }

    function startPending(sku, txnId) {
      if (!Object.hasOwn(CATALOG, sku)) throw Error('Unknown SKU: ' + sku);
      if (!txnId) throw Error('Missing transaction ID');
      if (ent.owned[sku]?.txnId === txnId && ent.owned[sku]?.state === 'owned') {
        return { status: 'duplicate_ignored', state: 'owned', ent };
      }
      const settled = settledState(ent.settledTxns, sku, txnId);
      if (isTerminal(settled)) return { status: 'terminal_ignored', state: settled, sku, txnId, ent };
      ent.pendingTxns[txnId] = { sku, state: 'pending', ts: Date.now() };
      return { status: 'pending', sku, txnId, ent };
    }

    function commitPurchase(sku, txnId, verifyToken = 'sandbox-verified') {
      if (!Object.hasOwn(CATALOG, sku)) throw Error('Unknown SKU: ' + sku);
      if (!verifyToken) throw Error('Missing purchase verification token');
      if (ent.owned[sku]?.state === 'owned' && ent.owned[sku]?.txnId === txnId) {
        return { status: 'duplicate_ignored', state: 'owned', ent };
      }
      delete ent.pendingTxns[txnId];
      const settled = settledState(ent.settledTxns, sku, txnId);
      if (isTerminal(settled)) return { status: 'terminal_ignored', state: settled, sku, txnId, ent };
      ent.owned[sku] = { sku, txnId, state: 'owned', token: verifyToken, updatedAt: stamp() };
      joinSettled(ent.settledTxns, sku, txnId, 'owned');
      recomputeFlags();
      return { status: 'owned', sku, txnId, ent };
    }

    function cancelPurchase(txnId) {
      const p = ent.pendingTxns[txnId];
      if (!p) return { status: 'not_found' };
      delete ent.pendingTxns[txnId];
      joinSettled(ent.settledTxns, p.sku, txnId, 'canceled');
      return { status: 'canceled', sku: p.sku, txnId };
    }

    // txnId names the purchase transaction being refunded or revoked; refundId is the store's refund reference.
    function revokePurchase(sku, txnId, reason = 'refund', refundId) {
      const state = reason === 'refund' ? 'refunded' : 'revoked';
      if (!Object.hasOwn(CATALOG, sku)) return { status: 'not_found' };
      const rec = ent.owned[sku];
      const target = txnId || rec?.txnId;
      if (target) joinSettled(ent.settledTxns, sku, target, state);
      if (!rec) return { status: 'not_found', sku, txnId: target };
      if (rec.txnId !== target) return { status: 'stale_ignored', sku, txnId: target, current: rec.txnId, adFree: ent.adFree };
      const finalState = settledState(ent.settledTxns, sku, target) || state;
      if (rec.state === finalState) return { status: 'duplicate_ignored', state: finalState, sku, adFree: ent.adFree };
      ent.owned[sku] = { ...rec, state: finalState, updatedAt: stamp(), ...(refundId ? { refundId } : {}) };
      recomputeFlags();
      return { status: ent.owned[sku].state, sku, adFree: ent.adFree };
    }

    function restore(remoteRecords = []) {
      for (const rec of remoteRecords) {
        if (rec && Object.hasOwn(CATALOG, rec.sku) && rec.state === 'owned' && rec.txnId) {
          commitPurchase(rec.sku, rec.txnId, rec.token || 'restored-sandbox');
        }
      }
      ent.restoredAt = Date.now();
      recomputeFlags();
      return { restoredCount: Object.values(ent.owned).filter(r => r.state === 'owned').length, adFree: ent.adFree };
    }

    function hasThemeEntitlement() {
      const own = ent.owned || {};
      return own.theme_bundle?.state === 'owned' || own.founder_pass?.state === 'owned';
    }

    return { CATALOG, startPending, commitPurchase, cancelPurchase, revokePurchase, restore, hasThemeEntitlement, getState: () => ent };
  }

  function createAdAdapter({ cooldownMs = 180000, maxPerHour = 4 } = {}) {
    let consent = 'unknown'; // 'unknown' | 'personalized' | 'non_personalized' | 'denied'
    let entitledAdFree = false;
    let simulateFill = true;
    const impressions = [];
    const grantedTxns = new Set();

    function pruneHour(now) {
      while (impressions.length && now - impressions[0] > 3600000) impressions.shift();
    }

    return {
      mode: 'TEST_DOUBLE_SANDBOX',
      setConsent(c) { consent = c; },
      getConsent() { return consent; },
      setAdFree(flag) { entitledAdFree = Boolean(flag); },
      setSimulateFill(flag) { simulateFill = Boolean(flag); },
      canShowInterstitial(boundary, now = Date.now()) {
        if (entitledAdFree || consent === 'denied') return { allowed: false, reason: entitledAdFree ? 'ad_free_owned' : 'consent_denied' };
        if (boundary !== 'level_complete') return { allowed: false, reason: 'invalid_boundary' };
        pruneHour(now);
        if (impressions.length >= maxPerHour) return { allowed: false, reason: 'hourly_cap' };
        if (impressions.length && now - impressions.at(-1) < cooldownMs) return { allowed: false, reason: 'cooldown' };
        return { allowed: true, consent };
      },
      recordInterstitial(boundary, now = Date.now()) {
        const chk = this.canShowInterstitial(boundary, now);
        if (!chk.allowed) return chk;
        impressions.push(now);
        return { shown: true, provider: 'SANDBOX_NO_SDK', offlineSafe: true };
      },
      requestRewarded(txnId, placement = 'hint_boost') {
        if (!txnId) return { status: 'error', reason: 'missing_txn' };
        if (grantedTxns.has(txnId)) return { status: 'duplicate_ignored', rewardGranted: false };
        if (!simulateFill) return { status: 'no_fill', rewardGranted: false, offlineSafe: true };
        grantedTxns.add(txnId);
        return { status: 'rewarded', placement, txnId, rewardGranted: true, provider: 'SANDBOX_NO_SDK' };
      }
    };
  }

  function challengeId(dateStr, version = 1) {
    return `daily:${dateStr}:v${version}`;
  }

  function createFriendChallenge(seed, hostId = 'guest-local', width = 9, count = 14) {
    if (!Number.isInteger(seed) || seed < 0) throw RangeError('Invalid friend challenge seed');
    const token = 'fc-' + (seed >>> 0).toString(36) + '-' + width + 'x' + count;
    return {
      challengeId: token,
      seed,
      hostId,
      width,
      count,
      shareUrl: `https://game.arrowatlas.invalid/challenge/${token}`
    };
  }

  const TOURNAMENT_RULES = Object.freeze({
    id: 'weekly_triad_v1',
    rounds: 3,
    grids: [8, 10, 12],
    scoring: 'unassisted_1x_assisted_0.5x',
    tieBreaker: ['totalWrongMovesAsc', 'totalCommandsAsc', 'earliestSubmitTsAsc']
  });

  function evaluateTournamentStandings(submissions = []) {
    return submissions
      .slice()
      .sort((a, b) => (b.score - a.score) || ((a.wrongMoves || 0) - (b.wrongMoves || 0)) || ((a.commandCount || 0) - (b.commandCount || 0)) || ((a.ts || 0) - (b.ts || 0)));
  }

  function validateReplay(board, commands, { assisted = false, clientScore = null } = {}) {
    if (!E) throw Error('Engine unavailable');
    if (!Array.isArray(commands) || !commands.length) return { valid: false, reason: 'empty_replay' };
    let st = E.initial(board, 'classic');
    let wrongMoves = 0;
    for (const cmd of commands) {
      if (!cmd || cmd.seq !== st.serial + 1 || !['attempt', 'undo', 'pause', 'resume', 'restart'].includes(cmd.type)) {
        return { valid: false, reason: 'malformed_command_seq' };
      }
      const res = E.dispatch(board, st, cmd);
      if (res.event === 'ignored') return { valid: false, reason: 'ignored_command_in_submission' };
      if (res.event === 'blocked') wrongMoves++;
      st = res.state;
    }
    if (E.status(st) !== 'won') return { valid: false, reason: 'incomplete_board' };
    const cleanEfficiency = Math.max(0.2, board.arrows.length / commands.length);
    const serverScore = Math.round((1000 * cleanEfficiency + Math.max(0, 300 - wrongMoves * 100)) * (assisted ? 0.5 : 1.0));
    if (clientScore !== null && clientScore > serverScore * 1.15) {
      return { valid: false, reason: 'inflated_client_score', serverScore, clientScore };
    }
    return { valid: true, score: serverScore, wrongMoves, bracket: assisted ? 'assisted' : 'unassisted', serial: st.serial };
  }

  return { CATALOG, mergeProfiles, mergeEntitlements, createPurchaseStateMachine, createAdAdapter, challengeId, createFriendChallenge, TOURNAMENT_RULES, evaluateTournamentStandings, validateReplay };
})();
if (typeof module !== 'undefined') module.exports = AtlasServices;
