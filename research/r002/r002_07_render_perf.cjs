'use strict';
/**
 * R002-07 (agent G07-PERF): SVG rendering performance of the board and two research-only prototypes.
 *
 * Desktop evidence only: headless Microsoft Edge (Chromium) driven through research/lib/cdp.cjs with mobile
 * emulation 412x915 CSS px @ DPR 2.625 and Emulation.setCPUThrottlingRate 1x/4x/6x (a crude proxy for a
 * mid-range phone: it slows the renderer main thread only; raster runs on unthrottled threads with --disable-gpu).
 * Android WebView frame timing is measured by the Android agents, not here.
 *
 * Production code is never modified. Prototypes are injected into the page at runtime only:
 *   - "reuse":        keyed SVG node reuse in drawBoard (update attributes instead of rebuilding every arrow <g>).
 *   - "nofilter":     CSS filter:none for .preview/.signal/.breakthrough (upper bound of any filter-replacement saving).
 *   - "filterStress": synthetic stress, every arrow gets drop-shadow (shows the per-filter cost if it exists).
 *
 * Run (through the swarm queue):
 *   $env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
 *   node .work\swarm\slot.cjs browser --tag G07-PERF --timeout 25 -- node research\r002\r002_07_render_perf.cjs
 * Writes research/r002/results_r002_07_render_perf.json (rewritten after every scenario; "complete" marks the end).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { launch, ROOT } = require('../lib/cdp.cjs');

const OUT = path.join(__dirname, 'results_r002_07_render_perf.json');
const BUDGET_MS = 19 * 60 * 1000;
const T_START = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const r1 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
function quant(arr, p) { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.ceil(a.length * p) - 1))]; }
function stat(arr) {
  const a = arr.filter(Number.isFinite);
  if (!a.length) return null;
  return { n: a.length, p50: r2(quant(a, 0.5)), p95: r2(quant(a, 0.95)), max: r2(Math.max(...a)), mean: r2(a.reduce((s, v) => s + v, 0) / a.length) };
}
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }

// ---------- level choice (deterministic) ----------
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app/src/main/assets/levels.js'), 'utf8') + ';this.LEVELS=LEVELS;', ctx);
const LEVELS = ctx.LEVELS;
const info = LEVELS.map((l, i) => ({ i, n: l.n, arrows: l.paths.length, cells: l.paths.reduce((s, p) => s + p.length, 0) }));
const LARGE = [...info].sort((a, b) => b.arrows - a.arrows || b.n - a.n || b.cells - a.cells || a.i - b.i)[0];
const medArrows = quant(info.map(x => x.arrows), 0.5), medN = quant(info.map(x => x.n), 0.5);
const TYPICAL = info.filter(x => x.arrows === medArrows && x.n === medN).sort((a, b) => Math.abs(a.i - 500) - Math.abs(b.i - 500) || a.i - b.i)[0];

// ---------- page-side code ----------
const INIT = `(() => {
  window.__perf = { longtasks: [], loaf: [], firstBoardFrame: null, firstBoardFrame2: null };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) __perf.longtasks.push({ start: e.startTime, dur: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch (e) { __perf.longtaskError = String(e); }
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) __perf.loaf.push({ start: e.startTime, dur: e.duration, renderStart: e.renderStart, styleAndLayoutStart: e.styleAndLayoutStart, blocking: e.blockingDuration,
      scripts: (e.scripts || []).map(s => ({ type: s.invokerType, invoker: String(s.invoker).slice(0, 60), dur: s.duration, src: String(s.sourceURL || '').split('/').pop(), fn: s.sourceFunctionName })) }); })
      .observe({ type: 'long-animation-frame', buffered: true });
  } catch (e) { __perf.loafError = String(e); }
  const poll = () => requestAnimationFrame(ts => {
    if (document.querySelector('#board g[role=button]')) {
      __perf.firstBoardFrame = ts;
      __perf.firstBoardNodes = document.getElementsByTagName('*').length;
      requestAnimationFrame(ts2 => { __perf.firstBoardFrame2 = ts2; });
    } else poll();
  });
  poll();
})();`;

const HELPERS = `(() => {
  if (__perf.installed) return 'already';
  __perf.installed = true;
  __perf.acc = {};
  __perf.missing = [];
  const timed = (name, f) => {
    const w = function (...a) {
      const t = performance.now();
      try { return f.apply(this, a); } finally {
        const d = performance.now() - t, s = __perf.acc[name] || (__perf.acc[name] = { n: 0, ms: 0, max: 0 });
        s.n++; s.ms += d; if (d > s.max) s.max = d;
      }
    };
    w.__orig = f;
    return w;
  };
  __perf.timed = timed;
  for (const name of ['act', 'render', 'save', 'persist', 'startFlight', 'getTouchIndex', 'resolveTouch', 'updateCamera', 'updateMinimap', 'celebrateQuarter', 'terminal', 'shape', 'ensureStaticGrid', 'load']) {
    if (typeof window[name] === 'function') window[name] = timed(name, window[name]); else __perf.missing.push(name);
  }
  __perf.origDrawBoard = window.drawBoard;
  window.drawBoard = timed('drawBoard', __perf.origDrawBoard);
  const pd = svg.onpointerdown, pu = svg.onpointerup;
  svg.onpointerdown = function (e) { const r = __perf.rec, t = performance.now(); if (r) r.pdAt = t; try { return pd.call(this, e); } finally { if (r) r.pdDur = performance.now() - t; } };
  svg.onpointerup = function (e) { const r = __perf.rec, t = performance.now(); if (r) r.tapAt = t; try { return pu.call(this, e); } finally { if (r) { r.puDur = performance.now() - t; r.tapEnd = performance.now(); } } };

  // Prototype A: keyed SVG node reuse. Same classes/attributes/listeners as drawBoard, but existing <g> nodes are updated.
  __perf.reuseNodes = new Map();
  __perf.reuseKey = null;
  __perf.drawBoardReuse = function drawBoardReuse(skipCamUpdate = false) {
    touchIndex = null;
    touchIndexKey = '';
    ensureStaticGrid();
    const nodes = __perf.reuseNodes;
    if (__perf.reuseKey !== cachedBoardKey) { nodes.clear(); __perf.reuseKey = cachedBoardKey; }
    for (const el of [...svg.querySelectorAll('.ray-guide')]) el.remove();
    const sw = String(book.prefs.thick ? 4.8 : 3.5);
    const firstArrow = svg.querySelector(':scope > g[role=button]');
    if (hintRay >= 0 && state.live[hintRay]) {
      const pts = getArrowGeom(hintRay).pts, h = pts.at(-1), a = pts.at(-2);
      const dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const end = [h[0] + (dx / len) * span(), h[1] + (dy / len) * span()];
      svg.insertBefore(svgEl('path', { d: 'M' + h[0] + ',' + h[1] + ' L' + end[0] + ',' + end[1], class: 'ray-guide' }), firstArrow);
    }
    const sp = span(), len = sp / cam.z;
    const cull = cam.z > 1.05 || board.n >= 16;
    const vx0 = (sp - len) / 2 + cam.x - unit, vy0 = (sp - len) / 2 + cam.y - unit;
    const vx1 = vx0 + len + unit * 2, vy1 = vy0 + len + unit * 2;
    let drawn = 0, culled = 0, prevG = null;
    const drop = id => { const rec = nodes.get(id); if (rec) { rec.g.remove(); nodes.delete(id); } };
    state.live.forEach((live, id) => {
      let rec = nodes.get(id);
      if (rec && rec.g.parentNode !== svg) { nodes.delete(id); rec = null; }
      if (!live) { drop(id); return; }
      const geom = getArrowGeom(id);
      if (cull && (geom.maxX < vx0 || geom.minX > vx1 || geom.maxY < vy0 || geom.minY > vy1)) { culled++; drop(id); return; }
      drawn++;
      const isLocked = board.rules === 2 && (board.spec.locks || []).some(([a, k]) => a === id && state.live[k]);
      let cls = 'ink';
      if (id === mark) cls += ' signal';
      else if (id === previewId) cls += ' preview';
      else if (id === selectedMech) cls += ' selected';
      else if (breakthroughIds.has(id)) cls += ' breakthrough';
      if (isLocked) cls += ' locked';
      const lab = label(id);
      if (!rec) {
        const g = svgEl('g', { role: 'button', tabindex: 0, 'aria-label': lab, 'data-id': id });
        const p = svgEl('path', { d: geom.d, class: cls, 'stroke-width': sw });
        g.append(p);
        g.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) act(id); } });
        g.addEventListener('click', e => { if (!e.detail) act(id); });
        g.addEventListener('animationend', () => { if (recoilId === id) recoilId = -1; g.classList.remove('recoil'); });
        rec = { g, p, t: null, recoilToken: null };
        const anchor = prevG ? prevG.nextSibling : firstArrow;
        svg.insertBefore(g, anchor && anchor.parentNode === svg ? anchor : null);
        nodes.set(id, rec);
      } else {
        if (rec.p.getAttribute('d') !== geom.d) rec.p.setAttribute('d', geom.d);
        if (rec.p.getAttribute('class') !== cls) rec.p.setAttribute('class', cls);
        if (rec.p.getAttribute('stroke-width') !== sw) rec.p.setAttribute('stroke-width', sw);
        if (rec.g.getAttribute('aria-label') !== lab) rec.g.setAttribute('aria-label', lab);
      }
      if (id === recoilId) {
        if (rec.recoilToken !== recoilDelta) {
          rec.recoilToken = recoilDelta;
          rec.g.classList.remove('recoil');
          rec.g.style.setProperty('--rx', recoilDelta[0] + 'px');
          rec.g.style.setProperty('--ry', recoilDelta[1] + 'px');
          getComputedStyle(rec.g).animationName;
          rec.g.classList.add('recoil');
        }
      } else if (rec.g.classList.contains('recoil')) rec.g.classList.remove('recoil');
      let badge = '';
      if (id === mark) badge = '!';
      else if (board.rules === 2) {
        if (isLocked) badge = 'L';
        else if ((board.spec.rotating || []).includes(id)) badge = '\\u21bb';
        else if ((board.spec.reversible || []).includes(id)) badge = '\\u21c4';
      }
      if (badge) {
        const x = String(geom.midPt[0]), y = String(geom.midPt[1] - 6);
        if (!rec.t) { rec.t = svgEl('text', { x, y, class: 'glyph' }); rec.g.append(rec.t); }
        if (rec.t.getAttribute('x') !== x) rec.t.setAttribute('x', x);
        if (rec.t.getAttribute('y') !== y) rec.t.setAttribute('y', y);
        if (rec.t.textContent !== badge) rec.t.textContent = badge;
      } else if (rec.t) { rec.t.remove(); rec.t = null; }
      prevG = rec.g;
    });
    window._renderStats = { drawn, culled };
    if (!skipCamUpdate) updateCamera();
  };

  const CSS = {
    nofilter: 'svg .ink.preview,svg .ink.signal,svg .ink.breakthrough{filter:none!important}',
    filterStress: 'svg g[role=button] .ink{filter:drop-shadow(0 0 4px var(--ok))!important}'
  };
  __perf.setVariant = v => {
    document.getElementById('g07-style')?.remove();
    if (CSS[v]) { const s = document.createElement('style'); s.id = 'g07-style'; s.textContent = CSS[v]; document.head.append(s); }
    window.drawBoard = timed('drawBoard', v === 'reuse' ? __perf.drawBoardReuse : __perf.origDrawBoard);
    __perf.variant = v;
    return v;
  };

  __perf.snap = () => [...svg.querySelectorAll(':scope > g[role=button]')].map(g => {
    const p = g.querySelector('path'), t = g.querySelector('text');
    return [g.dataset.id, g.getAttribute('aria-label'), g.getAttribute('tabindex'), p && p.getAttribute('class'), p && p.getAttribute('d'), p && p.getAttribute('stroke-width'),
      t ? t.textContent + '@' + t.getAttribute('x') + ',' + t.getAttribute('y') : '', g.classList.contains('recoil')].join('|');
  });

  __perf.arm = () => {
    __perf.acc = {};
    const r = __perf.rec = { armedAt: performance.now(), frames: [], tapAt: null, tapEnd: null, pdAt: null, pdDur: null, puDur: null, done: false,
      lt0: __perf.longtasks.length, lo0: __perf.loaf.length, cmd0: cmdLog.length, live0: state.live.filter(Boolean).length };
    const loop = ts => { r.frames.push([ts, performance.now(), flights.size]); if (!r.done) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    return true;
  };
  __perf.settle = (minMs, wantSnap) => new Promise(res => {
    const t0 = performance.now(), r = __perf.rec;
    const finish = timedOut => {
      r.done = true;
      const conf = document.querySelector('.confetti i');
      let confetti = null;
      if (conf) { const b = conf.getBoundingClientRect(), cs = getComputedStyle(conf); confetti = { pieces: document.querySelectorAll('.confetti i').length, w: b.width, h: b.height, animationName: cs.animationName, display: cs.display }; }
      const last = cmdLog.length > r.cmd0 ? cmdLog.at(-1) : null;
      res({ timedOut, tapAt: r.tapAt, tapEnd: r.tapEnd, pdDur: r.pdDur, puDur: r.puDur, frames: r.frames, acc: __perf.acc,
        longtasks: __perf.longtasks.slice(r.lt0), loaf: __perf.loaf.slice(r.lo0), event: last ? last.event : null,
        live: state.live.filter(Boolean).length, live0: r.live0, nodes: document.getElementsByTagName('*').length, svgNodes: svg.getElementsByTagName('*').length,
        regionPulses: svg.querySelectorAll('.region-pulse').length, confetti, snap: wantSnap ? __perf.snap() : null, sheetOpen: sheet.open });
    };
    const check = () => {
      const now = performance.now(), base = r.tapEnd ?? t0;
      const after = r.frames.filter(f => f[1] > base).length;
      if (!busy && !raf && flights.size === 0 && after >= 3 && now - base >= minMs) finish(false);
      else if (now - t0 > 8000) finish(true);
      else setTimeout(check, 15);
    };
    setTimeout(check, 15);
  });
  return 'installed; missing=' + __perf.missing.join(',');
})()`;

// ---------- driver ----------
const result = {
  agent: 'G07-PERF', script: 'research/r002/r002_07_render_perf.cjs', generatedAt: new Date().toISOString(), node: process.version, complete: false,
  reproduce: 'node .work\\swarm\\slot.cjs browser --tag G07-PERF --timeout 25 -- node research\\r002\\r002_07_render_perf.cjs',
  caveats: [
    'Desktop headless Edge with --disable-gpu (software raster); Android WebView frame timing is measured by the Android agents.',
    'Emulation.setCPUThrottlingRate slows only the renderer main thread; it is a crude proxy for a mid-range phone, not a device model.',
    'In the browser the JS Engine is used; on Android game.js calls window.PuzzleKernel (Kotlin) instead, so command cost differs.',
    'Performance.getMetrics windows include the instrumentation itself (rAF recorder, 15 ms settle polling, CDP evaluate); compare against the nullTap control.',
    'No paint-only metric: Performance.getMetrics has none and research/lib/cdp.cjs does not surface Tracing events; LoAF (>50 ms frames) is the in-page substitute.'
  ],
  setup: { viewport: '412x915 CSS px', deviceScaleFactor: 2.625, mobile: true, levels: { large: LARGE, typical: TYPICAL, medianArrows: medArrows, medianN: medN } },
  coldStart: [], scenarios: [], skipped: [], errors: []
};
const save = () => fs.writeFileSync(OUT, JSON.stringify(result, null, 1));

const METRIC_KEYS = ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'TaskDuration', 'TaskOtherDuration', 'DevToolsCommandDuration', 'V8CompileDuration', 'ThreadTime', 'LayoutCount', 'RecalcStyleCount', 'Nodes', 'JSEventListeners', 'JSHeapUsedSize', 'LayoutObjects'];
async function metrics(page) {
  const { metrics: m } = await page.send('Performance.getMetrics');
  const o = {}; for (const { name, value } of m) if (METRIC_KEYS.includes(name)) o[name] = value; return o;
}
function delta(a, b) {
  const ms = k => r2(((b[k] ?? 0) - (a[k] ?? 0)) * 1000);
  const d = { script: ms('ScriptDuration'), layout: ms('LayoutDuration'), style: ms('RecalcStyleDuration'), task: ms('TaskDuration'), taskOther: ms('TaskOtherDuration'), devtools: ms('DevToolsCommandDuration'), compile: ms('V8CompileDuration'),
    layouts: (b.LayoutCount ?? 0) - (a.LayoutCount ?? 0), styles: (b.RecalcStyleCount ?? 0) - (a.RecalcStyleCount ?? 0) };
  d.scriptLayoutStyle = r2(d.script + d.layout + d.style);
  d.otherInclPaint = r2(d.task - d.script - d.layout - d.style);
  return d;
}
const setRate = (page, rate) => page.send('Emulation.setCPUThrottlingRate', { rate });

async function waitFor(page, expr, ms = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await page.js(expr)) return true; } catch { /* navigation in progress */ }
    await sleep(60);
  }
  throw Error('timeout waiting for ' + expr);
}

async function coldStart(page, rate, level, rep) {
  await setRate(page, 1);
  await page.js(`(() => { if (sheet.open) sheet.close(); book.mode = 'classic'; load(${level.i}); persist(); window.__stale = true; return true; })()`);
  await setRate(page, rate);
  await page.send('Page.reload', {});
  await waitFor(page, `!window.__stale && window.__perf && __perf.firstBoardFrame2 != null`);
  const r = await page.js(`(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const paint = Object.fromEntries(performance.getEntriesByType('paint').map(e => [e.name, e.startTime]));
    return { index, arrows: board.arrows.length, n: board.n, responseEnd: nav.responseEnd, domInteractive: nav.domInteractive, dcl: nav.domContentLoadedEventEnd, loadEnd: nav.loadEventEnd,
      firstPaint: paint['first-paint'] ?? null, fcp: paint['first-contentful-paint'] ?? null, firstBoardFrame: __perf.firstBoardFrame, firstBoardFrame2: __perf.firstBoardFrame2,
      nodesAtFirstBoard: __perf.firstBoardNodes, longtasks: __perf.longtasks, loaf: __perf.loaf, loafError: __perf.loafError || null, longtaskError: __perf.longtaskError || null };
  })()`);
  await setRate(page, 1);
  const scriptsByFile = {};
  for (const f of r.loaf) for (const s of f.scripts) { const k = (s.src || '?') + ' [' + s.type + ']'; scriptsByFile[k] = r2((scriptsByFile[k] || 0) + s.dur); }
  return { rate, level: level.i, rep, okLevel: r.index === level.i, arrows: r.arrows, n: r.n,
    responseEndMs: r2(r.responseEnd), domInteractiveMs: r2(r.domInteractive), dclMs: r2(r.dcl), loadEndMs: r2(r.loadEnd), firstPaintMs: r2(r.firstPaint), fcpMs: r2(r.fcp),
    firstBoardFrameMs: r2(r.firstBoardFrame), firstBoardFrame2Ms: r2(r.firstBoardFrame2), nodesAtFirstBoard: r.nodesAtFirstBoard,
    longTasks: r.longtasks.map(t => ({ start: r1(t.start), dur: r1(t.dur) })), loafCount: r.loaf.length, loafMaxMs: r2(Math.max(0, ...r.loaf.map(f => f.dur))), loafScriptMsByFile: scriptsByFile,
    observerErrors: [r.loafError, r.longtaskError].filter(Boolean) };
}

function analyseTap(s, m0, m1, m2) {
  const frames = s.frames, tapEnd = s.tapEnd;
  const after = tapEnd == null ? [] : frames.filter(f => f[1] > tapEnd);
  const tapToFrame1 = after[0] && s.tapAt != null ? after[0][1] - s.tapAt : null;
  const tapToFrame2 = after[1] && s.tapAt != null ? after[1][1] - s.tapAt : null;
  // Flight span: first frame after the tap until the first later frame with no ghost in flight.
  let span = [];
  const firstFlight = after.findIndex(f => f[2] > 0);
  if (firstFlight >= 0) {
    let endIdx = after.findIndex((f, i) => i > firstFlight && f[2] === 0);
    if (endIdx < 0) endIdx = after.length - 1;
    span = after.slice(0, endIdx + 1);
  }
  const deltas = [];
  for (let i = 1; i < span.length; i++) deltas.push(span[i][0] - span[i - 1][0]);
  const acc = Object.fromEntries(Object.entries(s.acc).map(([k, v]) => [k, { n: v.n, ms: r2(v.ms), max: r2(v.max) }]));
  return {
    event: s.event, live: s.live, timedOut: s.timedOut,
    pointerDownMs: r2(s.pdDur), pointerUpMs: r2(s.puDur), tapToFrame1Ms: r2(tapToFrame1), tapToFrame2Ms: r2(tapToFrame2),
    fn: acc, tapWindow: delta(m0, m1), animWindow: delta(m1, m2), total: delta(m0, m2),
    nodesMetric: m2.Nodes, listeners: m2.JSEventListeners, layoutObjects: m2.LayoutObjects, heapMB: r2((m2.JSHeapUsedSize || 0) / 1048576), domNodes: s.nodes, svgNodes: s.svgNodes, regionPulses: s.regionPulses,
    flightFrameDeltasMs: deltas.map(r1), longTasksMs: s.longtasks.map(t => r1(t.dur)),
    loaf: s.loaf.map(f => ({ dur: r1(f.dur), renderMs: r1(f.styleAndLayoutStart - f.renderStart), styleLayoutPaintMs: r1(f.start + f.dur - f.styleAndLayoutStart), blocking: r1(f.blocking), topScript: f.scripts.sort((a, b) => b.dur - a.dur).slice(0, 2).map(x => x.src + ':' + x.fn + ' ' + r1(x.dur)) })),
    confetti: s.confetti, sheetOpen: s.sheetOpen, snapHash: s.snap ? fnv(s.snap.join('\n')) : null, snap: s.snap
  };
}

async function tap(page, id, { control = false, wantSnap = false } = {}) {
  const pos = await page.js(`(() => {
    const m = svg.getScreenCTM();
    let ux, uy;
    if (${control}) { ux = span() / 2; uy = -25; } else {
      const pts = arrowVisualPts(${id}), h = pts.at(-1), a = pts.at(-2), len = Math.hypot(h[0] - a[0], h[1] - a[1]) || 1;
      ux = h[0] - (h[0] - a[0]) / len * 4; uy = h[1] - (h[1] - a[1]) / len * 4;
    }
    return { x: m.a * ux + m.c * uy + m.e, y: m.b * ux + m.d * uy + m.f };
  })()`);
  const m0 = await metrics(page);
  await page.js('__perf.arm()');
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', buttons: 1, clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', buttons: 0, clickCount: 1 });
  const m1 = await metrics(page);
  const s = await page.js(`__perf.settle(${control ? 400 : 300}, ${wantSnap})`);
  const m2 = await metrics(page);
  const out = analyseTap(s, m0, m1, m2);
  out.id = id; out.control = control; out.x = r1(pos.x); out.y = r1(pos.y);
  out.hitOk = control ? s.event === null : s.event === 'removed' || s.event === 'blocked';
  return out;
}

function summarise(taps) {
  const real = taps.filter(t => !t.control && t.hitOk);
  const removed = real.filter(t => t.event === 'removed');
  const allDeltas = removed.flatMap(t => t.flightFrameDeltasMs);
  const fnMs = name => real.map(t => t.fn[name]?.ms ?? 0);
  return {
    taps: real.length, removed: removed.length, missedHits: taps.filter(t => !t.control && !t.hitOk).length,
    pointerUpMs: stat(real.map(t => t.pointerUpMs)), actMs: stat(fnMs('act')), renderMs: stat(fnMs('render')), drawBoardMs: stat(fnMs('drawBoard')),
    saveMs: stat(fnMs('save')), startFlightMs: stat(fnMs('startFlight')), resolveTouchMs: stat(fnMs('resolveTouch')), getTouchIndexMs: stat(fnMs('getTouchIndex')), shapePerFlightFrameMs: stat(removed.map(t => (t.fn.shape?.ms ?? 0) / Math.max(1, t.fn.shape?.n ?? 1))),
    tapScriptLayoutStyleMs: stat(real.map(t => t.tapWindow.scriptLayoutStyle)), tapTaskMs: stat(real.map(t => t.tapWindow.task)),
    animScriptMs: stat(removed.map(t => t.animWindow.script)), animLayoutMs: stat(removed.map(t => t.animWindow.layout)), animStyleMs: stat(removed.map(t => t.animWindow.style)), animTaskMs: stat(removed.map(t => t.animWindow.task)), animOtherInclPaintMs: stat(removed.map(t => t.animWindow.otherInclPaint)),
    totalTaskPerTapMs: stat(real.map(t => t.total.task)), layoutsPerTap: stat(real.map(t => t.total.layouts)),
    tapToFrame1Ms: stat(real.map(t => t.tapToFrame1Ms)), tapToFrame2Ms: stat(real.map(t => t.tapToFrame2Ms)),
    flightFrameDeltaMs: stat(allDeltas), flightFrames: allDeltas.length, framesOver25ms: allDeltas.filter(d => d > 25).length, framesOver50ms: allDeltas.filter(d => d > 50).length,
    longTasks: real.flatMap(t => t.longTasksMs).length, longTaskMaxMs: r1(Math.max(0, ...real.flatMap(t => t.longTasksMs))), loafFrames: real.reduce((s, t) => s + t.loaf.length, 0),
    domNodes: { first: taps[0]?.domNodes, last: taps.at(-1)?.domNodes }, svgNodes: { first: taps[0]?.svgNodes, last: taps.at(-1)?.svgNodes },
    listeners: { first: taps[0]?.listeners, last: taps.at(-1)?.listeners, max: Math.max(...taps.map(t => t.listeners || 0)) },
    nodesMetric: { first: taps[0]?.nodesMetric, last: taps.at(-1)?.nodesMetric, max: Math.max(...taps.map(t => t.nodesMetric || 0)) },
    regionPulsesAtEnd: taps.at(-1)?.regionPulses, confetti: taps.find(t => t.confetti)?.confetti ?? null
  };
}

async function scenario(page, { name, level, rate, theme = 'light', variant = 'baseline', round = 0, wantSnap = false }) {
  await setRate(page, 1);
  await page.js(`__perf.setVariant(${JSON.stringify(variant)})`);
  const prep = await page.js(`(() => {
    if (sheet.open) sheet.close();
    book.prefs.theme = ${JSON.stringify(theme)}; book.prefs.reduced = false; book.mode = 'classic';
    load(${level.i});
    const order = Engine.solve(board).order;
    let blocked = -1;
    for (let id = 0; id < board.arrows.length && blocked < 0; id++) if (state.live[id] && board.blockers[id].some(b => state.live[b])) blocked = id;
    return { order, blocked, n: board.n, arrows: board.arrows.length, theme: document.body.dataset.theme };
  })()`);
  await setRate(page, rate);
  await sleep(150);
  const loadToFrame = await page.js(`(async () => {
    __perf.acc = {};
    const t0 = performance.now(); load(${level.i}); const t1 = performance.now();
    const f1 = await new Promise(r => requestAnimationFrame(() => r(performance.now())));
    const f2 = await new Promise(r => requestAnimationFrame(() => r(performance.now())));
    return { loadSyncMs: t1 - t0, toFrame1Ms: f1 - t0, toFrame2Ms: f2 - t0, drawBoardMs: __perf.acc.drawBoard?.ms ?? null };
  })()`);
  const taps = [];
  taps.push(await tap(page, -1, { control: true, wantSnap }));
  if (prep.blocked >= 0) taps.push(await tap(page, prep.blocked, { wantSnap }));
  for (const id of prep.order) {
    let t = await tap(page, id, { wantSnap });
    if (!t.hitOk) {
      const live = await page.js(`state.live[${id}]`);
      if (live) { await page.js(`act(${id}); true`); await page.js('__perf.arm(); __perf.settle(400, false).then(() => true)'); t.fallbackAct = true; }
    }
    taps.push(t);
  }
  await setRate(page, 1);
  const end = await page.js(`({ status: Engine.status(state), sheetOpen: sheet.open, regionPulses: svg.querySelectorAll('.region-pulse').length })`);
  const sc = { name, level: level.i, n: prep.n, arrows: prep.arrows, rate, theme: prep.theme, variant, round,
    loadToFrame: Object.fromEntries(Object.entries(loadToFrame).map(([k, v]) => [k, r2(v)])), end, summary: summarise(taps), control: taps[0], taps: taps.slice(1) };
  if (!wantSnap) for (const t of sc.taps) delete t.snap;
  return sc;
}

(async () => {
  if (process.env.G07_CHECK) {
    for (const [k, src] of Object.entries({ INIT, HELPERS })) new vm.Script(src, { filename: k });
    console.log('[G07] page code compiles; large', LARGE, 'typical', TYPICAL);
    return;
  }
  const page = await launch({ width: 412, height: 915, scale: 2.625, mobile: true, initScript: INIT });
  try {
    await page.send('Performance.enable', {});
    await waitFor(page, `typeof state !== 'undefined' && typeof act === 'function' && document.querySelectorAll('#board g[role=button]').length > 0 && window.__perf && __perf.firstBoardFrame2 != null`);
    result.setup.userAgent = await page.js('navigator.userAgent');
    const timeLeft = () => BUDGET_MS - (Date.now() - T_START);

    // Phase A: cold start (page reload) to the first rAF frame that contains the board.
    for (const rate of [1, 4, 6]) for (const level of [TYPICAL, LARGE]) for (let rep = 0; rep < 3; rep++) {
      try { result.coldStart.push(await coldStart(page, rate, level, rep)); } catch (e) { result.errors.push({ phase: 'coldStart', rate, level: level.i, rep, error: String(e.stack || e) }); }
    }
    save();
    console.log('[G07] cold start done', Math.round((Date.now() - T_START) / 1000) + 's');
    console.log('[G07] helpers', await page.js(HELPERS));

    // Phase B: per-tap and escape-animation costs.
    const plan = [];
    for (const rate of [1, 4, 6]) for (const level of [TYPICAL, LARGE]) plan.push({ name: `matrix-L${level.i}-x${rate}`, level, rate });
    for (const theme of ['light', 'night', 'contrast', 'neon', 'pastel', 'nature']) plan.push({ name: `theme-${theme}-x4`, level: LARGE, rate: 4, theme });
    for (const round of [1, 2]) for (const variant of ['baseline', 'reuse', 'nofilter', 'filterStress']) plan.push({ name: `ab-${variant}-r${round}-x6`, level: LARGE, rate: 6, variant, round, wantSnap: variant === 'baseline' || variant === 'reuse' });
    for (const p of plan) {
      if (timeLeft() < 60000) { result.skipped.push(p.name); continue; }
      try {
        const sc = await scenario(page, p);
        result.scenarios.push(sc);
        const s = sc.summary;
        console.log(`[G07] ${p.name}: taps=${s.taps} miss=${s.missedHits} actP50=${s.actMs?.p50} drawP50=${s.drawBoardMs?.p50} tapSLS_P50=${s.tapScriptLayoutStyleMs?.p50} frameP50/P95/max=${s.flightFrameDeltaMs?.p50}/${s.flightFrameDeltaMs?.p95}/${s.flightFrameDeltaMs?.max} >25ms=${s.framesOver25ms}/${s.flightFrames} LT=${s.longTasks}`);
      } catch (e) {
        result.errors.push({ phase: 'scenario', name: p.name, error: String(e.stack || e) });
        console.log('[G07] ERROR', p.name, String(e.message || e));
        try { await setRate(page, 1); } catch {}
      }
      save();
    }

    // Equivalence of prototype A vs production drawBoard (same level, same tap order, DOM snapshot after every tap).
    result.equivalence = [];
    for (const round of [1, 2]) {
      const base = result.scenarios.find(s => s.name === `ab-baseline-r${round}-x6`), reuse = result.scenarios.find(s => s.name === `ab-reuse-r${round}-x6`);
      if (!base || !reuse) continue;
      const n = Math.min(base.taps.length, reuse.taps.length);
      let same = 0, firstDiff = null;
      for (let i = 0; i < n; i++) {
        if (base.taps[i].snapHash === reuse.taps[i].snapHash) same++;
        else if (!firstDiff) {
          const a = base.taps[i].snap || [], b = reuse.taps[i].snap || [];
          firstDiff = { tap: i, id: base.taps[i].id, onlyBaseline: a.filter(x => !b.includes(x)).slice(0, 3), onlyReuse: b.filter(x => !a.includes(x)).slice(0, 3) };
        }
      }
      result.equivalence.push({ round, compared: n, identical: same, firstDiff });
    }
    for (const s of result.scenarios) for (const t of s.taps) delete t.snap;

    // Side check: does the custom-board path used by tools/bench-render.cjs actually display the generated board?
    try {
      result.priorBenchReplication = await page.js(`(() => {
        if (sheet.open) sheet.close();
        const b = Generator.generateBoard(909, { width: 10, height: 10, count: 22, template: 'cascade' });
        book.mode = 'custom'; book.custom = { rules: 1, name: 'medium_10', n: b.n, paths: b.arrows }; load();
        const out = { generatedN: b.n, generatedArrows: b.arrows ? b.arrows.length : null, displayedN: board.n, displayedArrows: board.arrows.length, renderStats: window._renderStats, mode: book.mode, viewMessage: by('message').textContent };
        book.mode = 'classic'; load(0); return out;
      })()`);
    } catch (e) { result.errors.push({ phase: 'priorBenchReplication', error: String(e.stack || e) }); }

    result.pageErrors = page.errors.slice(0, 20);
    result.complete = true;
  } finally {
    result.elapsedSec = Math.round((Date.now() - T_START) / 1000);
    save();
    await page.close();
  }
  console.log('[G07] wrote', path.relative(ROOT, OUT), 'elapsed', result.elapsedSec + 's', 'errors', result.errors.length, 'skipped', result.skipped.length);
})().catch(e => { console.error(e); result.errors.push({ phase: 'fatal', error: String(e.stack || e) }); try { save(); } catch {} process.exit(1); });
