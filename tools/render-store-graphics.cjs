'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const releaseDir = path.resolve(__dirname, '../docs/release');
const workDir = path.resolve(__dirname, '../.work');
fs.mkdirSync(workDir, { recursive: true });

async function renderSvg(svgName, pngName, width, height) {
  const svgBody = fs.readFileSync(path.join(releaseDir, svgName), 'utf8');
  const html = `<!doctype html><html><body style="margin:0;padding:0;overflow:hidden;background:transparent">${svgBody}</body></html>`;
  const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
  const profile = fs.mkdtempSync(path.join(workDir, 'svg-'));
  const chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--disable-component-update', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  try {
    const pf = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 80 && !fs.existsSync(pf); i++) await new Promise(r => setTimeout(r, 80));
    const [port, route] = fs.readFileSync(pf, 'utf8').trim().split(/\r?\n/);
    const ws = new WebSocket('ws://127.0.0.1:' + port + route);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    let sid = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } };
    const call = (m, p = {}, s) => new Promise((res, rej) => { const id = ++sid; pend.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method: m, params: p, sessionId: s })); });
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    await call('Page.enable', {}, sessionId);
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await call('Page.navigate', { url: dataUrl }, sessionId);
    await new Promise(r => setTimeout(r, 300));
    const shot = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } }, sessionId);
    fs.writeFileSync(path.join(releaseDir, pngName), Buffer.from(shot.data, 'base64'));
    ws.close();
  } finally {
    chrome.kill();
  }
}

(async () => {
  await renderSvg('feature-graphic.svg', 'feature-graphic.png', 1024, 500);
  await renderSvg('store-icon.svg', 'store-icon.png', 512, 512);
  console.log('Rendered feature-graphic.png (1024x500) & store-icon.png (512x512)');
})();
