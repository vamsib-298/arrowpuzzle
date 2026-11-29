'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { keepAlive, stopBrowser } = require('./browser-process.cjs');
const E = require('../app/src/main/assets/engine.js');
const S = require('../app/src/main/assets/services.js');
const { startLocalBackend } = require('./local-backend.cjs');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function reqJson(base, urlPath, method = 'GET', body = null) {
  const res = await fetch(base + urlPath, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json() };
}

describe('Stage 06 P20 Local Backend, Competitive Validation, Ads & Storefront Contracts', () => {
  it('verifies cloud sync conflict merge, competitive anti-cheat validation, and purchase receipt endpoint', async () => {
    const srv = await startLocalBackend();
    const base = 'http://127.0.0.1:' + srv.port;
    try {
      // 1. P20-T01 Sync merge & conflict resolution
      const badSync = await reqJson(base, '/v1/sync', 'POST', { guestId: 'g1' });
      assert.equal(badSync.status, 400);
      const r1 = await reqJson(base, '/v1/sync', 'POST', {
        guestId: 'guest-sync-1',
        profile: {
          wins: { 'classic/0': true },
          ledger: { 'win:classic/0': { xp: 15 } },
          dailyDates: ['2026-11-27'],
          mastery: { solved: 3, mistakes: 1 }
        }
      });
      assert.equal(r1.status, 200);
      assert.equal(r1.data.profile.xp, 15);
      // Device B sends a second offline win concurrently -> server merges cleanly without losing Device A win
      const r2 = await reqJson(base, '/v1/sync', 'POST', {
        guestId: 'guest-sync-1',
        profile: {
          wins: { 'classic/1': true },
          ledger: { 'win:classic/1': { xp: 15 } },
          dailyDates: ['2026-11-28'],
          entitlements: { owned: { remove_ads: { sku: 'remove_ads', txnId: 'tx1', state: 'owned', updatedAt: 100 } } },
          mastery: { solved: 5, mistakes: 0 }
        }
      });
      assert.equal(r2.data.profile.wins['classic/0'], true);
      assert.equal(r2.data.profile.wins['classic/1'], true);
      assert.equal(r2.data.profile.xp, 30);
      assert.equal(r2.data.profile.entitlements.adFree, true);
      assert.deepEqual(r2.data.profile.dailyDates, ['2026-11-27', '2026-11-28']);

      // 2. P20-T02 Daily challenge + Replay submission + P23-T06-M009 adversarial checks
      const daily = await reqJson(base, '/v1/challenge/daily');
      assert.equal(daily.status, 200);
      assert.match(daily.data.challengeId, /^daily:\d{4}-\d{2}-\d{2}:v1$/);
      const b = E.compile(daily.data.n, daily.data.paths);
      let st = E.initial(b, 'classic');
      const commands = [];
      while (E.status(st) === 'playing') {
        const id = E.hint(b, st);
        const cmd = { seq: st.serial + 1, type: 'attempt', id };
        commands.push(cmd);
        st = E.dispatch(b, st, cmd).state;
      }

      // Clean submission
      const subOk = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-pro', submissionId: 'sub-1',
        n: daily.data.n, paths: daily.data.paths, commands, assisted: false
      });
      assert.equal(subOk.status, 200);
      assert.equal(subOk.data.accepted, true);
      assert.equal(subOk.data.bracket, 'unassisted');

      // Duplicate submission rejected
      const subDup = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-pro', submissionId: 'sub-1',
        n: daily.data.n, paths: daily.data.paths, commands
      });
      assert.equal(subDup.status, 409);

      // Inflated client score rejected
      const subCheat = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-cheat', submissionId: 'sub-2',
        n: daily.data.n, paths: daily.data.paths, commands, clientScore: 999999
      });
      assert.equal(subCheat.status, 422);
      assert.equal(subCheat.data.error, 'inflated_client_score');

      // Incomplete board rejected
      const subInc = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-inc', submissionId: 'sub-3',
        n: daily.data.n, paths: daily.data.paths, commands: commands.slice(0, -1)
      });
      assert.equal(subInc.status, 422);
      assert.equal(subInc.data.error, 'incomplete_board');

      // Out-of-order seq rejected
      const badCmds = commands.map((c, i) => i === 0 ? { ...c, seq: 99 } : c);
      const subBadSeq = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-seq', submissionId: 'sub-4',
        n: daily.data.n, paths: daily.data.paths, commands: badCmds
      });
      assert.equal(subBadSeq.status, 422);

      // Assisted bracket scores half & pagination works
      const subAssist = await reqJson(base, '/v1/leaderboard/submit', 'POST', {
        challengeId: daily.data.challengeId, guestId: 'g-assist', submissionId: 'sub-5',
        n: daily.data.n, paths: daily.data.paths, commands, assisted: true
      });
      assert.equal(subAssist.status, 200);
      assert.equal(subAssist.data.bracket, 'assisted');
      assert.ok(subAssist.data.score < subOk.data.score);

      const page = await reqJson(base, `/v1/leaderboard?challengeId=${encodeURIComponent(daily.data.challengeId)}&offset=0&limit=1`);
      assert.equal(page.data.total, 2);
      assert.equal(page.data.entries.length, 1);
      assert.equal(page.data.entries[0].guestId, 'g-pro');

      // Friend challenge + tournament rule tie-breakers (P20-T02-M007, M008)
      const fc = S.createFriendChallenge(20261128, 'host-1', 10, 16);
      assert.match(fc.challengeId, /^fc-[a-z0-9]+-10x16$/);
      assert.equal(S.TOURNAMENT_RULES.rounds, 3);
      const ranked = S.evaluateTournamentStandings([
        { guestId: 'b', score: 900, wrongMoves: 1, commandCount: 20, ts: 200 },
        { guestId: 'a', score: 900, wrongMoves: 0, commandCount: 19, ts: 300 },
        { guestId: 'c', score: 950, wrongMoves: 0, commandCount: 16, ts: 100 }
      ]);
      assert.deepEqual(ranked.map(x => x.guestId), ['c', 'a', 'b']);

      // 3. P20-T04 Purchase verification endpoint
      const pvOk = await reqJson(base, '/v1/purchases/verify', 'POST', { sku: 'remove_ads', txnId: 'tx-v1', token: 'sandbox-ok' });
      assert.equal(pvOk.data.verified, true);
      assert.equal(pvOk.data.duplicate, false);
      const pvDup = await reqJson(base, '/v1/purchases/verify', 'POST', { sku: 'remove_ads', txnId: 'tx-v1', token: 'sandbox-ok' });
      assert.equal(pvDup.data.duplicate, true);
      const pvBad = await reqJson(base, '/v1/purchases/verify', 'POST', { sku: 'remove_ads', txnId: 'tx-v2', token: 'forged' });
      assert.equal(pvBad.status, 400);
    } finally {
      await srv.close();
    }
  });

  it('verifies ad abstraction policies, purchase state transitions, and Shop/Compliance dialogs in Chromium', async () => {
    // Unit policy verification for AdAdapter
    const ads = S.createAdAdapter({ cooldownMs: 60000, maxPerHour: 2 });
    assert.equal(ads.canShowInterstitial('gameplay', 1000).reason, 'invalid_boundary');
    assert.equal(ads.recordInterstitial('level_complete', 1000).shown, true);
    assert.equal(ads.canShowInterstitial('level_complete', 15000).reason, 'cooldown');
    assert.equal(ads.recordInterstitial('level_complete', 70000).shown, true);
    assert.equal(ads.canShowInterstitial('level_complete', 140000).reason, 'hourly_cap');
    ads.setConsent('denied');
    assert.equal(ads.canShowInterstitial('level_complete', 9000000).reason, 'consent_denied');
    ads.setConsent('non_personalized');
    ads.setAdFree(true);
    assert.equal(ads.canShowInterstitial('level_complete', 9000000).reason, 'ad_free_owned');
    // Rewarded dedup & offline no-fill
    assert.equal(ads.requestRewarded('rw-1').rewardGranted, true);
    assert.equal(ads.requestRewarded('rw-1').status, 'duplicate_ignored');
    ads.setSimulateFill(false);
    assert.equal(ads.requestRewarded('rw-2').status, 'no_fill');

    // Purchase state machine cancel + refund + restore
    const dummyBook = {};
    const pm = S.createPurchaseStateMachine(dummyBook);
    pm.startPending('theme_bundle', 't-cancel');
    assert.equal(pm.cancelPurchase('t-cancel').status, 'canceled');
    pm.commitPurchase('theme_bundle', 't-own', 'sandbox-ok');
    assert.equal(pm.hasThemeEntitlement(), true);
    // A refund for a different transaction must not revoke the current purchase, and it is remembered.
    assert.equal(pm.revokePurchase('theme_bundle', 't-ref', 'refund').status, 'not_found');
    assert.equal(pm.hasThemeEntitlement(), true);
    assert.equal(pm.commitPurchase('theme_bundle', 't-ref', 'sandbox-ok').status, 'terminal_ignored');
    assert.equal(dummyBook.entitlements.owned.theme_bundle.txnId, 't-own');
    const refund = pm.revokePurchase('theme_bundle', 't-own', 'refund', 'r-1');
    assert.equal(refund.status, 'refunded');
    assert.equal(pm.hasThemeEntitlement(), false);
    assert.equal(dummyBook.entitlements.owned.theme_bundle.txnId, 't-own');
    assert.equal(dummyBook.entitlements.owned.theme_bundle.refundId, 'r-1');
    assert.equal(pm.revokePurchase('theme_bundle', 't-own', 'refund', 'r-1').status, 'duplicate_ignored');
    // A late or replayed store callback for a refunded transaction cannot grant the item again.
    assert.equal(pm.commitPurchase('theme_bundle', 't-own', 'sandbox-ok').status, 'terminal_ignored');
    pm.restore([{ sku: 'theme_bundle', txnId: 't-own', state: 'owned', token: 'sandbox-ok' }]);
    assert.equal(pm.hasThemeEntitlement(), false);

    // Chromium UI test for Shop & Compliance dialogs
    const server = keepAlive(http.createServer((req, res) => {
      const name = req.url === '/' ? 'index.html' : req.url.slice(1);
      if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
      fs.createReadStream(path.join(assets, name)).pipe(res);
    }));
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const work = path.resolve(__dirname, '../.work');
    fs.mkdirSync(work, { recursive: true });
    const profile = fs.mkdtempSync(path.join(work, 'chrome-s6-'));
    const chrome = spawn(browser, ['--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad', '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
    try {
      const pf = path.join(profile, 'DevToolsActivePort');
      for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise(r => setTimeout(r, 100));
      const [port, route] = fs.readFileSync(pf, 'utf8').trim().split(/\r?\n/);
      const ws = new WebSocket('ws://127.0.0.1:' + port + route);
      await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
      const pend = new Map(); let sid = 0;
      ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } };
      const call = (m, p = {}, s) => new Promise((res, rej) => { const id = ++sid; pend.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method: m, params: p, sessionId: s })); });
      const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const send = (m, p) => call(m, p, sessionId);
      await send('Runtime.enable'); await send('Page.enable');
      const js = async e => {
        const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) {
          throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        }
        return r.result.value;
      };

      await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
      for (let i = 0; i < 60 && !(await js('document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 80));

      await js(`by('settings').click()`);
      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Shop & Sandbox Purchases').click()`);
      assert.ok((await js(`by('sheetTitle').textContent`)).includes('Shop & Purchases'));
      await js(`document.querySelector('dialog .badge-item button').click()`); // Buy Permanent Ad Removal
      assert.equal(await js('book.entitlements.adFree'), true);
      await js(`document.querySelector('dialog .badge-item button').click()`); // Refund (Test)
      assert.equal(await js('book.entitlements.adFree'), false);
      assert.equal(await js('book.entitlements.owned.remove_ads.state'), 'refunded');
      assert.match(await js('book.entitlements.owned.remove_ads.txnId'), /^txn-remove_ads-/);
      assert.match(await js('book.entitlements.owned.remove_ads.refundId'), /^refund-/);
      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Back to Settings').click()`);
      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Cloud & Leaderboard Status').click()`);
      assert.ok((await js(`by('sheetTitle').textContent`)).includes('Online & Compliance Status'));
      ws.close();
    } finally {
      await stopBrowser(chrome, { server, profile });
    }
  });
});
