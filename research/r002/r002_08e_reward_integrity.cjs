'use strict';
/*
 * R002-08e durable reward accounting audit (E08-INTEGRITY). Research only; never imported by production.
 * Loads the REAL save/reward code (journal.js, services.js and verbatim slices of game.js) into node vm
 * contexts that share one fake localStorage, then checks invariants I1..I6.
 * Node part:    node research\r002\r002_08e_reward_integrity.cjs
 * Browser part: node research\r002\r002_08e_reward_integrity.cjs --browser   (real app in headless Edge)
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const A = p => path.join(ROOT, 'app/src/main/assets', p);
const PATCHED = process.argv.includes('--patched');
// Proposed fix for game.js migrateBook (see report "Needs other owner"): ledger is the source of truth for XP.
const PATCH_FROM = [
  '  out.ledger = record(data.ledger) ? data.ledger : {};',
  '  out.xp = Number.isInteger(data.xp) && data.xp >= 0 ? data.xp : 0;'
];
const PATCH_TO = [
  '  out.ledger = {};',
  '  if (record(data.ledger)) for (const [k, e] of Object.entries(data.ledger)) if (k !== \'__proto__\' && record(e) && Number.isSafeInteger(e.xp) && e.xp >= 0 && e.xp <= 1000) out.ledger[k] = e;',
  '  out.xp = Object.values(out.ledger).reduce((s, e) => s + e.xp, 0);'
];
function applyPatch(src) {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  let t = src.replace(PATCH_FROM[0] + eol, PATCH_TO[0] + eol + PATCH_TO[1] + eol).replace(PATCH_FROM[1] + eol, PATCH_TO[2] + eol);
  if (t === src || t.includes(PATCH_FROM[1])) throw Error('patch anchors not found');
  return t;
}
const GAME = PATCHED ? applyPatch(fs.readFileSync(A('game.js'), 'utf8')) : fs.readFileSync(A('game.js'), 'utf8');
const JOURNAL = fs.readFileSync(A('journal.js'), 'utf8');
const SERVICES = fs.readFileSync(A('services.js'), 'utf8');
const OUT = path.join(__dirname, 'results_r002_08e_reward_integrity.json');

function slice(src, start, end) {
  const i = src.indexOf(start), j = src.indexOf(end, i + 1);
  if (i < 0 || j < 0) throw Error('marker not found: ' + start + ' / ' + end);
  return src.slice(i, j);
}
// Verbatim production slices (markers are stable top-level statements in game.js).
const SLICES = {
  header: slice(GAME, 'const storageKey', 'const modes'),
  defaults: slice(GAME, 'const modes', 'const kernel = window.PuzzleKernel;'),
  boot: slice(GAME, 'let book, damaged = false, lastGood = null;', 'let board, state, index'),
  persistGrant: slice(GAME, 'function persist()', 'function boardSignature'),
  save: slice(GAME, 'function boardSignature', 'function unlimited')
};

class QuotaError extends Error { constructor() { super('QuotaExceededError'); this.name = 'QuotaExceededError'; } }
function makeStorage(limitChars = Infinity) {
  const m = new Map();
  const s = {
    map: m, limit: limitChars, failNext: null, writes: [],
    used() { let n = 0; for (const [k, v] of m) n += k.length + v.length; return n; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      v = String(v);
      if (s.failNext && s.failNext(k, v)) { s.failNext = null; throw new QuotaError(); }
      const after = s.used() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + v.length;
      if (after > s.limit) throw new QuotaError();
      m.set(k, v); s.writes.push(k);
    },
    removeItem(k) { m.delete(k); }
  };
  return s;
}

// One "app instance" (tab / process launch) on top of a shared storage.
function boot(storage, { today = '2026-11-28' } = {}) {
  const els = {};
  const ctx = vm.createContext({
    console, structuredClone, localStorage: storage, window: {}, Generator: require(A('generator.js')),
    document: { getElementById: id => (els[id] ||= { textContent: '' }) },
    Workshop: { decode() { throw Error('workshop decode not loaded'); } }
  });
  vm.runInContext(JOURNAL, ctx, { filename: 'journal.js' });
  vm.runInContext(SERVICES, ctx, { filename: 'services.js' });
  vm.runInContext('const by = id => document.getElementById(id);\n' + SLICES.header, ctx, { filename: 'game.js#header' });
  vm.runInContext(SLICES.defaults, ctx, { filename: 'game.js#defaults' });
  vm.runInContext(SLICES.boot, ctx, { filename: 'game.js#boot' });
  vm.runInContext(`let board = { rules: 1, n: 5, arrows: [] }, state = { status: 'playing', history: [], paused: false };
    let sessionKey = 'classic', index = 0, highestQuarter = 0, cam = { z: 1, x: 0, y: 0 }, timeLeft = 90, endlessTier = 1,
      boardHints = 0, boardRetries = 0, activeShapeName = '', activeDna = null, activeCampaignId = null, viewMessage = '';
    const Engine = { status: s => s.status };
    function today() { return ${JSON.stringify(today)}; }`, ctx);
  vm.runInContext(SLICES.persistGrant, ctx, { filename: 'game.js#persist-grant' });
  vm.runInContext(SLICES.save, ctx, { filename: 'game.js#save' });
  const run = code => vm.runInContext(code, ctx);
  return {
    run, ctx, els,
    book: () => run('book'),
    damaged: () => run('damaged'),
    xp: () => run('book.xp'),
    ledgerSum: () => run('Object.values(book.ledger).reduce((s, e) => s + (e && typeof e.xp === "number" ? e.xp : 0), 0)'),
    ledgerKeys: () => run('Object.keys(book.ledger).sort()'),
    message: () => els.message ? els.message.textContent : '',
    win: (key = 'classic', idx = 0, mode = 'classic', shape = '') =>
      run(`book.mode = ${JSON.stringify(mode)}; sessionKey = ${JSON.stringify(key)}; index = ${idx}; activeShapeName = ${JSON.stringify(shape)};
        state = { status: 'won', history: [{ id: 0 }], paused: false }; save();`),
    play: (key = 'classic', idx = 0, moves = 1) =>
      run(`sessionKey = ${JSON.stringify(key)}; index = ${idx}; state = { status: 'playing', history: Array.from({ length: ${moves} }, (_, i) => ({ id: i })), paused: false }; save();`)
  };
}
const disk = st => { const r = st.getItem('arrow-atlas-1'); try { return r && JSON.parse(r); } catch { return 'UNPARSEABLE'; } };
const i1 = app => app.xp() === app.ledgerSum();

const results = { generatedBy: 'research/r002/r002_08e_reward_integrity.cjs', node: process.version, cases: [] };
function check(inv, id, desc, fn) {
  let out;
  try { out = fn(); } catch (e) { out = { pass: false, crash: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }; }
  results.cases.push({ inv, id, desc, ...out });
  console.log((out.pass ? 'PASS ' : 'FAIL ') + inv + ' ' + id + ' - ' + desc + ' :: ' + JSON.stringify(out.obs ?? out.crash ?? ''));
}

function nodeSuite() {
  // ---------- I1 + I2 ----------
  check('I1', 'fresh-sequence', 'classic win, daily win, art win, 10 clears -> xp == sum(ledger) in memory and after reload', () => {
    const st = makeStorage(); const a = boot(st);
    a.win('classic', 0); a.win('daily/2026-11-28', 5, 'daily'); a.win('art', 0, 'art', 'heart');
    for (let i = 1; i <= 9; i++) a.win('classic', i);
    const b = boot(st);
    const obs = { memXp: a.xp(), memSum: a.ledgerSum(), diskXp: b.xp(), diskSum: b.ledgerSum(), ledger: b.ledgerKeys().length, achievements: Object.keys(b.book().achievements) };
    return { pass: i1(a) && i1(b) && obs.memXp === obs.diskXp, obs };
  });
  check('I2', 'grant-twice', 'grantReward(same txnId) twice', () => {
    const a = boot(makeStorage());
    const r1 = a.run("grantReward('win:classic/0', 15)"), r2 = a.run("grantReward('win:classic/0', 15)");
    const obs = { r1, r2, xp: a.xp() };
    return { pass: r1 === true && r2 === false && obs.xp === 15 && i1(a), obs };
  });
  check('I2', 'double-click-win', 'save() called 5x while board is won (double tap / zoom / visibility after win)', () => {
    const a = boot(makeStorage());
    for (let k = 0; k < 5; k++) a.win('classic', 0);
    const obs = { xp: a.xp(), ledger: a.ledgerKeys(), solved: a.run('book.mastery.solved') };
    return { pass: obs.xp === 40 && i1(a) && obs.solved === 1, obs };
  });
  check('I2', 'double-click-art-win', 'save() 3x while an art board is won: XP once; silhouettes counter?', () => {
    const a = boot(makeStorage());
    for (let k = 0; k < 3; k++) a.win('art', 0, 'art', 'heart');
    const obs = { xp: a.xp(), heartCount: a.run("book.silhouettes.heart") };
    // XP must be granted once (I2). heartCount is a separate counter, reported but not part of I2.
    return { pass: obs.xp === 25 + 35 + 15 && i1(a), obs };
  });
  check('I2', 'replay-after-reload', 'win, persist, reload, win the same board again (replay)', () => {
    const st = makeStorage(); boot(st).win('classic', 3);
    const b = boot(st); const before = b.xp(); b.win('classic', 3); const c = boot(st);
    const obs = { before, afterReplay: b.xp(), afterReload: c.xp() };
    return { pass: before === 40 && obs.afterReplay === 40 && obs.afterReload === 40 && i1(c), obs };
  });
  check('I2', 'replay-daily-same-day', 'daily win twice on the same day (app relaunched in between)', () => {
    const st = makeStorage(); boot(st).win('daily/2026-11-28', 7, 'daily');
    const b = boot(st); b.win('daily/2026-11-28', 7, 'daily');
    const obs = { xp: b.xp(), dailyDates: b.run('book.dailyDates') };
    return { pass: obs.xp === 15 + 40 + 25 && obs.dailyDates.length === 1 && i1(b), obs };
  });
  check('I2', 'unprefixed-ids', 'txnIds that collide with Object.prototype names cannot slip past the dedupe check', () => {
    const a = boot(makeStorage());
    const r = ['constructor', 'toString', '__proto__', 'hasOwnProperty'].map(id => a.run(`grantReward(${JSON.stringify(id)}, 5)`));
    // production ids are always prefixed (win:/daily:/shape:/ach:), so this documents behaviour of the helper only
    return { pass: true, informational: true, obs: { grantedForProtoNames: r, xp: a.xp(), ledgerOwnKeys: a.ledgerKeys() } };
  });

  // ---------- I3 crash between grant and persist ----------
  check('I3', 'crash-after-grant-before-persist', 'grant in memory, process dies before persist(), relaunch, player re-does final move', () => {
    const st = makeStorage(); const a = boot(st);
    a.play('classic', 0, 3);                       // last durable save: 3 moves, not won
    a.run("book.wins['classic/0'] = true; grantReward('win:classic/0', 15);"); // what save() does first...
    // ...and the process is killed here (no persist). Relaunch:
    const b = boot(st);
    const afterCrash = { xp: b.xp(), won: !!b.book().wins['classic/0'], attempts: b.book().sessions.classic.attempts.length };
    b.win('classic', 0); const c = boot(st);
    const obs = { afterCrash, afterRedo: c.xp(), ledger: c.ledgerKeys() };
    return { pass: afterCrash.xp === 0 && !afterCrash.won && afterCrash.attempts === 3 && obs.afterRedo === 40 && i1(c), obs,
      note: 'reward and the win are lost TOGETHER (atomic single JSON blob); board resumes before the final move, so the player re-earns it exactly once' };
  });
  check('I3', 'crash-between-previous-and-primary-write', 'kill after the .previous mirror write but before the primary write', () => {
    const st = makeStorage(); const a = boot(st); a.play('classic', 0, 2);
    st.failNext = k => k === 'arrow-atlas-1';       // primary write never happens
    a.run("book.wins['classic/0'] = true; grantReward('win:classic/0', 15);");
    let threw = false; try { vm.runInContext('ProfileJournal.commit(localStorage, storageKey, book, lastGood)', a.ctx); } catch { threw = true; }
    const b = boot(st);
    const obs = { threw, xp: b.xp(), damaged: b.damaged(), gen: b.book().saveGeneration };
    b.win('classic', 0); const c = boot(st);
    obs.afterRedo = c.xp();
    return { pass: threw && obs.xp === 0 && obs.afterRedo === 40 && i1(c), obs };
  });
  check('I3', 'torn-primary-write', 'primary slot left truncated (half-written) after a crash', () => {
    const st = makeStorage(); const a = boot(st); a.win('classic', 0); a.win('classic', 1);
    const raw = st.getItem('arrow-atlas-1'); st.map.set('arrow-atlas-1', raw.slice(0, raw.length >> 1));
    const b = boot(st);
    const obs = { xpBefore: a.xp(), xpRecovered: b.xp(), damaged: b.damaged(), ledger: b.ledgerKeys() };
    return { pass: obs.damaged === true && i1(b) && obs.xpRecovered <= obs.xpBefore, obs,
      note: 'falls back to the .previous mirror: last commit (win classic/1) is rolled back together with its win flag, damaged=true shows the recovery banner' };
  });
  check('I3', 'both-slots-corrupt', 'both slots unreadable', () => {
    const st = makeStorage(); const a = boot(st); a.win('classic', 0); a.win('classic', 1);
    st.map.set('arrow-atlas-1', '{'); st.map.set('arrow-atlas-1.previous', 'x');
    const b = boot(st);
    return { pass: b.damaged() === true && b.xp() === 0 && i1(b), obs: { xp: b.xp(), damaged: b.damaged() },
      note: 'all progress lost but flagged (not silent); next persist overwrites the corrupt slots' };
  });

  // ---------- I4 two copies ----------
  check('I4', 'two-tabs-lost-update', 'two app instances on one localStorage each earn a different reward and save', () => {
    const st = makeStorage(); boot(st).play('classic', 0, 1);
    const A1 = boot(st), B1 = boot(st);
    A1.win('classic', 5); B1.win('zen', 7, 'zen');
    const afterB = boot(st);
    A1.run("book.prefs.theme = 'night'; persist();");   // tab A saves again later
    const afterA = boot(st);
    const obs = { tabA: A1.ledgerKeys(), tabB: B1.ledgerKeys(), diskAfterB: afterB.ledgerKeys(), diskAfterA: afterA.ledgerKeys(), xpAfterA: afterA.xp() };
    const both = ['win:classic/5', 'win:zen/7'].every(k => obs.diskAfterA.includes(k));
    return { pass: both, obs, note: 'last writer wins on the whole profile; game.js has no storage-event listener and never merges on save' };
  });
  check('I4', 'two-tabs-same-reward', 'two instances earn the SAME reward', () => {
    const st = makeStorage(); boot(st);
    const A1 = boot(st), B1 = boot(st); A1.win('classic', 2); B1.win('classic', 2);
    const c = boot(st);
    return { pass: c.xp() === 40 && i1(c), obs: { xp: c.xp() } };
  });
  const S = require(A('services.js'));
  const prof = (entries) => { const ledger = {}; for (const [k, xp, ts] of entries) ledger[k] = { xp, ts }; return { ledger, xp: Object.values(ledger).reduce((s, e) => s + e.xp, 0) }; };
  check('I4', 'mergeProfiles-disjoint', 'mergeProfiles(A,B) with disjoint + shared rewards', () => {
    const a = prof([['win:classic/0', 15, 1], ['daily:d1', 40, 2]]), b = prof([['win:classic/0', 15, 5], ['win:zen/1', 15, 3]]);
    const ab = S.mergeProfiles(a, b), ba = S.mergeProfiles(b, a), aa = S.mergeProfiles(ab, ab);
    const obs = { ab: ab.xp, ba: ba.xp, idempotent: aa.xp, keys: Object.keys(ab.ledger) };
    return { pass: ab.xp === 70 && ba.xp === 70 && aa.xp === 70, obs };
  });
  check('I4', 'mergeProfiles-forged-entry', 'a forged copy with ts=0 for an existing txn and a 1e300 / 2^53 entry', () => {
    const a = prof([['win:classic/0', 15, 5]]);
    const b = { ledger: { 'win:classic/0': { xp: 1e6, ts: 0 }, 'x:huge': { xp: 1e300, ts: 1 } } };
    const c = { ledger: { 'x:a': { xp: 2 ** 53, ts: 1 }, 'x:b': { xp: 2 ** 53, ts: 1 }, 'x:c': { xp: 1, ts: 1 } } };
    const m1 = S.mergeProfiles(a, b), m2 = S.mergeProfiles({}, c);
    const obs = { forgedXp: m1.xp, pickedEntry: m1.ledger['win:classic/0'], unsafeSum: m2.xp, unsafeSumIsSafe: Number.isSafeInteger(m2.xp) };
    return { pass: Number.isSafeInteger(m1.xp) && m1.xp <= 15 + 1000 && Number.isSafeInteger(m2.xp), obs,
      note: 'mergeProfiles is only called by tools/local-backend.cjs (test double), not by the shipped app' };
  });

  // ---------- I5 tampered / corrupt saves ----------
  const J = require(A('journal.js'));
  const base = () => ({ version: 2, mode: 'classic', wins: { 'classic/0': true }, ledger: { 'win:classic/0': { ts: 1, xp: 15 } }, achievements: {}, xp: 15 });
  const stamp = (d, gen = 1) => { d.saveGeneration = gen; d.schemaDigest = J.checksum(d); return JSON.stringify(d); };
  const tamper = [
    ['bad-json', () => '{"version":2,'],
    ['empty-string', () => ''],
    ['null-literal', () => 'null'],
    ['array', () => '[]'],
    ['wrong-version', () => JSON.stringify({ ...base(), version: 9 })],
    ['xp-negative', () => JSON.stringify({ ...base(), xp: -500 })],
    ['xp-string', () => JSON.stringify({ ...base(), xp: '9999' })],
    ['xp-NaN(serialises-null)', () => JSON.stringify({ ...base(), xp: NaN })],
    ['xp-fraction', () => JSON.stringify({ ...base(), xp: 15.5 })],
    ['xp-1e300-unsigned', () => JSON.stringify({ ...base(), xp: 1e300 })],
    ['xp-1e300-restamped', () => stamp({ ...base(), xp: 1e300 })],
    ['xp-2^53+2-restamped', () => stamp({ ...base(), xp: 2 ** 53 + 2 })],
    ['xp-stale-checksum', () => { const d = JSON.parse(stamp(base())); d.xp = 999999; return JSON.stringify(d); }],
    ['ledger-missing-xp-500', () => { const d = base(); delete d.ledger; d.xp = 500; return JSON.stringify(d); }],
    ['ledger-array', () => JSON.stringify({ ...base(), ledger: [1, 2] })],
    ['ledger-entry-negative', () => JSON.stringify({ ...base(), ledger: { 'win:classic/0': { xp: -1e9 } } })],
    ['ledger-entry-null', () => JSON.stringify({ ...base(), ledger: { 'win:classic/0': null } })],
    ['top-level-__proto__', () => '{"version":2,"xp":15,"ledger":{"win:classic/0":{"xp":15}},"__proto__":{"xp":999999,"polluted":1}}'],
    ['ledger-__proto__', () => '{"version":2,"xp":15,"ledger":{"__proto__":{"xp":999999},"win:classic/0":{"xp":15}}}'],
    ['saveGeneration-negative', () => JSON.stringify({ ...base(), saveGeneration: -1 })],
    ['huge-string-field', () => JSON.stringify({ ...base(), guestId: 'g'.repeat(200000) })]
  ];
  for (const [id, mk] of tamper) {
    check('I5', id, 'load tampered/corrupt primary slot (no .previous)', () => {
      const st = makeStorage(); st.map.set('arrow-atlas-1', mk());
      const b = boot(st);
      const xp = b.xp(), sum = b.ledgerSum();
      const polluted = vm.runInContext('({}).polluted !== undefined || ({}).xp !== undefined', b.ctx);
      // win the same board again: must not grant a second time if the ledger says it was granted
      b.win('classic', 0);
      const xp2 = b.xp();
      const obs = { xp, ledgerSum: sum, damaged: b.damaged(), polluted, xpAfterReplayingWonBoard: xp2, safe: Number.isSafeInteger(xp) };
      const freeValue = xp > Math.max(15, sum) || !Number.isSafeInteger(xp);
      return { pass: !freeValue && !polluted && xp >= 0, obs };
    });
  }

  // ---------- I6 quota ----------
  check('I6', 'quota-on-primary', 'storage full when the new save is written', () => {
    const st = makeStorage(); const a = boot(st); a.win('classic', 0); a.play('classic', 1, 1);
    const good = st.getItem('arrow-atlas-1'), goodXp = disk(st).xp;
    st.limit = st.used() + 50;                     // room for nothing new of size
    a.win('classic', 1);
    const obs = { memXp: a.xp(), diskXp: disk(st).xp, primaryUnchanged: st.getItem('arrow-atlas-1') === good, message: a.message() };
    const b = boot(st); obs.reloadXp = b.xp(); obs.reloadDamaged = b.damaged();
    st.limit = Infinity; a.run('persist()'); const c = boot(st); obs.afterSpaceFreed = c.xp();
    return { pass: obs.primaryUnchanged && obs.diskXp === goodXp && /storage is unavailable/.test(obs.message) && obs.reloadXp === goodXp && obs.afterSpaceFreed === 55 && i1(c), obs };
  });
  check('I6', 'quota-on-previous-only', '.previous write fails, primary would fit', () => {
    const st = makeStorage(); const a = boot(st); a.win('classic', 0); a.win('classic', 1);
    const good = st.getItem('arrow-atlas-1');
    st.failNext = k => k === 'arrow-atlas-1.previous';
    a.win('classic', 2);
    const b = boot(st);
    const obs = { primaryUnchanged: st.getItem('arrow-atlas-1') === good, reloadXp: b.xp(), message: a.message() };
    return { pass: obs.primaryUnchanged && obs.reloadXp === 55 && i1(b), obs };
  });
  check('I6', 'quota-persistent-then-freed', '5 wins while storage stays full, then space frees up', () => {
    const st = makeStorage(); const a = boot(st); a.win('classic', 0);
    st.limit = st.used();
    for (let i = 1; i <= 5; i++) a.win('classic', i);
    const stuck = boot(st).xp();
    st.limit = Infinity; a.play('classic', 6, 1);
    const c = boot(st);
    const obs = { memXp: a.xp(), diskWhileFull: stuck, diskAfter: c.xp(), ledger: c.ledgerKeys().length };
    return { pass: stuck === 40 && obs.diskAfter === a.xp() && i1(c), obs };
  });
  check('I6', 'quota-every-write-for-fresh-install', 'storage throws on every setItem from first launch (e.g. disabled storage)', () => {
    const st = makeStorage(0); const a = boot(st); a.win('classic', 0);
    return { pass: a.xp() === 40 && /storage is unavailable/.test(a.message()), obs: { xp: a.xp(), message: a.message() } };
  });
}

async function browserSuite() {
  const { launch } = require('../lib/cdp.cjs');
  const b = await launch({});
  const log = (inv, id, desc, pass, obs) => { results.cases.push({ inv, id, desc, pass, obs }); console.log((pass ? 'PASS ' : 'FAIL ') + inv + ' ' + id + ' :: ' + JSON.stringify(obs)); };
  try {
    await b.wait('document.querySelectorAll("#board [role=button]").length > 0');
    await b.js(`localStorage.clear(); book.xp = 0; book.ledger = {}; book.wins = {}; book.achievements = {}; persist(); true`);
    const r1 = await b.js(`[grantReward('win:classic/0', 15), grantReward('win:classic/0', 15), (persist(), book.xp)]`);
    await b.send('Page.reload', {});
    await new Promise(r => setTimeout(r, 400));
    await b.wait('document.querySelectorAll("#board [role=button]").length > 0');
    const r2 = await b.js(`({ xp: book.xp, sum: Object.values(book.ledger).reduce((s, e) => s + e.xp, 0), again: grantReward('win:classic/0', 15) })`);
    log('I2', 'browser-double-grant-reload', 'real app: grant twice, persist, reload, grant again', r1[0] === true && r1[1] === false && r2.xp === 15 && r2.sum === 15 && r2.again === false, { r1, r2 });
    // Real QuotaExceededError: fill localStorage, then try to save a new reward.
    const q = await b.js(`(() => {
      persist();
      const good = localStorage.getItem('arrow-atlas-1');
      const chunk = 'x'.repeat(1 << 20); let i = 0, err = '';
      for (let size = 1 << 20; size >= 16; size >>= 1) {
        const c = chunk.slice(0, size);
        while (true) { try { localStorage.setItem('fill' + (i++), c); } catch (e) { err = e.name; break; } }
      }
      grantReward('win:classic/1', 15); grantReward('win:classic/2', 15);
      persist();
      const primaryUnchanged = localStorage.getItem('arrow-atlas-1') === good;
      const msg = document.getElementById('message').textContent;
      return { err, fillKeys: i, memXp: book.xp, diskXp: JSON.parse(localStorage.getItem('arrow-atlas-1')).xp, primaryUnchanged, msg };
    })()`);
    log('I6', 'browser-real-quota', 'real QuotaExceededError while saving 2 new rewards', q.err === 'QuotaExceededError' && q.primaryUnchanged && q.diskXp === 15 && /storage is unavailable/.test(q.msg), q);
    const afterRender = await b.js(`(() => { render(); return document.getElementById('message').textContent; })()`);
    log('I6', 'browser-quota-message-after-render', 'is the storage warning still visible after the next render()?', /storage is unavailable/i.test(afterRender), { afterRender });
    const freed = await b.js(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); persist(); return JSON.parse(localStorage.getItem('arrow-atlas-1')).xp; })()`);
    log('I6', 'browser-quota-recovers', 'after space is freed the next persist() stores all rewards', freed === 45, { freed });
    log('meta', 'page-errors', 'uncaught page errors', b.errors.length === 0, { errors: b.errors.slice(0, 5) });
  } finally { await b.close(); }
}

(async () => {
  const t0 = Date.now();
  if (process.argv.includes('--browser')) await browserSuite(); else nodeSuite();
  results.ms = Date.now() - t0;
  results.summary = { total: results.cases.length, pass: results.cases.filter(c => c.pass).length, fail: results.cases.filter(c => !c.pass).map(c => c.inv + ':' + c.id) };
  if (process.argv.includes('--browser')) {
    const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    prev.browser = results; fs.writeFileSync(OUT, JSON.stringify(prev, null, 2) + '\n');
  } else {
    const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    if (PATCHED) { prev.patchedProposal = { patch: PATCH_TO, ...results }; fs.writeFileSync(OUT, JSON.stringify(prev, null, 2) + '\n'); }
    else { for (const k of ['browser', 'patchedProposal']) if (prev[k]) results[k] = prev[k]; fs.writeFileSync(OUT, JSON.stringify(results, null, 2) + '\n'); }
  }
  console.log('SUMMARY ' + JSON.stringify(results.summary) + ' ms=' + results.ms);
  console.log('wrote ' + path.relative(ROOT, OUT));
})().catch(e => { console.error(e); process.exit(1); });
