#!/usr/bin/env node
// R002-09 AND-PERF: one complete physical-device performance session for Arrow Atlas.
// Run ONLY through the device slot:
//   node .work\swarm\slot.cjs device --tag AND-PERF --timeout 25 -- node research\r002\android\perf\session.cjs
// Env: SUSTAIN_MIN (default 9), PLAY_SEC (default 60). Raw output -> research\r002\android\perf\raw\
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ADB = path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), 'platform-tools', 'adb.exe');
const SERIAL = 'RZCW41A3NVZ';
const PKG = 'studio.arrowpuzzle.game';
const ACT = PKG + '/.MainActivity';
const OUT = path.join(__dirname, 'raw');
const SUSTAIN_MIN = Number(process.env.SUSTAIN_MIN || 9);
const PLAY_SEC = Number(process.env.PLAY_SEC || 60);

const log = [];
function note(s) { const line = new Date().toISOString() + ' ' + s; console.log(line); log.push(line); }
function adbRaw(args, { binary = false, timeout = 60000 } = {}) {
  return execFileSync(ADB, ['-s', SERIAL, ...args], { maxBuffer: 256 * 1024 * 1024, timeout, encoding: binary ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function sh(cmd, opts) {
  try { return adbRaw(['shell', cmd], opts); } catch (e) { note('SHELL-ERR ' + cmd + ' :: ' + String(e.message).slice(0, 300)); return (e.stdout || '').toString(); }
}
function save(name, data) { fs.writeFileSync(path.join(OUT, name), data); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function shot(name) {
  try { save(name + '.png', adbRaw(['exec-out', 'screencap', '-p'], { binary: true })); } catch (e) { note('screencap fail ' + e.message); }
}

function dumpUi() {
  let xml = '';
  try { xml = adbRaw(['exec-out', 'uiautomator', 'dump', '/dev/tty'], { timeout: 30000 }); } catch (e) { xml = (e.stdout || '').toString(); }
  if (!xml.includes('<hierarchy')) {
    sh('uiautomator dump /sdcard/andperf_ui.xml');
    xml = sh('cat /sdcard/andperf_ui.xml');
  }
  const nodes = [];
  const re = /<node ([^>]*?)\/?>/g; let m;
  while ((m = re.exec(xml))) {
    const at = {}; const ra = /([\w-]+)="([^"]*)"/g; let a;
    while ((a = ra.exec(m[1]))) at[a[1]] = a[2];
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(at.bounds || '');
    if (!b) continue;
    nodes.push({ text: at.text || '', desc: at['content-desc'] || '', cls: at.class || '', b: b.slice(1).map(Number) });
  }
  return { xml, nodes };
}
const lbl = n => (n.text + ' ' + n.desc).trim();
function tap(x, y) { sh(`input tap ${Math.round(x)} ${Math.round(y)}`); }
function tapNode(n) { tap((n.b[0] + n.b[2]) / 2, (n.b[1] + n.b[3]) / 2); }
function findNode(nodes, re) { return nodes.find(n => re.test(lbl(n)) && n.b[2] > n.b[0] && n.b[3] > n.b[1]); }

// Fit head-cell centre = origin + (idx-1)*s so that every arrow's head lies inside its accessibility bbox.
function fitAxis(items) {
  let best = null;
  for (let s = 20; s <= 260; s += 0.5) {
    let lo = -Infinity, hi = Infinity;
    for (const it of items) { lo = Math.max(lo, it.lo - (it.idx - 1) * s); hi = Math.min(hi, it.hi - (it.idx - 1) * s); }
    const slack = hi - lo;
    if (slack >= 0 && (!best || slack > best.slack)) best = { s, o: (lo + hi) / 2, slack };
  }
  return best;
}
function parseArrows(nodes) {
  const arrows = [];
  for (const n of nodes) {
    const m = /Arrow (\d+), (up|down|left|right), row (\d+), column (\d+)/.exec(lbl(n));
    if (m && n.b[2] > n.b[0] && n.b[3] > n.b[1]) arrows.push({ id: +m[1], dir: m[2], row: +m[3], col: +m[4], b: n.b });
  }
  return arrows;
}
function planTaps(arrows) {
  const fx = fitAxis(arrows.map(a => ({ idx: a.col, lo: a.b[0], hi: a.b[2] })));
  const fy = fitAxis(arrows.map(a => ({ idx: a.row, lo: a.b[1], hi: a.b[3] })));
  const pos = a => fx && fy ? [fx.o + (a.col - 1) * fx.s, fy.o + (a.row - 1) * fy.s] : [(a.b[0] + a.b[2]) / 2, (a.b[1] + a.b[3]) / 2];
  const cell = (fx && fy) ? (fx.s + fy.s) / 2 : 60;
  // conservative blocker count: other arrows whose bbox intersects the head ray
  const scored = arrows.map(a => {
    const [x, y] = pos(a); let hits = 0;
    for (const o of arrows) {
      if (o === a) continue;
      const [l, t, r, bt] = o.b; const e = cell * 0.25;
      const inX = x > l + e && x < r - e, inY = y > t + e && y < bt - e;
      if (a.dir === 'right' && inY && r > x + cell * 0.6) hits++;
      if (a.dir === 'left' && inY && l < x - cell * 0.6) hits++;
      if (a.dir === 'down' && inX && bt > y + cell * 0.6) hits++;
      if (a.dir === 'up' && inX && t < y - cell * 0.6) hits++;
    }
    return { a, x, y, hits };
  });
  scored.sort((p, q) => p.hits - q.hits);
  return { taps: scored, fx, fy };
}

function procStat(pid) {
  const s = sh(`cat /proc/${pid}/stat`).trim();
  const i = s.lastIndexOf(')'); if (i < 0) return null;
  const f = s.slice(i + 2).split(/\s+/); // f[0] = field 3 (state); utime=field 14, stime=15, threads=20, rss=24
  return { utime: +f[11], stime: +f[12], threads: +f[17], rssPages: +f[21] };
}
function pidOf() { return (sh(`pidof ${PKG}`).trim().split(/\s+/)[0]) || ''; }
function psWeb() { return sh('ps -A -o PID,PPID,USER,STIME,TIME,NAME | grep -E "arrowpuzzle|sandboxed_process|webview_zygote|chromium"'); }

function sample(tag, pid, extra = {}) {
  const t = Date.now();
  const gfx = sh(`dumpsys gfxinfo ${PKG}`);
  const mem = sh(`dumpsys meminfo ${PKG}`);
  const therm = sh('dumpsys thermalservice');
  const batt = sh('dumpsys battery');
  const st = procStat(pid);
  const ps = psWeb();
  const uptime = sh('cat /proc/uptime').trim();
  const freq = sh('for c in /sys/devices/system/cpu/cpu[0-9]*; do echo "$c $(cat $c/cpufreq/scaling_cur_freq 2>/dev/null) $(cat $c/cpufreq/scaling_max_freq 2>/dev/null)"; done');
  save(`${tag}-gfxinfo.txt`, gfx); save(`${tag}-meminfo.txt`, mem); save(`${tag}-thermal.txt`, therm);
  save(`${tag}-battery.txt`, batt); save(`${tag}-ps.txt`, ps); save(`${tag}-cpufreq.txt`, freq);
  return { tag, t, uptime, procStat: st, ...extra };
}

function collectFramestats(text, map) {
  const lines = text.split(/\r?\n/);
  let hdr = null, inData = false;
  for (const l of lines) {
    if (l.startsWith('---PROFILEDATA---')) { inData = !inData; hdr = null; continue; }
    if (!inData) continue;
    const parts = l.split(',').filter(x => x !== '');
    if (!hdr) { if (parts[0] === 'Flags') hdr = parts; continue; }
    if (parts.length < 10) continue;
    const o = {}; hdr.forEach((h, i) => { o[h] = Number(parts[i]); });
    if (!map.has(o.IntendedVsync)) map.set(o.IntendedVsync, o);
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const meta = { started: new Date().toISOString(), serial: SERIAL, pkg: PKG, act: ACT, sustainMin: SUSTAIN_MIN, playSec: PLAY_SEC, changes: [] };
  note('device ' + sh('getprop ro.product.model').trim() + ' sdk ' + sh('getprop ro.build.version.sdk').trim());
  meta.stayOnBefore = sh('settings get global stay_on_while_plugged_in').trim();
  meta.screenOffTimeout = sh('settings get system screen_off_timeout').trim();
  meta.batteryStart = sh('dumpsys battery');
  meta.displayMode = sh('dumpsys display | grep -E "mActiveModeId|mActiveRenderFrameRate|renderFrameRate" | head -5');
  meta.pkgInfo = sh(`dumpsys package ${PKG} | grep -E "versionName|versionCode|flags=|lastUpdateTime" | head -8`);
  sh('svc power stayon usb'); meta.changes.push('svc power stayon usb (was stay_on_while_plugged_in=' + meta.stayOnBefore + ')');
  sh('input keyevent KEYCODE_WAKEUP'); await sleep(600);
  meta.keyguard = sh('dumpsys window | grep -iE "mDreamingLockscreen|isKeyguardShowing|mShowingLockscreen|KeyguardShowing" | head -5');
  if (/=true/i.test(meta.keyguard)) { sh('wm dismiss-keyguard'); await sleep(800); meta.changes.push('wm dismiss-keyguard'); }

  try {
    // ---- 1. cold start x5 ----
    meta.coldStarts = [];
    for (let i = 0; i < 5; i++) {
      sh(`am force-stop --user 0 ${PKG}`); await sleep(2000);
      const out = sh(`am start -W --user 0 -n ${ACT}`);
      const g = k => { const m = new RegExp(k + ':\\s*(\\S+)').exec(out); return m ? m[1] : null; };
      const r = { i, LaunchState: g('LaunchState'), TotalTime: Number(g('TotalTime')), WaitTime: Number(g('WaitTime')), Status: g('Status'), raw: out };
      meta.coldStarts.push(r); note(`cold ${i} total=${r.TotalTime} wait=${r.WaitTime} state=${r.LaunchState}`);
      await sleep(3500);
      if (i === 0) shot('cold0-3.5s');
    }
    save('logcat-displayed.txt', sh(`logcat -d -v time | grep -E "Displayed ${PKG}|Fully drawn ${PKG}" | tail -20`));
    await sleep(1500);
    const pid = pidOf(); meta.pid = pid; note('pid ' + pid);
    meta.psAfterStart = psWeb();

    // ---- 2. prepare: dismiss dialogs, switch to Zen (unlimited lives) ----
    let ui = dumpUi(); save('ui-initial.xml', ui.xml); shot('initial');
    for (let k = 0; k < 4; k++) {
      const d = findNode(ui.nodes, /^(Skip tutorial|Start playing|Done|Close|Back|Next puzzle)$/);
      if (!d) break; note('dismiss ' + lbl(d)); tapNode(d); await sleep(900); ui = dumpUi();
    }
    const modeBtn = findNode(ui.nodes, /^(Classic|Zen|Daily|Adventure|Endless|Flow|Expert|Art|Time|Master)/i);
    meta.modeBefore = modeBtn ? lbl(modeBtn) : null;
    if (modeBtn && !/^Zen/i.test(lbl(modeBtn))) {
      tapNode(modeBtn); await sleep(900); ui = dumpUi();
      const z = findNode(ui.nodes, /^Zen/);
      if (z) { tapNode(z); await sleep(1200); meta.changes.push('in-app mode switched to Zen (from ' + meta.modeBefore + ')'); note('switched to zen'); }
      else note('zen option not found');
    }
    ui = dumpUi(); save('ui-board.xml', ui.xml); shot('board-start');
    note('arrows visible at start: ' + parseArrows(ui.nodes).length);

    // ---- 3. gameplay driver ----
    const stats = { taps: 0, dumps: 0, boardsCleared: 0, panels: [], fits: [] };
    const frames = new Map();
    const pollFrames = () => collectFramestats(sh(`dumpsys gfxinfo ${PKG} framestats`), frames);
    async function playFor(ms, pollEach) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const u = dumpUi(); stats.dumps++;
        const panelBtn = findNode(u.nodes, /^(Next puzzle|Continue in Zen mode|Play again|Retry puzzle|Skip tutorial|Start playing)$/);
        if (panelBtn) {
          stats.panels.push(lbl(panelBtn)); if (/Next puzzle/.test(lbl(panelBtn))) stats.boardsCleared++;
          tapNode(panelBtn); await sleep(1200); continue;
        }
        const arrows = parseArrows(u.nodes);
        if (!arrows.length) {
          const back = findNode(u.nodes, /^(Back|Close|Done)$/);
          if (back) { tapNode(back); await sleep(800); continue; }
          sh('input keyevent KEYCODE_BACK'); stats.panels.push('BACK-key'); await sleep(1000); continue;
        }
        const plan = planTaps(arrows);
        if (stats.fits.length < 40) stats.fits.push({ n: arrows.length, fx: plan.fx, fy: plan.fy });
        const take = plan.taps.slice(0, Math.max(3, Math.ceil(plan.taps.length / 3)));
        for (const p of take) {
          if (Date.now() >= end) break;
          tap(p.x, p.y); stats.taps++;
          await sleep(380);
          if (pollEach) pollFrames();
        }
      }
    }

    sh(`dumpsys gfxinfo ${PKG} reset`);
    const cpu0 = procStat(pid); const up0 = sh('cat /proc/uptime').trim();
    const t0 = Date.now();
    await playFor(PLAY_SEC * 1000, true);
    const t1 = Date.now();
    const cpu1 = procStat(pid); const up1 = sh('cat /proc/uptime').trim();
    pollFrames();
    save('play60-gfxinfo-summary.txt', sh(`dumpsys gfxinfo ${PKG}`));
    save('play60-framestats-last.txt', sh(`dumpsys gfxinfo ${PKG} framestats`));
    save('play60-meminfo.txt', sh(`dumpsys meminfo ${PKG}`));
    save('play60-top-threads.txt', sh(`top -b -H -n 1 -d 1 -p ${pid}`));
    save('play60-top.txt', sh(`top -b -n 3 -d 2 -p ${pid}`));
    save('play60-input-latency.txt', sh('dumpsys input | grep -iE -A3 "latency" | head -60'));
    shot('play60-end');
    meta.play = { wallMs: t1 - t0, cpu0, cpu1, up0, up1, stats: JSON.parse(JSON.stringify(stats)), framestatsUnique: frames.size };
    save('play60-frames.json', JSON.stringify([...frames.values()]));
    note(`play done taps=${stats.taps} dumps=${stats.dumps} frames=${frames.size} cleared=${stats.boardsCleared}`);

    // ---- 4. sustained run with 60-s samples ----
    meta.sustain = [sample('s00', pid, { minute: 0 })];
    for (let m = 1; m <= SUSTAIN_MIN; m++) {
      sh(`dumpsys gfxinfo ${PKG} reset`);
      const before = stats.taps;
      await playFor(54000, false);
      const s = sample('s' + String(m).padStart(2, '0'), pid, { minute: m, taps: stats.taps - before, cleared: stats.boardsCleared });
      meta.sustain.push(s);
      note(`minute ${m} taps=${s.taps} cpu=${JSON.stringify(s.procStat)}`);
      if (m === Math.ceil(SUSTAIN_MIN / 2)) shot('sustain-mid');
      const now = pidOf(); if (now !== pid) { note('PID CHANGED -> ' + now); meta.pidChanged = now; }
    }
    shot('sustain-end');
    meta.finalStats = stats;
    save('logcat-app.txt', sh(`logcat -d -v time --pid=${pid} | tail -400`));
    save('logcat-crash.txt', sh('logcat -d -b crash -v time | tail -100'));

    // ---- restore in-app mode ----
    if (meta.changes.some(c => c.startsWith('in-app mode')) && /^Classic/i.test(meta.modeBefore || '')) {
      let u = dumpUi(); const pb = findNode(u.nodes, /^(Back|Close|Done)$/); if (pb) { tapNode(pb); await sleep(1000); u = dumpUi(); }
      const mb = findNode(u.nodes, /^Zen/i);
      if (mb) { tapNode(mb); await sleep(900); u = dumpUi(); const c = findNode(u.nodes, /^Classic/); if (c) { tapNode(c); await sleep(900); meta.changes.push('in-app mode restored to Classic'); } }
    }
  } finally {
    sh(`settings put global stay_on_while_plugged_in ${meta.stayOnBefore || 0}`);
    meta.stayOnAfter = sh('settings get global stay_on_while_plugged_in').trim();
    meta.changes.push('restored stay_on_while_plugged_in=' + meta.stayOnAfter);
    sh('rm -f /sdcard/andperf_ui.xml');
    meta.finished = new Date().toISOString();
    meta.batteryEnd = sh('dumpsys battery');
    save('session-meta.json', JSON.stringify(meta, null, 2));
    save('session-log.txt', log.join('\n'));
  }
  require('./analyze.cjs').run(OUT);
}

module.exports = { collectFramestats };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
