#!/usr/bin/env node
'use strict';
// Property-based fuzz of the Economy v2 entitlement CRDT and purchase state machine (services.js).
// Deterministic (splitmix32 seeds). Exit code 1 on any invariant violation.
// Usage: node tools\test-economy-crdt-fuzz.cjs [--scale N] [--seed S] [--depth D]  (defaults: scale 1, depth 3)
// Library use: require('./test-economy-crdt-fuzz.cjs').runAll({ scale, seed, depth, services })
const path = require('node:path');

function splitmix32(seed) { // same as research/r002/r002_02_proof_audit.cjs:26
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}

// Canonical JSON (sorted keys, own __proto__ keys kept) = what persistence/sync can observe.
const canon = v => JSON.stringify(v, (k, x) => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]]));
});
const eq = (x, y) => canon(x) === canon(y);
const setOwn = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); return o; };
const KNOWN = ['remove_ads', 'theme_bundle', 'founder_pass'];
const RANK = { canceled: 1, owned: 2, refunded: 3, revoked: 4 };
const rankOf = s => (typeof s === 'string' && Object.hasOwn(RANK, s) ? RANK[s] : 0);
const protoSnapshot = () => Object.getOwnPropertyNames(Object.prototype).sort().join(',');

function runAll({ scale = 1, seed = 0x8c0ffee, depth = 3, services } = {}) {
  const S = services || require(path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'services.js'));
  const rnd = splitmix32(seed);
  const int = n => Math.floor(rnd() * n);
  const pick = a => a[int(a.length)];
  const res = { seed, scale, depth, counts: {}, failures: {}, examples: {}, info: {} };
  const count = k => { res.counts[k] = (res.counts[k] || 0) + 1; };
  const fail = (k, ex) => { res.failures[k] = (res.failures[k] || 0) + 1; if (!res.examples[k]) res.examples[k] = ex; };
  const proto0 = protoSnapshot();

  // ---------- 1. Adversarial entitlement states ----------
  const SKUS = [...KNOWN, 'unknown_sku', 'constructor', 'toString', 'hasOwnProperty', '__proto__'];
  const IDS = ['t0', 't1', 't2', '', 1, '__proto__', 'constructor', undefined];
  const STATES = ['canceled', 'owned', 'refunded', 'revoked', 'owned', 'refunded', 'pending', 'garbage', undefined];
  const TIMES = [0, 1, 5, 5, -1, NaN, Infinity, -Infinity, 1e308, 2 ** 53, '7', 'abc', null, undefined];
  const RESTORED = [0, 5, 9, -3, 1e15, Infinity, null, undefined];
  const genRec = sku => {
    if (rnd() < 0.04) return pick([null, 5, 'str', []]);
    const r = { sku: rnd() < 0.9 ? sku : pick(SKUS), txnId: pick(IDS), state: pick(STATES), updatedAt: pick(TIMES), token: 'k' + int(2) };
    if (rnd() < 0.1) r.expiryTime = pick(TIMES); // subscription-like field: must not influence anything
    if (rnd() < 0.05) setOwn(r, '__proto__', { polluted: 1 });
    return r;
  };
  const genState = (malformedRestored) => {
    const st = { adFree: rnd() < 0.5, owned: {}, pendingTxns: {}, txns: {}, restoredAt: malformedRestored ? pick([...RESTORED, NaN, 'abc', '9', {}]) : pick(RESTORED) };
    for (let i = int(3); i > 0; i--) { const sku = pick(SKUS); setOwn(st.owned, sku, genRec(sku)); }
    for (let i = int(4); i > 0; i--) {
      const sku = pick(SKUS);
      if (rnd() < 0.05) { setOwn(st.txns, sku, pick([null, 3, 'row'])); continue; }
      const row = Object.hasOwn(st.txns, sku) && st.txns[sku] && typeof st.txns[sku] === 'object' ? st.txns[sku] : setOwn(st.txns, sku, {})[sku];
      const rec = genRec(sku);
      setOwn(row, rec && typeof rec === 'object' && rec.txnId !== undefined ? String(rec.txnId) : 'k' + int(3), rec);
    }
    for (let i = int(3); i > 0; i--) setOwn(st.pendingTxns, String(pick(IDS)), rnd() < 0.1 ? pick([null, 7]) : { sku: pick(SKUS), state: 'pending', ts: pick(TIMES) });
    if (rnd() < 0.05) return pick([null, undefined, {}, { owned: null, txns: 5 }]);
    return st;
  };
  // Independent oracle: max rank per (sku, txnId) over every valid input record.
  function oracle(...states) {
    const m = new Map();
    const add = (sku, rec) => {
      if (!rec || typeof rec !== 'object' || sku === '__proto__') return;
      const id = String(rec.txnId ?? '');
      if (id === '__proto__') return;
      const k = sku + '\u0000' + id;
      m.set(k, Math.max(m.get(k) ?? -1, rankOf(rec.state)));
    };
    for (const s of states) {
      for (const [sku, row] of Object.entries(s?.txns || {})) if (row && typeof row === 'object') for (const rec of Object.values(row)) add(sku, rec);
      for (const [sku, rec] of Object.entries(s?.owned || {})) add(sku, rec);
    }
    const entitled = new Set(), terminal = new Map();
    for (const [k, r] of m) {
      const [sku, id] = k.split('\u0000');
      if (r === 2) entitled.add(sku);
      if (r >= 3) terminal.set(k, r);
    }
    return { entitled, terminal };
  }
  const checkOut = (out, tag, inputs) => {
    if (Object.getPrototypeOf(out) !== Object.prototype) fail('outputPrototype', tag);
    for (const t of ['owned', 'pendingTxns', 'txns']) {
      if (Object.getPrototypeOf(out[t]) !== Object.prototype || Object.hasOwn(out[t], '__proto__')) fail('protoKeyInOutput', { tag, t });
    }
    for (const row of Object.values(out.txns)) if (Object.hasOwn(row, '__proto__') || Object.getPrototypeOf(row) !== Object.prototype) fail('protoKeyInOutput', { tag, row: Object.keys(row) });
    const o = oracle(...inputs);
    for (const sku of KNOWN) {
      const got = out.owned[sku]?.state === 'owned';
      if (got !== o.entitled.has(sku)) fail('entitlementOracle', { tag, sku, got, want: o.entitled.has(sku), inputs: inputs.map(canon) });
    }
    const wantAdFree = o.entitled.has('remove_ads') || o.entitled.has('founder_pass');
    if (out.adFree !== wantAdFree) fail('adFreeOracle', { tag, inputs: inputs.map(canon) });
    for (const [k, r] of o.terminal) {
      const [sku, id] = k.split('\u0000');
      if (rankOf(out.txns[sku]?.[id]?.state) !== r) fail('terminalLost', { tag, sku, id });
    }
    for (const sku of Object.keys(out.owned)) if (!KNOWN.includes(sku) && out.owned[sku]?.state === 'owned') count('unknownSkuKeptInView');
  };

  const lawTrials = 1500 * scale;
  const M = S.mergeEntitlements;
  const toJson = v => JSON.parse(canon(v) ?? 'null');
  const tLaw = Date.now();
  for (let i = 0; i < lawTrials; i++) {
    // Real inputs come from JSON (localStorage / sync), so laws are required on the JSON domain;
    // raw JS values (undefined, NaN, Infinity) are checked too but only reported as info.
    const ra = genState(false), rb = genState(false), rc = genState(false);
    const a = toJson(ra), b = toJson(rb), c = toJson(rc);
    const ab = M(a, b), ba = M(b, a);
    count('lawTrials');
    if (!eq(ab, ba)) fail('commutativity', { a, b });
    if (!eq(M(ab, c), M(a, M(b, c)))) fail('associativity', { a, b, c });
    if (!eq(M(ab, ab), ab)) fail('idempotence', { a, b });
    if (!eq(M(ab, a), ab) || !eq(M(ab, b), ab) || !eq(M(ab, {}), ab)) fail('absorption', { a, b });
    if (!eq(M(toJson(ab), {}), toJson(ab))) fail('normalFormNotStableAfterJson', { a, b });
    const rab = M(ra, rb);
    if (!eq(rab, M(rb, ra)) || !eq(M(rab, rc), M(ra, M(rb, rc))) || !eq(M(rab, rab), rab) || !eq(M(rab, {}), rab)) count('rawValueLawViolations');
    checkOut(ab, 'ab', [a, b]);
    checkOut(rab, 'rawab', [ra, rb]);
    // Monotone revocation: once terminal, no later merge with any state restores the transaction.
    const later = M(ab, toJson(genState(false)));
    for (const [sku, row] of Object.entries(ab.txns)) for (const [id, r] of Object.entries(row)) {
      if (rankOf(r.state) >= 3) { count('terminalChecked'); if (rankOf(later.txns[sku]?.[id]?.state) < rankOf(r.state)) fail('revocationNotMonotone', { sku, id }); }
    }
    // Clock independence: merge must not read the wall clock.
    const realNow = Date.now;
    try { Date.now = () => -1e15; if (!eq(M(a, b), ab)) fail('mergeDependsOnClock', {}); } finally { Date.now = realNow; }
  }
  // Malformed restoredAt (NaN, non-numeric strings, objects, negative, Infinity) must still give a lattice join.
  for (let i = 0; i < 500 * scale; i++) {
    const a = toJson(genState(true)), b = toJson(genState(true));
    const ab = M(a, b);
    count('malformedRestoredTrials');
    if (!eq(M(ab, ab), ab) || !eq(M(ab, {}), ab) || !eq(ab, M(b, a))) fail('malformedRestoredAt', { a, b, restoredAt: String(ab.restoredAt) });
    if (typeof ab.restoredAt !== 'number' || Number.isNaN(ab.restoredAt)) fail('restoredAtNotNumber', { a, b, restoredAt: String(ab.restoredAt) });
  }
  res.info.msLaws = Date.now() - tLaw;

  // ---------- 2. Replica convergence under any delivery order with duplicates ----------
  const tConv = Date.now();
  const convRuns = 400 * scale;
  for (let run = 0; run < convRuns; run++) {
    const events = [];
    for (let i = 3 + int(8); i > 0; i--) {
      const sku = pick(KNOWN), txnId = 't' + int(4);
      const rec = { sku, txnId, state: pick(['canceled', 'owned', 'owned', 'refunded', 'revoked']), updatedAt: int(6), token: 'k' + int(2) };
      events.push(rnd() < 0.5 ? { owned: { [sku]: rec } } : { txns: { [sku]: { [txnId]: rec } } });
    }
    const R = 3, reps = Array.from({ length: R }, () => ({}));
    const queue = [];
    for (let r = 0; r < R; r++) for (const e of events) { queue.push([r, e]); if (rnd() < 0.3) queue.push([r, e]); }
    for (let i = queue.length - 1; i > 0; i--) { const j = int(i + 1); [queue[i], queue[j]] = [queue[j], queue[i]]; }
    for (const [r, e] of queue) {
      reps[r] = M(reps[r], e);
      if (rnd() < 0.2) { const o = int(R); reps[r] = M(reps[r], reps[o]); }
    }
    count('convergenceRuns');
    for (let r = 1; r < R; r++) if (!eq(reps[r], reps[0])) { fail('replicasDiverged', { run }); break; }
    checkOut(reps[0], 'replica', events);
  }

  res.info.msConvergence = Date.now() - tConv;
  const tSm = Date.now();
  // ---------- 3. Purchase state machine: all event orders up to `depth` ----------
  const sku = 'remove_ads';
  const TX = ['t1', 't2'];
  const ops = [];
  for (const t of TX) {
    ops.push(['P', t], ['C', t], ['X', t], ['R', t], ['V', t], ['S', t]);
  }
  ops.push(['S0', null], ['Cu', 'u1']);
  let clock = 1000;
  const realNow = Date.now;
  const smStats = { sequences: 0, steps: 0 };
  function apply(pm, op, model) {
    const [k, t] = op;
    if (k === 'P') {
      try { pm.startPending(sku, t); } catch (e) { fail('smThrew', { op, e: String(e) }); }
      if (!model.has(t)) model.set(t, 'pending');
    } else if (k === 'C') {
      const r = pm.commitPurchase(sku, t, 'tok');
      const prev = model.get(t);
      if (r.status === 'owned') { model.grants.set(t, (model.grants.get(t) || 0) + 1); }
      if (rankOf(prev) < 2) model.set(t, 'owned');
    } else if (k === 'X') {
      pm.cancelPurchase(t);
      if (model.get(t) === 'pending') model.set(t, 'canceled');
    } else if (k === 'R' || k === 'V') {
      pm.revokePurchase(sku, t, k === 'R' ? 'refund' : 'revoke', 'rf-' + t);
      const want = k === 'R' ? 'refunded' : 'revoked';
      if (rankOf(model.get(t)) < RANK[want]) model.set(t, want);
    } else if (k === 'S') {
      const r = pm.restore([{ sku, txnId: t, state: 'owned', token: 'store' }]);
      if (rankOf(model.get(t)) < 2) model.set(t, 'owned');
      void r;
    } else if (k === 'S0') {
      const ent = pm.getState();
      const before = canon({ ...ent, restoredAt: 0 });
      pm.restore(Object.values(ent.owned).filter(r => r.state === 'owned'));
      const once = canon({ ...ent, restoredAt: 0 });
      pm.restore(Object.values(ent.owned).filter(r => r.state === 'owned'));
      count('restoreIdempotenceChecks');
      if (before !== once || once !== canon({ ...ent, restoredAt: 0 })) fail('restoreNotIdempotent', { seq: model.seq });
    } else if (k === 'Cu') {
      let threw = false;
      try { pm.commitPurchase('unknown_sku', t, 'tok'); } catch { threw = true; }
      if (!threw) fail('unknownSkuGranted', {});
      if (pm.revokePurchase('unknown_sku', t).status !== 'not_found') fail('unknownSkuRevoke', {});
    }
  }
  function check(pm, model) {
    const ent = pm.getState();
    const want = [...model].some(([, s]) => s === 'owned');
    const got = ent.owned[sku]?.state === 'owned';
    if (got !== want) fail('smEntitlementMismatch', { seq: model.seq.map(o => o.join(':')), got, want });
    if (got && ![...model.grantSources].length) fail('grantWithoutPurchase', { seq: model.seq.map(o => o.join(':')) });
    if (ent.adFree !== got) fail('smAdFreeMismatch', { seq: model.seq.map(o => o.join(':')) });
    for (const [t, n] of model.grants) if (n > 1) fail('doubleGrant', { seq: model.seq.map(o => o.join(':')), t });
    for (const t of TX) {
      const s = model.get(t), r = ent.txns[sku]?.[t]?.state;
      if (rankOf(s) >= 3 && r !== s) fail('refundNotSticky', { seq: model.seq.map(o => o.join(':')), t, r });
    }
    // Reload equivalence: rebuilding the machine from persisted JSON must not change entitlements.
    const reloaded = { entitlements: JSON.parse(JSON.stringify(ent)) };
    S.createPurchaseStateMachine(reloaded);
    if (canon(reloaded.entitlements.owned) !== canon(ent.owned) || reloaded.entitlements.adFree !== ent.adFree) fail('reloadChangedEntitlement', { seq: model.seq.map(o => o.join(':')) });
    const merged = M(ent, {});
    if (canon(merged.owned) !== canon(ent.owned) || merged.adFree !== ent.adFree) fail('mergeViewDiffers', { seq: model.seq.map(o => o.join(':')) });
    const stalePending = Object.keys(ent.pendingTxns).filter(t => ent.txns[sku]?.[t]);
    if (stalePending.length) { count('stalePendingStates'); res.examples.stalePendingStates ??= model.seq.map(o => o.join(':')); }
    // Lamport stamps never go backwards even when the wall clock does.
    let maxU = -Infinity;
    for (const r of Object.values(ent.txns[sku] || {})) maxU = Math.max(maxU, Number(r.updatedAt) || 0);
    if (maxU < model.maxStamp) fail('stampWentBackwards', { seq: model.seq.map(o => o.join(':')) });
    model.maxStamp = Math.max(model.maxStamp, maxU);
  }
  try {
    const rec = (prefix, d) => {
      if (d === depth) return;
      for (const op of ops) {
        const seq = [...prefix, op];
        clock = 1000;
        const book = {};
        const pm = S.createPurchaseStateMachine(book);
        const model = new Map();
        model.grants = new Map(); model.grantSources = new Set(); model.seq = seq; model.maxStamp = -Infinity;
        for (let i = 0; i < seq.length; i++) {
          // Skewed wall clock: jumps backwards on odd steps.
          clock = i % 2 ? 500 - i : 2000 + i;
          apply(pm, seq[i], model);
          if (seq[i][0] === 'C' || seq[i][0] === 'S') model.grantSources.add(seq[i][1]);
          if (seq[i][0] === 'R' || seq[i][0] === 'V') for (const t of TX) if (model.get(t) !== 'owned') model.grantSources.delete(t);
          smStats.steps++;
        }
        check(pm, model);
        smStats.sequences++;
        rec(seq, d + 1);
      }
    };
    Date.now = () => clock;
    rec([], 0);
  } finally { Date.now = realNow; }
  res.info.msStateMachine = Date.now() - tSm;
  res.counts.smSequences = smStats.sequences;
  res.counts.smSteps = smStats.steps;
  res.info.smAlphabet = ops.map(o => o.join(':'));

  // ---------- 4. Unknown SKUs and subscription-like fields ----------
  {
    const book = {};
    const pm = S.createPurchaseStateMachine(book);
    let threw = 0;
    for (const f of [() => pm.startPending('sub_monthly', 'x'), () => pm.commitPurchase('sub_monthly', 'x'), () => pm.startPending('__proto__', 'x'), () => pm.commitPurchase('constructor', 'x')]) { try { f(); } catch { threw++; } }
    if (threw !== 4) fail('unknownSkuAccepted', { threw });
    pm.restore([{ sku: 'sub_monthly', txnId: 's1', state: 'owned' }, { sku: '__proto__', txnId: 's2', state: 'owned' }, null, 7]);
    if (Object.keys(book.entitlements.owned).length || book.entitlements.adFree || pm.hasThemeEntitlement()) fail('restoreAcceptedUnknown', canon(book.entitlements));
    // An expired subscription-like record still entitles: the CRDT has no notion of time (non-consumables only).
    const ent = M({ owned: { remove_ads: { sku: 'remove_ads', txnId: 'e1', state: 'owned', updatedAt: 1, expiryTime: 2 } } }, {});
    res.info.expiryTimeIgnored = ent.adFree === true;
    count('unknownSkuChecks');
  }

  if (protoSnapshot() !== proto0 || ({}).polluted !== undefined) fail('prototypePolluted', {});
  res.ok = Object.keys(res.failures).length === 0;
  return res;
}

module.exports = { runAll, splitmix32, canon };

if (require.main === module) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? Number(process.argv[i + 1]) : d; };
  const t0 = Date.now();
  const r = runAll({ scale: arg('--scale', 1), seed: arg('--seed', 0x8c0ffee), depth: arg('--depth', 3) });
  console.log('economy-crdt-fuzz counts', JSON.stringify(r.counts));
  console.log('economy-crdt-fuzz info', JSON.stringify(r.info));
  if (!r.ok) {
    console.log('FAIL', JSON.stringify(r.failures));
    for (const [k, ex] of Object.entries(r.examples)) if (r.failures[k]) console.log(' example', k, JSON.stringify(ex).slice(0, 600));
    console.log('elapsed ms', Date.now() - t0);
    process.exit(1);
  }
  console.log('PASS elapsed ms', Date.now() - t0);
}
