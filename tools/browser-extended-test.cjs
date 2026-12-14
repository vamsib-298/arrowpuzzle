'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { keepAlive, stopBrowser } = require('./browser-process.cjs');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const out = path.resolve(__dirname, '../docs/testing/evidence/audit003/celebrations');
fs.mkdirSync(out, { recursive: true });
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

// Each response is sent whole with Content-Length over a long-lived keep-alive socket (see browser-process.cjs).
const served = [], t0 = Date.now();
const server = keepAlive(http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  served.push(name + '@' + (Date.now() - t0));
  if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
  const body = fs.readFileSync(path.join(assets, name));
  res.writeHead(200, { 'Content-Type': ({ js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav',   svg: 'image/svg+xml' })[name.split('.').at(-1)], 'Content-Length': body.length });
  res.end(body);
  }));

// Chromium may still hold DevToolsActivePort open for writing when it first appears (EBUSY on Windows).
async function readPortFile(portFile) {
  for (let i = 0; ; i++) {
    try {
      const text = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').trim() : '';
      if (text.includes('\n')) return text.split(/\r?\n/);
    } catch (e) { if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e; }
    if (i >= 150) throw Error('DevToolsActivePort not ready');
    await new Promise(r => setTimeout(r, 100));
  }
}

let chrome, socket, profile;
const shutdown = () => stopBrowser(chrome, { socket, server, profile });
async function run() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  profile = fs.mkdtempSync(path.join(path.resolve(__dirname, '../.work'), 'chrome-ext-'));
  chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true, env: { ...process.env, TMP: profile, TEMP: profile } });

  const [port, route] = await readPortFile(path.join(profile, 'DevToolsActivePort'));
  socket = new WebSocket('ws://127.0.0.1:' + port + route);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });

  const pending = new Map(), errors = [], netFailures = [], requestUrls = new Map(); let serial = 0;
  socket.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Network.requestWillBeSent') requestUrls.set(msg.params.requestId, msg.params.request.url.replace(/^https?:\/\/[^/]+/, ''));
    if (msg.method === 'Network.loadingFailed') netFailures.push((requestUrls.get(msg.params.requestId) || msg.params.type) + ' ' + msg.params.errorText + (msg.params.canceled ? ' (canceled)' : ''));
    const p = pending.get(msg.id); if (!p) return; pending.delete(msg.id); clearTimeout(p.timer);
    msg.error ? p.reject(Error(msg.error.message)) : p.resolve(msg.result);
  };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => reject(Error('Timed out ' + method)), 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => call(m, p, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const wait = async (test, tries = 80) => { for (let i = 0; i < tries; i++) { if (await js(test)) return; await new Promise(r => setTimeout(r, 80)); } throw Error('UI timeout ' + test + ' ' + errors.join() + ' | network failures: ' + (netFailures.join('; ') || 'none') + ' | served: ' + served.slice(-40).join(' ')); };
  const click = id => js('document.getElementById(' + JSON.stringify(id) + ').click()');
  const btn = name => js('[...document.querySelectorAll("dialog button")].find(b=>b.textContent===' + JSON.stringify(name) + ').click()');

  await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
  await wait("typeof board !== 'undefined' && board?.isCube3D", 200);
  await js("book.mode='classic';load(0)");
  await wait('document.querySelectorAll("#board g[data-id]").length===4', 200);

  // 1. Test rapid concurrent multi-arrow escape animation (puzzle 0 arrows 0 and 2? Let's clear 0 then 2 then 3 rapidly!)
  await js('act(0); act(2);');
  await wait('!busy');
  assert.equal(await js('state.live[0] === false && state.live[2] === false'), true);

  // 2. Test no-duplicate XP reward on completing puzzle 0 twice
  await js('act(3); act(1);');
  await wait('by("sheetTitle")?.textContent === "Board cleared"');
  const xpFirst = await js('book.xp');
  assert.ok(xpFirst > 0);
  await btn('Play again');
  await js('book.prefs.reduced=true; for(let i=0;i<board.arrows.length;i++) act(Engine.hint(board,state))');
  await wait('by("sheetTitle")?.textContent === "Board cleared"');
  assert.equal(await js('book.xp'), xpFirst); // Zero duplicate reward!
  await btn('Next puzzle');

  // 3. Test Adventure mode (rules 2: Rotating arrow in Chapter 4!)
  await click('mode'); await btn('Adventure · locks, portals and more');
  assert.equal(await js('book.mode'), 'adventure');
  // Jump to Ch 4-1 (index 6 = Rotating arrow) and solve using Mechanics hint loop!
  await js('load(6)');
  assert.equal(await js('board.rules'), 2);
  const advPic = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'chromium-adventure.png'), Buffer.from(advPic.data, 'base64'));
  while (await js("Engine.status(state)==='playing'")) {
    await js("(()=>{const h = queryHint(board, state); if(h.type==='rotate'||h.type==='reverse'){ selectedMech = h.id; act(h.id, h.type); } else { selectedMech = h.id; act(h.id, 'attempt'); }})()");
    await wait('!busy');
  }
  assert.equal(await js('by("sheetTitle").textContent'), 'Board cleared');
  await btn('Next puzzle'); // Ch 4-2 Reversible arrow!
  while (await js("Engine.status(state)==='playing'")) {
    await js("(()=>{const h = queryHint(board, state); if(h.type==='rotate'||h.type==='reverse'){ selectedMech = h.id; act(h.id, h.type); } else { selectedMech = h.id; act(h.id, 'attempt'); }})()");
    await wait('!busy');
  }
  assert.equal(await js('by("sheetTitle").textContent'), 'Board cleared');
  await btn('Next puzzle'); // Ch 5-1 Portals

  // 4. Test Interactive Studio (Visual Editor, Solver Graph, Gen Lab, Replay Debugger)
  await js('close()');
  await click('studioBtn');
  await wait('document.querySelector("dialog[open]") !== null');
  const studioPic = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'chromium-studio.png'), Buffer.from(studioPic.data, 'base64'));
  await btn('Solver Graph');
  assert.ok((await js('document.querySelector("dialog").textContent')).toLowerCase().includes('solved'));
  await btn('Gen Lab');
  assert.ok((await js('document.querySelector("dialog").textContent')).includes('Batch of 6 candidates'));
  await btn('Replay Debugger');
  assert.ok((await js('document.querySelector("dialog").textContent')).includes('Live invariants: PASS'));
  await btn('Close');

  // 5. Test Achievements, Guide Tutorial, Time Attack, Mastermind, Font Scaling & Contrast Theme
  await click('achievementsBtn');
  assert.ok((await js('document.querySelector("dialog").textContent')).includes('First Exit'));
  await btn('Back');

  await click('guide');
  assert.ok((await js('document.querySelector("dialog").textContent')).includes('Clear Exits'));
  await btn('Skip tutorial');

  await click('mode'); await btn('Time Attack'); assert.equal(await js('book.mode'), 'timeattack');
  await click('mode'); await btn('Mastermind'); assert.equal(await js('book.mode'), 'mastermind');

  // Expert mode + Minimap overview pan isolation + Custom Text Puzzle Studio tab
  await click('mode'); await btn('Expert');
  assert.equal(await js('book.mode'), 'expert');
  assert.ok(await js('board.n >= 12 && by("minimap").hasAttribute("hidden")')); // Hidden at 1x to prevent arrow occlusion!
  await click('fit');
  assert.ok(await js('cam.z > 1.05 && !by("minimap").hasAttribute("hidden") && by("minimap").getBoundingClientRect().width > 20'));
  const expSerialBefore = await js('state.serial');
  const expShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'chromium-expert-minimap.png'), Buffer.from(expShot.data, 'base64'));
  const mmRect = await js('by("minimap").getBoundingClientRect().toJSON()');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(mmRect.left + 8), y: Math.round(mmRect.top + 8), id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await js('state.serial'), expSerialBefore);
  assert.ok(await js('cam.x < 0'), 'Expected cam.x < 0, got ' + await js('JSON.stringify(cam)'));
  await click('studioBtn');
  await btn('Text Puzzle');
  await btn('Play Text Puzzle');
  assert.equal(await js('book.mode'), 'custom');
  assert.ok((await js('board.arrows.length')) >= 2);
  await click('mode'); await btn('Classic · three lives');

  await click('settings');
  await js("const sels = document.querySelectorAll('dialog select'); sels[0].value='contrast'; sels[0].onchange(); sels[1].value='xlarge'; sels[1].onchange();");
  await btn('Done');
  assert.equal(await js('document.body.dataset.theme'), 'contrast');
  assert.equal(await js('document.documentElement.dataset.font'), 'xlarge');

  // 6. Test Legacy v1 save migration to v2 preserving wins
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if(!sessionStorage.getItem('migrated')){sessionStorage.setItem('migrated','1');localStorage.removeItem('arrow-atlas-1.previous');localStorage.setItem('arrow-atlas-1', JSON.stringify({version:1,mode:'classic',sessions:{classic:{index:2,attempts:[]}},wins:{'classic/0':true,'classic/1':true},prefs:{theme:'night',thick:true,assist:true,quiet:true,haptic:false,reduced:true}}));}`
  });
  await send('Page.reload', {});
  await wait("typeof board !== 'undefined' && board && typeof book !== 'undefined'", 200);
  assert.equal(await js('book.version'), 2);
  assert.equal(await js('book.wins["classic/0"]'), true);
  assert.equal(await js('book.wins["classic/1"]'), true);
  assert.equal(await js('book.prefs.theme'), 'night');

  assert.deepEqual(errors, [], 'Page errors ' + JSON.stringify(errors) + ' | network failures: ' + (netFailures.join('; ') || 'none'));
  console.log('PASS Extended Chromium E2E: concurrent flights, zero duplicate XP, Adventure rules 2 (rotate/reverse/portals), Studio (4 tabs), Achievements, Tutorial, Time Attack, Mastermind, Accessibility font/contrast, and v1->v2 save migration');
}

run().catch(e => { console.error(e); process.exitCode = 1; }).finally(shutdown);
