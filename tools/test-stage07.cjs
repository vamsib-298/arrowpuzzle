'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { keepAlive, stopBrowser } = require('./browser-process.cjs');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');
const G = require('../app/src/main/assets/generator.js');
const S = require('../app/src/main/assets/studio.js');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

describe('Stage 07 Replay Debugger Diff, Usability Diagnostics, & Adaptive Evaluation', () => {
  it('detects exact first-divergence step, blocker graph, and minimal repro in Studio.diffReplays', () => {
    const spec = { rules: 1, n: 5, paths: [[12, 7], [10, 11], [16, 21, 22], [4, 3]] };
    const seqA = [{ seq: 1, type: 'attempt', id: 0 }, { seq: 2, type: 'attempt', id: 1 }];
    const seqSame = [{ seq: 1, type: 'attempt', id: 0 }, { seq: 2, type: 'attempt', id: 1 }];
    const sameRes = S.diffReplays(spec, seqA, seqSame);
    assert.equal(sameRes.identical, true);
    assert.equal(sameRes.firstDivergenceStep, -1);
    assert.equal(sameRes.finalHashA, sameRes.finalHashB);

    const seqDiverged = [{ seq: 1, type: 'attempt', id: 0 }, { seq: 2, type: 'attempt', id: 2 }];
    const diffRes = S.diffReplays(spec, seqA, seqDiverged);
    assert.equal(diffRes.identical, false);
    assert.equal(diffRes.firstDivergenceStep, 2);
    assert.deepEqual(diffRes.changedArrows, [1, 2]);
    assert.equal(diffRes.blockerNeighborhood.length, 2);
    assert.equal(diffRes.minimalRepro.prefixA.length, 2);
    assert.equal(diffRes.minimalRepro.prefixB.length, 2);
  });

  it('computes mobile viewport usability diagnostics across small and large grids', () => {
    const small = E.compile(5, [[12, 7], [10, 11], [16, 21, 22], [4, 3]]);
    const dSmall = D.diagnoseUsability(small, 390);
    assert.equal(dSmall.requiresZoomAt390px, false);
    assert.equal(dSmall.riskBand, 'low');

    const large = G.generateBoard(9102, { width: 18, height: 18, count: 40, template: 'cascade' });
    const dLarge = D.diagnoseUsability(large, 390);
    assert.equal(dLarge.requiresZoomAt390px, true);
    assert.ok(['medium', 'high'].includes(dLarge.riskBand));
  });

  it('verifies Replay Diff & Anonymized Playtest Export in Chromium Studio UI', async () => {
    const server = keepAlive(http.createServer((req, res) => {
      const name = req.url === '/' ? 'index.html' : req.url.slice(1);
      if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
      fs.createReadStream(path.join(assets, name)).pipe(res);
    }));
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const work = path.resolve(__dirname, '../.work');
    fs.mkdirSync(work, { recursive: true });
    const profile = fs.mkdtempSync(path.join(work, 'chrome-s7-'));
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
      const js = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; };

      await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
      for (let i = 0; i < 60 && !(await js('document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 80));

      await js(`book.mode='classic';load(0);openStudio('solver')`);
      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Replay Debugger').click()`);
      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Find First Divergence').click()`);
      const diffTxt = await js(`document.querySelectorAll('dialog textarea')[3].value`);
      const parsedDiff = JSON.parse(diffTxt);
      assert.equal(parsedDiff.identical, false);
      assert.equal(parsedDiff.firstDivergenceStep, 2);

      await js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Export Anonymized Telemetry').click()`);
      const expTxt = await js(`document.querySelectorAll('dialog textarea')[3].value`);
      const parsedExp = JSON.parse(expTxt);
      assert.equal(parsedExp.schema, 'arrow-atlas-playtest-v1');
      assert.ok(Object.hasOwn(parsedExp.metrics, 'confirmedLogicalMistakes'));
      assert.ok(Object.hasOwn(parsedExp.metrics, 'motorAmbiguityEvents'));
      ws.close();
    } finally {
      await stopBrowser(chrome, { server, profile });
    }
  });
});
