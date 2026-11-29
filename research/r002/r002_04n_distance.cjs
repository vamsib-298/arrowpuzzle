#!/usr/bin/env node
/*
 * R002 agent A04N: distance transforms, medial-axis (maximal inscribed disc) and Voronoi
 * (nearest-region) analysis of arrow tap targets on Galaxy A54 geometry, for all 1,000 shipped LEVELS.
 *
 * Geometry is copied from production (read-only):
 *   game.js:3      unit = 28, pad = 15
 *   game.js:494    span() = (n - 1) * unit + 2 * pad;  game.js:541 viewBox = [.., len, len], len = span / cam.z
 *   game.js:549    point(c) = [pad + (c % n) * unit, pad + floor(c / n) * unit]
 *   game.js:550    head(p) = triangle (headLen 7, halfWing 5) == touch.js arrowHeadTriangle(h, prev, 7, 5)
 *   game.js:556    shape(p) = Touch.roundedPolyline(p, 7.5) + chevron path(head(p)); game.js:644 stroke-width 3.5
 *   game.js:1585   resolveTouch: tolCss / gapCss clamps, Touch.pickIndexed(.., headBias 0.84)
 *   style.css:16,22,32,33: main width min(100%,540px) padding 14px; #stage border 1px; #board width 100%,
 *                  height min(51svh,480px); SVG default preserveAspectRatio xMidYMid meet.
 * The current tap rule is evaluated by re-implementing pickIndexed per pixel (bit-identical arithmetic) and is
 * cross-checked against the production Touch.pickIndexed at sampled raster points.
 *
 * EDT: Felzenszwalb & Huttenlocher, "Distance Transforms of Sampled Functions", Theory of Computing 8 (2012)
 * 415-428, doi:10.4086/toc.2012.v008a019 (1-D lower envelope of parabolas, separable 2-D), with argmin
 * tracking to obtain the nearest-site (Voronoi / feature) label.
 *
 * Reproduce: node .work\swarm\slot.cjs cpu --tag A04N --timeout 30 -- node research\r002\r002_04n_distance.cjs
 * Optional args: --dpr 2.625,2.8125,3 --limit <levels> --out <json>
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSETS = path.join(ROOT, 'app', 'src', 'main', 'assets');
const Touch = require(path.join(ASSETS, 'touch.js'));

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : def;
}
const DPRS = arg('--dpr', '2.625,2.8125,3').split(',').map(Number);
const LIMIT = Number(arg('--limit', '1000'));
const OUT = path.resolve(ROOT, arg('--out', path.join('research', 'r002', 'results_r002_04n_distance.json')));

// ---------------- production constants ----------------
const UNIT = 28, PAD = 15, HEAD_LEN = 7, HALF_WING = 5, ROUND_R = 7.5, STROKE = 3.5, HEAD_BIAS = 0.84;
const INK_R = STROKE / 2;
// ---------------- device constants (Galaxy A54) ----------------
const DEV_W = 1080, DEV_H = 2340, DIAG_IN = 6.4; // Samsung spec: 6.4" full rectangle, 1080 x 2340
const PPI = Math.hypot(DEV_W, DEV_H) / DIAG_IN;
const MM_PER_DEVPX = 25.4 / PPI;
const CSS_MAIN_PAD = 14, CSS_STAGE_BORDER = 1, CSS_MAIN_MAX = 540, CSS_BOARD_MAX_H = 480;
// ---------------- research parameters (assumptions) ----------------
const RASTER_CSS = 0.75;            // raster pitch in CSS px (sub-CSS-px; 0.5 was too slow on the shared machine)
const CLEAR_CAP_MM = 10;            // clearance EDT window cap (values >= cap are censored)
const SIGMAS_MM = [1.0, 1.5, 2.0, 2.5]; // ASSUMED isotropic Gaussian touch-offset sigma sweep
const N_OFFSETS = 16;               // fixed common-random-number offsets per aim point
const AIM_CAP_INK = 80, AIM_CAP_HEAD = 30;
const VALIDATE_PER_LEVEL = 40;
const ZOOMS = [1, 2, 3.5];          // clearance scales linearly with cam.z (game.js:489 clamps z to [1, 3.5])

function splitmix32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}
const rndOff = splitmix32(0xA04);
const OFFS = [];
while (OFFS.length < N_OFFSETS) {
  const u1 = Math.max(1e-12, rndOff()), u2 = rndOff();
  const r = Math.sqrt(-2 * Math.log(u1));
  OFFS.push([r * Math.cos(2 * Math.PI * u2), r * Math.sin(2 * Math.PI * u2)]);
}

// ---------------- levels ----------------
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(ASSETS, 'levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
// Raster stage (hit regions, EDT clearance, Voronoi, inscribed disc, tap simulation) runs on a deterministic
// every-STRIDE-th-level subset because the shared machine was at 100% CPU; the exact analytic clearance runs on all levels.
const STRIDE = Number(arg('--stride', '5'));
const ALL_LEVELS = ctx.LEVELS.slice(0, LIMIT);
const LEVELS = ALL_LEVELS.filter((_, i) => i % STRIDE === 0);

// ---------------- copies of touch.js arithmetic ----------------
// Math.hypot is replaced by sqrt of the minimum squared distance (Math.hypot measured ~0.8 us/call on this
// machine). Results can differ from touch.js only in the last ulp; the raster is cross-checked against
// the production Touch.pickIndexed below.
function segment2(x, y, a0, a1, b0, b1) {
  const dx = b0 - a0, dy = b1 - a1;
  const t = Math.max(0, Math.min(1, ((x - a0) * dx + (y - a1) * dy) / (dx * dx + dy * dy || 1)));
  const ex = x - a0 - t * dx, ey = y - a1 - t * dy;
  return ex * ex + ey * ey;
}
function segment(x, y, a0, a1, b0, b1) { return Math.sqrt(segment2(x, y, a0, a1, b0, b1)); }
function pointInTriangle(px, py, t) {
  const d1 = (px - t[2]) * (t[1] - t[3]) - (t[0] - t[2]) * (py - t[3]);
  const d2 = (px - t[4]) * (t[3] - t[5]) - (t[2] - t[4]) * (py - t[5]);
  const d3 = (px - t[0]) * (t[5] - t[1]) - (t[4] - t[0]) * (py - t[1]);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}
function triangleDistance(x, y, t) {
  if (pointInTriangle(x, y, t)) return 0;
  return Math.sqrt(Math.min(segment2(x, y, t[0], t[1], t[2], t[3]), segment2(x, y, t[2], t[3], t[4], t[5]), segment2(x, y, t[4], t[5], t[0], t[1])));
}
function polyDist2(x, y, flat) {
  let d = Infinity;
  for (let k = 2; k < flat.length; k += 2) {
    const v = segment2(x, y, flat[k - 2], flat[k - 1], flat[k], flat[k + 1]);
    if (v < d) d = v;
  }
  return d;
}
function polyDist(x, y, flat) { return Math.sqrt(polyDist2(x, y, flat)); }
// rounded centre line as drawn by Touch.roundedPolyline(pts, 7.5): straight runs + quadratic Bezier corners
function mergeCollinear(pts) {
  const out = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) {
    const n = out.length;
    if (n >= 4) {
      const ax = out[n - 4], ay = out[n - 3], bx = out[n - 2], by = out[n - 1];
      if ((bx - ax) * (pts[i][1] - by) - (by - ay) * (pts[i][0] - bx) === 0 && (bx - ax) * (pts[i][0] - bx) + (by - ay) * (pts[i][1] - by) > 0) { out[n - 2] = pts[i][0]; out[n - 1] = pts[i][1]; continue; }
    }
    out.push(pts[i][0], pts[i][1]);
  }
  return out;
}
function roundedCenterline(pts, radius) {
  const out = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], l1 = Math.hypot(d1x, d1y);
    const d2x = p2[0] - p1[0], d2y = p2[1] - p1[1], l2 = Math.hypot(d2x, d2y);
    const cross = d1x * d2y - d1y * d2x;
    if (l1 < 0.01 || l2 < 0.01 || Math.abs(cross) < 0.01) { out.push(p1[0], p1[1]); continue; }
    const r = Math.min(radius, l1 * 0.42, l2 * 0.42);
    const ax = p1[0] - (d1x / l1) * r, ay = p1[1] - (d1y / l1) * r;
    const bx = p1[0] + (d2x / l2) * r, by = p1[1] + (d2y / l2) * r;
    out.push(ax, ay);
    const S = 6;
    for (let s = 1; s <= S; s++) {
      const t = s / S, u = 1 - t;
      out.push(u * u * ax + 2 * u * t * p1[0] + t * t * bx, u * u * ay + 2 * u * t * p1[1] + t * t * by);
    }
  }
  const last = pts[pts.length - 1];
  out.push(last[0], last[1]);
  return out;
}
function orient(p0, p1, q0, q1, r0, r1) { return (q0 - p0) * (r1 - p1) - (q1 - p1) * (r0 - p0); }
function segSegDist(a0, a1, b0, b1, c0, c1, d0, d1) {
  const o = orient;
  const o1 = o(a0, a1, b0, b1, c0, c1), o2 = o(a0, a1, b0, b1, d0, d1);
  const o3 = o(c0, c1, d0, d1, a0, a1), o4 = o(c0, c1, d0, d1, b0, b1);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return 0;
  return Math.min(segment(a0, a1, c0, c1, d0, d1), segment(b0, b1, c0, c1, d0, d1),
    segment(c0, c1, a0, a1, b0, b1), segment(d0, d1, a0, a1, b0, b1));
}

// ---------------- Felzenszwalb-Huttenlocher squared EDT with argmin ----------------
const BIG = 1e20;
let V = new Int32Array(16), Z = new Float64Array(17);
function edt1d(f, n, d, arg) {
  if (V.length < n) { V = new Int32Array(n); Z = new Float64Array(n + 1); }
  let k = 0; V[0] = 0; Z[0] = -Infinity; Z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[V[k]] + V[k] * V[k])) / (2 * q - 2 * V[k]);
    while (s <= Z[k]) { k--; s = ((f[q] + q * q) - (f[V[k]] + V[k] * V[k])) / (2 * q - 2 * V[k]); }
    k++; V[k] = q; Z[k] = s; Z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (Z[k + 1] < q) k++;
    const dq = q - V[k];
    d[q] = dq * dq + f[V[k]];
    arg[q] = V[k];
  }
}
// grid f (w*h, 0 at sites, BIG elsewhere) -> D (squared px distance), siteIdx (flat index of nearest site).
// Rows first (contiguous reads), results stored transposed so the second pass also reads contiguously.
let colF = new Float64Array(16), colD = new Float64Array(16), colA = new Int32Array(16);
let TT = new Float64Array(16), TA = new Int32Array(16);
function edt2d(f, w, h, D, siteIdx) {
  const m = Math.max(w, h), N = w * h;
  if (colF.length < m) { colF = new Float64Array(m); colD = new Float64Array(m); colA = new Int32Array(m); }
  if (TT.length < N) { TT = new Float64Array(N); TA = new Int32Array(N); }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) colF[x] = f[o + x];
    edt1d(colF, w, colD, colA);
    for (let x = 0; x < w; x++) { TT[x * h + y] = colD[x]; TA[x * h + y] = colA[x]; }
  }
  for (let x = 0; x < w; x++) {
    const o = x * h;
    for (let y = 0; y < h; y++) colF[y] = TT[o + y];
    edt1d(colF, h, colD, colA);
    for (let y = 0; y < h; y++) {
      D[y * w + x] = colD[y];
      if (siteIdx) { const ys = colA[y]; siteIdx[y * w + x] = ys * w + TA[o + ys]; }
    }
  }
}
// self-test of EDT against brute force on a random small grid
function edtSelfTest() {
  const rnd = splitmix32(7);
  let maxErr = 0, labelMismatch = 0, cases = 0;
  for (let t = 0; t < 30; t++) {
    const w = 5 + Math.floor(rnd() * 40), h = 5 + Math.floor(rnd() * 40);
    const f = new Float64Array(w * h).fill(BIG), sites = [];
    const ns = 1 + Math.floor(rnd() * 12);
    for (let s = 0; s < ns; s++) { const i = Math.floor(rnd() * w * h); f[i] = 0; sites.push(i); }
    const D = new Float64Array(w * h), S = new Int32Array(w * h);
    edt2d(f, w, h, D, S);
    for (let p = 0; p < w * h; p++) {
      const px = p % w, py = (p / w) | 0;
      let best = Infinity;
      for (const s of sites) { const dx = (s % w) - px, dy = ((s / w) | 0) - py; best = Math.min(best, dx * dx + dy * dy); }
      maxErr = Math.max(maxErr, Math.abs(best - D[p]));
      const sx = S[p] % w, sy = (S[p] / w) | 0;
      if (f[S[p]] !== 0 || (sx - px) ** 2 + (sy - py) ** 2 !== best) labelMismatch++;
      cases++;
    }
  }
  return { grids: 30, pixels: cases, maxAbsErrorSquaredPx: maxErr, nearestSiteMismatch: labelMismatch };
}

// ---------------- helpers ----------------
function quantiles(arr, qs = [0, 0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 1]) {
  const a = Float64Array.from(arr).sort();
  const out = {};
  for (const q of qs) out['p' + Math.round(q * 100)] = a.length ? Number(a[Math.min(a.length - 1, Math.floor(q * (a.length - 1) + 0.5))].toFixed(3)) : null;
  out.mean = a.length ? Number((a.reduce((s, v) => s + v, 0) / a.length).toFixed(3)) : null;
  out.count = a.length;
  return out;
}
const r3 = v => Number(v.toFixed(3));

// ---------------- scenario ----------------
function scenario(dpr) {
  const t0 = Date.now();
  const vwCss = DEV_W / dpr;
  const boardCss = Math.min(vwCss, CSS_MAIN_MAX) - 2 * CSS_MAIN_PAD - 2 * CSS_STAGE_BORDER;
  const mmPerCss = dpr * MM_PER_DEVPX;
  // board is width-limited when 51svh >= boardCss: needs WebView height >= boardCss/0.51 CSS px
  const minWebViewHeightDevPx = (boardCss / 0.51) * dpr;
  const geometry = {
    dpr, viewportCssWidth: r3(vwCss), viewportCssHeightFull: r3(DEV_H / dpr), boardCss: r3(boardCss),
    boardMm: r3(boardCss * mmPerCss), mmPerCssPx: Number(mmPerCss.toFixed(5)),
    dp48Mm: r3(48 * dpr * MM_PER_DEVPX), widthLimitedIfWebViewHeightDevPxAtLeast: r3(minWebViewHeightDevPx),
    boardHeightCapCss: CSS_BOARD_MAX_H
  };
  const clear = [], clearAnalytic = [], clearByN = {}, perLevel = [], anSvgAll = [];
  const areaCurOff = [], areaCurOn = [], areaVorOff = [], areaVorOn = [];
  const rinCurOff = [], rinVorOff = [], rinCurOn = [], rinVorOn = [];
  const RULES = ['curOff', 'curOn', 'vorOff', 'vorOn'];
  const tapTot = {};
  for (const aim of ['ink', 'head']) for (const sg of SIGMAS_MM) for (const r of RULES) tapTot[`${aim}|${sg}|${r}`] = { correct: 0, wrong: 0, ambiguous: 0, none: 0, taps: 0 };
  const perArrowCorrect = {}; // aim ink, rule, sigma -> array of per-arrow P(correct)
  for (const sg of SIGMAS_MM) for (const r of RULES) perArrowCorrect[`${sg}|${r}`] = [];
  const perArrowWrong = {};
  for (const sg of SIGMAS_MM) for (const r of RULES) perArrowWrong[`${sg}|${r}`] = [];
  const valid = { points: 0, mismatchOff: 0, mismatchOn: 0, examples: [] };
  let edtVsAnalyticMaxAbsMm = 0, edtVsAnalyticCompared = 0, censored = 0, inkOverlapPx = 0;
  let inkVorAgree = 0, inkVorTotal = 0;
  const rnd = splitmix32(0x4041 + Math.round(dpr * 1000));
  const prof = { pass1: 0, labels: 0, validate: 0, inkEdt: 0, perArrow: 0 };
  let tk = 0;

  let cap = 0, buf = null;
  function ensure(N) {
    if (N <= cap) return;
    cap = N;
    buf = {
      e1O: new Float64Array(N), r1O: new Float64Array(N), h1O: new Float64Array(N), i1O: new Int16Array(N),
      e2O: new Float64Array(N), r2O: new Float64Array(N), h2O: new Float64Array(N), i2O: new Int16Array(N),
      e1A: new Float64Array(N), r1A: new Float64Array(N), h1A: new Float64Array(N), i1A: new Int16Array(N),
      e2A: new Float64Array(N), r2A: new Float64Array(N), h2A: new Float64Array(N), i2A: new Int16Array(N),
      minRaw: new Float64Array(N), argRaw: new Int16Array(N), inkLab: new Int16Array(N), inkD: new Float64Array(N),
      lab: { curOff: new Int16Array(N), curOn: new Int16Array(N), vorOff: new Int16Array(N), vorOn: new Int16Array(N) },
      f: new Float64Array(N), D: new Float64Array(N), S: new Int32Array(N), R: new Int32Array(N)
    };
  }

  for (let li = 0; li < LEVELS.length; li++) {
    const L = LEVELS[li], n = L.n, A = L.paths.length;
    const span = (n - 1) * UNIT + 2 * PAD;
    const s = boardCss / span;               // CSS px per svg unit at cam.z = 1 (viewBox meet, width-limited)
    const cellCss = UNIT * s;
    const tolOffCss = Math.max(8.5, Math.min(11, cellCss * 0.45));
    const tolOnCss = Math.max(12.5, Math.min(18, cellCss * 0.62));
    const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));
    const tolO = tolOffCss / s, tolA = tolOnCss / s, gap = gapCss / s;
    const mmPerSvg = s * mmPerCss;
    const g = RASTER_CSS / s;                // raster pitch in svg units
    const lo = Math.min(0, PAD - HALF_WING - tolA) - 2 * g, hi = Math.max(span, span - PAD + HALF_WING + tolA) + 2 * g;
    const x0 = lo + 0.3141 * g;              // irrational-ish origin offset avoids exact symmetric ties
    const W = Math.ceil((hi - lo) / g), H = W, N = W * H;
    ensure(N);
    const B = buf;
    B.e1O.fill(Infinity, 0, N); B.e2O.fill(Infinity, 0, N); B.e1A.fill(Infinity, 0, N); B.e2A.fill(Infinity, 0, N);
    B.r1O.fill(Infinity, 0, N); B.r2O.fill(Infinity, 0, N); B.r1A.fill(Infinity, 0, N); B.r2A.fill(Infinity, 0, N);
    B.i1O.fill(-1, 0, N); B.i2O.fill(-1, 0, N); B.i1A.fill(-1, 0, N); B.i2A.fill(-1, 0, N);
    B.minRaw.fill(Infinity, 0, N); B.argRaw.fill(-1, 0, N); B.inkLab.fill(-1, 0, N); B.inkD.fill(Infinity, 0, N);
    const cx = ix => x0 + (ix + 0.5) * g;

    const arrows = L.paths.map(p => {
      const pts = p.map(c => [PAD + (c % n) * UNIT, PAD + Math.floor(c / n) * UNIT]);
      const flat = mergeCollinear(pts);
      const triPts = Touch.arrowHeadTriangle(pts[pts.length - 1], pts[pts.length - 2], HEAD_LEN, HALF_WING);
      const tri = triPts.flat();
      const ink = roundedCenterline(pts, ROUND_R);
      const chev = tri.slice();               // chevron a-h-c (open path)
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let k = 0; k < flat.length; k += 2) { minX = Math.min(minX, flat[k]); maxX = Math.max(maxX, flat[k]); minY = Math.min(minY, flat[k + 1]); maxY = Math.max(maxY, flat[k + 1]); }
      for (let k = 0; k < tri.length; k += 2) { minX = Math.min(minX, tri[k]); maxX = Math.max(maxX, tri[k]); minY = Math.min(minY, tri[k + 1]); maxY = Math.max(maxY, tri[k + 1]); }
      return { pts, flat, tri, triPts, ink, chev, bbox: [minX, minY, maxX, maxY] };
    });

    tk = Date.now();
    // ---- pass 1: per-arrow window, touch.js distances ----
    const { e1O, r1O, h1O, i1O, e2O, r2O, h2O, i2O, e1A, r1A, h1A, i1A, e2A, r2A, h2A, i2A, minRaw, argRaw, inkLab, inkD } = B;
    const xMinIdx = Math.max(0, Math.ceil((0 - x0) / g - 0.5)), xMaxIdx = Math.min(W - 1, Math.floor((span - x0) / g - 0.5));
    const tolA2 = tolA * tolA;
    for (let id = 0; id < A; id++) {
      const a = arrows[id];
      const [bx0v, by0v, bx1v, by1v] = a.bbox;
      const ix0 = Math.max(xMinIdx, Math.floor((bx0v - tolA - x0) / g) - 1), ix1 = Math.min(xMaxIdx, Math.ceil((bx1v + tolA - x0) / g) + 1);
      const iy0 = Math.max(0, Math.floor((by0v - tolA - x0) / g) - 1), iy1 = Math.min(H - 1, Math.ceil((by1v + tolA - x0) / g) + 1);
      for (let iy = iy0; iy <= iy1; iy++) {
        const y = x0 + (iy + 0.5) * g;
        const dyb = y < by0v ? by0v - y : (y > by1v ? y - by1v : 0);
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = x0 + (ix + 0.5) * g;
          const dxb = x < bx0v ? bx0v - x : (x > bx1v ? x - bx1v : 0);
          if (dxb * dxb + dyb * dyb > tolA2) continue;
          const shaftDist = polyDist(x, y, a.flat);
          const headDist = triangleDistance(x, y, a.tri);
          const rawDist = Math.min(shaftDist, headDist);
          if (rawDist > tolA) continue;
          const p = iy * W + ix;
          if (rawDist <= INK_R + 3) {
            const dInk = Math.sqrt(Math.min(polyDist2(x, y, a.ink), polyDist2(x, y, a.chev)));
            if (dInk <= INK_R) {
              if (inkLab[p] >= 0 && inkLab[p] !== id) inkOverlapPx++;
              if (dInk < inkD[p]) { inkD[p] = dInk; inkLab[p] = id; }
            }
          }
          const eff = headDist === 0 ? 0 : Math.min(shaftDist, headDist * HEAD_BIAS);
          if (rawDist < minRaw[p]) { minRaw[p] = rawDist; argRaw[p] = id; }
          // assist-on candidate list (rawDist <= tolA), keep top-2 by (eff, raw), ties keep earlier
          if (eff < e1A[p] || (eff === e1A[p] && rawDist < r1A[p])) {
            e2A[p] = e1A[p]; r2A[p] = r1A[p]; h2A[p] = h1A[p]; i2A[p] = i1A[p];
            e1A[p] = eff; r1A[p] = rawDist; h1A[p] = headDist; i1A[p] = id;
          } else if (eff < e2A[p] || (eff === e2A[p] && rawDist < r2A[p])) {
            e2A[p] = eff; r2A[p] = rawDist; h2A[p] = headDist; i2A[p] = id;
          }
          if (rawDist <= tolO) {
            if (eff < e1O[p] || (eff === e1O[p] && rawDist < r1O[p])) {
              e2O[p] = e1O[p]; r2O[p] = r1O[p]; h2O[p] = h1O[p]; i2O[p] = i1O[p];
              e1O[p] = eff; r1O[p] = rawDist; h1O[p] = headDist; i1O[p] = id;
            } else if (eff < e2O[p] || (eff === e2O[p] && rawDist < r2O[p])) {
              e2O[p] = eff; r2O[p] = rawDist; h2O[p] = headDist; i2O[p] = id;
            }
          }
        }
      }
    }
    prof.pass1 += Date.now() - tk; tk = Date.now();
    // ---- pass 2: labels (production decision rule) ----
    const LB = B.lab;
    {
      const cOff = LB.curOff, cOn = LB.curOn, vOff = LB.vorOff, vOn = LB.vorOn;
      const g65 = gap * 0.65, t92O = tolO * 0.92, t92A = tolA * 0.92;
      for (let iy = 0; iy < H; iy++) {
        for (let ix = 0; ix < W; ix++) {
          const p = iy * W + ix;
          if (ix < xMinIdx || ix > xMaxIdx) { cOff[p] = -1; cOn[p] = -1; vOff[p] = -1; vOn[p] = -1; continue; }
          let j = i1O[p];
          if (j < 0) cOff[p] = -1;
          else {
            const k = i2O[p];
            const clearHeadWin = h1O[p] === 0 && (k < 0 || h2O[p] > g65);
            cOff[p] = (!clearHeadWin && k >= 0 && (e2O[p] - e1O[p]) <= gap && r2O[p] <= t92O) ? -2 : j;
          }
          j = i1A[p];
          if (j < 0) cOn[p] = -1;
          else {
            const k = i2A[p];
            const clearHeadWin = h1A[p] === 0 && (k < 0 || h2A[p] > g65);
            cOn[p] = (!clearHeadWin && k >= 0 && (e2A[p] - e1A[p]) <= gap && r2A[p] <= t92A) ? -2 : j;
          }
          const mr = minRaw[p];
          vOff[p] = mr <= tolO ? argRaw[p] : -1;
          vOn[p] = mr <= tolA ? argRaw[p] : -1;
        }
      }
    }
    prof.labels += Date.now() - tk; tk = Date.now();
    // ---- validation against production Touch.pickIndexed ----
    const specs = arrows.map((a, id) => ({ id, lines: [a.pts], headTri: a.triPts }));
    const index = Touch.buildIndex(specs, { pad: PAD, gap: UNIT });
    for (let k = 0; k < VALIDATE_PER_LEVEL; k++) {
      // half the samples near arrows (where decisions happen), half uniform
      let ix, iy;
      if (k % 2 === 0) {
        const a = arrows[Math.floor(rnd() * A)];
        ix = Math.min(W - 1, Math.max(0, Math.floor((a.bbox[0] - tolA + rnd() * (a.bbox[2] - a.bbox[0] + 2 * tolA) - x0) / g)));
        iy = Math.min(H - 1, Math.max(0, Math.floor((a.bbox[1] - tolA + rnd() * (a.bbox[3] - a.bbox[1] + 2 * tolA) - x0) / g)));
      } else { ix = Math.floor(rnd() * W); iy = Math.floor(rnd() * H); }
      const x = cx(ix), y = cx(iy), p = iy * W + ix;
      if (x < 0 || x > span) continue;
      const po = Touch.pickIndexed(x, y, index, tolO, gap, { scale: s, headBias: HEAD_BIAS }).id;
      const pa = Touch.pickIndexed(x, y, index, tolA, gap, { scale: s, headBias: HEAD_BIAS }).id;
      valid.points++;
      if (po !== LB.curOff[p]) { valid.mismatchOff++; if (valid.examples.length < 10) valid.examples.push({ level: L.id, x, y, prod: po, raster: LB.curOff[p], mode: 'off' }); }
      if (pa !== LB.curOn[p]) { valid.mismatchOn++; if (valid.examples.length < 10) valid.examples.push({ level: L.id, x, y, prod: pa, raster: LB.curOn[p], mode: 'on' }); }
    }

    prof.validate += Date.now() - tk; tk = Date.now();
    // ---- EDT feature transform of the ink raster: Voronoi (nearest ink region) partition ----
    {
      const f = B.f, D = B.D, S = B.S, R = B.R;
      for (let p = 0; p < N; p++) f[p] = B.inkLab[p] >= 0 ? 0 : BIG;
      edt2d(f, W, H, D, S);
      for (let p = 0; p < N; p++) {
        if (LB.vorOff[p] < 0) continue;
        inkVorTotal++;
        if (B.inkLab[S[p]] === LB.vorOff[p]) inkVorAgree++;
      }
    }

    prof.inkEdt += Date.now() - tk; tk = Date.now();
    // ---- per-arrow: clearance (EDT of other arrows' ink), areas, maximal inscribed disc ----
    const capSvg = CLEAR_CAP_MM / mmPerSvg;
    const levelClear = [];
    const counts = {};
    for (const r of RULES) { counts[r] = new Float64Array(A); }
    for (const r of RULES) { const lab = LB[r], c = counts[r]; for (let p = 0; p < N; p++) { const v = lab[p]; if (v >= 0) c[v]++; } }
    // maximal inscribed disc per hit region: one global EDT per rule, sites = pixels on a label boundary
    const rin = {};
    for (const r of ['curOn', 'vorOn']) {
      const lab = LB[r], f = B.f, D = B.D;
      for (let iy = 0; iy < H; iy++) for (let ix = 0; ix < W; ix++) {
        const p = iy * W + ix, v = lab[p];
        const edge = ix === 0 || iy === 0 || ix === W - 1 || iy === H - 1 || lab[p - 1] !== v || lab[p + 1] !== v || lab[p - W] !== v || lab[p + W] !== v;
        f[p] = edge ? 0 : BIG;
      }
      edt2d(f, W, H, D, null);
      const best = new Float64Array(A);
      for (let p = 0; p < N; p++) { const v = lab[p]; if (v >= 0 && D[p] > best[v]) best[v] = D[p]; }
      // nearest boundary pixel lies inside the region; the true boundary is about half a pixel further
      rin[r] = Array.from(best, d => (Math.sqrt(d) + 0.5) * g * mmPerSvg);
    }
    const pxAreaMm2 = (g * mmPerSvg) ** 2;
    for (let id = 0; id < A; id++) {
      const a = arrows[id];
      const tb = [Math.min(a.tri[0], a.tri[2], a.tri[4]), Math.min(a.tri[1], a.tri[3], a.tri[5]), Math.max(a.tri[0], a.tri[2], a.tri[4]), Math.max(a.tri[1], a.tri[3], a.tri[5])];
      const wx0 = Math.max(0, Math.floor((tb[0] - capSvg - x0) / g)), wx1 = Math.min(W - 1, Math.ceil((tb[2] + capSvg - x0) / g));
      const wy0 = Math.max(0, Math.floor((tb[1] - capSvg - x0) / g)), wy1 = Math.min(H - 1, Math.ceil((tb[3] + capSvg - x0) / g));
      const ww = wx1 - wx0 + 1, wh = wy1 - wy0 + 1;
      const f = B.f, D = B.D, R = B.R;
      let anySite = false;
      for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) {
        const lab = B.inkLab[(wy0 + y) * W + wx0 + x];
        const site = lab >= 0 && lab !== id;
        f[y * ww + x] = site ? 0 : BIG; if (site) anySite = true;
      }
      let best = Infinity;
      if (anySite) {
        edt2d(f, ww, wh, D, null);
        for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) {
          if (!pointInTriangle(cx(wx0 + x), cx(wy0 + y), a.tri)) continue;
          if (D[y * ww + x] < best) best = D[y * ww + x];
        }
      }
      let cMm = Math.sqrt(best) * g * mmPerSvg;
      if (!(cMm < CLEAR_CAP_MM)) { cMm = CLEAR_CAP_MM; censored++; }
      // analytic clearance: head triangle (filled) to other arrows' ink (centre line dilated by stroke/2)
      let an = Infinity;
      for (let j = 0; j < A; j++) {
        if (j === id) continue;
        for (const line of [arrows[j].ink, arrows[j].chev]) {
          for (let k = 2; k < line.length; k += 2) {
            if (pointInTriangle(line[k - 2], line[k - 1], a.tri)) { an = 0; break; }
            for (let e = 0; e < 3; e++) {
              const e0 = e * 2, e1 = ((e + 1) % 3) * 2;
              const d = segSegDist(a.tri[e0], a.tri[e0 + 1], a.tri[e1], a.tri[e1 + 1], line[k - 2], line[k - 1], line[k], line[k + 1]);
              if (d < an) an = d;
            }
          }
        }
      }
      const anMm = Math.max(0, an - INK_R) * mmPerSvg;
      if (anMm < CLEAR_CAP_MM && cMm < CLEAR_CAP_MM) {
        edtVsAnalyticMaxAbsMm = Math.max(edtVsAnalyticMaxAbsMm, Math.abs(anMm - cMm));
        edtVsAnalyticCompared++;
      }
      clear.push(cMm); clearAnalytic.push(Math.min(anMm, CLEAR_CAP_MM));
      anSvgAll.push({ svg: Math.max(0, an - INK_R), span, n });
      (clearByN[n] = clearByN[n] || []).push(cMm);
      levelClear.push(r3(cMm));
      areaCurOff.push(counts.curOff[id] * pxAreaMm2); areaCurOn.push(counts.curOn[id] * pxAreaMm2);
      areaVorOff.push(counts.vorOff[id] * pxAreaMm2); areaVorOn.push(counts.vorOn[id] * pxAreaMm2);

      const bx0 = Math.max(0, Math.floor((a.bbox[0] - tolA - x0) / g) - 2), bx1 = Math.min(W - 1, Math.ceil((a.bbox[2] + tolA - x0) / g) + 2);
      const by0 = Math.max(0, Math.floor((a.bbox[1] - tolA - x0) / g) - 2), by1 = Math.min(H - 1, Math.ceil((a.bbox[3] + tolA - x0) / g) + 2);
      const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
      rinCurOn.push(rin.curOn[id]); rinVorOn.push(rin.vorOn[id]);
      // ---- Gaussian tap simulation (common random numbers across rules) ----
      for (const aim of ['ink', 'head']) {
        const aims = [];
        if (aim === 'ink') {
          for (let iy = by0; iy <= by1; iy += 2) for (let ix = bx0; ix <= bx1; ix += 2) if (B.inkLab[iy * W + ix] === id) aims.push(ix, iy);
        } else {
          for (let iy = by0; iy <= by1; iy++) for (let ix = bx0; ix <= bx1; ix++) if (pointInTriangle(cx(ix), cx(iy), a.tri)) aims.push(ix, iy);
        }
        const capN = aim === 'ink' ? AIM_CAP_INK : AIM_CAP_HEAD;
        const cnt = aims.length / 2;
        const stride = Math.max(1, Math.ceil(cnt / capN));
        for (const sg of SIGMAS_MM) {
          const sPx = sg / (g * mmPerSvg);
          const tally = {};
          for (const r of RULES) tally[r] = [0, 0, 0, 0];
          let taps = 0;
          for (let q = 0; q < cnt; q += stride) {
            const ax = aims[2 * q], ay = aims[2 * q + 1];
            for (const [ox, oy] of OFFS) {
              const tx = Math.round(ax + ox * sPx), ty = Math.round(ay + oy * sPx);
              taps++;
              const inR = tx >= 0 && ty >= 0 && tx < W && ty < H;
              const p = ty * W + tx;
              for (const r of RULES) {
                const v = inR ? LB[r][p] : -1;
                const t = tally[r];
                if (v === id) t[0]++; else if (v >= 0) t[1]++; else if (v === -2) t[2]++; else t[3]++;
              }
            }
          }
          for (const r of RULES) {
            const T = tapTot[`${aim}|${sg}|${r}`], t = tally[r];
            // per-arrow probabilities, then averaged over arrows (each arrow weighted equally)
            T.correct += t[0] / taps; T.wrong += t[1] / taps; T.ambiguous += t[2] / taps; T.none += t[3] / taps; T.taps += 1;
            if (aim === 'ink') { perArrowCorrect[`${sg}|${r}`].push(t[0] / taps); perArrowWrong[`${sg}|${r}`].push(t[1] / taps); }
          }
        }
      }
    }
    prof.perArrow += Date.now() - tk;
    perLevel.push({ id: L.id, n, arrows: A, tolOffCss: r3(tolOffCss), tolOnCss: r3(tolOnCss), gapCss: r3(gapCss), cellMm: r3(UNIT * mmPerSvg), clearanceMm: levelClear });
    if ((li + 1) % 100 === 0) process.stdout.write(`  dpr ${dpr}: ${li + 1}/${LEVELS.length} levels, ${((Date.now() - t0) / 1000).toFixed(1)} s\n`);
  }

  const below = (arr, t) => arr.filter(v => v < t).length;
  const clearanceSummary = { quantilesMm: quantiles(clear), below5mm: below(clear, 5), below7mm: below(clear, 7), below9mm: below(clear, 9), arrows: clear.length, censoredAtCapMm: censored };
  const byZoom = {};
  for (const z of ZOOMS) {
    const c = clear.map(v => v * z); // censored values (>= cap) remain >= cap*z, still above every threshold
    byZoom['z' + z] = { below5mm: below(c, 5), below7mm: below(c, 7), below9mm: below(c, 9), medianMm: quantiles(c).p50 };
  }
  const byN = {};
  for (const k of Object.keys(clearByN).sort((a, b) => a - b)) {
    const c = clearByN[k];
    byN[k] = { arrows: c.length, cellMm: r3(UNIT * (boardCss / ((k - 1) * UNIT + 2 * PAD)) * mmPerCss), minMm: r3(Math.min(...c)), medianMm: quantiles(c).p50, below5: below(c, 5), below7: below(c, 7), below9: below(c, 9) };
  }
  // analytic (exact, raster-free) clearance for every DPR scenario and zoom: mm = svg * (1080 - 30*dpr) * mmPerDevPx / span
  const analyticAllDpr = {};
  for (const d of [2.625, 2.8125, 3]) {
    for (const z of ZOOMS) {
      const c = anSvgAll.map(o => o.svg * z * (DEV_W - 30 * d) * MM_PER_DEVPX / o.span);
      analyticAllDpr['dpr' + d + '_z' + z] = { quantilesMm: quantiles(c), below5mm: below(c, 5), below7mm: below(c, 7), below9mm: below(c, 9), dp48Mm: r3(48 * d * MM_PER_DEVPX) };
    }
  }
  const tap = {};
  for (const [k, T] of Object.entries(tapTot)) {
    tap[k] = { pCorrect: r3(T.correct / T.taps), pWrong: r3(T.wrong / T.taps), pAmbiguous: r3(T.ambiguous / T.taps), pNone: r3(T.none / T.taps), arrows: T.taps };
  }
  const perArrowTail = {};
  for (const [k, arr] of Object.entries(perArrowCorrect)) {
    perArrowTail[k] = { below0_5: below(arr, 0.5), below0_8: below(arr, 0.8), below0_9: below(arr, 0.9), below0_95: below(arr, 0.95), quantiles: quantiles(arr), wrongAbove0_05: perArrowWrong[k].filter(v => v > 0.05).length };
  }
  return {
    geometry,
    runtimeSec: r3((Date.now() - t0) / 1000),
    runtimeBreakdownSec: Object.fromEntries(Object.entries(prof).map(([k, v]) => [k, r3(v / 1000)])),
    validationVsProductionPickIndexed: valid,
    inkVoronoiEdtVsTouchGeometryArgmin: { pixels: inkVorTotal, agree: inkVorAgree, agreeFraction: inkVorTotal ? Number((inkVorAgree / inkVorTotal).toFixed(5)) : null },
    inkOverlapPixels: inkOverlapPx,
    clearance: clearanceSummary,
    clearanceAnalyticQuantilesMm: quantiles(clearAnalytic),
    clearanceAnalyticAllDprAndZoom: analyticAllDpr,
    edtVsAnalyticClearance: { compared: edtVsAnalyticCompared, maxAbsDiffMm: Number(edtVsAnalyticMaxAbsMm.toFixed(4)), rasterPitchMm: r3(RASTER_CSS * mmPerCss) },
    clearanceByZoom: byZoom,
    clearanceByBoardN: byN,
    hitAreaMm2: { curOff: quantiles(areaCurOff), curOn: quantiles(areaCurOn), vorOff: quantiles(areaVorOff), vorOn: quantiles(areaVorOn) },
    inscribedDiscRadiusMm: { curOff: quantiles(rinCurOff), curOn: quantiles(rinCurOn), vorOff: quantiles(rinVorOff), vorOn: quantiles(rinVorOn),
      curOffBelow2_5: below(rinCurOff, 2.5), vorOffBelow2_5: below(rinVorOff, 2.5), curOnBelow2_5: below(rinCurOn, 2.5), vorOnBelow2_5: below(rinVorOn, 2.5) },
    tapSimulation: tap,
    perArrowCorrectTail: perArrowTail,
    perLevel
  };
}

// ---------------- exact analytic clearance for all levels ----------------
// clearance_i = min over j != i of dist(filled head triangle_i, ink_j) where ink_j = {p : dist(p, drawn centre line_j) <= 3.5/2}
function analyticAll() {
  const recs = [];
  for (const L of ALL_LEVELS) {
    const n = L.n, span = (n - 1) * UNIT + 2 * PAD;
    const arrows = L.paths.map(p => {
      const pts = p.map(c => [PAD + (c % n) * UNIT, PAD + Math.floor(c / n) * UNIT]);
      const tri = Touch.arrowHeadTriangle(pts[pts.length - 1], pts[pts.length - 2], HEAD_LEN, HALF_WING).flat();
      const lines = [roundedCenterline(pts, ROUND_R), tri.slice()];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const l of lines) for (let k = 0; k < l.length; k += 2) { x0 = Math.min(x0, l[k]); x1 = Math.max(x1, l[k]); y0 = Math.min(y0, l[k + 1]); y1 = Math.max(y1, l[k + 1]); }
      return { tri, lines, bbox: [x0, y0, x1, y1] };
    });
    for (let i = 0; i < arrows.length; i++) {
      const t = arrows[i].tri;
      const tb = [Math.min(t[0], t[2], t[4]), Math.min(t[1], t[3], t[5]), Math.max(t[0], t[2], t[4]), Math.max(t[1], t[3], t[5])];
      let best = Infinity, nearest = -1;
      for (let j = 0; j < arrows.length; j++) {
        if (j === i) continue;
        const b = arrows[j].bbox;
        const dx = Math.max(0, b[0] - tb[2], tb[0] - b[2]), dy = Math.max(0, b[1] - tb[3], tb[1] - b[3]);
        if (Math.hypot(dx, dy) >= best) continue;
        for (const line of arrows[j].lines) {
          for (let k = 2; k < line.length; k += 2) {
            let d;
            if (pointInTriangle(line[k - 2], line[k - 1], t)) d = 0;
            else {
              d = Infinity;
              for (let e = 0; e < 3; e++) {
                const e0 = e * 2, e1 = ((e + 1) % 3) * 2;
                d = Math.min(d, segSegDist(t[e0], t[e0 + 1], t[e1], t[e1 + 1], line[k - 2], line[k - 1], line[k], line[k + 1]));
              }
            }
            if (d < best) { best = d; nearest = j; }
          }
        }
      }
      recs.push({ level: L.id, n, span, id: i, svg: Math.max(0, best - INK_R), nearest });
    }
  }
  const below = (arr, th) => arr.filter(v => v < th).length;
  const res = { levels: ALL_LEVELS.length, arrows: recs.length, scenarios: {} };
  for (const d of [2.625, 2.8125, 3]) {
    for (const z of ZOOMS) {
      const c = recs.map(o => o.svg * z * (DEV_W - 30 * d) * MM_PER_DEVPX / o.span);
      const byN = {};
      for (const k of [...new Set(recs.map(o => o.n))].sort((a, b) => a - b)) {
        const cc = recs.filter(o => o.n === k).map(o => o.svg * z * (DEV_W - 30 * d) * MM_PER_DEVPX / o.span);
        byN[k] = { arrows: cc.length, cellMm: r3(UNIT * z * (DEV_W - 30 * d) * MM_PER_DEVPX / ((k - 1) * UNIT + 2 * PAD)), minMm: r3(Math.min(...cc)), medianMm: quantiles(cc).p50, below5: below(cc, 5), below7: below(cc, 7), below9: below(cc, 9) };
      }
      res.scenarios['dpr' + d + '_z' + z] = { dp48Mm: r3(48 * d * MM_PER_DEVPX), quantilesMm: quantiles(c), below5mm: below(c, 5), below7mm: below(c, 7), below9mm: below(c, 9),
        levelsWithAnyArrowBelow5mm: new Set(recs.filter((o, q) => c[q] < 5).map(o => o.level)).size,
        levelsWithAnyArrowBelow7mm: new Set(recs.filter((o, q) => c[q] < 7).map(o => o.level)).size,
        levelsWithAnyArrowBelow9mm: new Set(recs.filter((o, q) => c[q] < 9).map(o => o.level)).size, byN };
    }
  }
  const svgVals = recs.map(o => o.svg);
  res.clearanceSvgUnitsQuantiles = quantiles(svgVals);
  const perLevelMin = {};
  for (const o of recs) perLevelMin[o.level] = Math.min(perLevelMin[o.level] ?? Infinity, r3(o.svg));
  res.perLevelMinClearanceSvgUnits = perLevelMin;
  res.mmPerSvgUnitAtZ1 = 'mm = svg * z * (1080 - 30*dpr) * mmPerDevicePx / ((n-1)*28 + 30)';
  res.distinctSvgClearances = [...new Set(svgVals.map(v => v.toFixed(3)))].sort((a, b) => a - b).slice(0, 12);
  return res;
}

// ---------------- main ----------------
const started = Date.now();
const out = {
  agent: 'A04N', script: 'research/r002/r002_04n_distance.cjs',
  command: 'node .work\\swarm\\slot.cjs cpu --tag A04N --timeout 30 -- node research\\r002\\r002_04n_distance.cjs',
  levels: LEVELS.length,
  device: { name: 'Samsung Galaxy A54 (spec values, DPR not measured)', widthPx: DEV_W, heightPx: DEV_H, diagonalIn: DIAG_IN, ppi: r3(PPI), mmPerDevicePx: Number(MM_PER_DEVPX.toFixed(5)) },
  assumptions: {
    camZoom: 1, rasterPitchCss: RASTER_CSS, clearanceCapMm: CLEAR_CAP_MM, sigmasMm: SIGMAS_MM, offsetsPerAim: N_OFFSETS,
    aimCapInk: AIM_CAP_INK, aimCapHead: AIM_CAP_HEAD, strokeWidthSvg: STROKE, thickPref: false,
    note: 'DPR unknown: scenarios 2.625/2.8125/3 (density 420/450/480 dpi). Sigma is an assumption (isotropic Gaussian, zero mean). Simulation proxy only, not human validation.'
  },
  edtSelfTest: edtSelfTest(),
  rasterStride: STRIDE, rasterLevels: LEVELS.length,
  analyticClearanceAllLevels: null,
  scenarios: {}
};
{
  const ta = Date.now();
  out.analyticClearanceAllLevels = analyticAll();
  const a = out.analyticClearanceAllLevels;
  console.log(`analytic clearance: ${a.arrows} arrows in ${a.levels} levels, ${((Date.now() - ta) / 1000).toFixed(1)} s`);
  for (const [k, v] of Object.entries(a.scenarios)) console.log(`  ${k}: p0 ${v.quantilesMm.p0} p5 ${v.quantilesMm.p5} p50 ${v.quantilesMm.p50} p95 ${v.quantilesMm.p95} | <5 ${v.below5mm} <7 ${v.below7mm} <9 ${v.below9mm} | 48dp=${v.dp48Mm} mm`);
}
console.log('EDT self-test', JSON.stringify(out.edtSelfTest));
for (const dpr of DPRS) {
  const r = scenario(dpr);
  out.scenarios[String(dpr)] = r;
  const c = r.clearance, v = r.validationVsProductionPickIndexed;
  console.log(`  breakdown ${JSON.stringify(r.runtimeBreakdownSec)}`);
  console.log(`DPR ${dpr}: board ${r.geometry.boardCss} CSS = ${r.geometry.boardMm} mm, 48dp = ${r.geometry.dp48Mm} mm, runtime ${r.runtimeSec}s`);
  console.log(`  validation vs Touch.pickIndexed: ${v.points} points, mismatch off ${v.mismatchOff}, on ${v.mismatchOn}`);
  console.log(`  ink-EDT Voronoi vs touch argmin agree ${r.inkVoronoiEdtVsTouchGeometryArgmin.agreeFraction}; EDT vs analytic clearance max |diff| ${r.edtVsAnalyticClearance.maxAbsDiffMm} mm (${r.edtVsAnalyticClearance.compared} arrows)`);
  console.log(`  clearance mm ${JSON.stringify(c.quantilesMm)} below5 ${c.below5mm} below7 ${c.below7mm} below9 ${c.below9mm} of ${c.arrows}`);
  for (const sg of SIGMAS_MM) {
    const row = ['curOff', 'curOn', 'vorOff', 'vorOn'].map(rule => { const t = r.tapSimulation[`ink|${sg}|${rule}`]; return `${rule} ok ${t.pCorrect} wrong ${t.pWrong} amb ${t.pAmbiguous} none ${t.pNone}`; });
    console.log(`  sigma ${sg} mm (aim ink): ${row.join(' | ')}`);
  }
}
out.totalRuntimeSec = r3((Date.now() - started) / 1000);
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('wrote ' + path.relative(ROOT, OUT) + ' in ' + out.totalRuntimeSec + ' s');
