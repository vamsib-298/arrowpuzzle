'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const outDir = path.resolve(__dirname, '../docs/testing/evidence/audit002');
const mp4Path = path.join(outDir, 'android-clean-play.mp4');
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const server = http.createServer((req, res) => {
  if (req.url === '/video.mp4') {
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': fs.statSync(mp4Path).size });
    fs.createReadStream(mp4Path).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<!doctype html><html><body style="margin:0;background:#000"><video id="v" src="/video.mp4" muted playsinline style="width:100vw;height:100vh;object-fit:contain"></video></body></html>');
});

async function run() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const work = path.resolve(__dirname, '../.work');
  fs.mkdirSync(work, { recursive: true });
  const profile = fs.mkdtempSync(path.join(work, 'chrome-vid-'));
  const chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true, env: { ...process.env, TMP: profile, TEMP: profile } });

  try {
    const pf = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 80 && !fs.existsSync(pf); i++) await new Promise(r => setTimeout(r, 80));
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
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
    const js = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; };
    const meta = await js(`new Promise((res, rej) => {
      const v = document.getElementById('v');
      v.onloadeddata = () => res({ duration: v.duration, videoWidth: v.videoWidth, videoHeight: v.videoHeight });
      v.onerror = () => rej(Error('Video decode failed'));
      setTimeout(() => rej(Error('Video load timeout')), 8000);
    })`);
    assert.ok(meta.videoWidth > 0 && meta.duration > 0);
    await js(`new Promise(res => { const v = document.getElementById('v'); v.onseeked = res; v.currentTime = Math.min(2.0, v.duration * 0.6); })`);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(outDir, 'android-video-frame.png'), Buffer.from(shot.data, 'base64'));
    console.log(JSON.stringify({ ...meta, extractedFrame: 'docs/testing/evidence/audit002/android-video-frame.png' }));
    ws.close();
  } finally {
    chrome.kill();
    server.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
