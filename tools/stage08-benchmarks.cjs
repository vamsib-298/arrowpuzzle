'use strict';
/**
 * Stage 08 Long-Session Soak, Heap & Storage Growth, and Chromium Performance Suite.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const server = http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
  fs.createReadStream(path.join(assets, name)).pipe(res);
});

async function run() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const out = path.resolve(__dirname, '../.work');
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, 'chrome-s8-'));
  const chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true, env: { ...process.env, TMP: profile, TEMP: profile } });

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

    const tStart = performance.now();
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
    for (let i = 0; i < 60 && !(await js('document.querySelectorAll("#board [role=button]").length > 0')); i++) await new Promise(r => setTimeout(r, 50));
    const warmDomReadyMs = Number((performance.now() - tStart).toFixed(1));

    const heapStart = await call('Runtime.getHeapUsage', {}, sessionId);
    const soakStats = await js(`(() => {
      book.prefs.reduced = true;
      const t0 = performance.now();
      let moves = 0, clears = 0;
      for (let lvl = 0; lvl < 120; lvl++) {
        close();
        load(lvl % 120);
        while (Engine.status(state) === 'playing') {
          const h = queryHint(board, state);
          if (h.id < 0) break;
          act(h.id);
          moves++;
        }
        if (Engine.status(state) === 'won') clears++;
      }
      close();
      const totalMs = Number((performance.now() - t0).toFixed(1));
      const storeBytes = (localStorage.getItem('arrow-atlas-1') || '').length + (localStorage.getItem('arrow-atlas-1.previous') || '').length;
      return { clears, moves, totalMs, storeBytes, shapeCacheSize: shapeCache.size };
    })()`);
    const heapEnd = await call('Runtime.getHeapUsage', {}, sessionId);

    assert.equal(soakStats.clears, 120);
    assert.ok(soakStats.storeBytes < 65536, 'Unexpected storage bloat: ' + soakStats.storeBytes);

    const outReport = {
      warmDomReadyMs,
      soak120Puzzles: soakStats,
      heapBeforeMb: Number((heapStart.usedSize / 1048576).toFixed(2)),
      heapAfterMb: Number((heapEnd.usedSize / 1048576).toFixed(2)),
      heapGrowthMb: Number(((heapEnd.usedSize - heapStart.usedSize) / 1048576).toFixed(2)),
      processRssMb: Number((process.memoryUsage().rss / 1048576).toFixed(2))
    };

    const benchPath = path.resolve(__dirname, '../docs/benchmarks/STAGE08_BENCHMARKS.json');
    fs.mkdirSync(path.dirname(benchPath), { recursive: true });
    fs.writeFileSync(benchPath, JSON.stringify(outReport, null, 2));
    console.log(JSON.stringify(outReport, null, 2));
    console.log('PASS Stage 08 Chromium long-session 120-puzzle soak & storage/heap benchmark');
    ws.close();
  } finally {
    chrome.kill();
    server.close();
  }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
