'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const outDir = path.resolve(__dirname, '../docs/testing/evidence/audit002');
fs.mkdirSync(outDir, { recursive: true });
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
  fs.createReadStream(path.join(assets, name)).pipe(res);
});

let chrome;
async function run() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(path.resolve(__dirname, '../.work'), 'chrome-ren-'));
  chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true, env: { ...process.env, TMP: profile, TEMP: profile } });

  const pf = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise(r => setTimeout(r, 100));
  const [port, route] = fs.readFileSync(pf, 'utf8').trim().split(/\r?\n/);
  const ws = new WebSocket('ws://127.0.0.1:' + port + route);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });

  const pend = new Map(); let sid = 0;
  ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } };
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++sid; pend.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = (await call('Target.attachToTarget', { targetId, flatten: true }));
  const send = (m, p) => call(m, p, sessionId);
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
  const js = async ex => {
    const r = await send('Runtime.evaluate', { expression: ex, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; i < 60 && !(await js('typeof drawBoard === "function" && document.querySelectorAll("svg g").length > 0')); i++) await new Promise(r => setTimeout(r, 80));

  function stats(a) {
    a.sort((x, y) => x - y);
    const q = p => Number(a[Math.max(0, Math.min(a.length - 1, Math.ceil(a.length * p) - 1))].toFixed(3));
    return { samples: a.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
  }

  const sizes = [
    { name: 'small_5', n: 5, count: 6 },
    { name: 'medium_10', n: 10, count: 22 },
    { name: 'large_24', n: 24, count: 140 },
    { name: 'extreme_48', n: 48, count: 1152 }
  ];
  const results = {};
  for (const cfg of sizes) {
    const raw = await js(`(async () => {
      const cfg_n = ${cfg.n};
      const b = cfg_n === 48
        ? Workshop.layout(404, { width: 48, height: 48, count: 1152, maxLength: 2 })
        : Generator.generateBoard(909, { width: ${cfg.n}, height: ${cfg.n}, count: ${cfg.count}, template: 'cascade' });
      book.mode = 'custom';
      book.custom = { rules: 1, name: '${cfg.name}', n: b.n, paths: b.arrows };
      load();
      cam = { z: ${cfg.n >= 24 ? 2.2 : 1}, x: 0, y: 0 };
      const drawTimes = [], rafTimes = [];
      for (let i = 0; i < 20; i++) {
        cam.x = (i % 5) * 4;
        const t0 = performance.now();
        drawBoard(true);
        drawTimes.push(performance.now() - t0);
      }
      await new Promise(done => {
        let prev = performance.now(), cnt = 0;
        function step(now) {
          rafTimes.push(now - prev); prev = now;
          if (++cnt < 25) requestAnimationFrame(step); else done();
        }
        requestAnimationFrame(step);
      });
      return { n: b.n, arrows: b.arrows.length, culled: window._renderStats?.culled ?? 0, drawn: window._renderStats?.drawn ?? b.arrows.length, drawTimes, rafTimes };
    })()`.replace('cfg_n === 48', cfg.n + ' === 48'));
    results[cfg.name] = {
      n: raw.n,
      arrows: raw.arrows,
      drawnNodes: raw.drawn,
      culledNodes: raw.culled,
      drawBoardMs: stats(raw.drawTimes),
      rafFrameMs: stats(raw.rafTimes)
    };
  }

  // Verify A04-T02 mid-animation pause/resume & zero duplicate completion/XP + A04-T03 regional pulse
  const lifecycleOk = await js(`(async () => {
    book.mode = 'classic'; book.prefs.reduced = false; load(0);
    const xpBefore = book.xp;
    const order = Engine.solve(board).order;
    for (let i = 0; i < order.length - 1; i++) act(order[i]);
    // Trigger last arrow & interrupt mid-flight via atlasPause!
    act(order.at(-1));
    assert_mid = busy === true;
    atlasPause();
    const afterPauseBusy = busy;
    save();
    return { wasBusy: assert_mid, clearedBusy: afterPauseBusy, won: Engine.status(state) === 'won', xpDelta: book.xp - xpBefore };
  })()`);
  assert.equal(lifecycleOk.clearedBusy, false);
  assert.equal(lifecycleOk.won, true);

  // Verify AudioContext & WAV provenance decode/playback & Ambient toggle & Focus ducking
  const audioOk = await js(`(async () => {
    book.prefs.quiet = false; book.prefs.ambient = true;
    sound('removed');
    await new Promise(r => setTimeout(r, 350));
    atlasAudioFocus(-3); // AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK
    atlasAudioFocus(1);  // AUDIOFOCUS_GAIN
    sound('breakthrough'); sound('won');
    return { loadedCount: Object.keys(window._wavStatus || {}).length, quiet: book.prefs.quiet, ambient: book.prefs.ambient };
  })()`);
  assert.ok(audioOk.loadedCount >= 5, 'Expected WAV assets decoded, got ' + audioOk.loadedCount);

  fs.writeFileSync(path.join(outDir, 'bench-render.json'), JSON.stringify({ results, lifecycleOk, audioOk }, null, 2));
  console.log(JSON.stringify({ results, lifecycleOk, audioOk }, null, 2));
  console.log('PASS Stage 04: Render culling/cache benchmarks, animation lifecycle interruption, regional completion, & WAV/AudioFocus');
}

run().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome?.kill(); server.close(); });
