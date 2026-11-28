'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const assets = path.resolve(__dirname, '../app/src/main/assets');
const outDir = path.resolve(__dirname, '../docs/release/screenshots');
const featureBgSrc = 'C:/Users/vamsi/.gemini/antigravity/brain/0b6b6f12-9b48-4576-b55f-b1fe03148552/arrow_escape_banner_bg_final_1795854759318.jpg';
const iconSrc = path.resolve(__dirname, '../docs/release/store-icon.png');
const browser = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mimes = { js: 'application/javascript', html: 'text/html', css: 'text/css', wav: 'audio/wav', svg: 'image/svg+xml' };

function buildFeatureHtml(bgDataUri, iconDataUri) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 1024px; height: 500px; overflow: hidden;
  font-family: "Segoe UI", "Roboto", system-ui, sans-serif;
  background: #0c2421;
  position: relative;
}
.bg {
  position: absolute; inset: 0;
  width: 1024px; height: 500px; object-fit: cover; object-position: 18% center;
  transform: translateX(-48px) scale(1.04);
}
.scrim {
  position: absolute; inset: 0;
  background: linear-gradient(90deg, rgba(10,30,28,0.04) 0%, rgba(10,30,28,0.32) 40%, rgba(8,26,24,0.92) 60%, rgba(8,26,24,0.98) 100%);
}
.content {
  position: absolute; right: 42px; top: 0; bottom: 0; width: 440px;
  display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
  color: #f8f5ea;
}
.brand-row {
  display: flex; align-items: center; gap: 14px; margin-bottom: 14px;
}
.mini-icon {
  width: 54px; height: 54px; border-radius: 14px;
  box-shadow: 0 8px 20px rgba(0,0,0,0.45), 0 0 0 1.5px rgba(255,255,255,0.18);
}
.eyebrow {
  font-size: 15px; font-weight: 800; letter-spacing: 2.2px; text-transform: uppercase;
  color: #7ee8c4;
}
h1 {
  font-size: 56px; font-weight: 900; line-height: 1.02; letter-spacing: -1.2px;
  color: #ffffff;
  text-shadow: 0 6px 24px rgba(0,0,0,0.45);
}
.accent-line {
  width: 88px; height: 6px; border-radius: 99px;
  background: linear-gradient(90deg, #ff6a3d, #ffd15c);
  margin: 14px 0 14px;
}
.sub {
  font-size: 22px; font-weight: 600; color: #dbe9e2; line-height: 1.3; margin-bottom: 22px;
}
.pills {
  display: flex; gap: 10px; flex-wrap: wrap;
}
.pill {
  padding: 8px 14px; border-radius: 999px;
  font-size: 14px; font-weight: 800; letter-spacing: 0.6px;
  background: rgba(255,255,255,0.10);
  border: 1px solid rgba(255,255,255,0.22);
  color: #fff6de;
  backdrop-filter: blur(8px);
}
.pill.hot {
  background: linear-gradient(135deg, #ff6a3d, #f04d23);
  border-color: #ff9473;
  color: #ffffff;
  box-shadow: 0 6px 16px rgba(255,106,61,0.35);
}
</style></head><body>
  <img class="bg" src="${bgDataUri}" alt="">
  <div class="scrim"></div>
  <div class="content">
    <div class="brand-row">
      <img class="mini-icon" src="${iconDataUri}" alt="">
      <div class="eyebrow">OFFLINE BRAIN LOGIC</div>
    </div>
    <h1>ARROW<br>PUZZLE</h1>
    <div class="accent-line"></div>
    <div class="sub">Untangle every path. Clear the grid.</div>
    <div class="pills">
      <span class="pill hot">1,000+ LEVELS</span>
      <span class="pill">EXPERT 24×24</span>
      <span class="pill">ZERO WI-FI</span>
    </div>
  </div>
</body></html>`;
}

function buildSlideHtml(slide, screenDataUri) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 1080px; height: 1920px; overflow: hidden;
  font-family: "Segoe UI", "Roboto", system-ui, sans-serif;
  background: ${slide.bgGradient};
  color: ${slide.inkColor};
  display: flex; flex-direction: column; align-items: center;
  position: relative;
}
.glow-a {
  position: absolute; width: 920px; height: 920px; border-radius: 50%;
  background: ${slide.glowA};
  top: -280px; left: -180px; filter: blur(90px); opacity: 0.65; pointer-events: none;
}
.glow-b {
  position: absolute; width: 860px; height: 860px; border-radius: 50%;
  background: ${slide.glowB};
  bottom: -240px; right: -160px; filter: blur(90px); opacity: 0.55; pointer-events: none;
}
.dots {
  position: absolute; inset: 0; opacity: 0.14; pointer-events: none;
  background-image: radial-gradient(${slide.dotColor} 2.4px, transparent 2.4px);
  background-size: 46px 46px;
}
.header {
  position: relative; z-index: 2;
  width: 100%; padding: 84px 72px 36px;
  text-align: center;
  display: flex; flex-direction: column; align-items: center;
}
.badge {
  display: inline-flex; align-items: center; gap: 10px;
  padding: 12px 26px; border-radius: 999px;
  background: ${slide.badgeBg};
  border: 2px solid ${slide.badgeBorder};
  color: ${slide.badgeColor};
  font-size: 24px; font-weight: 800; letter-spacing: 1.8px; text-transform: uppercase;
  margin-bottom: 26px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.16);
}
h1 {
  font-size: 76px; font-weight: 900; line-height: 1.05; letter-spacing: -1.8px;
  margin-bottom: 20px;
  text-shadow: ${slide.textShadow};
}
p {
  font-size: 34px; font-weight: 600; line-height: 1.3;
  color: ${slide.subColor};
  max-width: 900px;
}
.phone-wrap {
  position: relative; z-index: 2;
  margin-top: 24px;
  width: 792px; height: 1416px;
  border-radius: 66px;
  padding: 18px;
  background: linear-gradient(145deg, #2d3741 0%, #11161c 45%, #232c35 100%);
  box-shadow:
    0 52px 110px rgba(0,0,0,0.48),
    0 18px 36px rgba(0,0,0,0.28),
    inset 0 2px 3px rgba(255,255,255,0.32),
    inset 0 -2px 4px rgba(0,0,0,0.65);
}
.phone-screen {
  width: 100%; height: 100%;
  border-radius: 50px;
  overflow: hidden;
  background: ${slide.screenBg};
  position: relative;
  display: flex;
  flex-direction: column;
}
.status-bar {
  height: 44px;
  width: 100%;
  padding: 12px 34px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 19px;
  font-weight: 700;
  color: ${slide.statusInk};
  background: ${slide.screenBg};
  flex-shrink: 0;
}
.camera-dot {
  position: absolute; top: 13px; left: 50%; transform: translateX(-50%);
  width: 24px; height: 24px; border-radius: 50%;
  background: #0d1014;
  box-shadow: inset 0 1px 2px rgba(255,255,255,0.2), 0 0 0 2px rgba(0,0,0,0.25);
  z-index: 5;
}
.phone-screen img {
  width: 100%; flex: 1; min-height: 0; object-fit: contain; object-position: top center; display: block;
}
.bottom-fade {
  position: absolute; left: 0; right: 0; bottom: 0; height: 90px;
  background: linear-gradient(180deg, transparent, rgba(0,0,0,0.18));
  z-index: 3; pointer-events: none;
}
</style></head><body>
  <div class="glow-a"></div>
  <div class="glow-b"></div>
  <div class="dots"></div>
  <div class="header">
    <div class="badge">${slide.badge}</div>
    <h1>${slide.headline}</h1>
    <p>${slide.subhead}</p>
  </div>
  <div class="phone-wrap">
    <div class="phone-screen">
      <div class="camera-dot"></div>
      <div class="status-bar"><span>9:41</span><span>5G · 100%</span></div>
      <img src="${screenDataUri}" alt="">
    </div>
  </div>
  <div class="bottom-fade"></div>
</body></html>`;
}

const SLIDES = [
  {
    file: '01-hero-escape.png',
    badge: 'PURE SPATIAL LOGIC',
    headline: 'TAP ARROWS<br>TO ESCAPE',
    subhead: 'Clear paths fly free — zero guessing, pure flow',
    bgGradient: 'linear-gradient(165deg, #0d2b27 0%, #154940 55%, #0c221f 100%)',
    glowA: '#ff6a3d',
    glowB: '#3ee8b5',
    dotColor: '#a8e6cf',
    inkColor: '#ffffff',
    subColor: '#d7ece4',
    badgeBg: 'rgba(255,106,61,0.22)',
    badgeBorder: '#ff855f',
    badgeColor: '#ffd9cc',
    screenBg: '#f7f5ec',
    statusInk: '#193f36',
    textShadow: '0 6px 24px rgba(0,0,0,0.35)',
    setupJs: `(() => {
      book.prefs.reduced = true;
      book.prefs.theme = 'light';
      book.mode = 'classic';
      load(4);
      const h1 = queryHint(board, state); if (h1.id >= 0) act(h1.id);
      const h2 = queryHint(board, state); if (h2.id >= 0) act(h2.id);
      const h3 = queryHint(board, state);
      if (h3.id >= 0) { hintRay = h3.id; mark = h3.id; }
      viewMessage = 'Clear exit path! Tap to launch this arrow free.';
      render();
    })()`
  },
  {
    file: '02-expert-1000-levels.png',
    badge: '1,000+ HANDCRAFTED LEVELS',
    headline: 'UP TO 24×24<br>EXPERT GRIDS',
    subhead: 'Deep dependency chains with live overview minimap',
    bgGradient: 'linear-gradient(165deg, #101c28 0%, #193545 55%, #0d1620 100%)',
    glowA: '#ffd15c',
    glowB: '#ff7a52',
    dotColor: '#7eb7d8',
    inkColor: '#ffffff',
    subColor: '#d2e4f0',
    badgeBg: 'rgba(255,209,92,0.18)',
    badgeBorder: '#ffd15c',
    badgeColor: '#ffefc2',
    screenBg: '#172925',
    statusInk: '#fbf3d9',
    textShadow: '0 6px 24px rgba(0,0,0,0.45)',
    setupJs: `(() => {
      book.prefs.reduced = true;
      book.prefs.theme = 'night';
      book.mode = 'expert';
      load(12);
      const h1 = queryHint(board, state); if (h1.id >= 0) act(h1.id);
      cam = { z: 1.75, x: -35, y: 28 };
      bound();
      render();
    })()`
  },
  {
    file: '03-adventure-mechanics.png',
    badge: 'ADVENTURE CHAPTERS',
    headline: 'LOCKS, GATES<br>& ROTATORS',
    subhead: 'Master 7 clever mechanics beyond classic puzzles',
    bgGradient: 'linear-gradient(165deg, #273e24 0%, #1b3022 60%, #101f15 100%)',
    glowA: '#a5e858',
    glowB: '#f2784b',
    dotColor: '#b9dda0',
    inkColor: '#ffffff',
    subColor: '#dcebd5',
    badgeBg: 'rgba(165,232,88,0.18)',
    badgeBorder: '#97e055',
    badgeColor: '#e4ffc7',
    screenBg: '#edf1e3',
    statusInk: '#2b492b',
    textShadow: '0 6px 24px rgba(0,0,0,0.4)',
    setupJs: `(() => {
      book.prefs.reduced = true;
      book.prefs.theme = 'nature';
      book.mode = 'adventure';
      load(10);
      const rotId = (board.spec.rotating || [])[0] ?? 0;
      selectedMech = rotId;
      viewMessage = 'Key, gate, rotator & flip — solve the clockwork vault!';
      render();
    })()`
  },
  {
    file: '04-silhouettes-themes.png',
    badge: '9 SHAPES · 6 THEMES',
    headline: 'SILHOUETTES &<br>DAILY MODES',
    subhead: 'Play Classic, Zen, Endless, Flow & Time Attack',
    bgGradient: 'linear-gradient(165deg, #101028 0%, #24194a 55%, #0d0f24 100%)',
    glowA: '#ffa4df',
    glowB: '#66ffd2',
    dotColor: '#99ffda',
    inkColor: '#ffffff',
    subColor: '#e3dcff',
    badgeBg: 'rgba(255,164,223,0.18)',
    badgeBorder: '#ffa4df',
    badgeColor: '#ffe0f5',
    screenBg: '#101321',
    statusInk: '#99ffda',
    textShadow: '0 6px 26px rgba(0,0,0,0.5)',
    setupJs: `(() => {
      book.prefs.reduced = true;
      book.prefs.theme = 'neon';
      book.mode = 'art';
      load(11);
      const h = queryHint(board, state); if (h.id >= 0) { hintRay = h.id; mark = h.id; }
      render();
    })()`
  },
  {
    file: '05-hints-offline.png',
    badge: 'SMART HINTS · 100% OFFLINE',
    headline: 'EXPLAINABLE HINTS<br>& PUZZLE STUDIO',
    subhead: 'Build custom levels & play anywhere without Wi-Fi',
    bgGradient: 'linear-gradient(165deg, #3c1e34 0%, #592949 55%, #2b1526 100%)',
    glowA: '#ffb870',
    glowB: '#b58cff',
    dotColor: '#f5d2eb',
    inkColor: '#ffffff',
    subColor: '#f3dfee',
    badgeBg: 'rgba(255,184,112,0.2)',
    badgeBorder: '#ffc88a',
    badgeColor: '#ffeed9',
    screenBg: '#f4eff8',
    statusInk: '#49334f',
    textShadow: '0 6px 24px rgba(0,0,0,0.45)',
    setupJs: `(() => {
      book.prefs.reduced = true;
      book.prefs.theme = 'pastel';
      book.mode = 'classic';
      load(7);
      by('hint').click();
    })()`
  }
];

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const server = http.createServer((req, res) => {
    const clean = req.url.split('?')[0];
    const name = clean === '/' ? 'index.html' : clean.slice(1);
    if (!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', mimes[name.split('.').at(-1)] || 'application/octet-stream');
    fs.createReadStream(path.join(assets, name)).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));

  const work = path.resolve(__dirname, '../.work');
  fs.mkdirSync(work, { recursive: true });
  const profile = fs.mkdtempSync(path.join(work, 'chrome-aso-'));
  const chrome = spawn(browser, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-breakpad',
    '--disable-crash-reporter', '--no-first-run', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  try {
    const pf = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await new Promise(r => setTimeout(r, 100));
    const [port, route] = fs.readFileSync(pf, 'utf8').trim().split(/\r?\n/);
    const ws = new WebSocket('ws://127.0.0.1:' + port + route);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    const pend = new Map(); let sid = 0;
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (pend.has(m.id)) {
        const p = pend.get(m.id); pend.delete(m.id);
        m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
      }
    };
    const call = (m, p = {}, s) => new Promise((res, rej) => {
      const id = ++sid; pend.set(id, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id, method: m, params: p, sessionId: s }));
    });
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p) => call(m, p, sessionId);
    await send('Runtime.enable'); await send('Page.enable');
    const js = async e => {
      const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };

    // 1. Capture live game screens at 390x690 @ 2x -> 780x1380 crisp retina matching phone frame
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 690, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/' });
    for (let i = 0; i < 60 && !(await js('typeof load === "function" && document.querySelectorAll("#board [role=button]").length > 0')); i++) {
      await new Promise(r => setTimeout(r, 80));
    }

    const capturedScreens = [];
    for (const slide of SLIDES) {
      await js(slide.setupJs);
      await new Promise(r => setTimeout(r, 150));
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      capturedScreens.push('data:image/png;base64,' + shot.data);
    }

    // 2. Render Feature Graphic at 1024x500
    const bgDataUri = 'data:image/jpeg;base64,' + fs.readFileSync(featureBgSrc).toString('base64');
    const iconDataUri = 'data:image/png;base64,' + fs.readFileSync(iconSrc).toString('base64');
    await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 500, deviceScaleFactor: 1, mobile: false });
    await send('Page.setDocumentContent', {
      frameId: (await send('Page.getFrameTree')).frameTree.frame.id,
      html: buildFeatureHtml(bgDataUri, iconDataUri)
    });
    await new Promise(r => setTimeout(r, 200));
    const fgShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.resolve(__dirname, '../docs/release/feature-graphic.png'), Buffer.from(fgShot.data, 'base64'));

    // 3. Render 5 1080x1920 ASO Phone Screenshots
    await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    const frameId = (await send('Page.getFrameTree')).frameTree.frame.id;
    for (let i = 0; i < SLIDES.length; i++) {
      await send('Page.setDocumentContent', {
        frameId,
        html: buildSlideHtml(SLIDES[i], capturedScreens[i])
      });
      await new Promise(r => setTimeout(r, 180));
      const sShot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, SLIDES[i].file), Buffer.from(sShot.data, 'base64'));
      console.log('Rendered', SLIDES[i].file);
    }

    ws.close();
  } finally {
    chrome.kill();
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => { console.error(err); process.exit(1); });
