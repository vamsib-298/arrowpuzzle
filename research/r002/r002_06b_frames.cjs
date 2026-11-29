'use strict';
// R002-06b (M06-FRAME): is Arrow Atlas gameplay deterministic and independent of frame rate, jitter, main-thread
// stalls, page hiding, interruption (taps / undo during escape animations) and reduced motion?
// Drives the REAL app/src/main/assets/game.js in headless Edge. A virtual clock is injected before any page script
// (performance.now, Date.now, requestAnimationFrame, setTimeout/setInterval, document.hidden) so every run is
// reproducible. Taps are real CDP mouse input routed through game.js pointer handlers.
// Desktop headless evidence only - NOT Android WebView runtime evidence.
// Run (PowerShell):
//   $env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
//   node .work\swarm\slot.cjs browser --tag M06-FRAME --timeout 20 -- node research\r002\r002_06b_frames.cjs
// Optional subset (smoke, prints only, no JSON written): $env:FRAMES_ONLY="hz60,hz120,sweep-hz60-d362"
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { launch, ROOT } = require('../lib/cdp.cjs');

const LEVEL_INDEX = 22;
const EPOCH = Date.UTC(2026, 10, 28, 12, 0, 0);
const OUT = path.join(__dirname, 'results_r002_06b_frames.json');
const hz = f => 1000 / f;
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

function plan() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
  const Engine = require(path.join(ROOT, 'app/src/main/assets/engine.js'));
  const lv = ctx.LEVELS[LEVEL_INDEX];
  const b = Engine.compile(lv.n, lv.paths);
  const comps = Engine.components(b).filter(g => g.length >= 2);
  const compOf = new Map();
  comps.forEach((c, i) => c.forEach(k => compOf.set(k, i)));
  const live = b.arrows.map(() => true), order = [];
  while (order.length < b.arrows.length) {
    const free = b.arrows.map((_, i) => i).filter(i => live[i] && b.blockers[i].every(x => !live[x]));
    if (!free.length) throw Error('level ' + LEVEL_INDEX + ' stuck');
    free.sort((x, y) => (compOf.has(x) ? compOf.get(x) : 99) - (compOf.has(y) ? compOf.get(y) : 99) || x - y);
    order.push(free[0]);
    live[free[0]] = false;
  }
  const blocked = b.arrows.map((_, i) => i).find(i => b.blockers[i].length > 0);
  return { level: LEVEL_INDEX, n: lv.n, arrows: b.arrows.length, comps, order, blocked };
}

// Injected before every document. Virtual time only moves when the driver calls __clock.run(T) or applies a stall.
const INIT = `(() => {
  const keep = sessionStorage.getItem('__keep') === '1';
  sessionStorage.removeItem('__keep');
  if (!keep) localStorage.clear();
  const mulberry = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = mulberry(20261128);
  const C = window.__clock = { t: 0, base: ${EPOCH}, hidden: false, framesOn: false, nextVsync: Infinity, anchor: 0, k: 0,
    cfg: { period: 1000 / 60, jitter: 0, drop: 0, lag: 0, seed: 1 }, jr: mulberry(1), mulberry,
    raf: new Map(), rafSeq: 0, timers: new Map(), timerSeq: 0, frames: 0, idleFrames: 0, dropped: 0, rafRequests: 0,
    frameTs: null, cbErrors: [], ev: [], inputs: [], travel: [] };
  performance.now = () => C.t;
  Date.now = () => C.base + Math.floor(C.t);
  window.requestAnimationFrame = cb => { const id = ++C.rafSeq; C.raf.set(id, cb); C.rafRequests++; return id; };
  window.cancelAnimationFrame = id => { C.raf.delete(id); };
  const addTimer = (fn, ms, args, repeat) => { const id = ++C.timerSeq; const d = Math.max(0, Number(ms) || 0); C.timers.set(id, { due: C.t + (repeat ? Math.max(1, d) : d), fn, args, every: repeat ? Math.max(1, d) : 0 }); return id; };
  window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => addTimer(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = id => { C.timers.delete(id); };
  const guard = (what, fn) => { try { fn(); } catch (e) { C.cbErrors.push(what + ': ' + String(e && e.stack || e)); } };
  C.nextTimer = () => { let best = null; for (const [id, x] of C.timers) if (!best || x.due < best[1].due || (x.due === best[1].due && id < best[0])) best = [id, x]; return best; };
  C.fireTimer = ([id, x]) => { if (x.every) x.due += x.every; else C.timers.delete(id); if (typeof x.fn === 'function') guard('timer', () => x.fn(...x.args)); };
  C.runTimers = T => { for (let n = 0; n < 100000; n++) { const nt = C.nextTimer(); if (!nt || nt[1].due > T) return; if (nt[1].due > C.t) C.t = nt[1].due; C.fireTimer(nt); } };
  C.frame = ts => { const q = [...C.raf.values()]; C.raf.clear(); if (!q.length) { C.idleFrames++; return; } C.frames++; C.frameTs = ts; for (const cb of q) guard('raf', () => cb(ts)); C.frameTs = null; };
  C.run = T => {
    for (let n = 0; n < 1000000; n++) {
      const nt = C.nextTimer(), tt = nt ? nt[1].due : Infinity, tf = C.framesOn ? C.nextVsync : Infinity, nx = Math.min(tt, tf);
      if (nx > T) break;
      if (nx > C.t) C.t = nx;
      if (tt <= tf) { C.fireTimer(nt); continue; }
      const vs = C.nextVsync;
      C.k++;
      C.nextVsync = C.cfg.jitter ? vs + C.cfg.period * (1 + C.cfg.jitter * (2 * C.jr() - 1)) : C.anchor + C.k * C.cfg.period;
      if (C.cfg.drop && C.jr() < C.cfg.drop) { C.dropped++; continue; }
      C.frame(vs - C.cfg.lag);
    }
    if (T > C.t) C.t = T;
    return C.t;
  };
  // Re-align the vsync grid after a stall or while hidden (no catch-up burst of stale frames).
  C.realign = () => { if (C.cfg.jitter) { if (C.nextVsync < C.t) C.nextVsync = C.t + 0.25; } else while (C.nextVsync < C.t) { C.k++; C.nextVsync = C.anchor + C.k * C.cfg.period; } };
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return C.hidden; } });
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return C.hidden ? 'hidden' : 'visible'; } });
  window.DeviceFeedback = { haptic: kind => C.ev.push({ t: C.t, e: 'haptic', a: kind }) };
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(type, e => C.inputs.push([type, C.t, e.target && (e.target.id || e.target.tagName)]), true);
})();`;

// Snapshot of game state, saved profile, UI and SVG DOM. Normalised storage drops only values that depend on wall
// time or on how many saves happened (schemaDigest, saveGeneration, ledger ts, achievement ts) and prefs.
const SNAPDEF = `window.__clock.snap = label => {
  const C = window.__clock;
  const raw = localStorage.getItem('arrow-atlas-1');
  let parsed = null, norm = null;
  try { parsed = JSON.parse(raw); norm = JSON.parse(raw); } catch (e) {}
  if (norm) { delete norm.schemaDigest; delete norm.saveGeneration; delete norm.prefs; for (const k of Object.keys(norm.ledger || {})) delete norm.ledger[k].ts; for (const k of Object.keys(norm.achievements || {})) norm.achievements[k] = 'ts'; }
  const title = document.getElementById('sheetTitle');
  return {
    label, t: C.t,
    game: { status: Engine.status(state), live: state.live.slice(), lives: state.lives, serial: state.serial, paused: state.paused, history: (state.history || []).map(h => [h.id, h.lives]) },
    cmdLog: cmdLog.map(c => [c.cmd.type, c.cmd.id === undefined ? null : c.cmd.id, c.event, c.serial]),
    book: { wins: book.wins, xp: book.xp, ledgerKeys: Object.keys(book.ledger).sort(), mastery: book.mastery, achievements: Object.keys(book.achievements).sort(), session: book.sessions[sessionKey] || null, prefsReduced: book.prefs.reduced },
    storage: { norm, rawLength: raw ? raw.length : 0, saveGeneration: parsed ? parsed.saveGeneration : null, ledgerTs: parsed ? Object.fromEntries(Object.entries(parsed.ledger || {}).map(([k, v]) => [k, v.ts - C.base])) : null },
    ui: { sheetOpen: sheet.open, sheetTitle: sheet.open && title ? title.textContent : null, remaining: by('remaining').textContent, lives: by('lives').textContent, message: by('message').textContent, fill: by('fill').style.width, undoDisabled: by('undo').disabled, viewBox: svg.getAttribute('viewBox') },
    dom: {
      arrows: [...svg.querySelectorAll('g[role=button]')].map(g => { const p = g.querySelector('path'); return { id: Number(g.dataset.id), gClass: g.getAttribute('class'), style: g.getAttribute('style'), transform: g.getAttribute('transform'), pathClass: p && p.getAttribute('class'), d: p && p.getAttribute('d') }; }),
      ghosts: svg.querySelectorAll('path[pointer-events="none"]').length,
      pulses: svg.querySelectorAll('.region-pulse').length,
      confetti: document.querySelectorAll('.confetti').length,
      runningAnimations: document.getAnimations().filter(a => a.playState === 'running').length
    },
    runtime: { flights: flights.size, busy, raf, rafPending: C.raf.size, timersPending: C.timers.size, frames: C.frames, idleFrames: C.idleFrames, dropped: C.dropped, rafRequests: C.rafRequests, recoilId, terminalSerial, highestQuarter, hidden: document.hidden, motionAllowed: motionAllowed() }
  };
};`;

const SETUP = sc => `(() => {
  const C = window.__clock;
  C.cfg = ${JSON.stringify({ period: sc.period, jitter: sc.jitter || 0, drop: sc.drop || 0, lag: sc.lag || 0, seed: sc.seed || 1 })};
  C.jr = C.mulberry(C.cfg.seed);
  C.run(200);
  book.prefs.haptic = true;
  book.prefs.reduced = ${sc.reducedPref ? 'true' : 'false'};
  load(${LEVEL_INDEX});
  // Vsync grid anchored at 200.25 ms so integer-millisecond input never ties with a frame.
  C.framesOn = true;
  C.anchor = C.t + 0.25; C.k = 1;
  C.nextVsync = C.cfg.jitter ? C.anchor + C.cfg.period : C.anchor + C.k * C.cfg.period;
  const log = (e, a) => C.ev.push({ t: C.t, e, a });
  const wrap = (name, before, after) => {
    const orig = window[name];
    if (typeof orig !== 'function') throw Error('missing global ' + name);
    window[name] = function (...args) {
      if (before) log(name, before(args));
      const r = orig.apply(this, args);
      if (after) { const v = after(args, r); if (v !== undefined) log(name, v); }
      return r;
    };
  };
  wrap('act', a => [a[0], a[1] || 'attempt']);
  wrap('command', null, (a, r) => [a[0], a[1] === undefined ? null : a[1], r.event]);
  wrap('terminal', () => Engine.status(state));
  wrap('panel', a => a[0]);
  wrap('startFlight', a => a[0], a => { const rec = C.travel[C.travel.length - 1]; const f = flights.get(a[0]); if (rec && f) { rec.id = a[0]; rec.start = f.start; rec.distance = f.distance; } });
  wrap('stopMotion', () => flights.size);
  wrap('celebrateQuarter', a => a[0]);
  wrap('sound', a => a[0]);
  wrap('save', () => Engine.status(state));
  const origPrep = Touch.prepareTravel;
  Touch.prepareTravel = pts => {
    const fn = origPrep(pts), rec = { id: null, start: null, distance: null, calls: [], finalPts: null };
    C.travel.push(rec);
    return d => {
      const out = fn(d);
      rec.calls.push([C.t, C.frameTs, d]);
      if (rec.distance !== null && d >= rec.distance) rec.finalPts = JSON.stringify(out.map(p => p.map(v => Math.round(v * 1e6) / 1e6)));
      return out;
    };
  };
  ${SNAPDEF}
  const m0 = () => svg.getScreenCTM();
  C.pointFor = id => {
    const m = m0(), toClient = p => [Math.round(m.a * p[0] + m.c * p[1] + m.e), Math.round(m.b * p[0] + m.d * p[1] + m.f)];
    const pts = arrowVisualPts(id), cands = [];
    for (let i = 1; i < pts.length; i++) cands.push([(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2]);
    for (const p of pts) cands.push(p);
    for (const c of cands) { const [x, y] = toClient(c); if (resolveTouch(x, y).id === id) return { x, y }; }
    return null;
  };
  C.points = board.arrows.map((_, id) => C.pointFor(id));
  C.ev = []; C.inputs = []; C.travel = [];
  return { points: C.points, cfg: C.cfg, t: C.t, sheetOpen: sheet.open, status: Engine.status(state), arrows: board.arrows.length, motionAllowed: motionAllowed(), reducedMedia: matchMedia('(prefers-reduced-motion: reduce)').matches, prefsReduced: book.prefs.reduced };
})()`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function navigate(page, keep) {
  try { await page.js(`window.__old = 1; ${keep ? "sessionStorage.setItem('__keep', '1');" : ''} true`); } catch (e) {}
  await page.send('Page.navigate', { url: page.url });
  for (let i = 0; i < 200; i++) {
    try {
      if (await page.js(`!window.__old && typeof window.__clock === 'object' && document.readyState === 'complete' && typeof state !== 'undefined' && !!state && !!board`)) return;
    } catch (e) {}
    await sleep(50);
  }
  throw Error('navigate timeout');
}

const mouse = (page, type, x, y) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, pointerType: 'mouse' });

// Steps -> time-ordered input events. A tap is press at t and release at t + hold (default 50 ms).
function expand(steps) {
  const out = [];
  steps.forEach((s, i) => {
    if (s.kind === 'tap') { out.push({ t: s.t, kind: 'down', id: s.id, i }); out.push({ t: s.t + (s.hold || 50), kind: 'up', id: s.id, i }); }
    else out.push({ ...s, i });
  });
  return out.sort((a, b) => a.t - b.t || a.i - b.i);
}

async function deliver(page, e, downPts, snaps) {
  if (e.kind === 'down' || e.kind === 'up') {
    let p = downPts.get(e.i);
    if (e.kind === 'down') { p = await page.js(`__clock.pointFor(${e.id})`); downPts.set(e.i, p); }
    if (!p) { await page.js(`__clock.ev.push({ t: __clock.t, e: 'input-missing', a: ${e.id} }); true`); return; }
    await mouse(page, e.kind === 'down' ? 'mousePressed' : 'mouseReleased', p.x, p.y);
  } else if (e.kind === 'undo' || e.kind === 'resume') {
    const pt = await page.js(e.kind === 'undo'
      ? `(() => { const r = by('undo').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`
      : `(() => { const b = [...document.querySelectorAll('#sheetContent button')].find(b => b.textContent === 'Resume'); if (!b) return null; const r = b.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
    await page.js(`__clock.ev.push({ t: __clock.t, e: 'input', a: ${JSON.stringify(e.kind)} }); true`);
    if (!pt) { await page.js(`__clock.ev.push({ t: __clock.t, e: 'input-missing', a: ${JSON.stringify(e.kind)} }); true`); return; }
    await mouse(page, 'mousePressed', pt[0], pt[1]);
    await mouse(page, 'mouseReleased', pt[0], pt[1]);
  } else if (e.kind === 'hide' || e.kind === 'show') {
    await page.js(`(() => { const C = __clock; C.hidden = ${e.kind === 'hide'}; C.framesOn = ${e.kind === 'show'}; if (C.framesOn) C.realign(); C.ev.push({ t: C.t, e: 'visibility', a: ${JSON.stringify(e.kind)} }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`);
  } else if (e.kind === 'snap') {
    snaps[e.label] = await page.js(`__clock.snap(${JSON.stringify(e.label)})`);
  }
}

// Stall model: the main thread is blocked from `at` to `at + ms`. Nothing runs inside; input that arrived during the
// stall is delivered when it ends. order: 'input-first' (default, Chromium prioritises input), 'timers-first' (overdue
// timers run before the queued input) or 'frame-first' (one rAF frame runs before the queued input).
async function drive(page, sc) {
  const events = expand(sc.steps), stalls = (sc.stalls || []).slice().sort((a, b) => a.at - b.at), snaps = {}, points = new Map();
  let si = 0, endT = 0;
  for (let i = 0; i < events.length;) {
    const ev = events[i];
    if (si < stalls.length && stalls[si].at < ev.t) {
      const st = stalls[si++], until = st.at + st.ms;
      await page.js(`(() => { const C = __clock; C.run(${st.at}); C.t = ${until}; C.ev.push({ t: ${st.at}, e: 'stall', a: [${st.ms}, ${JSON.stringify(st.order || 'input-first')}] }); return true; })()`);
      if (st.order === 'timers-first') await page.js(`__clock.runTimers(__clock.t); true`);
      if (st.order === 'frame-first') await page.js(`__clock.frame(__clock.t); true`);
      while (i < events.length && events[i].t <= until) {
        if (events[i].kind === 'end') break;
        await deliver(page, events[i++], points, snaps);
      }
      await page.js(`__clock.realign(); true`);
      continue;
    }
    if (ev.kind === 'end') { endT = ev.t; i++; continue; }
    await page.js(`__clock.run(${ev.t}); true`);
    await deliver(page, ev, points, snaps);
    i++;
  }
  await page.js(`__clock.run(${endT}); true`);
  for (let k = 0; k < 6; k++) { if (!(await page.js(`document.getAnimations().filter(a => a.playState === 'running').length`))) break; await sleep(100); }
  snaps.final = await page.js(`__clock.snap('final')`);
  const extra = await page.js(`(() => { const C = __clock; return { ev: C.ev, inputs: C.inputs, travel: C.travel, cbErrors: C.cbErrors }; })()`);
  return { snaps, ...extra };
}

function mainSteps(P, opt = {}) {
  const o = P.order, sh = t => (opt.shiftFrom !== undefined && t >= opt.shiftFrom ? t + opt.shift : t);
  return [
    { t: 1000, kind: 'tap', id: P.blocked },
    { t: 1400, kind: 'tap', id: o[0] },
    { t: 1520, kind: 'tap', id: o[1] },
    { t: 1640, kind: 'undo' },
    { t: 1940, kind: 'tap', id: o[1] },
    { t: 2190, kind: 'tap', id: o[2] },
    { t: 2440, kind: 'tap', id: o[3] },
    { t: 2690, kind: 'tap', id: o[4] },
    { t: 3290, kind: 'snap', label: 'mid' },
    { t: 3390, kind: 'tap', id: o[5] },
    { t: 3640, kind: 'tap', id: o[6] },
    { t: 3890, kind: 'tap', id: o[7] },
    { t: 4140, kind: 'tap', id: o[8] },
    { t: 6700, kind: 'end' }
  ].map(x => ({ ...x, t: sh(x.t) })).concat(opt.extra || []);
}

// P1: undo pressed d ms after the release of the winning tap (release R = 4650).
const R_WIN = 4650;
function sweepSteps(P, d) {
  const s = P.order.slice(0, 8).map((id, i) => ({ t: 1000 + 400 * i, kind: 'tap', id }));
  return s.concat([{ t: 4600, kind: 'tap', id: P.order[8] }, { t: R_WIN + d, kind: 'undo' }, { t: R_WIN + 2500, kind: 'end' }]);
}

function scenarios(P) {
  const S = [];
  const main = (name, x, opt) => S.push({ group: 'main', name, ...x, steps: mainSteps(P, opt) });
  main('hz30', { period: hz(30) });
  main('hz60', { period: hz(60), reload: true });
  main('hz90', { period: hz(90) });
  main('hz120', { period: hz(120) });
  main('hz60-jitter', { period: hz(60), jitter: 0.4, drop: 0.1, seed: 7 });
  main('hz120-jitter', { period: hz(120), jitter: 0.4, drop: 0.1, seed: 11 });
  main('hz60-lag5', { period: hz(60), lag: 5 });
  main('hz120-stall500', { period: hz(120), stalls: [{ at: 1460, ms: 500 }] });
  main('hz120-stall2000', { period: hz(120), stalls: [{ at: 1460, ms: 2000 }] });
  main('hz60-hidden-mid', { period: hz(60) }, { shiftFrom: 1500, shift: 1300, extra: [{ t: 1480, kind: 'hide' }, { t: 2480, kind: 'show' }, { t: 2580, kind: 'resume' }] });
  main('hz60-hidden-win', { period: hz(60) }, { extra: [{ t: 4290, kind: 'hide' }, { t: 5290, kind: 'show' }] });
  main('hz60-reduced-pref', { period: hz(60), reducedPref: true });
  main('hz60-reduced-media', { period: hz(60), media: 'reduce' });
  main('hz30-reduced-media-stall500', { period: hz(30), media: 'reduce', stalls: [{ at: 1460, ms: 500 }] });
  for (const f of [30, 60, 90, 120]) for (const d of [300, 362, 375, 395, 450]) S.push({ group: 'p1-undo-after-win', name: `sweep-hz${f}-d${d}`, hz: f, d, period: hz(f), steps: sweepSteps(P, d) });
  for (const d of [100, 450]) S.push({ group: 'p1-undo-after-win', name: `sweep-reduced-media-hz60-d${d}`, hz: 60, d, period: hz(60), media: 'reduce', steps: sweepSteps(P, d) });
  for (const order of ['input-first', 'frame-first']) S.push({ group: 'p1-undo-after-win', name: `sweep-hz120-stall500-${order}`, hz: 120, d: 300, period: hz(120), stalls: [{ at: R_WIN + 100, ms: 500, order }], steps: sweepSteps(P, 300) });
  const dbl = [{ t: 1000, kind: 'tap', id: P.blocked }, { t: 1350, kind: 'tap', id: P.blocked }, { t: 3000, kind: 'end' }];
  S.push({ group: 'p2-double-tap', name: 'double-tap-normal', period: hz(60), steps: dbl });
  S.push({ group: 'p2-double-tap', name: 'double-tap-stall600', period: hz(60), stalls: [{ at: 1020, ms: 600 }], steps: dbl });
  const quick = [{ t: 1000, kind: 'tap', id: P.order[0], hold: 80 }, { t: 3500, kind: 'end' }];
  S.push({ group: 'p3-quick-tap', name: 'quick-tap-normal', period: hz(60), steps: quick });
  S.push({ group: 'p3-quick-tap', name: 'quick-tap-stall500-input-first', period: hz(60), stalls: [{ at: 1020, ms: 500 }], steps: quick });
  S.push({ group: 'p3-quick-tap', name: 'quick-tap-stall500-timers-first', period: hz(60), stalls: [{ at: 1020, ms: 500, order: 'timers-first' }], steps: quick });
  S.push({ group: 'p3-quick-tap', name: 'quick-tap-stall2000', period: hz(60), stalls: [{ at: 1020, ms: 2000 }], steps: quick });
  return S;
}

async function runScenario(page, sc) {
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: sc.media || 'no-preference' }] });
  const errBefore = page.errors.length;
  await navigate(page, false);
  const setup = await page.js(SETUP(sc));
  const r = await drive(page, sc);
  let reload = null;
  if (sc.reload) {
    await navigate(page, true);
    await page.js(SNAPDEF + '\n__clock.run(1000); true');
    reload = await page.js(`__clock.snap('reload')`);
  }
  return { name: sc.name, group: sc.group, hz: sc.hz, d: sc.d, cfg: setup.cfg, media: sc.media || 'no-preference', reducedPref: !!sc.reducedPref, stalls: sc.stalls || [],
    setup: { t: setup.t, sheetOpen: setup.sheetOpen, status: setup.status, arrows: setup.arrows, motionAllowed: setup.motionAllowed, reducedMedia: setup.reducedMedia, prefsReduced: setup.prefsReduced, points: setup.points },
    ...r, reload, pageErrors: page.errors.slice(errBefore) };
}

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const gameKey = s => ({ status: s.game.status, live: s.game.live, lives: s.game.lives, history: s.game.history, wins: s.book.wins, xp: s.book.xp, ledgerKeys: s.book.ledgerKeys, mastery: s.book.mastery, achievements: s.book.achievements, attempts: s.book.session && s.book.session.attempts, highestQuarter: s.runtime.highestQuarter });
const cmdKey = s => s.cmdLog.filter(c => c[0] !== 'pause' && c[0] !== 'resume').map(c => c.slice(0, 3));
const domKey = s => ({ arrows: s.dom.arrows, ghosts: s.dom.ghosts, pulses: s.dom.pulses });
const SEQ = new Set(['act', 'command', 'terminal', 'panel', 'celebrateQuarter', 'stopMotion', 'startFlight', 'haptic']);
const seqOf = r => r.ev.filter(e => SEQ.has(e.e)).map(e => e.e + ':' + JSON.stringify(e.a));
const counts = r => ({
  boardCleared: r.ev.filter(e => e.e === 'panel' && e.a === 'Board cleared').length,
  hapticWon: r.ev.filter(e => e.e === 'haptic' && e.a === 'won').length,
  quarter4: r.ev.filter(e => e.e === 'celebrateQuarter' && e.a === 4).length,
  winLedger: r.snaps.final.book.ledgerKeys.filter(k => k.startsWith('win:')).length,
  terminalCalls: r.ev.filter(e => e.e === 'terminal').length,
  saves: r.ev.filter(e => e.e === 'save').length,
  panels: r.ev.filter(e => e.e === 'panel').map(e => e.a)
});
function flightsOf(r) {
  return r.travel.filter(t => t.id !== null).map(t => {
    const ds = t.calls.map(c => c[2]), fr = t.calls.filter(c => c[1] !== null), last = t.calls[t.calls.length - 1];
    return { id: t.id, start: t.start, distance: t.distance, frames: t.calls.length,
      firstFrac: fr.length ? (fr[0][1] - t.start) / 360 : null, firstD: ds.length ? ds[0] : null, minD: ds.length ? Math.min(...ds) : null,
      monotonic: ds.every((v, i) => i === 0 || v >= ds[i - 1]), completed: t.finalPts !== null,
      latencyTs: t.finalPts !== null ? last[1] - t.start : null, latencyClock: t.finalPts !== null ? last[0] - t.start : null,
      finalHash: t.finalPts ? digest(t.finalPts) : null };
  });
}
const r3 = x => (x === null || x === undefined ? x : Math.round(x * 1000) / 1000);

function analyse(P, results) {
  const by = Object.fromEntries(results.map(r => [r.name, r]));
  const ok = results.filter(r => !r.harnessError);
  const out = { harnessErrors: results.filter(r => r.harnessError).map(r => ({ name: r.name, error: r.harnessError })) };
  const expectedActs = [P.blocked, P.order[0], P.order[1], P.order[1], ...P.order.slice(2)];
  const base = by.hz60 && !by.hz60.harnessError ? by.hz60 : null;
  const motionPlain = ['hz30', 'hz60', 'hz90', 'hz120', 'hz60-jitter', 'hz120-jitter', 'hz60-lag5'];
  const reducedNames = ['hz60-reduced-pref', 'hz60-reduced-media', 'hz30-reduced-media-stall500'];
  out.main = ok.filter(r => r.group === 'main').map(r => {
    const f = r.snaps.final, c = counts(r), fl = flightsOf(r);
    const row = { name: r.name, status: f.game.status, live: f.game.live.filter(Boolean).length, lives: f.game.lives, xp: f.book.xp, wins: Object.keys(f.book.wins).length,
      sheetTitle: f.ui.sheetTitle, counts: c, acts: r.ev.filter(e => e.e === 'act').map(e => e.a[0]), pointerdowns: r.inputs.filter(i => i[0] === 'pointerdown').length,
      flights: fl.length, flightsCompleted: fl.filter(x => x.completed).length, maxLatencyTs: r3(Math.max(0, ...fl.filter(x => x.completed).map(x => x.latencyTs))),
      minFirstFrac: r3(fl.length ? Math.min(...fl.map(x => x.firstFrac === null ? Infinity : x.firstFrac)) : null), minD: r3(fl.length ? Math.min(...fl.map(x => x.minD === null ? Infinity : x.minD)) : null),
      allMonotonic: fl.every(x => x.monotonic), frames: f.runtime.frames, dropped: f.runtime.dropped,
      gameDigest: digest(gameKey(f)), storageDigest: digest(f.storage.norm), cmdDigest: digest(cmdKey(f)), seqDigest: digest(seqOf(r)), finalDomDigest: digest(domKey(f)),
      midDomDigest: r.snaps.mid ? digest(domKey(r.snaps.mid)) : null, pageErrors: r.pageErrors.length, cbErrors: r.cbErrors.length };
    row.checks = {
      actsAsExpected: eq(row.acts, expectedActs),
      gameEqBaseline: base ? eq(gameKey(f), gameKey(base.snaps.final)) : null,
      storageEqBaseline: base ? eq(f.storage.norm, base.snaps.final.storage.norm) : null,
      cmdEqBaseline: base ? eq(cmdKey(f), cmdKey(base.snaps.final)) : null,
      winOnce: c.boardCleared === 1 && c.hapticWon === 1 && c.quarter4 === 1 && c.winLedger === 1,
      seqEqBaseline: base && motionPlain.includes(r.name) ? eq(seqOf(r), seqOf(base)) : null,
      finalDomEqBaseline: base && !reducedNames.includes(r.name) ? eq(domKey(f), domKey(base.snaps.final)) : null,
      midDomEqBaseline: base && motionPlain.includes(r.name) && r.snaps.mid ? eq(domKey(r.snaps.mid), domKey(base.snaps.mid)) : null,
      noErrors: !r.pageErrors.length && !r.cbErrors.length
    };
    if (r.reload) row.reload = { sheetTitle: r.reload.ui.sheetTitle, status: r.reload.game.status, bookUnchanged: eq([r.reload.book.wins, r.reload.book.xp, r.reload.book.ledgerKeys, r.reload.book.mastery], [f.book.wins, f.book.xp, f.book.ledgerKeys, f.book.mastery]), xp: r.reload.book.xp };
    return row;
  });
  const red = reducedNames.map(n => by[n]).filter(r => r && !r.harnessError);
  out.reducedFinalDomAgree = red.length > 1 ? red.every(r => eq(domKey(r.snaps.final), domKey(red[0].snaps.final))) : null;
  out.reducedSeqAgree = red.length > 1 ? red.every(r => eq(seqOf(r), seqOf(red[0]))) : null;
  // Same arrow, same flight occurrence -> final ghost geometry must be identical in every motion run that completed it.
  const geo = new Map();
  for (const r of ok) { const seen = {}; for (const x of flightsOf(r)) { seen[x.id] = (seen[x.id] || 0) + 1; if (x.completed) { const k = x.id; if (!geo.has(k)) geo.set(k, new Set()); geo.get(k).add(x.finalHash); } } }
  out.flightGeometry = { arrowsCompared: geo.size, allIdentical: [...geo.values()].every(s => s.size === 1), variants: Object.fromEntries([...geo].map(([k, s]) => [k, s.size])) };
  out.p1 = ok.filter(r => r.group === 'p1-undo-after-win').map(r => {
    const f = r.snaps.final, fl = flightsOf(r).filter(x => x.id === P.order[8]), w = fl[fl.length - 1];
    return { name: r.name, hz: r.hz, d: r.d, media: r.media, stall: r.stalls[0] || null, winFlightLatencyTs: w ? r3(w.latencyTs) : null, winFlightCompleted: w ? w.completed : null,
      outcome: f.game.status === 'won' ? 'undo-blocked' : 'undone', status: f.game.status, live: f.game.live.filter(Boolean).length, historyLen: f.game.history.length,
      winRecorded: Object.keys(f.book.wins).length, xp: f.book.xp, solved: f.book.mastery && f.book.mastery.solved, sheetOpen: f.ui.sheetOpen, sheetTitle: f.ui.sheetTitle,
      boardClearedPanels: counts(r).boardCleared, undoDisabled: f.ui.undoDisabled, undoInputTarget: (r.inputs.filter(i => i[0] === 'pointerdown').pop() || [])[2] || null,
      profileSaysWonButBoardPlaying: f.game.status !== 'won' && Object.keys(f.book.wins).length > 0 };
  });
  out.p2 = ok.filter(r => r.group === 'p2-double-tap').map(r => ({ name: r.name, lives: r.snaps.final.game.lives, acts: r.ev.filter(e => e.e === 'act').length, pointerdowns: r.inputs.filter(i => i[0] === 'pointerdown').length, message: r.snaps.final.ui.message }));
  out.p3 = ok.filter(r => r.group === 'p3-quick-tap').map(r => ({ name: r.name, acts: r.ev.filter(e => e.e === 'act').length, live: r.snaps.final.game.live.filter(Boolean).length, hapticLight: r.ev.filter(e => e.e === 'haptic' && e.a === 'light').length, message: r.snaps.final.ui.message }));
  return out;
}

(async () => {
  const P = plan();
  if (P.arrows !== 9 || P.order.length !== 9) throw Error('harness assumes 9 arrows, got ' + P.arrows);
  const only = process.env.FRAMES_ONLY ? process.env.FRAMES_ONLY.split(',').map(s => s.trim()) : null;
  const all = scenarios(P).filter(s => !only || only.includes(s.name));
  const started = new Date().toISOString(), t0 = Date.now();
  const page = await launch({ width: 390, height: 800, scale: 1, mobile: true, initScript: INIT });
  const results = [];
  try {
    for (const sc of all) {
      try { results.push(await runScenario(page, sc)); }
      catch (e) { results.push({ name: sc.name, group: sc.group, harnessError: String(e && e.stack || e) }); }
    }
  } finally { await page.close(); }
  const A = analyse(P, results);
  console.log(`R002-06b frames: level ${P.level} n=${P.n} arrows=${P.arrows} order=${P.order.join(',')} blocked=${P.blocked} scenarios=${results.length} harnessErrors=${A.harnessErrors.length} wall=${Date.now() - t0}ms`);
  for (const h of A.harnessErrors) console.log('HARNESS ERROR ' + h.name + ': ' + h.error.split('\n').slice(0, 2).join(' | '));
  console.log('MAIN name | status live lives xp | win(panel,haptic,q4,ledger) | acts✓ game= store= cmd= seq= dom= mid= | flights done maxLatTs minFirstFrac minD mono | frames dropped | errs');
  for (const m of A.main) {
    const c = m.checks, b = v => (v === null ? '-' : v ? 'Y' : 'N');
    console.log(`${m.name} | ${m.status} ${m.live} ${m.lives} ${m.xp} | ${m.counts.boardCleared},${m.counts.hapticWon},${m.counts.quarter4},${m.counts.winLedger} | ${b(c.actsAsExpected)} ${b(c.gameEqBaseline)} ${b(c.storageEqBaseline)} ${b(c.cmdEqBaseline)} ${b(c.seqEqBaseline)} ${b(c.finalDomEqBaseline)} ${b(c.midDomEqBaseline)} | ${m.flights} ${m.flightsCompleted} ${m.maxLatencyTs} ${m.minFirstFrac} ${m.minD} ${b(m.allMonotonic)} | ${m.frames} ${m.dropped} | ${m.pageErrors}+${m.cbErrors}${m.reload ? ' | reload: ' + m.reload.sheetTitle + ' bookUnchanged=' + m.reload.bookUnchanged : ''}`);
  }
  console.log(`reduced runs agree: dom=${A.reducedFinalDomAgree} seq=${A.reducedSeqAgree}; flight geometry: arrows=${A.flightGeometry.arrowsCompared} identical=${A.flightGeometry.allIdentical}`);
  console.log('P1 name | winFlightLatTs | outcome status live hist | wins xp solved | sheet panels undoTarget | profileWon&boardPlaying');
  for (const p of A.p1) console.log(`${p.name} | ${p.winFlightLatencyTs} | ${p.outcome} ${p.status} ${p.live} ${p.historyLen} | ${p.winRecorded} ${p.xp} ${p.solved} | ${p.sheetTitle} ${p.boardClearedPanels} ${p.undoInputTarget} | ${p.profileSaysWonButBoardPlaying}`);
  for (const p of A.p2) console.log(`P2 ${p.name}: lives=${p.lives} acts=${p.acts} pointerdowns=${p.pointerdowns}`);
  for (const p of A.p3) console.log(`P3 ${p.name}: acts=${p.acts} live=${p.live} hapticLight=${p.hapticLight} message="${p.message}"`);
  if (!only) {
    fs.writeFileSync(OUT, JSON.stringify({ id: 'R002-06b', agent: 'M06-FRAME', started, finished: new Date().toISOString(), evidence: 'desktop headless Edge (CDP) with injected virtual clock; NOT Android WebView runtime evidence',
      assumptions: ['virtual performance.now/Date.now/rAF/setTimeout/setInterval injected before page scripts', 'vsync grid anchored at 200.25 ms (no ties with integer-ms input)', 'stall: input queued during stall delivered at stall end before overdue timers/frames unless order says otherwise', 'hidden page: document.hidden/visibilityState overridden + visibilitychange dispatched; rAF paused; timers keep running', 'CSS animations run on real time (not virtualised); DOM attributes compared, not computed styles', 'input is CDP Input.dispatchMouseEvent (pointerType mouse), not touch'],
      plan: P, analysis: A, results }, null, 1));
    console.log('wrote ' + path.relative(ROOT, OUT));
  }
})().catch(e => { console.error(e); process.exit(1); });
