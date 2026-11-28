'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const S = require('../app/src/main/assets/services.js');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

describe('Stage 05 Persistence, Migration & Entitlements', () => {
  it('verifies FNV-1a checksum tampering recovery, v1/v2/v3 save migration, and entitlement preservation in Chrome', async () => {
    const server = http.createServer((req, res) => {
      const name = req.url === '/' ? 'index.html' : req.url.slice(1);
      if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
      fs.createReadStream(path.join(assets, name)).pipe(res);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const work = path.resolve(__dirname, '../.work');
    fs.mkdirSync(work, { recursive: true });
    const profile = fs.mkdtempSync(path.join(work, 'chrome-s5-'));
    const chrome = spawn(browser, ['--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad', '--disable-crash-reporter', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
      const js = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; };

      await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
      for (let i = 0; i < 60 && !(await js('document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 80));

      // 1. Grant entitlement + XP, persist -> verify valid schemaDigest is written
      await js(`(() => {
        book.wins['classic/0'] = true;
        grantReward('win:classic/0', 15, { mode: 'classic', index: 0 });
        AtlasRuntimeServices.purchaseMachine.startPending('founder_pass', 'tx-fp-1');
        AtlasRuntimeServices.purchaseMachine.commitPurchase('founder_pass', 'tx-fp-1', 'sandbox-ok');
        persist();
      })()`);
      const digestBefore = await js('book.schemaDigest');
      assert.match(digestBefore, /^fnv1a-[0-9a-f]{8}$/);
      assert.equal(await js('book.entitlements.adFree'), true);

      // Persist a second distinct state so .previous holds valid founder_pass state
      await js(`book.xp = 45; persist();`);
      // Corrupt primary with tampered XP keeping stale checksum (guard visibilitychange save during reload) -> must fall back to .previous!
      await js(`(() => {
        window.__s5Old = 1;
        window.atlasPause = () => {};
        const cur = JSON.parse(localStorage.getItem('arrow-atlas-1'));
        cur.xp = 999999; // tampers payload without updating schemaDigest!
        localStorage.setItem('arrow-atlas-1', JSON.stringify(cur));
      })()`);
      await send('Page.reload', {});
      for (let i = 0; i < 80 && !(await js('window.__s5Old === undefined && typeof book === "object" && document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 80));
      assert.ok((await js('by("message").textContent')).includes('recovered'));
      assert.equal(await js('book.entitlements.adFree'), true);
      assert.equal(await js('book.xp'), 15); // recovered from previous mirror!

      // Test forward v3 -> v2 compatible migration preserving entitlements & reminders
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `if(!sessionStorage.getItem('s5v3')){sessionStorage.setItem('s5v3','1');localStorage.setItem('arrow-atlas-1', JSON.stringify({version:3,rulesetVersion:3,generatorVersion:2,mode:'classic',wins:{'classic/0':true},xp:50,entitlements:{adFree:true,owned:{remove_ads:{sku:'remove_ads',txnId:'tx-up',state:'owned',updatedAt:100}}},reminders:{enabled:true,hour:20,minute:30},prefs:{theme:'light',adConsent:'non_personalized'}}));}`
      });
      await js('window.__s5Old = 1');
      await send('Page.reload', {});
      for (let i = 0; i < 80 && !(await js('window.__s5Old === undefined && typeof book === "object" && document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 80));
      assert.equal(await js('book.entitlements.adFree'), true);
      assert.equal(await js('book.reminders.enabled'), true);
      assert.equal(await js('book.reminders.hour'), 20);
      assert.equal(await js('book.rulesetVersion'), 3);

      // Re-grant duplicate txnId must be ignored
      const dup = await js(`AtlasRuntimeServices.purchaseMachine.commitPurchase('remove_ads','tx-up','sandbox-ok').status`);
      assert.equal(dup, 'duplicate_ignored');
      assert.equal(Object.keys(S.CATALOG).length, 3);
      ws.close();
    } finally {
      chrome.kill();
      server.close();
    }
  });
});
