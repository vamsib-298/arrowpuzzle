'use strict';
// Minimal headless Chromium/Edge driver over the DevTools protocol for isolated research audits.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { keepAlive, stopBrowser } = require('../../tools/browser-process.cjs');

const ROOT = path.resolve(__dirname, '../..');
const ASSETS = path.join(ROOT, 'app/src/main/assets');
const BROWSER = process.env.CHROME_BIN || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function launch({ assets = ASSETS, width = 390, height = 800, scale = 1, mobile = true, initScript = null, media = null } = {}) {
  const server = http.createServer((req, res) => {
    const name = req.url === '/' ? 'index.html' : req.url.split('?')[0].slice(1);
    if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg|json)$/.test(name)) { res.writeHead(404).end(); return; }
    const ext = name.split('.').at(-1);
    let body;
    try { body = fs.readFileSync(path.join(assets, name)); } catch { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': ({ js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml', json: 'application/json' })[ext], 'Content-Length': body.length });
    res.end(body);
  });
  keepAlive(server);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  fs.mkdirSync(path.join(ROOT, '.work'), { recursive: true });
  const profile = fs.mkdtempSync(path.join(ROOT, '.work', 'research-cdp-'));
  const chrome = spawn(BROWSER, ['--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad', '--disable-crash-reporter',
    '--no-first-run', '--disable-component-update', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
    { stdio: 'ignore', windowsHide: true, env: { ...process.env, TMP: profile, TEMP: profile } });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port, route;
  for (let i = 0; i < 200 && !route; i++) {
    try { [port, route] = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/); } catch {}
    if (!route) await new Promise(r => setTimeout(r, 100));
  }
  const socket = new WebSocket('ws://127.0.0.1:' + port + route);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  const pending = new Map(), errors = [], logs = []; let serial = 0;
  socket.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled') logs.push(msg.params.type + ': ' + msg.params.args.map(a => a.value ?? a.description).join(' '));
    const p = pending.get(msg.id); if (!p) return; pending.delete(msg.id); clearTimeout(p.timer);
    msg.error ? p.reject(Error(msg.error.message)) : p.resolve(msg.result);
  };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => reject(Error('Timed out ' + method)), 30000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => call(m, p, sessionId);
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  if (initScript) await send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
  if (media) await send('Emulation.setEmulatedMedia', { features: media });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const wait = async (test, tries = 120) => { for (let i = 0; i < tries; i++) { if (await js(test)) return; await new Promise(r => setTimeout(r, 80)); } throw Error('UI timeout ' + test); };
  const shot = async file => { const p = await send('Page.captureScreenshot', { format: 'png' }); if (file) fs.writeFileSync(file, Buffer.from(p.data, 'base64')); return Buffer.from(p.data, 'base64'); };
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  await send('Page.navigate', { url });
  const close = async () => {
    for (const p of pending.values()) clearTimeout(p.timer);
    await stopBrowser(chrome, { socket, server, profile });
  };
  return { send, js, wait, shot, close, errors, logs, url };
}

module.exports = { launch, ROOT, ASSETS };
