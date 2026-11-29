#!/usr/bin/env node
// R002-09 AND-LIFE: physical Android lifecycle / persistence / reward exactly-once session.
// Run ONLY through the device slot:
//   node .work\swarm\slot.cjs device --tag AND-LIFE --timeout 25 -- node research\r002\android\lifecycle\and_life_session.cjs
// Drives the app with adb input taps; uses WebView DevTools (debug build) only to READ page state
// (book, state, element rectangles). Never writes app state through CDP.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const OUT = __dirname;
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const ADB = path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), 'platform-tools', 'adb.exe');
const SERIAL = 'RZCW41A3NVZ';
const PKG = 'studio.arrowpuzzle.game';
const ACT = PKG + '/.MainActivity';
const PORT = 9471;
const T0 = Date.now();
const results = { startedAt: new Date().toISOString(), steps: [], pids: [], errors: [] };
const logLines = [];
function log(...a) {
  const s = `[${((Date.now() - T0) / 1000).toFixed(1)}s] ` + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ');
  console.log(s); logLines.push(s);
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function adb(args, opts = {}) {
  try {
    return execFileSync(ADB, ['-s', SERIAL, ...args], { encoding: opts.buffer ? null : 'utf8', timeout: opts.timeout || 60000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const msg = (e.stdout ? e.stdout.toString() : '') + (e.stderr ? e.stderr.toString() : '') + ' ' + e.message;
    if (opts.allowFail) return opts.buffer ? Buffer.from(msg) : msg;
    throw new Error('adb ' + args.join(' ') + ' failed: ' + msg.slice(0, 400));
  }
}
const sh = (cmd, opts = {}) => adb(['shell', cmd], { allowFail: true, ...opts }).toString().trim();
let shotN = 0;
function shot(name) {
  const file = path.join(SHOTS, String(++shotN).padStart(2, '0') + '_' + name + '.png');
  try { fs.writeFileSync(file, adb(['exec-out', 'screencap', '-p'], { buffer: true })); log('screenshot', path.basename(file)); }
  catch (e) { log('screenshot failed', e.message); }
  return path.basename(file);
}
function pidof() { const p = sh('pidof ' + PKG); return /^\d+$/.test(p) ? Number(p) : null; }
function startApp() {
  const out = sh(`am start -W --user 0 -n ${ACT}`);
  const m = /TotalTime: (\d+)/.exec(out), lt = /LaunchState: (\w+)/.exec(out);
  return { totalTimeMs: m ? Number(m[1]) : null, launchState: lt ? lt[1] : null, raw: out.split(/\r?\n/).filter(l => /Status|LaunchState|TotalTime|WaitTime|Warning|Error/.test(l)) };
}
let runAsPrefix = null;
function runAs(cmd, opts = {}) { return adb(['exec-out', `${runAsPrefix} ${cmd}`], { allowFail: true, ...opts }); }

// ---------------- CDP (read-only evaluation) ----------------
let ws = null, msgId = 0; const pending = new Map(); const consoleErrors = [];
async function cdpConnect(pid) {
  if (ws) { try { ws.close(); } catch {} ws = null; }
  adb(['forward', '--remove', `tcp:${PORT}`], { allowFail: true });
  const deadline = Date.now() + 20000;
  let target = null, lastErr = '';
  while (Date.now() < deadline) {
    try {
      const sock = (sh('cat /proc/net/unix').match(new RegExp('@(webview_devtools_remote_' + pid + ')\\b')) || [])[1];
      if (!sock) throw Error('no devtools socket for pid ' + pid);
      adb(['forward', `tcp:${PORT}`, `localabstract:${sock}`]);
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = list.find(t => t.type === 'page' && /index\.html/.test(t.url));
      if (target) break;
      throw Error('no page target ' + JSON.stringify(list.map(t => t.url)));
    } catch (e) { lastErr = e.message; await sleep(700); }
  }
  if (!target) throw Error('CDP connect failed: ' + lastErr);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(Error('ws error')); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') consoleErrors.push({ pid, t: Date.now() - T0, ex: m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text });
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) consoleErrors.push({ pid, t: Date.now() - T0, type: m.params.type, args: m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300) });
  };
  await send('Runtime.enable');
  for (let i = 0; i < 40; i++) {
    const ok = await evalJs("typeof book==='object' && typeof state==='object' && !!state && document.readyState==='complete'").catch(() => false);
    if (ok) return true;
    await sleep(250);
  }
  throw Error('game not ready');
}
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++msgId; pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(Error('CDP timeout ' + method)); } }, 8000);
  });
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error('eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  return r.result?.result?.value;
}
const SNAP = `(() => {
  const led = book.ledger || {}; let ledSum = 0; for (const k in led) ledSum += Number(led[k].xp) || 0;
  const sess = book.sessions[sessionKey] || {};
  let ls = null; try { const raw = localStorage.getItem(storageKey); const d = JSON.parse(raw); ls = { gen: d.saveGeneration, xp: d.xp, len: raw.length }; } catch (e) { ls = String(e); }
  return { mode: book.mode, index, sessionKey, rules: board && board.rules, n: board && board.n, arrows: board && board.arrows.length,
    live: state ? state.live.filter(Boolean).length : null, status: state ? Engine.status(state) : null, lives: state && state.lives,
    paused: state && state.paused, historyLen: state ? state.history.length : null, savedAttempts: (sess.attempts || []).length, savedIndex: sess.index,
    xp: book.xp, ledgerCount: Object.keys(led).length, ledgerXpSum: ledSum, winKeys: Object.keys(led).filter(k => k.startsWith('win:')).length,
    winsCount: Object.keys(book.wins).length, achievements: Object.keys(book.achievements).length, gen: book.saveGeneration, ls,
    prefs: { theme: book.prefs.theme, quiet: book.prefs.quiet, haptic: book.prefs.haptic, reduced: book.prefs.reduced },
    tutorialDone: book.tutorialDone, sheetOpen: sheet.open, sheetTitle: sheet.open ? (by('sheetTitle') || {}).textContent : null,
    hidden: document.hidden, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, damaged: typeof damaged !== 'undefined' ? damaged : null };
})()`;
async function snap(label) {
  const s = await evalJs(SNAP);
  log('SNAP', label, s);
  return s;
}
// ---------------- geometry ----------------
let wv = null;
function webviewBounds() {
  const out = sh('dumpsys activity top');
  const lines = out.split(/\r?\n/);
  const i = lines.findIndex(l => /android\.webkit\.WebView\{/.test(l));
  if (i < 0) return null;
  const re = /\s(-?\d+),(-?\d+)-(-?\d+),(-?\d+)/;
  const m = re.exec(lines[i].slice(lines[i].indexOf('{')));
  if (!m) return null;
  let x = Number(m[1]), y = Number(m[2]);
  const indent = l => l.match(/^\s*/)[0].length;
  let cur = indent(lines[i]);
  const chain = [];
  for (let j = i - 1; j >= 0 && cur > 0; j--) {
    const ind = indent(lines[j]);
    if (ind < cur && lines[j].includes('{')) {
      const pm = re.exec(lines[j].slice(lines[j].indexOf('{')));
      if (!pm) break;
      chain.push(lines[j].trim().slice(0, 80));
      x += Number(pm[1]); y += Number(pm[2]); cur = ind;
      if (/DecorView/.test(lines[j])) break;
    }
  }
  return { left: x, top: y, right: x + Number(m[3]) - Number(m[1]), bottom: y + Number(m[4]) - Number(m[2]), src: lines[i].trim().slice(0, 160), chain };
}
async function geometry() {
  wv = webviewBounds() || { left: 0, top: 0, right: 1080, bottom: 2340, fallback: true };
  const g = await evalJs('({vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio})');
  wv.dpr = g.dpr; wv.vw = g.vw; wv.vh = g.vh;
  wv.check = { widthPx: wv.right - wv.left, cssWidthPx: Math.round(g.vw * g.dpr), heightPx: wv.bottom - wv.top, cssHeightPx: Math.round(g.vh * g.dpr) };
  log('webview geometry', wv);
}
function toDev(cx, cy) { return [Math.round(wv.left + cx * wv.dpr), Math.round(wv.top + cy * wv.dpr)]; }
function tapCss(cx, cy) { const [x, y] = toDev(cx, cy); sh(`input tap ${x} ${y}`); return [x, y]; }
async function rectOf(expr) {
  return evalJs(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height}; })()`);
}
async function sheetButtons() {
  return evalJs(`sheet.open ? [...sheet.querySelectorAll('button')].map(b => b.textContent) : []`);
}
async function tapButton(text) {
  const r = await rectOf(`[...sheet.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)})`);
  if (!r) return false;
  log('tap button', text, tapCss(r.x, r.y)); await sleep(900); return true;
}
async function clearSheets(prefer = ['Resume', 'Next puzzle', 'Start playing', 'Skip tutorial', 'Done']) {
  for (let k = 0; k < 6; k++) {
    const btns = await sheetButtons();
    if (!btns.length) return true;
    const pick = prefer.find(p => btns.includes(p));
    log('sheet open with buttons', btns, 'pick', pick);
    if (!pick) return false;
    await tapButton(pick);
  }
  return !(await sheetButtons()).length;
}
const TAPPOINT = id => `((id) => {
  const pts = arrowVisualPts(id), M = svg.getScreenCTM(), vw = innerWidth, vh = innerHeight, c = [];
  for (let i = pts.length - 1; i >= 0; i--) { c.push(pts[i]); if (i > 0) { const a = pts[i-1], b = pts[i]; c.push([(a[0]+b[0])/2, (a[1]+b[1])/2]); } }
  for (const [x, y] of c) {
    const cx = M.a*x + M.c*y + M.e, cy = M.b*x + M.d*y + M.f;
    if (cx < 6 || cy < 6 || cx > vw - 6 || cy > vh - 6) continue;
    const el = document.elementFromPoint(cx, cy); if (!el || !(el === svg || svg.contains(el))) continue;
    if (resolveTouch(cx, cy).id === id) return {cx, cy};
  }
  return null; })(${id})`;
async function clearArrows() {
  return evalJs(`board.rules === 2 ? null : board.arrows.map((_, i) => i).filter(i => state.live[i] && board.blockers[i].every(b => !state.live[b]))`);
}
async function solveByTaps(stopBeforeLast) {
  const taps = [];
  for (let guard = 0; guard < 80; guard++) {
    const s = await evalJs('({live: state.live.filter(Boolean).length, status: Engine.status(state), sheet: sheet.open, rules: board.rules})');
    if (s.rules === 2) throw Error('rules-2 board: tap solver not implemented');
    if (s.status !== 'playing') return { taps, status: s.status };
    if (s.sheet) { await clearSheets(); continue; }
    if (stopBeforeLast && s.live === 1) return { taps, status: 'one-left' };
    const ids = await clearArrows();
    let done = false;
    for (const id of ids) {
      const p = await evalJs(TAPPOINT(id));
      if (!p) continue;
      const dev = tapCss(p.cx, p.cy);
      let ok = false;
      for (let w = 0; w < 40; w++) { await sleep(75); const l = await evalJs('state.live.filter(Boolean).length'); if (l < s.live) { ok = true; break; } }
      taps.push({ id, dev, ok });
      if (ok) { done = true; await sleep(250); break; }
    }
    if (!done) throw Error('no tappable clear arrow; clear=' + JSON.stringify(ids));
  }
  throw Error('solve guard exceeded');
}
async function finalTapThen(after) {
  const ids = await clearArrows();
  let p = null, id = -1;
  for (const i of ids) { p = await evalJs(TAPPOINT(i)); if (p) { id = i; break; } }
  if (!p) throw Error('no tap point for last arrow');
  const dev = toDev(p.cx, p.cy);
  const tTap = Date.now();
  const child = spawn(ADB, ['-s', SERIAL, 'shell', `input tap ${dev[0]} ${dev[1]}`]);
  let wonAt = null;
  for (let w = 0; w < 200; w++) {
    const st = await evalJs('Engine.status(state)').catch(() => null);
    if (st === 'won') { wonAt = Date.now(); break; }
    await sleep(15);
  }
  const inMem = wonAt ? await evalJs(SNAP).catch(e => String(e)) : null;
  const tAfter = Date.now();
  const afterRes = await after();
  await new Promise(r => { if (child.exitCode !== null) r(); else child.on('exit', r); });
  return { id, dev, wonAfterMs: wonAt ? wonAt - tTap : null, afterStartedMsAfterWon: wonAt ? tAfter - wonAt : null, inMemoryAtWin: inMem, afterRes };
}
// ---------------- disk (read-only) ----------------
function diskState(label) {
  const res = { label };
  try {
    const files = runAs('find . -type f').toString();
    res.files = files.split(/\r?\n/).filter(f => /Local Storage|shared_prefs/.test(f));
    const gens = [], xps = [];
    for (const f of res.files.filter(f => /Local Storage\/leveldb\/.*\.(log|ldb)$/.test(f))) {
      const buf = runAs(`cat '${f.replace(/'/g, "'\\''")}'`, { buffer: true });
      for (const text of [buf.toString('latin1'), buf.toString('utf16le'), buf.subarray(1).toString('utf16le')]) {
        for (const m of text.matchAll(/"saveGeneration":(\d+)/g)) gens.push(Number(m[1]));
        for (const m of text.matchAll(/"xp":(\d+),"/g)) xps.push(Number(m[1]));
      }
    }
    res.maxGenOnDisk = gens.length ? Math.max(...gens) : null;
    res.genCount = gens.length;
    res.xpValuesOnDisk = [...new Set(xps)].sort((a, b) => a - b).slice(-6);
    res.lsDir = runAs("ls -la 'app_webview/Default/Local Storage/leveldb'").toString().trim().split(/\r?\n/);
    res.sharedPrefs = runAs('ls -la shared_prefs').toString().trim().split(/\r?\n/);
  } catch (e) { res.error = e.message; }
  log('DISK', label, { maxGenOnDisk: res.maxGenOnDisk, genCount: res.genCount, xpTail: res.xpValuesOnDisk, err: res.error });
  return res;
}
function step(name, data) { results.steps.push({ name, t: ((Date.now() - T0) / 1000).toFixed(1), ...data }); }
async function relaunch(label) {
  const before = pidof();
  const st = startApp();
  await sleep(2500);
  const pid = pidof();
  if (pid && !results.pids.includes(pid)) results.pids.push(pid);
  await cdpConnect(pid);
  await sleep(800);
  const s = await snap(label);
  const img = shot(label);
  return { pidBefore: before, pid, start: st, snap: s, img };
}
async function killHard(pid) { return sh(`${runAsPrefix} kill -9 ${pid}`); }

async function main() {
  const pre = {
    date: sh('date'), model: sh('getprop ro.product.model'), sdk: sh('getprop ro.build.version.sdk'),
    pkg: sh(`dumpsys package ${PKG} | grep -E "versionName|versionCode|pkgFlags|lastUpdateTime" | head -6`),
    accel: sh('settings get system accelerometer_rotation'), userRot: sh('settings get system user_rotation'),
    wake: sh('dumpsys power | grep -E "mWakefulness=" | head -1'),
    keyguard: sh('dumpsys window | grep -iE "mDreamingLockscreen|isKeyguardShowing|mShowingLockscreen|KeyguardShowing" | head -4'),
    logcatStart: sh("date '+%m-%d %H:%M:%S.000'")
  };
  results.preflight = pre;
  log('preflight', pre);
  for (const p of [`run-as ${PKG} --user 0`, `run-as --user 0 ${PKG}`, `run-as ${PKG}`]) {
    const o = adb(['exec-out', `${p} id`], { allowFail: true }).toString();
    log('run-as probe', p, o.trim().slice(0, 120));
    if (/^uid=\d+/.test(o.trim())) { runAsPrefix = p; break; }
  }
  if (!runAsPrefix) throw Error('run-as unavailable');
  if (!/Awake/.test(pre.wake)) { sh('input keyevent KEYCODE_WAKEUP'); await sleep(800); sh('wm dismiss-keyguard'); await sleep(800); }

  // 1. force-stop + cold start
  sh(`am force-stop --user 0 ${PKG}`); await sleep(1200);
  results.diskBefore = diskState('before-cold-start');
  const cold = await relaunch('cold_start');
  await geometry();
  step('cold-start', { start: cold.start, pid: cold.pid, snap: cold.snap, geometry: wv, img: cold.img });
  const cleared = await clearSheets();
  const s0 = await snap('ready');
  step('initial-ready', { clearedSheets: cleared, snap: s0, img: shot('ready') });

  if (s0.status === 'playing' && s0.rules !== 2 && s0.live > 2) {
    const ids = await clearArrows();
    for (const id of ids) { const p = await evalJs(TAPPOINT(id)); if (p) { tapCss(p.cx, p.cy); break; } }
    await sleep(1200);
  }
  const sMid = await snap('after-one-move');
  shot('after_one_move');

  // 2. HOME then reopen
  try {
    const pidA = pidof();
    sh('input keyevent KEYCODE_HOME'); await sleep(2000);
    const img1 = shot('home_launcher');
    const r = await relaunch('home_reopen');
    await clearSheets();
    const s = await snap('home_reopen_resumed');
    step('home-reopen', { pidBefore: pidA, pidAfter: r.pid, samePid: r.pid === pidA, start: r.start, before: sMid, after: r.snap, afterResume: s,
      kept: s.index === sMid.index && s.live === sMid.live && s.xp === sMid.xp && s.historyLen === sMid.historyLen, imgs: [img1, r.img] });
  } catch (e) { results.errors.push('home: ' + e.message); log('home error', e.message); }
  // 3. am kill in background (process death)
  try {
    const b = await snap('pre-bg-kill');
    const pidA = pidof();
    sh('input keyevent KEYCODE_HOME'); await sleep(2000);
    const killOut = sh(`am kill --user 0 ${PKG}`); await sleep(1500);
    const pidGone = pidof();
    const disk = diskState('after-bg-kill');
    const r = await relaunch('bg_kill_reopen');
    const sheetAtOpen = r.snap.sheetTitle;
    await clearSheets();
    const s = await snap('bg_kill_resumed');
    step('background-am-kill', { pidBefore: pidA, killOut, pidAfterKill: pidGone, pidNew: r.pid, start: r.start, before: b, afterOpen: r.snap, sheetAtOpen, afterResume: s, disk,
      kept: s.index === b.index && s.live === b.live && s.xp === b.xp && s.historyLen === b.historyLen, img: r.img });
  } catch (e) { results.errors.push('bgkill: ' + e.message); log('bgkill error', e.message); }

  // 4. settings persistence across process death
  let P0 = null;
  const themeNames = { light: 'Paper', night: 'Night', contrast: 'High contrast', neon: 'Neon', pastel: 'Pastel', nature: 'Nature' };
  async function openSettings() {
    const r = await rectOf(`by('settings')`); tapCss(r.x, r.y); await sleep(1000);
    return evalJs(`sheet.open && by('sheetTitle').textContent`);
  }
  const labelInput = prefix => `[...by('sheetContent').querySelectorAll('label')].find(l => l.textContent.startsWith(${JSON.stringify(prefix)}))?.querySelector('input')`;
  async function toggleCheck(prefix) {
    const r = await rectOf(labelInput(prefix));
    if (!r) return null; await sleep(300);
    const r2 = await rectOf(labelInput(prefix));
    tapCss(r2.x, r2.y); await sleep(600);
    return evalJs(`${labelInput(prefix)}.checked`);
  }
  async function chooseTheme(name) {
    await rectOf(`by('sheetContent').querySelector('select')`);
    await sleep(300);
    const r2 = await rectOf(`by('sheetContent').querySelector('select')`);
    tapCss(r2.x, r2.y); await sleep(1200);
    sh('uiautomator dump /sdcard/and_life_ui.xml', { timeout: 30000 });
    const xml = sh('cat /sdcard/and_life_ui.xml'); sh('rm -f /sdcard/and_life_ui.xml');
    const m = new RegExp('text="' + name + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"').exec(xml);
    if (!m) { log('theme option not found in popup; xml len', xml.length); sh('input keyevent KEYCODE_BACK'); await sleep(700); return false; }
    sh(`input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); await sleep(900);
    return evalJs('book.prefs.theme');
  }
  try {
    await clearSheets();
    P0 = (await snap('settings-before')).prefs;
    const title = await openSettings();
    shot('settings_open');
    const targetTheme = P0.theme === 'night' ? 'pastel' : 'night';
    const changed = {
      sound: await toggleCheck('Sound effects'),
      haptic: await toggleCheck('Haptics'),
      reduced: await toggleCheck('Reduce motion'),
      theme: await chooseTheme(themeNames[targetTheme])
    };
    shot('settings_changed');
    await tapButton('Done');
    const P1s = await snap('settings-after-change');
    sh('input keyevent KEYCODE_HOME'); await sleep(2000);
    sh(`am kill --user 0 ${PKG}`); await sleep(1500);
    const pidGone = pidof();
    const disk = diskState('after-settings-kill');
    const r = await relaunch('settings_after_kill');
    await clearSheets();
    const P2s = await snap('settings-after-reopen');
    step('settings-persistence', { title, P0, changedUiValues: changed, P1: P1s.prefs, P2: P2s.prefs, pidGone, disk,
      survived: JSON.stringify(P1s.prefs) === JSON.stringify(P2s.prefs), changedFromP0: JSON.stringify(P0) !== JSON.stringify(P1s.prefs), img: r.img });
  } catch (e) { results.errors.push('settings: ' + e.message); log('settings error', e.message); }
  async function restoreSettings(tag) {
    if (!P0) return;
    try {
      await clearSheets();
      const cur = (await snap('restore-check-' + tag)).prefs;
      if (JSON.stringify(cur) === JSON.stringify(P0)) return step('settings-restore-' + tag, { restored: true, already: true });
      await openSettings();
      if (cur.quiet !== P0.quiet) await toggleCheck('Sound effects');
      if (cur.haptic !== P0.haptic) await toggleCheck('Haptics');
      if (cur.reduced !== P0.reduced) await toggleCheck('Reduce motion');
      if (cur.theme !== P0.theme) await chooseTheme(themeNames[P0.theme]);
      await tapButton('Done');
      const after = (await snap('settings-restored')).prefs;
      step('settings-restore-' + tag, { restored: JSON.stringify(after) === JSON.stringify(P0), after, P0 });
    } catch (e) { results.errors.push('restore: ' + e.message); }
  }
  await restoreSettings('1');

  // 5. rewards exactly-once
  async function winScenario(name, afterFn) {
    try {
      await clearSheets();
      const s = await snap(name + '-start');
      if (s.status !== 'playing' || s.rules === 2) { step(name, { skipped: 'board not playable rules-1', snap: s }); return null; }
      const solve = await solveByTaps(true);
      const pre = await snap(name + '-before-final');
      shot(name + '_before_final');
      const pidA = pidof();
      const fin = await finalTapThen(() => afterFn(pidA));
      await sleep(1500);
      const pidAfter = pidof();
      const disk = diskState(name + '-after-kill');
      const r1 = await relaunch(name + '_reopen1');
      await sleep(1500);
      const r1b = await snap(name + '-reopen1-settled');
      shot(name + '_reopen1_settled');
      sh(`am force-stop --user 0 ${PKG}`); await sleep(1200);
      const r2 = await relaunch(name + '_reopen2');
      const winKey = 'win:' + pre.sessionKey + '/' + pre.index;
      const hasWin = await evalJs(`!!book.ledger[${JSON.stringify(winKey)}] && JSON.stringify(book.ledger[${JSON.stringify(winKey)}])`);
      const res = { tapsBeforeFinal: solve.taps.length, pre, final: fin, pidA, pidAfterKill: pidAfter, disk, reopen1: r1.snap, reopen1Settled: r1b, reopen2: r2.snap, winKey, winLedgerEntryAfterReopen2: hasWin,
        xpDelta1: r1b.xp - pre.xp, xpDelta2: r2.snap.xp - pre.xp, inMemXpDelta: fin.inMemoryAtWin && typeof fin.inMemoryAtWin === 'object' ? fin.inMemoryAtWin.xp - pre.xp : null,
        ledgerDelta1: r1b.ledgerXpSum - pre.ledgerXpSum, ledgerDelta2: r2.snap.ledgerXpSum - pre.ledgerXpSum,
        xpMinusLedger: { pre: pre.xp - pre.ledgerXpSum, r1: r1b.xp - r1b.ledgerXpSum, r2: r2.snap.xp - r2.snap.ledgerXpSum } };
      step(name, res);
      log('RESULT', name, { inMemXpDelta: res.inMemXpDelta, xpDelta1: res.xpDelta1, xpDelta2: res.xpDelta2, winLedger: !!hasWin, statusReopen1: r1b.status });
      return res;
    } catch (e) { results.errors.push(name + ': ' + e.message); log(name, 'error', e.message); return null; }
  }
  await winScenario('W1_kill9_immediate', async pid => ({ kill: await killHard(pid), at: Date.now() - T0 }));
  await winScenario('W2_home_then_amkill', async () => { sh('input keyevent KEYCODE_HOME'); await sleep(1500); return { kill: sh(`am kill --user 0 ${PKG}`) }; });
  if (Date.now() - T0 < 14 * 60000) {
    await winScenario('W3_wait8s_kill9', async pid => { await sleep(8000); return { kill: await killHard(pid) }; });
  }

  // 6. rotation
  try {
    await clearSheets();
    const accel0 = sh('settings get system accelerometer_rotation'), rot0 = sh('settings get system user_rotation');
    const pidA = pidof(); const b = await snap('pre-rotate');
    sh('settings put system accelerometer_rotation 0'); sh('settings put system user_rotation 1'); await sleep(2500);
    const img = shot('landscape');
    let land = null; try { land = await snap('landscape'); } catch (e) { land = String(e); }
    const pidL = pidof();
    sh('settings put system user_rotation 0'); await sleep(2000);
    sh(`settings put system user_rotation ${/^\d+$/.test(rot0) ? rot0 : 0}`);
    sh(`settings put system accelerometer_rotation ${/^\d+$/.test(accel0) ? accel0 : 1}`); await sleep(1500);
    const back = await snap('post-rotate');
    const img2 = shot('portrait_back');
    step('rotation', { accel0, rot0, restored: { accel: sh('settings get system accelerometer_rotation'), rot: sh('settings get system user_rotation') },
      pidBefore: pidA, pidLandscape: pidL, before: b, landscape: land, back, imgs: [img, img2],
      kept: back.index === b.index && back.live === b.live && back.xp === b.xp });
  } catch (e) { results.errors.push('rotation: ' + e.message); }

  // 7. screen off / on
  try {
    const b = await snap('pre-screen-off'); const pidA = pidof();
    sh('input keyevent KEYCODE_SLEEP'); await sleep(2500);
    const offState = { wake: sh('dumpsys power | grep -E "mWakefulness=" | head -1') };
    try { offState.snap = await snap('screen-off'); } catch (e) { offState.snap = String(e); }
    sh('input keyevent KEYCODE_WAKEUP'); await sleep(1200);
    const kg = sh('dumpsys window | grep -iE "isKeyguardShowing|mShowingLockscreen|KeyguardShowing" | head -3');
    sh('wm dismiss-keyguard'); await sleep(1500);
    const img = shot('screen_on');
    const after = await snap('screen-on');
    await clearSheets();
    const resumed = await snap('screen-on-resumed');
    step('screen-off-on', { pidBefore: pidA, pidAfter: pidof(), before: b, offState, keyguardAfterWake: kg, after, resumed, img,
      kept: resumed.index === b.index && resumed.live === b.live && resumed.xp === b.xp });
  } catch (e) { results.errors.push('screen: ' + e.message); }
  await restoreSettings('final');
}

(async () => {
  let code = 0;
  try { await main(); } catch (e) { code = 1; results.errors.push('fatal: ' + e.stack); log('FATAL', e.stack); }
  finally {
    try { if (ws) ws.close(); } catch {}
    adb(['forward', '--remove', `tcp:${PORT}`], { allowFail: true });
    const pf = results.preflight || {};
    if (/^\d+$/.test(pf.accel || '') && sh('settings get system accelerometer_rotation') !== pf.accel) sh('settings put system accelerometer_rotation ' + pf.accel);
    if (/^\d+$/.test(pf.userRot || '') && sh('settings get system user_rotation') !== pf.userRot) sh('settings put system user_rotation ' + pf.userRot);
    results.finalSettings = { accel: sh('settings get system accelerometer_rotation'), userRot: sh('settings get system user_rotation') };
    try {
      const since = (pf.logcatStart || '').trim();
      const all = adb(['logcat', '-d', '-v', 'threadtime', ...(since ? ['-T', since] : [])], { allowFail: true, timeout: 60000 }).toString();
      fs.writeFileSync(path.join(OUT, 'logcat_window.txt'), all);
      const per = {};
      for (const pid of results.pids) {
        const t = adb(['logcat', '-d', '-v', 'threadtime', `--pid=${pid}`, ...(since ? ['-T', since] : [])], { allowFail: true }).toString();
        fs.writeFileSync(path.join(OUT, `logcat_pid_${pid}.txt`), t);
        per[pid] = { lines: t.split(/\n/).length, fatalOrExc: (t.match(/FATAL EXCEPTION|AndroidRuntime: |ANR in|Exception/g) || []).length, chromiumConsoleErr: (t.match(/chromium.*(Uncaught|ERROR)/g) || []).length };
      }
      const lines = all.split(/\n/);
      results.logcat = { per, windowLines: lines.length,
        fatalOrAnr: lines.filter(l => /FATAL EXCEPTION|ANR in|am_anr|am_crash|Fatal signal|tombstone/.test(l) && (l.includes(PKG) || results.pids.some(p => l.includes(' ' + p + ' ')))).slice(0, 40),
        appProcLines: lines.filter(l => l.includes(PKG) && /am_proc|Killing|died|Start proc|am_kill|force stop|Force stopping/i.test(l)).slice(0, 80) };
    } catch (e) { results.errors.push('logcat: ' + e.message); }
    results.consoleErrors = consoleErrors;
    results.durationSec = (Date.now() - T0) / 1000;
    fs.writeFileSync(path.join(OUT, 'results_and_life.json'), JSON.stringify(results, null, 2));
    fs.writeFileSync(path.join(OUT, 'session_log.txt'), logLines.join('\n'));
    log('done', { errors: results.errors.length, durationSec: results.durationSec });
    process.exit(code);
  }
})();
