'use strict';
/**
 * Locally executable Online, Competitive, Advertisement-Abstraction, and Entitlement/Purchase Services.
 * Explicitly separates local test-double / sandbox behavior from external production credentials (AdMob, Play Billing, live cloud server).
 */
const AtlasServices = (() => {
  const E = typeof module === 'undefined' ? (typeof Engine !== 'undefined' ? Engine : null) : require('./engine.js');

  const CATALOG = Object.freeze({
    remove_ads: { id: 'remove_ads', type: 'non_consumable', priceUsd: 2.99, title: 'Permanent Ad Removal (Sandbox)' },
    theme_bundle: { id: 'theme_bundle', type: 'non_consumable', priceUsd: 1.99, title: 'Premium Palette Bundle (Sandbox)' },
    founder_pass: { id: 'founder_pass', type: 'non_consumable', priceUsd: 4.99, title: 'Founder Edition All-Unlock (Sandbox)' }
  });

  // Purchase-transaction states ordered so that refund and revocation are terminal.
  const TXN_RANK = Object.freeze({ canceled: 1, owned: 2, refunded: 3, revoked: 4 });
  const rankOf = st => (Object.hasOwn(TXN_RANK, st) ? TXN_RANK[st] : 0);
  const isTerminal = st => st === 'refunded' || st === 'revoked';
  // Persisted timestamps may be malformed (NaN, strings, negative); keep max() a join on [0, inf).
  const timeOrZero = v => (Number.isFinite(v) && v > 0 ? v : 0);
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
  // Per-transaction join: the higher state wins (refunds are terminal); ties fall back to a total order.
  const txnKey = r => [rankOf(r.state), Number(r.updatedAt) || 0, stable(r)];
  function joinTxn(log, sku, rec) {
    if (!rec || typeof rec !== 'object' || typeof sku !== 'string' || sku === '__proto__') return;
    const id = String(rec.txnId ?? '');
    if (id === '__proto__') return;
    const row = Object.hasOwn(log, sku) ? log[sku] : (log[sku] = {});
    const entry = { ...rec, sku };
    if (!Object.hasOwn(row, id) || compareKeys(txnKey(entry), txnKey(row[id])) > 0) row[id] = entry;
  }
  // Per-SKU view derived from the whole log: an active purchase is preferred, then the newest record.
  const viewKey = r => [r.state === 'owned' ? 1 : 0, Number(r.updatedAt) || 0, String(r.txnId ?? ''), stable(r)];
  function viewOf(log) {
    const owned = {};
    for (const sku of Object.keys(log).sort()) {
      let best;
      for (const r of Object.values(log[sku])) {
        if (r.state !== 'canceled' && (!best || compareKeys(viewKey(r), viewKey(best)) > 0)) best = r;
      }
      if (best) owned[sku] = { ...best };
    }
    return owned;
  }
  const adFreeOf = owned => Object.values(owned).some(r => r && r.state === 'owned' && (r.sku === 'remove_ads' || r.sku === 'founder_pass'));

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
    // Join-semilattice (commutative, associative, idempotent). txns is a grow-only map of purchase
    // transactions joined per transaction, so a refund never depends on device clocks and no
    // transaction is discarded; owned[sku] is a view derived from txns.
    const log = {};
    for (const side of [a, b]) {
      for (const [sku, row] of Object.entries(side?.txns || {})) {
        if (row && typeof row === 'object') for (const rec of Object.values(row)) joinTxn(log, sku, rec);
      }
      for (const [sku, rec] of Object.entries(side?.owned || {})) joinTxn(log, sku, rec);
    }
    const txns = {};
    for (const sku of Object.keys(log).sort()) {
      txns[sku] = {};
      for (const id of Object.keys(log[sku]).sort()) txns[sku][id] = log[sku][id];
    }
    const owned = viewOf(txns);
    const known = new Set(Object.values(txns).flatMap(row => Object.keys(row)));
    const pKeys = new Set([...Object.keys(a?.pendingTxns || {}), ...Object.keys(b?.pendingTxns || {})]);
    const pendingTxns = {};
    for (const k of [...pKeys].sort()) {
      if (k === '__proto__' || known.has(k)) continue;
      const pa = ownRecord(a?.pendingTxns, k), pb = ownRecord(b?.pendingTxns, k);
      const p = pa && pb ? (compareKeys([Number(pa.ts) || 0, stable(pa)], [Number(pb.ts) || 0, stable(pb)]) >= 0 ? pa : pb) : (pa || pb);
      if (p) pendingTxns[k] = { ...p };
    }
    return {
      adFree: adFreeOf(owned),
      owned,
      pendingTxns,
      restoredAt: Math.max(timeOrZero(a?.restoredAt), timeOrZero(b?.restoredAt)),
      txns
    };
  }

  function createPurchaseStateMachine(bookRef) {
    if (!bookRef.entitlements || typeof bookRef.entitlements !== 'object') {
      bookRef.entitlements = { adFree: false, owned: {}, pendingTxns: {}, restoredAt: 0, txns: {} };
    }
    const ent = bookRef.entitlements;
    if (!ent.owned || typeof ent.owned !== 'object') ent.owned = {};
    if (!ent.pendingTxns || typeof ent.pendingTxns !== 'object') ent.pendingTxns = {};
    if (!ent.txns || typeof ent.txns !== 'object') ent.txns = {};
    const norm = {};
    for (const [sku, row] of Object.entries(ent.txns)) if (row && typeof row === 'object') for (const rec of Object.values(row)) joinTxn(norm, sku, rec);
    for (const [sku, rec] of Object.entries(ent.owned)) joinTxn(norm, sku, rec);
    for (const k of Object.keys(ent.txns)) delete ent.txns[k];
    Object.assign(ent.txns, norm);
    refresh();

    function txnOf(sku, txnId) {
      const row = Object.hasOwn(ent.txns, sku) ? ent.txns[sku] : null;
      return row && Object.hasOwn(row, String(txnId)) ? row[String(txnId)] : undefined;
    }
    // Never stamp a change earlier than a record this device has already seen (Lamport-style).
    function stamp() {
      let m = Date.now();
      for (const row of Object.values(ent.txns)) for (const r of Object.values(row)) m = Math.max(m, (Number(r?.updatedAt) || 0) + 1);
      return m;
    }
    function refresh() {
      const view = viewOf(ent.txns);
      for (const k of Object.keys(ent.owned)) if (!Object.hasOwn(view, k)) delete ent.owned[k];
      Object.assign(ent.owned, view);
      recomputeFlags();
    }
    function put(rec) {
      if (!Object.hasOwn(ent.txns, rec.sku)) ent.txns[rec.sku] = {};
      ent.txns[rec.sku][rec.txnId] = rec;
      refresh();
    }

    function recomputeFlags() {
      ent.adFree = adFreeOf(ent.owned);
    }

    function startPending(sku, txnId) {
      if (!Object.hasOwn(CATALOG, sku)) throw Error('Unknown SKU: ' + sku);
      if (!txnId) throw Error('Missing transaction ID');
      const prior = txnOf(sku, txnId);
      if (prior?.state === 'owned') return { status: 'duplicate_ignored', state: 'owned', ent };
      if (isTerminal(prior?.state)) return { status: 'terminal_ignored', state: prior.state, sku, txnId, ent };
      ent.pendingTxns[txnId] = { sku, state: 'pending', ts: Date.now() };
      return { status: 'pending', sku, txnId, ent };
    }

    function commitPurchase(sku, txnId, verifyToken = 'sandbox-verified') {
      if (!Object.hasOwn(CATALOG, sku)) throw Error('Unknown SKU: ' + sku);
      if (!txnId) throw Error('Missing transaction ID');
      if (!verifyToken) throw Error('Missing purchase verification token');
      const prior = txnOf(sku, txnId);
      if (prior?.state === 'owned') return { status: 'duplicate_ignored', state: 'owned', ent };
      delete ent.pendingTxns[txnId];
      if (isTerminal(prior?.state)) return { status: 'terminal_ignored', state: prior.state, sku, txnId, ent };
      put({ sku, txnId, state: 'owned', token: verifyToken, updatedAt: stamp() });
      return { status: 'owned', sku, txnId, ent };
    }

    function cancelPurchase(txnId) {
      const p = Object.hasOwn(ent.pendingTxns, txnId) ? ent.pendingTxns[txnId] : null;
      if (!p) return { status: 'not_found' };
      delete ent.pendingTxns[txnId];
      if (Object.hasOwn(CATALOG, p.sku) && !txnOf(p.sku, txnId)) put({ sku: p.sku, txnId, state: 'canceled', updatedAt: stamp() });
      return { status: 'canceled', sku: p.sku, txnId };
    }

    // txnId names the purchase transaction being refunded or revoked (default: the current one);
    // refundId is the store's refund reference. Unknown transactions are recorded so a late purchase
    // callback for them cannot grant the item.
    function revokePurchase(sku, txnId, reason = 'refund', refundId) {
      const state = reason === 'refund' ? 'refunded' : 'revoked';
      if (!Object.hasOwn(CATALOG, sku)) return { status: 'not_found' };
      const target = txnId ? String(txnId) : String(ent.owned[sku]?.txnId ?? '');
      const prior = txnOf(sku, target);
      if (!txnId && !prior) return { status: 'not_found', sku };
      if (prior && rankOf(prior.state) >= TXN_RANK[state]) return { status: 'duplicate_ignored', state: prior.state, sku, adFree: ent.adFree };
      put({ ...(prior || { sku, txnId: target }), state, updatedAt: stamp(), ...(refundId ? { refundId } : {}) });
      return { status: prior ? state : 'not_found', sku, txnId: target, adFree: ent.adFree };
    }

    function restore(remoteRecords = []) {
      for (const rec of remoteRecords) {
        if (rec && Object.hasOwn(CATALOG, rec.sku) && rec.state === 'owned' && rec.txnId) {
          commitPurchase(rec.sku, rec.txnId, rec.token || 'restored-sandbox');
        }
      }
      ent.restoredAt = Date.now();
      refresh();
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
