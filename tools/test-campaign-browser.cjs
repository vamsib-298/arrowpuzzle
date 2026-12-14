'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { launch, ROOT } = require('../research/lib/cdp.cjs');
const Engine = require('../app/src/main/assets/engine.js');
const Journal = require('../app/src/main/assets/journal.js');

const digest = text => createHash('sha256').update(text).digest('hex');
const evidence = path.join(ROOT, 'docs', 'testing', 'evidence', 'v5', 'campaign-browser.json');
const ready = '!window.__oldDocument && document.readyState === "complete" && document.querySelector("#remaining")?.textContent';

// Installed before the app in a disposable origin. Observe the real Worker and generator;
// only the "late" case withholds delivery of actual worker messages to control the race.
function instrument() {
  const params = new URLSearchParams(location.search), kind = params.get('worker'), scenario = params.get('case');
  if (location.hostname !== '127.0.0.1' || !scenario) return;
  if (sessionStorage.getItem('campaignTestCase') !== scenario) {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem('campaignTestCase', scenario);
  }
  const t = window.__probe = { main: [], received: [], results: [], terminated: [], release: {}, error: {}, installed: false };
  if (kind === 'cold') window.Worker = undefined;
  else window.Worker = class extends Worker {
    postMessage(message) { this.request = message.requestId; super.postMessage(message); }
    set onmessage(handler) {
      super.onmessage = event => {
        const { requestId, status } = event.data;
        t.received.push([requestId, status]);
        if (kind === 'late') t.release[requestId] = () => handler.call(this, event);
        else handler.call(this, event);
      };
    }
    terminate() {
      t.terminated.push(this.request);
      if (kind === 'late') t.error[this.request] = () => this.dispatchEvent(new ErrorEvent('error', { message: 'Simulated stale error' }));
      super.terminate();
    }
  };
  document.addEventListener('load', event => {
    const file = event.target.src?.split('/').pop();
    if (file === 'campaign.js') {
      const generate = Campaign.generate;
      Campaign.generate = function (spec, ...args) {
        t.main.push(spec.id);
        if (sessionStorage.getItem('forbidGeneration')) throw Error('A pinned session must not need a candidate');
        return generate.call(this, spec, ...args);
      };
      t.installed = true;
    }
    if (file === 'workshop.js') {
      const request = Workshop.background.requestAsync;
      Workshop.background.requestAsync = function (...args) {
        const promise = request.apply(this, args);
        promise.then(r => t.results.push([r.requestId, r.status]));
        return promise;
      };
    }
    // Install after the old document's final visibility save, before the new game reads
    // storage. Do not disable the game's lifecycle handler or bypass the checksum.
    if (file === 'journal.js' && sessionStorage.getItem('oldRevision')) {
      const key = 'arrow-atlas-1';
      const { current, damaged } = ProfileJournal.recover(localStorage, key);
      if (damaged || current.data.sessions.classic.index !== 1001) throw Error('Unexpected fixture baseline');
      Object.assign(current.data.sessions.classic, {
        boardSig: sessionStorage.getItem('oldRevision'), attempts: [], paused: false, highestQuarter: 0
      });
      ProfileJournal.commit(localStorage, key, current.data, current.raw);
      sessionStorage.removeItem('oldRevision');
    }
  }, true);
}

async function browserCase(p, name, kind, run) {
  const url = p.url + `index.html?case=${name}&worker=${kind}`, previousErrors = p.errors.length;
  await p.send('Page.navigate', { url });
  await p.wait(`location.href === ${JSON.stringify(url)} && (${ready})`);
  assert.equal(await p.js(`matchMedia('(prefers-reduced-motion: reduce)').matches && __probe.installed`), true);
  if (await p.js('board.isCube3D')) { await press(p,id('mode')); await press(p,action('Classic')); }
  try { return await run(p); }
  finally { assert.deepEqual(p.errors.slice(previousErrors), [], 'Uncaught browser errors'); }
}

const id = value => `document.getElementById(${JSON.stringify(value)})`;
const action = text => `[...document.querySelectorAll('#sheet[open] button')].find(e => e.textContent === ${JSON.stringify(text)})`;
const arrow = n => `document.querySelector('#board g[role="button"][data-id="${n}"]')`;
async function focus(p, expr) {
  assert.equal(await p.js(`(() => {
    const e = ${expr};
    if (!e || e.disabled || !e.getClientRects().length) return false;
    e.focus();
    return document.activeElement === e;
  })()`), true, 'Missing or inactive control: ' + expr);
}
async function press(p, expr) {
  await focus(p, expr);
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
}
async function enterLevel(p, number) {
  const field = `document.querySelector('#sheet[open] input')`;
  await focus(p, field);
  await p.js(`${field}.select()`);
  await p.send('Input.insertText', { text: number });
  await press(p, action('Open level'));
}
async function library(p, number) {
  await press(p, id('library'));
  await enterLevel(p, number);
}
async function reload(p) {
  await p.js('window.__oldDocument = true');
  await p.send('Page.reload', {});
  await p.wait(ready);
  assert.equal(await p.js('__probe.installed'), true);
  if (await p.js(`document.querySelector('#sheet[open] h2')?.textContent === 'Paused'`)) await press(p, action('Resume'));
}

async function current(p, level, mode = 'classic') {
  const ui = await p.js(`({
    title: document.querySelector('#title').textContent, mode: document.querySelector('#mode').textContent,
    lives: document.querySelector('#lives').getAttribute('aria-label'), left: document.querySelector('#remaining').textContent,
    dialog: document.querySelector('#sheet[open] h2')?.textContent || null,
    visible: [...document.querySelectorAll('#board g[role="button"]')].map(e => Number(e.dataset.id)),
    raw: localStorage.getItem('arrow-atlas-1')
  })`);
  const profile = JSON.parse(ui.raw);
  assert.equal(profile.schemaDigest, Journal.checksum(profile));
  assert.equal(ui.title, 'Level ' + level);
  assert.equal(profile.mode, mode);
  assert.ok(ui.mode.toLowerCase().startsWith(mode));
  const session = profile.sessions[mode];
  const zeroBased = BigInt(level) - 1n;
  assert.equal(session.index, zeroBased <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(zeroBased) : String(zeroBased));
  if (zeroBased >= 1000n) assert.equal(session.campaignId, 'campaign:1:g2:r1:' + level);
  const board = Journal.restoreStatic(session.boardSig, Engine.compile);
  assert.equal(ui.left, `${ui.visible.length} of ${board.arrows.length} arrows left`);
  return { ui, session, board, profile, hash: digest(session.boardSig) };
}
async function win(p, level) {
  const { board, ui } = await current(p, level);
  assert.equal(ui.dialog, null);
  const order = level === '1000' ? await p.js('LEVELS[999].solution') : Engine.solve(board).order;
  assert.ok(Engine.verifyOrder(board, order));
  for (const n of order) if (ui.visible.includes(n)) await press(p, arrow(n));
  const after = await current(p, level);
  assert.equal(after.ui.dialog, 'Board cleared');
  assert.deepEqual(after.ui.visible, []);
  return after;
}
function rewards({ profile }, indexes) {
  const keys = indexes.map(i => 'classic/' + i);
  assert.deepEqual(Object.keys(profile.wins).sort(), [...keys].sort());
  assert.deepEqual(Object.keys(profile.ledger).sort(), ['ach:first_clear', ...keys.map(k => 'win:' + k)].sort());
  for (const k of keys) {
    assert.equal(profile.wins[k], true);
    assert.equal(profile.ledger['win:' + k].xp, 15);
  }
  assert.equal(profile.ledger['ach:first_clear'].xp, 25);
  assert.equal(profile.xp, 25 + 15 * indexes.length);
  return { xp: profile.xp, winKeys: keys };
}

async function progression(p, kind) {
  await library(p, '1000');
  const first = await win(p, '1000');
  const firstReward = rewards(first, [999]);
  // Loading, then replaying, a completed board must not award either transaction twice.
  await reload(p);
  rewards(await current(p, '1000'), [999]);
  await press(p, action('Play again'));
  const replay = await win(p, '1000');
  rewards(replay, [999]);
  assert.deepEqual(replay.profile.ledger, first.profile.ledger);
  if (kind === 'warm') await p.wait('__probe.results.some(([i,s]) => i === 1 && s === "ok")');
  await p.js(`window.__next1000 = ${action('Next puzzle')}`);
  await press(p, action('Next puzzle'));
  await p.js('window.__next1000.click()'); // Model a duplicate delivery to the same button.
  const second = await current(p, '1001');
  assert.equal(second.ui.dialog, null);
  assert.deepEqual(second.session.attempts, []);
  rewards(second, [999]);
  const secondWin = await win(p, '1001');
  const secondReward = rewards(secondWin, [999, 1000]);
  if (kind === 'warm') await p.wait('__probe.results.some(([i,s]) => i === 2 && s === "ok")');
  await press(p, action('Next puzzle'));
  const third = await current(p, '1002');
  assert.deepEqual(third.session.attempts, []);
  rewards(third, [999, 1000]);
  const trace = await p.js('({main: __probe.main, replies: __probe.received.filter(([i]) => i <= 2)})');
  assert.deepEqual(trace.main, kind === 'warm' ? [] : ['campaign:1:g2:r1:1001', 'campaign:1:g2:r1:1002']);
  assert.deepEqual(trace.replies, kind === 'warm' ? [[1, 'ok'], [2, 'ok']] : []);
  return { titles: [first, second, third].map(s => s.ui.title), geometry: [second.hash, third.hash],
    firstReward, secondReward, replayAndDuplicateNext: 'unchanged', trace };
}

async function pinned(p) {
  await library(p, '1002');
  const candidate = await current(p, '1002');
  const sig = 'r1:5:[[0,1],[2,3],[10,11],[15,16]]';
  assert.notEqual(candidate.session.boardSig, sig);
  await p.js(`sessionStorage.setItem('forbidGeneration','1'); sessionStorage.setItem('oldRevision',${JSON.stringify(sig)})`);
  await reload(p);
  const old = await current(p, '1002');
  assert.equal(old.session.boardSig, sig);
  assert.deepEqual(old.ui.visible, [0, 1, 2, 3]);
  assert.deepEqual(await p.js('__probe.main'), []);
  await press(p, arrow(0)); // Blocked by 1. Arrow 2 is independently clear.
  await press(p, arrow(2));
  const played = await current(p, '1002');
  assert.deepEqual(played.session.attempts, [0, 2]);
  await reload(p);
  const restored = await current(p, '1002');
  assert.equal(restored.session.boardSig, sig);
  assert.deepEqual(restored.session.attempts, [0, 2]);
  assert.equal(restored.ui.lives, '2 lives');
  assert.deepEqual(restored.ui.visible, [0, 1, 3]);
  for (let i = 0; i < 2; i++) await press(p, arrow(0));
  assert.equal((await current(p, '1002')).ui.dialog, 'Out of lives');
  await press(p, action('Retry puzzle'));
  const retry = await current(p, '1002');
  assert.equal(retry.session.boardSig, sig);
  assert.deepEqual(retry.session.attempts, []);
  assert.equal(retry.ui.lives, '3 lives');
  assert.deepEqual(retry.ui.visible, [0, 1, 2, 3]);
  for (let i = 0; i < 3; i++) await press(p, arrow(0));
  assert.equal((await current(p, '1002')).ui.dialog, 'Out of lives');
  await press(p, action('Retry puzzle'));
  await reload(p);
  const afterRetry = await current(p, '1002');
  assert.equal(afterRetry.session.boardSig, sig);
  assert.deepEqual(afterRetry.session.attempts, []);
  assert.equal(afterRetry.ui.lives, '3 lives');
  assert.deepEqual(afterRetry.ui.visible, [0, 1, 2, 3]);
  assert.deepEqual(await p.js('__probe.main'), []);
  return { candidate: candidate.hash, simulatedOldRevision: old.hash, reloadedAttempts: restored.session.attempts,
    reloadedVisibleArrows: restored.ui.visible, reloadedLives: restored.ui.lives, retry: retry.hash, retryAfterReload: afterRetry.hash,
    generator: 'Unavailable during pinned loads; Worker disabled' };
}

async function exactDecimal(p) {
  const padded = '009007199254740993';
  await library(p, padded);
  const direct = await current(p, '9007199254740993');
  await press(p, id('library'));
  assert.equal(await p.js(`document.querySelector('#sheet[open] input').value`), '9007199254740993');
  const rejected = ['0', '000', '-1', '+3', '1e3', '3.5'];
  for (const text of rejected) {
    await enterLevel(p, text);
    const unchanged = await current(p, '9007199254740993');
    assert.equal(unchanged.ui.dialog, 'Classic levels');
    assert.equal(unchanged.hash, direct.hash);
    assert.match(await p.js(`document.querySelector('#sheet[open] p').textContent`), /whole puzzle number/i);
  }
  await enterLevel(p, '9007199254740992');
  const atMax = await win(p, '9007199254740992');
  rewards(atMax, [9007199254740991]);
  await press(p, action('Next puzzle'));
  const beyond = await current(p, '9007199254740993');
  assert.equal(beyond.hash, direct.hash);
  const firstMove = Engine.solve(beyond.board).order[0];
  await press(p, arrow(firstMove));
  await reload(p);
  const continued = await current(p, '9007199254740993');
  assert.equal(continued.hash, direct.hash);
  assert.deepEqual(continued.session.attempts, [firstMove]);
  assert.ok(!continued.ui.visible.includes(firstMove));
  const hugeWin = await win(p, '9007199254740993');
  const payout = rewards(hugeWin, [9007199254740991, '9007199254740992']);
  assert.equal(hugeWin.profile.ledger['win:classic/9007199254740992'].index, '9007199254740992');
  await press(p, action('Next puzzle'));
  await reload(p);
  const last = await current(p, '9007199254740994');
  rewards(last, [9007199254740991, '9007199254740992']);
  return { input: padded, direct: direct.ui.title, rejected, titles: [atMax, continued, last].map(v => v.ui.title),
    savedIndexes: [atMax, continued, last].map(v => v.session.index), continuedAttempts: continued.session.attempts, payout };
}

async function late(p) {
  await library(p, '1000');
  // Generate with the real worker; leave its genuine reply queued until after navigation.
  await win(p, '1000');
  await p.wait('!!__probe.release[1]');
  await press(p, action('Next puzzle'));
  const second = await current(p, '1001');
  await p.js('__probe.release[1](); __probe.error[1]()');
  assert.equal((await current(p, '1001')).hash, second.hash);
  await win(p, '1001');
  await p.wait('!!__probe.release[2]');
  await press(p, action('Next puzzle'));
  const third = await current(p, '1002');
  await p.js('__probe.release[2]()');
  assert.equal((await current(p, '1002')).hash, third.hash);
  const trace = await p.js(`({main: __probe.main, replies: __probe.received.filter(([i]) => i <= 2),
    results: __probe.results.filter(([i]) => i <= 2), terminated: __probe.terminated})`);
  assert.deepEqual(trace.replies, [[1, 'ok'], [2, 'ok']]);
  assert.deepEqual(trace.results, [[1, 'cancelled'], [2, 'cancelled']]);
  assert.deepEqual(trace.terminated, [1, 2]);
  assert.deepEqual(trace.main, ['campaign:1:g2:r1:1001', 'campaign:1:g2:r1:1002']);
  return { geometry: [second.hash, third.hash], trace,
    scope: 'Real worker calculations; delayed reply delivery and a simulated error from the retired first worker. Not a measurement of mid-search preemption.' };
}

async function stale(p) {
  await library(p, '1000');
  await win(p, '1000');
  await p.js(`window.__oldNext = ${action('Next puzzle')}`);
  await press(p, action('Next puzzle'));
  const won = await win(p, '1001');
  await p.js('window.__oldNext.click()'); // Simulated late delivery after another win, not a physical tap.
  const after = await current(p, '1001');
  assert.deepEqual(after.profile.ledger, won.profile.ledger);
  assert.equal(after.ui.dialog, 'Board cleared', 'Stale Next dismissed the current victory dialog');
  await press(p, action('Next puzzle'));
  assert.equal((await current(p, '1002')).ui.dialog, null);
  return { old: 'Level 1000', currentVictoryPreserved: 'Level 1001', currentNextOpened: 'Level 1002' };
}

async function main() {
  const checks = {};
  const cases = { warm: ['warm', p => progression(p, 'warm')], noWorker: ['cold', p => progression(p, 'cold')],
    pinned: ['cold', pinned], exactDecimal: ['cold', exactDecimal], cancelledLate: ['late', late], staleNext: ['cold', stale] };
  let failures = 0;
  const p = await launch({ media: [{ name: 'prefers-reduced-motion', value: 'reduce' }], initScript: `(${instrument})()` });
  try {
    for (const [name, [kind, test]] of Object.entries(cases)) {
      try { checks[name] = { status: 'pass', ...await browserCase(p, name, kind, test) }; }
      catch (err) { failures++; checks[name] = { status: 'fail', error: err.message }; console.error(err.stack); }
      console.log(`${checks[name].status.toUpperCase()} ${name}`);
    }
  } finally { await p.close(); }
  if (['warm', 'noWorker', 'cancelledLate'].every(k => checks[k].status === 'pass')) {
    const equal = ['noWorker', 'cancelledLate'].every(k => JSON.stringify(checks[k].geometry) === JSON.stringify(checks.warm.geometry));
    checks.workerGeometryParity = { status: equal ? 'pass' : 'fail', levels: ['1001', '1002'] };
    if (!equal) failures++;
  }
  const report = { status: failures ? 'fail' : 'pass', command: 'node tools/test-campaign-browser.cjs --write-evidence',
    method: 'Headless desktop Chromium, loopback assets, disposable profile reset between cases, CSS reduced motion, native Enter on focused visible controls and Page.reload. No Android or human playtest.',
    checks };
  if (process.argv.includes('--write-evidence')) fs.writeFileSync(evidence, JSON.stringify(report, null, 2) + '\n');
  if (failures) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
