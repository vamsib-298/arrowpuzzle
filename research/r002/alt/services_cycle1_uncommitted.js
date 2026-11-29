'use strict';
// R002-08 research snapshot, not production code. Origin: cycle-1 uncommitted working tree (LWW mergeEntitlements).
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

  function mergeProfiles(local, remote) {
    const base = structuredClone(local || {});
    const other = remote || {};
    base.wins = { ...(other.wins || {}), ...(base.wins || {}) };
    base.ledger = { ...(other.ledger || {}), ...(base.ledger || {}) };
    base.achievements = { ...(other.achievements || {}), ...(base.achievements || {}) };
    base.silhouettes = { ...(other.silhouettes || {}) };
    for (const [k, v] of Object.entries(local?.silhouettes || {})) {
      base.silhouettes[k] = Math.max(base.silhouettes[k] || 0, v || 0);
    }
    const dates = new Set([...(other.dailyDates || []), ...(base.dailyDates || [])]);
    base.dailyDates = [...dates].sort();
    // Recompute XP authoritatively from idempotent ledger entries
    base.xp = Object.values(base.ledger).reduce((s, e) => s + (Number.isInteger(e?.xp) && e.xp > 0 ? e.xp : 0), 0);
    base.entitlements = mergeEntitlements(local?.entitlements, other.entitlements);
    if (other.mastery && local?.mastery) {
      for (const k of Object.keys(base.mastery)) {
        base.mastery[k] = Math.max(local.mastery[k] || 0, other.mastery[k] || 0);
      }
    }
    return base;
  }

  function mergeEntitlements(a, b) {
    // Strict LWW-Register CRDT join-semilattice per SKU (commutative, associative, idempotent).
    const skus = new Set([...Object.keys(a?.owned || {}), ...Object.keys(b?.owned || {})]);
    const stateRank = st => (st === 'revoked' ? 3 : st === 'refunded' ? 2 : st === 'owned' ? 1 : 0);
    const owned = {};
    for (const sku of [...skus].sort()) {
      const ra = a?.owned?.[sku], rb = b?.owned?.[sku];
      if (ra && rb) {
        const ta = ra.updatedAt || 0, tb = rb.updatedAt || 0;
        if (ta !== tb) {
          owned[sku] = ta > tb ? { ...ra } : { ...rb };
        } else {
          const rka = stateRank(ra.state), rkb = stateRank(rb.state);
          if (rka !== rkb) owned[sku] = rka > rkb ? { ...ra } : { ...rb };
          else owned[sku] = String(ra.txnId || '') >= String(rb.txnId || '') ? { ...ra } : { ...rb };
        }
      } else {
        owned[sku] = { ...(ra || rb) };
      }
    }
    const activeOwned = Object.values(owned).filter(r => r && r.state === 'owned');
    const adFree = activeOwned.some(r => r.sku === 'remove_ads' || r.sku === 'founder_pass');
    const pKeys = new Set([...Object.keys(a?.pendingTxns || {}), ...Object.keys(b?.pendingTxns || {})]);
    const pendingTxns = {};
    for (const k of [...pKeys].sort()) {
      const pa = a?.pendingTxns?.[k], pb = b?.pendingTxns?.[k];
      if (pa && pb) pendingTxns[k] = (pa.ts || 0) >= (pb.ts || 0) ? { ...pa } : { ...pb };
      else pendingTxns[k] = { ...(pa || pb) };
    }
    return {
      adFree,
      owned,
      pendingTxns,
      restoredAt: Math.max(a?.restoredAt || 0, b?.restoredAt || 0)
    };
  }

  function createPurchaseStateMachine(bookRef) {
    if (!bookRef.entitlements || typeof bookRef.entitlements !== 'object') {
      bookRef.entitlements = { adFree: false, owned: {}, pendingTxns: {}, restoredAt: 0 };
    }
    const ent = bookRef.entitlements;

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
      ent.owned[sku] = { sku, txnId, state: 'owned', token: verifyToken, updatedAt: Date.now() };
      recomputeFlags();
      return { status: 'owned', sku, txnId, ent };
    }

    function cancelPurchase(txnId) {
      const p = ent.pendingTxns[txnId];
      if (!p) return { status: 'not_found' };
      delete ent.pendingTxns[txnId];
      return { status: 'canceled', sku: p.sku, txnId };
    }

    function revokePurchase(sku, txnId, reason = 'refund') {
      if (!ent.owned[sku]) return { status: 'not_found' };
      ent.owned[sku] = { ...ent.owned[sku], state: reason === 'refund' ? 'refunded' : 'revoked', txnId, updatedAt: Date.now() };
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
