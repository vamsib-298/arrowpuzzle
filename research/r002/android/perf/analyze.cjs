#!/usr/bin/env node
// R002-09 AND-PERF analysis of the raw dumps written by session.cjs (no device access).
//   node research\r002\android\perf\analyze.cjs   -> research\r002\android\perf\results.json
'use strict';
const fs = require('fs');
const path = require('path');

const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p / 100 * s.length) - 1))]; };
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const dist = a => ({ n: a.length, p50: r2(pct(a, 50)), p90: r2(pct(a, 90)), p95: r2(pct(a, 95)), p99: r2(pct(a, 99)), max: r2(a.length ? Math.max(...a) : null), mean: r2(a.length ? a.reduce((x, y) => x + y, 0) / a.length : null) });

function gfxSummary(t) {
  // Only the first (app) section before per-window "Profile data" / framestats
  const num = re => { const m = re.exec(t); return m ? Number(m[1]) : null; };
  const out = {
    totalFrames: num(/Total frames rendered:\s*(\d+)/),
    janky: num(/Janky frames:\s*(\d+)/),
    jankyPct: num(/Janky frames:\s*\d+\s*\(([\d.]+)%\)/),
    jankyLegacy: num(/Janky frames \(legacy\):\s*(\d+)/),
    p50: num(/^50th percentile:\s*(\d+)ms/m), p90: num(/^90th percentile:\s*(\d+)ms/m),
    p95: num(/^95th percentile:\s*(\d+)ms/m), p99: num(/^99th percentile:\s*(\d+)ms/m),
    missedVsync: num(/Number Missed Vsync:\s*(\d+)/), highInputLatency: num(/Number High input latency:\s*(\d+)/),
    slowUi: num(/Number Slow UI thread:\s*(\d+)/), slowBitmap: num(/Number Slow bitmap uploads:\s*(\d+)/),
    slowDraw: num(/Number Slow issue draw commands:\s*(\d+)/), deadlineMissed: num(/Number Frame deadline missed:\s*(\d+)/),
    gpuP50: num(/50th gpu percentile:\s*(\d+)ms/), gpuP90: num(/90th gpu percentile:\s*(\d+)ms/),
    gpuP95: num(/95th gpu percentile:\s*(\d+)ms/), gpuP99: num(/99th gpu percentile:\s*(\d+)ms/),
  };
  const h = /HISTOGRAM:\s*([^\n]+)/.exec(t);
  if (h) {
    const buckets = [...h[1].matchAll(/(\d+)ms=(\d+)/g)].map(m => [Number(m[1]), Number(m[2])]);
    const tot = buckets.reduce((s, b) => s + b[1], 0);
    // bucket "Xms" counts frames with duration <= X ms (upper bound) per HWUI FrameInfoVisualizer/JankTracker
    const over = lim => buckets.filter(b => b[0] > lim).reduce((s, b) => s + b[1], 0);
    out.histogram = { frames: tot, overBucket9ms: over(9), overBucket17ms: over(17), overBucket34ms: over(34), maxBucketMs: (buckets.filter(b => b[1] > 0).pop() || [null])[0] };
  }
  return out;
}

function meminfo(t) {
  const num = re => { const m = re.exec(t); return m ? Number(m[1]) : null; };
  return {
    totalPssKiB: num(/TOTAL PSS:\s*(\d+)/) ?? num(/^\s*TOTAL\s+(\d+)/m),
    totalRssKiB: num(/TOTAL RSS:\s*(\d+)/),
    javaHeapKiB: num(/Java Heap:\s*(\d+)/), nativeHeapKiB: num(/Native Heap:\s*(\d+)/),
    graphicsKiB: num(/Graphics:\s*(\d+)/), codeKiB: num(/Code:\s*(\d+)/), webViews: num(/WebViews:\s*(\d+)/), views: num(/Views:\s*(\d+)/),
  };
}
function thermal(t) {
  const st = /Thermal Status:\s*(\d+)/.exec(t);
  const sec = t.split(/Current temperatures from HAL:/)[1] || '';
  const body = sec.split(/\n\S/)[0];
  const temps = {};
  for (const m of body.matchAll(/mValue=([-\d.]+), mType=(-?\d+), mName=([^,]+), mStatus=(\d+)/g)) temps[m[3]] = Number(m[1]);
  return { status: st ? Number(st[1]) : null, temps };
}
const battTemp = t => { const m = /temperature:\s*(\d+)/.exec(t); return m ? Number(m[1]) / 10 : null; };
function psTimes(t, appPid) {
  const rows = t.split(/\r?\n/).filter(Boolean).map(l => l.trim().split(/\s+/)).filter(r => /^\d+$/.test(r[0]));
  const sec = s => { const p = s.split(':').map(Number); return p.reduce((a, b) => a * 60 + b, 0); };
  return rows.map(r => ({ pid: Number(r[0]), user: r[2], cpuSec: sec(r[4]), name: r.slice(5).join(' ') }));
}
function cpufreq(t) {
  return t.split(/\r?\n/).filter(Boolean).map(l => { const p = l.trim().split(/\s+/); return { cpu: p[0].split('/').pop(), cur: Number(p[1]), max: Number(p[2]) }; });
}

function run(dir) {
  dir = dir || path.join(__dirname, 'raw');
  const rd = f => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
  const meta = JSON.parse(rd('session-meta.json') || '{}');
  const res = { generated: new Date().toISOString(), meta: { started: meta.started, finished: meta.finished, pid: meta.pid, changes: meta.changes, modeBefore: meta.modeBefore, displayMode: meta.displayMode, keyguard: meta.keyguard } };

  const cs = (meta.coldStarts || []);
  res.coldStart = { runs: cs.map(c => ({ i: c.i, LaunchState: c.LaunchState, TotalTime: c.TotalTime, WaitTime: c.WaitTime })),
    TotalTime: dist(cs.map(c => c.TotalTime).filter(Number.isFinite)), WaitTime: dist(cs.map(c => c.WaitTime).filter(Number.isFinite)) };

  // ---- framestats (deduplicated by IntendedVsync, polled during the 60-s play) ----
  const frames = JSON.parse(rd('play60-frames.json') || '[]');
  const ok = frames.filter(f => f.Flags === 0 && f.FrameCompleted > f.IntendedVsync);
  const ms = ns => ns / 1e6;
  const dur = ok.map(f => ms(f.FrameCompleted - f.IntendedVsync));
  const interval = ok.map(f => ms(f.FrameInterval || 0)).filter(x => x > 0);
  const deadlineBudget = ok.map(f => ms((f.FrameDeadline || 0) - f.IntendedVsync)).filter(x => x > 0);
  const missedDeadline = ok.filter(f => f.FrameDeadline && f.FrameCompleted > f.FrameDeadline).length;
  const uiThread = ok.map(f => ms(f.SyncQueued - f.IntendedVsync));
  const render = ok.map(f => ms(f.FrameCompleted - f.SyncStart));
  const gpu = ok.filter(f => f.GpuCompleted > 0).map(f => ms(f.GpuCompleted - f.IssueDrawCommandsStart));
  const inputFr = ok.filter(f => f.InputEventId && f.HandleInputStart > 0);
  const inputProxy = inputFr.map(f => ms(f.FrameCompleted - f.HandleInputStart));
  const vs = ok.map(f => f.IntendedVsync).sort((a, b) => a - b);
  res.framestats = {
    note: 'HWUI framestats of the app window (UI thread + RenderThread incl. the WebView draw functor). Polled after every tap and de-duplicated by IntendedVsync; frames older than the 120-frame ring between polls are lost. Frame time = FrameCompleted - IntendedVsync.',
    framesTotalRows: frames.length, framesValid: ok.length, flaggedSkipped: frames.length - ok.length,
    spanSec: vs.length ? r2((vs[vs.length - 1] - vs[0]) / 1e9) : null,
    frameTimeMs: dist(dur),
    pctOver8_33: r2(100 * dur.filter(d => d > 8.33).length / (dur.length || 1)),
    pctOver16_7: r2(100 * dur.filter(d => d > 16.67).length / (dur.length || 1)),
    over33ms: dur.filter(d => d > 33.3).length,
    missedOwnFrameDeadline: missedDeadline, pctMissedOwnFrameDeadline: r2(100 * missedDeadline / (ok.length || 1)),
    frameIntervalMs: dist(interval), deadlineBudgetMs: dist(deadlineBudget),
    uiThreadMs_IntendedVsyncToSyncQueued: dist(uiThread), renderThreadMs_SyncStartToFrameCompleted: dist(render),
    gpuMs_IssueDrawToGpuCompleted: dist(gpu),
    inputFrames: inputFr.length, inputProxyMs_HandleInputStartToFrameCompleted: dist(inputProxy),
  };

  res.play60 = { gfxinfo: gfxSummary(rd('play60-gfxinfo-summary.txt')), meminfo: meminfo(rd('play60-meminfo.txt')), driver: meta.play ? { wallMs: meta.play.wallMs, taps: meta.play.stats.taps, uiDumps: meta.play.stats.dumps, boardsCleared: meta.play.stats.boardsCleared, panels: meta.play.stats.panels } : null };
  if (meta.play && meta.play.cpu0 && meta.play.cpu1) {
    const ticks = (meta.play.cpu1.utime + meta.play.cpu1.stime) - (meta.play.cpu0.utime + meta.play.cpu0.stime);
    const wall = Number(meta.play.up1.split(' ')[0]) - Number(meta.play.up0.split(' ')[0]);
    res.play60.cpu = { appTicks: ticks, wallSec: r2(wall), appCpuPctOfOneCore: r2(100 * (ticks / 100) / wall), note: 'CLK_TCK assumed 100' };
  }
  const topT = rd('play60-top-threads.txt');
  res.play60.topThreadsRaw = topT.split(/\r?\n/).filter(l => /^\s*\d+/.test(l)).slice(0, 12).map(l => l.trim().replace(/\s+/g, ' '));

  // ---- sustained ----
  const S = meta.sustain || [];
  res.sustained = S.map((s, i) => {
    const tag = s.tag;
    const row = { minute: s.minute, tag, gfx: gfxSummary(rd(tag + '-gfxinfo.txt')), mem: meminfo(rd(tag + '-meminfo.txt')), thermal: thermal(rd(tag + '-thermal.txt')), batteryC: battTemp(rd(tag + '-battery.txt')), taps: s.taps, threads: s.procStat && s.procStat.threads, rssKiB: s.procStat && s.procStat.rssPages * 4 };
    if (i > 0 && S[i - 1].procStat && s.procStat) {
      const ticks = (s.procStat.utime + s.procStat.stime) - (S[i - 1].procStat.utime + S[i - 1].procStat.stime);
      const wall = Number(s.uptime.split(' ')[0]) - Number(S[i - 1].uptime.split(' ')[0]);
      row.appCpuPctOfOneCore = r2(100 * (ticks / 100) / wall);
      const a = psTimes(rd(S[i - 1].tag + '-ps.txt')), b = psTimes(rd(tag + '-ps.txt'));
      row.sandboxedRendererCpuSec = b.filter(p => /sandboxed_process/.test(p.name)).map(p => { const o = a.find(q => q.pid === p.pid); return { pid: p.pid, name: p.name.slice(0, 60), deltaSec: o ? p.cpuSec - o.cpuSec : null }; }).filter(p => p.deltaSec);
    }
    const f = cpufreq(rd(tag + '-cpufreq.txt'));
    row.cpuMaxFreqKHz = [...new Set(f.map(x => x.max))];
    return row;
  });
  const sm = res.sustained;
  if (sm.length > 1) {
    const first = sm[0], last = sm[sm.length - 1];
    res.sustainedSummary = {
      minutes: last.minute,
      pssKiB: { first: first.mem.totalPssKiB, last: last.mem.totalPssKiB, min: Math.min(...sm.map(r => r.mem.totalPssKiB || Infinity)), max: Math.max(...sm.map(r => r.mem.totalPssKiB || 0)) },
      batteryC: { first: first.batteryC, last: last.batteryC, max: Math.max(...sm.map(r => r.batteryC || 0)) },
      thermalStatus: [...new Set(sm.map(r => r.thermal.status))],
      jankyPctPerMin: sm.slice(1).map(r => r.gfx.jankyPct), p90PerMin: sm.slice(1).map(r => r.gfx.p90), p99PerMin: sm.slice(1).map(r => r.gfx.p99), framesPerMin: sm.slice(1).map(r => r.gfx.totalFrames),
      appCpuPctPerMin: sm.slice(1).map(r => r.appCpuPctOfOneCore),
      tapsPerMin: sm.slice(1).map(r => r.taps),
      cpuMaxFreqSets: [...new Set(sm.map(r => JSON.stringify(r.cpuMaxFreqKHz)))],
    };
  }
  res.instrumentationComparison = { source: 'research/r002/android/instrumentation-run1.log', rafIntervalMs: { p50: 8.3, p95: 8.5, p99: 16.7, max: 66.8, samples: 744 }, pointerUpToNextRafMs: { p50: 11.5, p95: 18, max: 18, samples: 17 }, appPssKiB: 204749 };
  const crash = rd('logcat-crash.txt');
  res.crashBufferMentionsApp = /arrowpuzzle/.test(crash);
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(res, null, 2));
  console.log(JSON.stringify({ coldStart: res.coldStart.TotalTime, framestats: { n: res.framestats.framesValid, ft: res.framestats.frameTimeMs, o8: res.framestats.pctOver8_33, o16: res.framestats.pctOver16_7 }, gfx60: res.play60.gfxinfo, cpu60: res.play60.cpu, sustained: res.sustainedSummary }, null, 1));
  return res;
}
module.exports = { run };
if (require.main === module) run();
