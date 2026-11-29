'use strict';
// R002-09 AND-VISUAL: one physical-phone session (themes, reduced motion, sound/haptics).
// Run ONLY through the device slot:
//   node .work\swarm\slot.cjs device --tag AND-VISUAL --timeout 25 -- node research\r002\android\visual\and_visual_session.cjs
// Drives the installed debug APK with real `adb shell input` taps; reads page state over the WebView DevTools socket.
// Restores localStorage, in-app prefs and any global animation scales it changes.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');

const OUT = __dirname;
const SDK = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb.exe');
const SER = 'RZCW41A3NVZ', PKG = 'studio.arrowpuzzle.game', PORT = 9339;
const THEMES = ['light', 'night', 'contrast', 'neon', 'pastel', 'nature'];
const R = { started: new Date().toISOString(), device: {}, themes: {}, motion: {}, sysMotion: {}, feedback: {}, restore: {}, errors: [] };
const LOG = path.join(OUT, 'session_log.txt');
fs.writeFileSync(LOG, '');
const log = (...a) => {
  const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ');
  console.log(s);
  fs.appendFileSync(LOG, new Date().toISOString() + ' ' + s + '\n');
};
const adb = (args, buf = false, timeout = 60000) => execFileSync(ADB, ['-s', SER, ...args], { encoding: buf ? undefined : 'utf8', maxBuffer: 256 << 20, timeout, windowsHide: true });
const sh = cmd => { try { return adb(['shell', cmd]).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).slice(0, 300); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = name => {
  const b = adb(['exec-out', 'screencap', '-p'], true);
  fs.writeFileSync(path.join(OUT, name + '.png'), b);
  log('shot', name, b.length);
};
const getJson = url => new Promise((ok, fail) => {
  http.get(url, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { ok(JSON.parse(d)); } catch (e) { fail(e); } }); }).on('error', fail);
});

let ws, serial = 0;
const pending = new Map();
async function cdp(pageWs) {
  ws = new WebSocket(pageWs);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
    m.error ? p.fail(Error(m.error.message)) : p.ok(m.result);
  };
}
const send = (method, params = {}) => new Promise((ok, fail) => {
  const id = ++serial; pending.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); fail(Error('timeout ' + method)); } }, 20000);
});
async function js(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw Error('JS: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' <- ' + expr.slice(0, 120));
  return r.result.value;
}

let off = { x: 0, y: 0 }, dpr = 1;
const dev = p => [Math.round(off.x + p.x * dpr), Math.round(off.y + p.y * dpr)];
const tap = p => { const [x, y] = dev(p); sh(`input tap ${x} ${y}`); return [x, y]; };
const hold = (p, ms) => { const [x, y] = dev(p); sh(`input swipe ${x} ${y} ${x} ${y} ${ms}`); return [x, y]; };

const HELPERS = `window.__av = {
  pt(id) {
    const pts = arrowVisualPts(id), m = svg.getScreenCTM(), h = pts.at(-1), a = pts.at(-2), c = [];
    for (const f of [0.2, 0.35, 0.5, 0.05, 0.7]) c.push([h[0] + (a[0] - h[0]) * f, h[1] + (a[1] - h[1]) * f]);
    for (let i = 0; i < pts.length - 1; i++) c.push([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
    for (const q of c) { const x = m.a * q[0] + m.c * q[1] + m.e, y = m.b * q[0] + m.d * q[1] + m.f; if (resolveTouch(x, y).id === id) return { x, y }; }
    return null;
  },
  free() { return state.live.map((l, i) => l && board.blockers[i].every(b => !state.live[b]) ? i : -1).filter(i => i >= 0); },
  blocked() { return state.live.map((l, i) => l && !board.blockers[i].every(b => !state.live[b]) ? i : -1).filter(i => i >= 0); },
  rect(sel) { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; },
  info() { return { serial: state.serial, lives: state.lives, status: Engine.status(state), live: state.live.filter(Boolean).length, msg: by('message').textContent, sheet: sheet.open, theme: document.body.dataset.theme, mark, recoilId, flights: flights.size, busy }; },
  samp: { on: false, frames: [] },
  check(name) {
    const l = [...document.querySelectorAll('#sheetContent label')].find(l => l.firstChild && l.firstChild.textContent.trim() === name);
    if (!l) return null; const i = l.querySelector('input'); i.scrollIntoView({ block: 'center' });
    const b = i.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, checked: i.checked, w: b.width, h: b.height };
  },
  button(text) {
    const b = [...document.querySelectorAll('#sheetContent button')].find(b => b.textContent.trim() === text);
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
};
(function loop(t) {
  const s = window.__av.samp;
  if (s.on) {
    const rc = svg.querySelector('g.recoil');
    let anim = 0, tr = 'none';
    if (rc) { anim = rc.getAnimations().length; tr = getComputedStyle(rc).transform; }
    s.frames.push([Math.round(t), flights.size, rc ? 1 : 0, anim, tr]);
  }
  requestAnimationFrame(loop);
})(performance.now());
true`;

async function info() { return js('__av.info()'); }
async function waitIdle(ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { if (await js('flights.size===0 && !busy')) return true; await sleep(80); } return false; }
async function closeSheet() { await js('sheet.open && sheet.close(), true'); }

async function tapArrow(id, why) {
  const p = await js(`__av.pt(${id})`);
  if (!p) { log('no clean tap point for arrow', id); return null; }
  const before = await info();
  const xy = tap(p);
  await sleep(250);
  const after = await info();
  const ok = after.serial !== before.serial;
  log('tap', why, 'arrow', id, 'dev', xy, 'serial', before.serial, '->', after.serial, 'msg', after.msg);
  return { id, xy, ok, before, after };
}

async function tapSetting(name, want) {
  const c = await js(`__av.check(${JSON.stringify(name)})`);
  if (!c) { R.errors.push('setting not found ' + name); return null; }
  if (c.checked === want) return { name, already: true };
  await sleep(150);
  const c2 = await js(`__av.check(${JSON.stringify(name)})`);
  const xy = tap(c2);
  await sleep(300);
  const c3 = await js(`__av.check(${JSON.stringify(name)})`);
  let viaFallback = false;
  if (c3.checked !== want) {
    viaFallback = true;
    await js(`(()=>{const l=[...document.querySelectorAll('#sheetContent label')].find(l=>l.firstChild&&l.firstChild.textContent.trim()===${JSON.stringify(name)}); l.querySelector('input').click(); return true;})()`);
  }
  const fin = await js(`__av.check(${JSON.stringify(name)})`);
  log('setting', name, 'tap', xy, 'checked', c.checked, '->', fin.checked, viaFallback ? '(JS click fallback)' : '(real tap)');
  return { name, xy, from: c.checked, to: fin.checked, realTap: !viaFallback };
}

async function openSettings() {
  const r = await js(`__av.rect('#settings')`);
  tap(r); await sleep(700);
  let open = await js('sheet.open && by("sheetTitle").textContent');
  if (!open) { await js('settings(), true'); await sleep(300); open = 'JS fallback: ' + await js('by("sheetTitle").textContent'); }
  log('settings open:', open);
  return open;
}
async function doneSettings() {
  const b = await js(`__av.button('Done')`);
  if (b) { tap(b); await sleep(500); }
  if (await js('sheet.open')) { await js(`[...document.querySelectorAll('#sheetContent button')].find(b=>b.textContent.trim()==='Done').click(), true`); log('Done via JS fallback'); }
}

async function pickLevel() {
  return js(`(()=>{ book.mode='classic'; for (let i=4;i<200;i++){ const L=LEVELS[i]; if(L.paths.length<7||L.paths.length>11) continue; load(i); if (sheet.open) sheet.close(); if(__av.blocked().length>=2 && __av.free().length>=1 && board.n<=8) return i; } return 4; })()`);
}

async function playTheme(theme, level) {
  const t = { theme };
  await js(`book.prefs.theme=${JSON.stringify(theme)}; persist(); load(${level}); if (sheet.open) sheet.close(); true`);
  await sleep(900);
  t.start = await info();
  shot(`${theme}-1-board`);
  const free = await js('__av.free()'), blk = await js('__av.blocked()');
  const p = await js(`__av.pt(${free[0]})`);
  if (p) { t.holdXY = hold(p, 800); await sleep(250); t.afterHold = await info(); shot(`${theme}-2-selected`); }
  t.blockedTap = await tapArrow(blk[0], 'blocked');
  shot(`${theme}-3-blocked`);
  await sleep(400);
  const taps = [];
  for (let k = 0; k < 40; k++) {
    await waitIdle();
    const s = await info();
    if (s.status !== 'playing' || s.sheet) break;
    const f = await js('__av.free()');
    if (!f.length) break;
    const r = await tapArrow(f[0], 'solve');
    taps.push(r && { id: r.id, ok: r.ok });
    if (!r || !r.ok) { await js(`act(${f[0]}), true`); taps.push({ id: f[0], jsFallback: true }); }
    await sleep(200);
  }
  t.solveTaps = taps;
  await waitIdle(); await sleep(1400);
  t.end = await info();
  t.sheetTitle = await js('sheet.open ? by("sheetTitle").textContent : null');
  shot(`${theme}-4-win`);
  await closeSheet();
  R.themes[theme] = t;
  log('theme done', theme, t.end, t.sheetTitle);
}

async function sampleAction(label, fn, ms = 900) {
  await js('__av.samp.frames=[]; __av.samp.on=true; true');
  const t0 = Date.now();
  const r = await fn();
  await sleep(ms);
  await js('__av.samp.on=false; true');
  const frames = await js('__av.samp.frames');
  const fl = frames.filter(f => f[1] > 0), rc = frames.filter(f => f[3] > 0);
  const moved = frames.filter(f => f[4] && f[4] !== 'none' && !/matrix\(1, 0, 0, 1, 0, 0\)/.test(f[4]));
  const sum = {
    label, wallMs: t0, frames: frames.length,
    flightFrames: fl.length, flightSpanMs: fl.length ? fl.at(-1)[0] - fl[0][0] : 0,
    recoilAnimFrames: rc.length, recoilMovedFrames: moved.length,
    recoilTransforms: [...new Set(moved.map(f => f[4]))].slice(0, 6), action: r && { id: r.id, ok: r.ok, msg: r.after?.msg }
  };
  log('sample', sum);
  return sum;
}

async function motionPhase(level) {
  const M = R.motion;
  await js(`book.prefs.theme='light'; book.prefs.reduced=false; persist(); load(${level}); if (sheet.open) sheet.close(); true`);
  await sleep(800);
  M.mediaBefore = await js(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  sh('rm -f /sdcard/Download/av_motion.mp4');
  const recStart = Date.now();
  const rec = spawn(ADB, ['-s', SER, 'shell', 'screenrecord', '--time-limit', '20', '--bit-rate', '8000000', '/sdcard/Download/av_motion.mp4'], { windowsHide: true, stdio: 'ignore' });
  await sleep(1500);
  const rel = () => Date.now() - recStart;
  M.events = [];
  let free = await js('__av.free()'), blk;
  M.events.push(['escape-normal', rel()]);
  M.escapeNormal = await sampleAction('escape motion ON', () => tapArrow(free[0], 'escape-normal'));
  await waitIdle(); await sleep(600);
  blk = await js('__av.blocked()');
  M.events.push(['recoil-normal', rel()]);
  M.recoilNormal = await sampleAction('recoil motion ON', () => tapArrow(blk[0], 'recoil-normal'), 600);
  await sleep(800);
  M.events.push(['open-settings', rel()]);
  await openSettings();
  M.reducedToggle = await tapSetting('Reduce motion', true);
  await sleep(500);
  await doneSettings();
  M.prefReduced = await js('book.prefs.reduced');
  await sleep(800);
  free = await js('__av.free()');
  M.events.push(['escape-reduced', rel()]);
  M.escapeReduced = await sampleAction('escape in-app REDUCED', () => tapArrow(free[0], 'escape-reduced'));
  await sleep(1200);
  blk = await js('__av.blocked()');
  if (blk.length && (await info()).lives > 1) {
    M.events.push(['recoil-reduced', rel()]);
    M.recoilReduced = await sampleAction('recoil in-app REDUCED', () => tapArrow(blk[0], 'recoil-reduced'), 600);
  }
  await sleep(Math.max(0, 21500 - rel()));
  try { rec.kill(); } catch {}
  await sleep(1500);
  try { adb(['pull', '/sdcard/Download/av_motion.mp4', path.join(OUT, 'motion_screenrecord.mp4')]); M.pulled = true; } catch (e) { M.pulled = String(e.message).slice(0, 200); }
  sh('rm -f /sdcard/Download/av_motion.mp4');
  log('motion events (ms since screenrecord spawn)', M.events);
}

async function sysMotionPhase(level) {
  const S = R.sysMotion;
  await js('book.prefs.reduced=false; persist(); true');
  S.before = { animator: sh('settings get global animator_duration_scale'), transition: sh('settings get global transition_animation_scale'), window: sh('settings get global window_animation_scale') };
  R.restore.anim = S.before;
  sh('settings put global animator_duration_scale 0');
  sh('settings put global transition_animation_scale 0');
  await sleep(1200);
  S.mediaLive = await js(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  await js('location.reload(), true').catch(() => {});
  await sleep(3500);
  await reconnect();
  await js(HELPERS);
  await closeSheet();
  S.mediaAfterReload = await js(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  S.motionAllowed = await js('motionAllowed()');
  S.prefReduced = await js('book.prefs.reduced');
  await js(`book.mode='classic'; load(${level}); if (sheet.open) sheet.close(); true`);
  await sleep(700);
  const free = await js('__av.free()'), blk = await js('__av.blocked()');
  S.escape = await sampleAction('escape system scale 0', () => tapArrow(free[0], 'escape-sys0'));
  await sleep(800);
  S.recoil = await sampleAction('recoil system scale 0', () => tapArrow(blk[0], 'recoil-sys0'), 600);
  shot('sysmotion-0-blocked');
}

async function reconnect() {
  try { ws.close(); } catch {}
  const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
  const page = list.find(p => p.type === 'page') || list[0];
  await cdp(`ws://127.0.0.1:${PORT}/devtools/page/${page.id}`);
}

function restoreAnim() {
  const a = R.restore.anim;
  if (!a) return;
  const put = (k, v) => sh(v === 'null' || v === '' || v.startsWith('ERR') ? `settings delete global ${k}` : `settings put global ${k} ${v}`);
  put('animator_duration_scale', a.animator);
  put('transition_animation_scale', a.transition);
  R.restore.animAfter = { animator: sh('settings get global animator_duration_scale'), transition: sh('settings get global transition_animation_scale'), window: sh('settings get global window_animation_scale') };
  log('anim restored', R.restore.animAfter);
}

(async () => {
  let snapshot = null, exit = 0;
  try {
    R.device.model = sh('getprop ro.product.model');
    R.device.sdk = sh('getprop ro.build.version.sdk');
    R.device.hapticSetting = sh('settings get system haptic_feedback_enabled');
    R.device.soundEffects = sh('settings get system sound_effects_enabled');
    R.device.ringer = sh('settings get global mode_ringer');
    R.device.power = sh('dumpsys power | grep -E "mWakefulness=|mHoldingDisplaySuspendBlocker"');
    sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard');
    R.device.uid = sh(`pm list packages -U --user 0 ${PKG}`);
    R.device.devTime0 = sh('date "+%Y-%m-%d %H:%M:%S"');
    sh(`am start --user 0 -n ${PKG}/.MainActivity`);
    await sleep(3500);
    const pid = sh(`pidof ${PKG}`).split(/\s+/)[0];
    R.device.pid = pid;
    const unix = sh('cat /proc/net/unix | grep -i devtools');
    log('device', R.device, 'devtools sockets:', unix);
    const sock = (unix.match(/webview_devtools_remote_\d+/g) || []).find(s => s.endsWith('_' + pid)) || `webview_devtools_remote_${pid}`;
    adb(['forward', `tcp:${PORT}`, `localabstract:${sock}`]);
    let list;
    try { list = await getJson(`http://127.0.0.1:${PORT}/json/list`); } catch (e) { list = null; R.errors.push('no devtools: ' + e.message); }
    if (!list) {
      fs.writeFileSync(path.join(OUT, 'ui_dump_nodevtools.xml'), sh('uiautomator dump /sdcard/Download/av_ui.xml >/dev/null; cat /sdcard/Download/av_ui.xml; rm -f /sdcard/Download/av_ui.xml'));
      shot('nodevtools');
      exit = 4; return;
    }
    const page = list.find(p => p.type === 'page') || list[0];
    log('devtools page', page.url, page.title);
    await cdp(`ws://127.0.0.1:${PORT}/devtools/page/${page.id}`);
    snapshot = await js('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])))');
    fs.writeFileSync(path.join(OUT, 'localstorage_snapshot_keys.json'), JSON.stringify(Object.keys(JSON.parse(snapshot))));
    R.prefsBefore = await js('book.prefs');
    log('prefs before', R.prefsBefore);
    await js(HELPERS);
    await closeSheet();
    dpr = await js('devicePixelRatio');
    const vp = await js('({w:innerWidth,h:innerHeight})');
    const xml = sh('uiautomator dump /sdcard/Download/av_ui.xml >/dev/null; cat /sdcard/Download/av_ui.xml; rm -f /sdcard/Download/av_ui.xml');
    const m = xml.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (m) off = { x: +m[1], y: +m[2] };
    else off = { x: 0, y: Math.round(2340 - vp.h * dpr) };
    R.device.viewport = { ...vp, dpr, off, webviewBounds: m ? m.slice(1, 5).map(Number) : null };
    log('viewport', R.device.viewport);

    const level = await pickLevel();
    R.level = { index: level, arrows: await js('board.arrows.length'), n: await js('board.n') };
    log('level', R.level);

    // Enable sound + haptics through the real settings sheet (defaults: quiet=true, haptic=false).
    await openSettings();
    shot('settings-sheet-before');
    R.feedback.sound = await tapSetting('Sound effects', true);
    R.feedback.haptic = await tapSetting('Haptics', true);
    R.feedback.reducedOff = await tapSetting('Reduce motion', false);
    shot('settings-sheet-after');
    await doneSettings();
    R.feedback.prefs = await js('({quiet:book.prefs.quiet,haptic:book.prefs.haptic,reduced:book.prefs.reduced,vib:DeviceFeedback.hasVibrator(),caps:DeviceFeedback.capabilitiesJson()})');
    log('feedback prefs', R.feedback.prefs);
    R.feedback.devTimeStart = sh('date "+%Y-%m-%d %H:%M:%S"');

    for (const th of THEMES) {
      try { await playTheme(th, level); } catch (e) { R.errors.push(th + ': ' + e.message); log('ERR', th, e.message); await closeSheet().catch(() => {}); }
    }
    R.feedback.devTimeEnd = sh('date "+%Y-%m-%d %H:%M:%S"');
    R.feedback.wav = await js('window._wavStatus');
    R.feedback.audioCtx = await js('tone ? {state: tone.state, sampleRate: tone.sampleRate, baseLatency: tone.baseLatency} : null');
    R.feedback.capsAfter = await js('DeviceFeedback.capabilitiesJson()');
    fs.writeFileSync(path.join(OUT, 'dumpsys_audio.txt'), sh('dumpsys audio'));
    fs.writeFileSync(path.join(OUT, 'dumpsys_vibrator_manager.txt'), sh('dumpsys vibrator_manager'));
    fs.writeFileSync(path.join(OUT, 'dumpsys_audio_flinger.txt'), sh('dumpsys media.audio_flinger'));

    try { await motionPhase(level); } catch (e) { R.errors.push('motion: ' + e.message); log('ERR motion', e.message); }
    try { await sysMotionPhase(level); } catch (e) { R.errors.push('sysMotion: ' + e.message); log('ERR sysMotion', e.message); }
  } catch (e) {
    R.errors.push('fatal: ' + (e.stack || e.message)); log('FATAL', e.stack || e.message); exit = 1;
  } finally {
    restoreAnim();
    if (snapshot && ws) {
      try {
        // Block writes from unload/save handlers so the restored profile is what the next page load reads.
        await js(`(()=>{const o=JSON.parse(${JSON.stringify(snapshot)}); localStorage.clear(); for (const [k,v] of Object.entries(o)) localStorage.setItem(k,v); Storage.prototype.setItem=function(){}; Storage.prototype.removeItem=function(){}; Storage.prototype.clear=function(){}; location.reload(); return true;})()`).catch(() => {});
        await sleep(3500);
        await reconnect();
        R.restore.prefsAfter = await js('book.prefs');
        R.restore.storageEqualAfterReload = (await js('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])))')) === snapshot;
        log('restore prefs', R.restore.prefsAfter, 'storageEqualAfterReload', R.restore.storageEqualAfterReload);
      } catch (e) { R.errors.push('restore: ' + e.message); }
    }
    try { ws && ws.close(); } catch {}
    try { adb(['forward', '--remove', `tcp:${PORT}`]); } catch {}
    sh('input keyevent KEYCODE_HOME');
    R.finished = new Date().toISOString();
    fs.writeFileSync(path.join(OUT, 'and_visual_results.json'), JSON.stringify(R, null, 2));
    log('done exit', exit, 'errors', R.errors);
    process.exit(exit);
  }
})();
