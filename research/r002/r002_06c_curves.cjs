'use strict';
/**
 * R002-06c (agent M06-CURVES) - kinematics of the escape flight ALONG the arrow polyline.
 * Production files are read-only; this script only requires touch.js / mechanics.js / levels data.
 *
 *   node research/r002/r002_06c_curves.cjs            -> analytic + production-geometry study (writes JSON)
 *   node research/r002/r002_06c_curves.cjs --browser  -> headless-Edge runtime probe of the rules-2 ghost
 *                                                       (merges key "runtimeBrowser" into the same JSON)
 *
 * A. Parameterisation: verify with production Touch.prepareTravel that startFlight slides every material
 *    point along the extended polyline by arc length (snake motion), not a rigid translation.
 * B. Time profiles with the same T and D: current 2u^3-u^4, Flash-Hogan quintic, min-snap septic,
 *    min-snap sextic with the current boundary conditions, 7-segment and 3-segment jerk-limited S-curves.
 *    All derivatives are exact (polynomial / piecewise-polynomial), never finite differences.
 * C. Corners: tail speed at each 90-degree vertex for every arrow of the 1,000 shipped levels; velocity
 *    jump (Dirac acceleration) for the sharp polyline; finite lateral acceleration / jerk for circular-arc,
 *    quadratic-Bezier (as drawn by Touch.roundedPolyline) and clothoid-pair corner rounding.
 * D. Arc-length vs parameter-uniform motion.
 * E. On-screen speed on the Galaxy A54 (metrics read with adb through the device slot).
 * F. Rules-2: geometry handed to startFlight after the state update (rotate / reverse reset).
 */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const ASSETS = path.join(ROOT, 'app/src/main/assets');
const OUT = path.join(__dirname, 'results_r002_06c_curves.json');

// ---------- production constants (quoted in the report with file:line) ----------
const UNIT = 28, PAD = 15;            // game.js:3  const storageKey = 'arrow-atlas-1', unit = 28, pad = 15;
const T = 0.36;                        // game.js:900 const frac = Math.min(1, (now - f.start) / 360);
const DRAW_R = 7.5;                    // game.js:556 Touch.roundedPolyline(p, 7.5)
const SW = 3.5;                        // game.js:893 'stroke-width': book.prefs.thick ? 4.8 : 3.5
const span = n => (n - 1) * UNIT + 2 * PAD; // game.js:494
// ---------- phone metrics (adb via device slot, see report) ----------
const PHONE = { model: 'SM-A546E', physW: 1080, physH: 2340, density: 450, xDpi: 403.411, fps: [60, 120] };
const DPR = PHONE.density / 160;
const CSS_W = PHONE.physW / DPR, CSS_H = PHONE.physH / DPR;
const BOARD_W = Math.min(CSS_W, 540) - 2 * 14 - 2 * 1; // style.css:16 main width; :22 padding 14px; :32 #stage border 1px
const BOARD_H_MAX = Math.min(0.51 * CSS_H, 480);        // style.css:33 height:min(51svh,480px), svh <= CSS_H
const kCss = n => BOARD_W / span(n);                   // CSS px per SVG user unit (width-bound, cam.z = 1)
const MM_PER_CSS_PX = DPR / (PHONE.xDpi / 25.4);

const r6 = x => (Number.isFinite(x) ? Number(x.toFixed(6)) : x);
const r3 = x => (Number.isFinite(x) ? Number(x.toFixed(3)) : x);
const r1 = x => (Number.isFinite(x) ? Number(x.toFixed(1)) : x);

// ---------- polynomial helpers ----------
const pe = (c, u) => { let a = 0; for (let k = c.length - 1; k >= 0; k--) a = a * u + c[k]; return a; };
const pder = c => (c.length > 1 ? c.slice(1).map((a, k) => a * (k + 1)) : [0]);
const pmul = (a, b) => { const r = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return r; };
const pint01 = c => c.reduce((s, a, k) => s + a / (k + 1), 0);
function solveLinear(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function fitPoly(deg, conds) {
  const A = conds.map(({ u, d }) => Array.from({ length: deg + 1 }, (_, k) => {
    if (k < d) return 0;
    let f = 1; for (let j = 0; j < d; j++) f *= (k - j);
    return f * u ** (k - d);
  }));
  return solveLinear(A, conds.map(c => c.value));
}

// ---------- B. profiles (normalised: u = t/T in [0,1], s in [0,1]) ----------
function polyProfile(name, c, bc) {
  const d1 = pder(c), d2 = pder(d1), d3 = pder(d2), d4 = pder(d3);
  return {
    name, bc, coeffs: c.map(x => r6(x)),
    s: u => pe(c, u), v: u => pe(d1, u), a: u => pe(d2, u), j: u => pe(d3, u),
    jerkL2: pint01(pmul(d3, d3)), snapL2: pint01(pmul(d4, d4)), jerkContinuous: true
  };
}
function jerkPiecewise(name, pattern, bc) {
  const P = pattern.length, h = 1 / P, pieces = [];
  let s = 0, v = 0, a = 0;
  for (let i = 0; i < P; i++) {
    const J = pattern[i];
    pieces.push({ u0: i * h, s, v, a, J });
    s += v * h + a * h * h / 2 + J * h ** 3 / 6; v += a * h + J * h * h / 2; a += J * h;
  }
  const sc = 1 / s;
  for (const p of pieces) { p.s *= sc; p.v *= sc; p.a *= sc; p.J *= sc; }
  const at = u => pieces[Math.min(P - 1, Math.max(0, Math.floor(u / h)))];
  const ev = (u, k) => {
    const p = at(u), w = u - p.u0;
    if (k === 0) return p.s + p.v * w + p.a * w * w / 2 + p.J * w ** 3 / 6;
    if (k === 1) return p.v + p.a * w + p.J * w * w / 2;
    if (k === 2) return p.a + p.J * w;
    return p.J;
  };
  return {
    name, bc, pattern, jerkLevels: pieces.map(p => r6(p.J)),
    s: u => ev(u, 0), v: u => ev(u, 1), a: u => ev(u, 2), j: u => ev(u, 3),
    jerkL2: pieces.reduce((t, p) => t + p.J * p.J * h, 0), snapL2: Infinity, jerkContinuous: false
  };
}
const FH = fitPoly(5, [[0, 0, 0], [0, 1, 0], [0, 2, 0], [1, 0, 1], [1, 1, 0], [1, 2, 0]].map(([u, d, value]) => ({ u, d, value })));
const SEPTIC = fitPoly(7, [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 3, 0], [1, 0, 1], [1, 1, 0], [1, 2, 0], [1, 3, 0]].map(([u, d, value]) => ({ u, d, value })));
const SEXTIC = fitPoly(6, [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 3, 0], [1, 0, 1], [1, 2, 0], [1, 3, 0]].map(([u, d, value]) => ({ u, d, value })));
const PROFILES = [
  polyProfile('a_current_quartic_2u3-u4', [0, 0, 0, 2, -1], 's(0)=v(0)=a(0)=0, s(1)=1, a(1)=0; exits at v=2 (game.js:903)'),
  polyProfile('b_minJerk_quintic_FlashHogan', FH, 'rest-to-rest: s,v,a = 0 at u=0; s=1, v=a=0 at u=1'),
  polyProfile('c_minSnap_septic_restToRest', SEPTIC, 'rest-to-rest with jerk = 0 at both ends'),
  polyProfile('c2_minSnap_sextic_currentBC', SEXTIC, 'current BCs plus j(0)=j(1)=0 (exit speed free, solved)'),
  jerkPiecewise('d_Scurve7_restToRest_equalPhases', [1, 0, -1, 0, -1, 0, 1], '7 equal phases, jerk in {+J,0,-J}, rest-to-rest'),
  jerkPiecewise('d2_Scurve3_currentBC_equalThirds', [1, 0, -1], '3 equal phases, v(0)=a(0)=0, a(1)=0, exits at speed')
];
const GRID = 200000;
for (const p of PROFILES) {
  let vmax = 0, uv = 0, amax = 0, ua = 0, jmax = 0, uj = 0, monotone = true, sChanges = 0, prevA = p.a(0);
  const prefixV = new Float64Array(20001), prefixA = new Float64Array(20001);
  let pv = 0, pa = 0;
  for (let i = 0; i <= GRID; i++) {
    const u = i / GRID, v = p.v(u), a = p.a(u), j = Math.abs(p.j(u));
    if (v < -1e-12) monotone = false;
    if (v > vmax) { vmax = v; uv = u; }
    if (Math.abs(a) > amax) { amax = Math.abs(a); ua = u; }
    if (j > jmax) { jmax = j; uj = u; }
    if (Math.sign(a) !== Math.sign(prevA) && Math.abs(a) > 1e-12 && Math.abs(prevA) > 1e-12) sChanges++;
    if (Math.abs(a) > 1e-12) prevA = a;
    pv = Math.max(pv, v); pa = Math.max(pa, Math.abs(a));
    if (i % 10 === 0) { prefixV[i / 10] = pv; prefixA[i / 10] = pa; }
  }
  Object.assign(p, {
    vmax, uVmax: uv, amax, uAmax: ua, jmax, uJmax: uj, monotone, accelSignChanges: sChanges, prefixV, prefixA,
    end: { s: p.s(1), v: p.v(1), a: p.a(1), j: p.j(1) }, start: { v: p.v(0), a: p.a(0), j: p.j(0) }
  });
}
function inv(p, x, guess) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let u = guess ?? Math.cbrt(x / 2);
  for (let k = 0; k < 8; k++) {
    const d = p.v(u);
    if (!(d > 1e-9)) break;
    const nu = Math.min(1, Math.max(1e-9, u - (p.s(u) - x) / d));
    if (Math.abs(nu - u) < 1e-15) { u = nu; break; }
    u = nu;
  }
  if (Math.abs(p.s(u) - x) < 1e-13) return u;
  let lo = 0, hi = 1;
  for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (p.s(m) < x) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const maxVUpTo = (p, u) => Math.max(p.prefixV[Math.floor(u * 20000)], p.v(u));
const maxAUpTo = (p, u) => Math.max(p.prefixA[Math.floor(u * 20000)], Math.abs(p.a(u)));

// ---------- corner geometries with tangent length d (distance from the sharp vertex to the curve ends) ----------
function fresnel(z) {
  let C = 0, S = 0;
  for (let n = 0; n < 30; n++) {
    let f2n = 1; for (let i = 2; i <= 2 * n; i++) f2n *= i;
    const f2n1 = f2n * (2 * n + 1);
    C += (-1) ** n * (Math.PI / 2) ** (2 * n) * z ** (4 * n + 1) / (f2n * (4 * n + 1));
    S += (-1) ** n * (Math.PI / 2) ** (2 * n + 1) * z ** (4 * n + 3) / (f2n1 * (4 * n + 3));
  }
  return { C, S };
}
const BEZ_F1 = 0.5 + (Math.SQRT2 / 4) * Math.log(1 + Math.SQRT2); // closed form of int_0^1 sqrt(2t^2-2t+1) dt
const bezG = w => Math.SQRT2 * ((w / 2) * Math.sqrt(w * w + 0.25) + 0.125 * Math.log(w + Math.sqrt(w * w + 0.25)));
const bezF = t => bezG(t - 0.5) - bezG(-0.5);
function makeGeom(kind, d) {
  if (kind === 'circle') {
    return { kind, d, L: Math.PI * d / 2, kappa: () => 1 / d, dkappa: () => 0, kappaMax: 1 / d, kappaEntry: 1 / d, vertexGap: d * (Math.SQRT2 - 1), G: 'G1 (curvature step 0 -> 1/d)' };
  }
  if (kind === 'bezier') {
    const L = 2 * d * BEZ_F1;
    const tOf = l => { let t = l / L; for (let k = 0; k < 30; k++) { const f = 2 * d * bezF(t) - l, df = 2 * d * Math.sqrt(2 * t * t - 2 * t + 1); const nt = t - f / df; if (Math.abs(nt - t) < 1e-14) { t = nt; break; } t = nt; } return t; };
    const kap = t => 1 / (2 * d * ((1 - t) ** 2 + t * t) ** 1.5);
    const dkap = t => { const q = (1 - t) ** 2 + t * t, dq = 4 * t - 2, speed = 2 * d * Math.sqrt(q); return (-1.5 / (2 * d)) * q ** -2.5 * dq / speed; };
    return { kind, d, L, kappa: l => kap(tOf(l)), dkappa: l => dkap(tOf(l)), kappaMax: Math.SQRT2 / d, kappaEntry: 1 / (2 * d), vertexGap: 0.25 * Math.SQRT2 * d, G: 'G1 (curvature step 0 -> 1/(2d)), as drawn by Touch.roundedPolyline' };
  }
  if (kind === 'clothoid') {
    // symmetric pair: kappa(s) = s/(R Lc) on [0,Lc], each half turns pi/4 => Lc = pi R / 2; A^2 = R Lc.
    // end of first half: (x_e, y_e) = A sqrt(pi) (C(z), S(z)), z = Lc/(A sqrt(pi)) = 1/sqrt(2); tangent length = x_e + y_e.
    const { C, S } = fresnel(Math.SQRT1_2);
    const R = d / ((Math.PI / Math.SQRT2) * (C + S)), Lc = Math.PI * R / 2;
    const ye = R * (Math.PI / Math.SQRT2) * S;
    return {
      kind, d, L: 2 * Lc, R, Lc, fresnelC: C, fresnelS: S,
      kappa: l => (l <= Lc ? l : 2 * Lc - l) / (R * Lc), dkappa: l => (l <= Lc ? 1 : -1) / (R * Lc),
      kappaMax: 1 / R, kappaEntry: 0, vertexGap: Math.SQRT2 * ye, G: 'G2 (curvature continuous, linear in arc length)'
    };
  }
  throw Error(kind);
}
function clothoidSimpsonCheck(g) {
  // independent geometry check: integrate the clothoid directly (Simpson, 4000 intervals) and recompute the tangent length
  const N = 4000, h = g.Lc / N; let x = 0, y = 0;
  for (let i = 0; i <= N; i++) {
    const s = i * h, th = s * s / (2 * g.R * g.Lc), w = (i === 0 || i === N) ? 1 : (i % 2 ? 4 : 2);
    x += w * Math.cos(th); y += w * Math.sin(th);
  }
  x *= h / 3; y *= h / 3;
  return { xe: x, ye: y, tangentLength: x + y, endTangentDeg: (g.Lc * g.Lc / (2 * g.R * g.Lc)) * 180 / Math.PI };
}

// ---------- shipped levels ----------
const LIMIT_ARG = process.argv.indexOf('--limit'); // smoke/timing only; the reported run uses all 1,000 levels
const LEVELS = require(path.join(__dirname, 'r002_02_proof_audit.cjs')).LEVELS.slice(0, LIMIT_ARG > 0 ? Number(process.argv[LIMIT_ARG + 1]) : undefined);
const Touch = require(path.join(ASSETS, 'touch.js'));
const point = n => c => [PAD + (c % n) * UNIT, PAD + Math.floor(c / n) * UNIT]; // game.js:550
function arcPoint(points, offsets, s) { // independent arc-length evaluation (linear scan)
  if (s <= 0) return points[0];
  for (let i = 1; i < points.length; i++) {
    if (s <= offsets[i]) { const f = (s - offsets[i - 1]) / (offsets[i] - offsets[i - 1]); return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f]; }
  }
  return points.at(-1);
}
const polyLen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
function flightGeometry(n, pts) { // exact arithmetic of game.js:887-892 startFlight
  const h = pts.at(-1), a = pts.at(-2);
  const distance = span(n) * 2 + UNIT * pts.length;
  const extended = [...pts, [h[0] + (h[0] - a[0]) * distance / UNIT, h[1] + (h[1] - a[1]) * distance / UNIT]];
  return { distance, extended, travel: Touch.prepareTravel(extended), length: polyLen(pts) };
}

function partA() {
  let arrows = 0, bent = 0, straight = 0, samples = 0, maxTailErr = 0, maxHeadErr = 0, maxLenErr = 0, maxInteriorOffVertex = 0, nonUnitSeg = 0, reversals = 0;
  let maxHeadLateral = 0, cornerHist = {};
  for (const L of LEVELS) {
    const n = L.n, P = point(n);
    for (const cells of L.paths) {
      arrows++;
      const pts = cells.map(P);
      let corners = 0;
      for (let i = 1; i < pts.length; i++) if (Math.abs(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) - UNIT) > 1e-9) nonUnitSeg++;
      for (let i = 1; i < pts.length - 1; i++) {
        const d1 = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]], d2 = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
        const cross = d1[0] * d2[1] - d1[1] * d2[0], dot = d1[0] * d2[0] + d1[1] * d2[1];
        if (cross !== 0) corners++; else if (dot < 0) reversals++;
      }
      cornerHist[corners] = (cornerHist[corners] || 0) + 1;
      if (corners) bent++; else straight++;
      const g = flightGeometry(n, pts), ext = g.extended, offs = [0];
      for (let i = 1; i < ext.length; i++) offs.push(offs[i - 1] + Math.hypot(ext[i][0] - ext[i - 1][0], ext[i][1] - ext[i - 1][1]));
      const vSet = new Set(ext.map(p => p.join(',')));
      const dir = [(ext.at(-1)[0] - pts.at(-1)[0]) / g.distance, (ext.at(-1)[1] - pts.at(-1)[1]) / g.distance];
      const tests = [];
      for (let i = 0; i <= 32; i++) tests.push(g.distance * i / 32);
      for (let i = 0; i < pts.length; i++) { tests.push(offs[i]); tests.push(Math.max(0, offs[i] - g.length)); }
      for (const t of tests) {
        if (t > g.distance) continue;
        samples++;
        const out = g.travel(t), tail = arcPoint(ext, offs, t), head = arcPoint(ext, offs, t + g.length);
        maxTailErr = Math.max(maxTailErr, Math.hypot(out[0][0] - tail[0], out[0][1] - tail[1]));
        maxHeadErr = Math.max(maxHeadErr, Math.hypot(out.at(-1)[0] - head[0], out.at(-1)[1] - head[1]));
        maxLenErr = Math.max(maxLenErr, Math.abs(polyLen(out) - g.length));
        for (let k = 1; k < out.length - 1; k++) if (!vSet.has(out[k].join(','))) maxInteriorOffVertex++;
        const hv = [out.at(-1)[0] - pts.at(-1)[0], out.at(-1)[1] - pts.at(-1)[1]];
        maxHeadLateral = Math.max(maxHeadLateral, Math.abs(hv[0] * dir[1] - hv[1] * dir[0]));
      }
    }
  }
  // rendering of a corner while the tail approaches it (production Touch.roundedPolyline)
  const morph = [];
  for (const l1 of [28, 20, 7.5 / 0.42, 15, 10, 5, 1, 0.005]) {
    const d = Touch.roundedPolyline([[-l1, 0], [0, 0], [0, 28], [28, 28]], DRAW_R);
    const m = d.match(/L(-?[\d.]+),(-?[\d.]+) Q0\.00,0\.00/);
    const rDraw = m ? Math.hypot(Number(m[1]), Number(m[2])) : 0;
    morph.push({ tailToVertexUnits: r3(l1), drawnCornerRadius: r3(rDraw), drawnCurveGapFromVertex: r3(0.25 * Math.SQRT2 * rDraw) });
  }
  return {
    arrows, straightArrows: straight, bentArrows: bent, cornersPerArrowHistogram: cornerHist, nonUnitSegments: nonUnitSeg, reversalVertices: reversals,
    samplesChecked: samples,
    maxTailErrorUnits: maxTailErr, maxHeadErrorUnits: maxHeadErr, maxWindowLengthErrorUnits: maxLenErr,
    interiorPointsNotPolylineVertices: maxInteriorOffVertex, maxHeadLateralDeviationUnits: maxHeadLateral,
    conclusion: 'Window [travel, travel+L] slides along the extended polyline by arc length (snake motion). Interior points are the fixed polyline vertices; only the tail end turns corners; the head moves on a straight line (the extension is collinear with the last segment). Rigid translation only for straight arrows.',
    drawnCornerMorphAsTailApproaches: morph
  };
}

function partBTable() {
  return PROFILES.map(p => ({
    name: p.name, bc: p.bc, coeffs: p.coeffs, jerkLevels: p.jerkLevels,
    peakSpeed: r6(p.vmax), atU: r6(p.uVmax), peakAbsAccel: r6(p.amax), atUa: r6(p.uAmax), peakAbsJerk: r6(p.jmax), atUj: r6(p.uJmax),
    exitSpeed: r6(p.end.v), exitAccel: r6(p.end.a), startJerk: r6(p.start.j), jerkL2: r6(p.jerkL2), snapL2: p.snapL2 === Infinity ? 'infinite (jerk steps => Dirac snap)' : r6(p.snapL2),
    monotone: p.monotone
  }));
}

const summ = a => {
  if (!a.length) return null;
  const s = Float64Array.from(a).sort(), q = f => s[Math.min(s.length - 1, Math.floor(f * (s.length - 1)))];
  return { count: s.length, min: r3(s[0]), p50: r3(q(0.5)), p95: r3(q(0.95)), max: r3(s.at(-1)), mean: r3(s.reduce((x, y) => x + y, 0) / s.length) };
};

function cornerKin(p, D, sigma0, g) {
  const K = 41;
  let u = inv(p, sigma0 / D);
  const u0 = u, v0 = D * p.v(u0) / T;
  let peakAn = 0, peakA = 0, peakJ = 0, peakAt = 0;
  for (let i = 0; i < K; i++) {
    const l = g.L * i / (K - 1);
    u = inv(p, (sigma0 + l) / D, u);
    const sd = D * p.v(u) / T, sdd = D * p.a(u) / T ** 2, sddd = D * p.j(u) / T ** 3;
    const k = g.kappa(l), kp = g.dkappa(l), an = sd * sd * k;
    peakAn = Math.max(peakAn, an); peakAt = Math.max(peakAt, Math.abs(sdd));
    peakA = Math.max(peakA, Math.hypot(sdd, an));
    peakJ = Math.max(peakJ, Math.hypot(sddd - k * k * sd ** 3, 3 * sd * sdd * k + sd ** 3 * kp));
  }
  return { dt: T * (u - u0), vIn: v0, peakAn, peakA, peakJ, peakAt, jumpAnIn: v0 * v0 * g.kappaEntry };
}

function partCE() {
  const geoms = { circle: makeGeom('circle', DRAW_R), bezier: makeGeom('bezier', DRAW_R), clothoid: makeGeom('clothoid', DRAW_R) };
  const geomsWide = { circle: makeGeom('circle', 0.42 * UNIT), clothoid: makeGeom('clothoid', 0.42 * UNIT) };
  const acc = {};
  for (const p of PROFILES) {
    acc[p.name] = { vCornerUnits: [], vCornerCssPx: [], vCornerCells: [], impulseCssPx: [], framesStep60Cells: [], tCornerFrac: [], morphMs: [], aTpeakUnits: [], ratioToPeakTangential: {},
      geom: {}, onscreen: { vMaxSquareCssPx: [], vMaxTallCssPx: [], vMaxSquareCells: [], vMaxTallCells: [], vMaxTallMm: [], aMaxTallCssPx: [], cellsPerFrame60: [], cellsPerFrame120: [], uExitTall: [] }, overCap: 0 };
    for (const k of [...Object.keys(geoms), ...Object.keys(geomsWide).map(k => k + '_d11.76')]) acc[p.name].geom[k] = { peakAnCss: [], peakACss: [], peakJCss: [], jumpAnCss: [], dtMs: [], subFrame120: 0, subFrame60: 0, ratioAnToTangentialPeak: [] };
  }
  const Ds = [], example = [];
  let corners = 0, arrowsSeen = 0;
  for (const L of LEVELS) {
    const n = L.n, P = point(n), k = kCss(n), sp = span(n), eTall = sp * (BOARD_H_MAX / BOARD_W - 1) / 2;
    for (const [aid, cells] of L.paths.entries()) {
      arrowsSeen++;
      const pts = cells.map(P), m = pts.length, D = span(n) * 2 + UNIT * m, Lw = UNIT * (m - 1);
      Ds.push(D);
      const cornerIdx = [];
      for (let i = 1; i < m - 1; i++) {
        const d1 = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]], d2 = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
        if (d1[0] * d2[1] - d1[1] * d2[0] !== 0) cornerIdx.push(i);
      }
      corners += cornerIdx.length;
      const h = pts.at(-1), a = pts.at(-2), dir = [(h[0] - a[0]) / UNIT, (h[1] - a[1]) / UNIT];
      const distTo = (x0, x1, y0, y1) => dir[0] > 0 ? x1 - h[0] : dir[0] < 0 ? h[0] - x0 : dir[1] > 0 ? y1 - h[1] : h[1] - y0;
      const sExitSq = Lw + distTo(0, sp, 0, sp) + SW / 2, sExitTall = Lw + distTo(0, sp, -eTall, sp + eTall) + SW / 2;
      for (const p of PROFILES) {
        const A = acc[p.name];
        const uSq = inv(p, sExitSq / D), uTall = inv(p, sExitTall / D);
        const vSq = D * maxVUpTo(p, uSq) / T, vTall = D * maxVUpTo(p, uTall) / T;
        A.onscreen.vMaxSquareCssPx.push(vSq * k); A.onscreen.vMaxTallCssPx.push(vTall * k);
        A.onscreen.vMaxSquareCells.push(vSq / UNIT); A.onscreen.vMaxTallCells.push(vTall / UNIT);
        A.onscreen.vMaxTallMm.push(vTall * k * MM_PER_CSS_PX);
        A.onscreen.aMaxTallCssPx.push(D * maxAUpTo(p, uTall) / T ** 2 * k);
        A.onscreen.cellsPerFrame60.push(vTall / UNIT / 60); A.onscreen.cellsPerFrame120.push(vTall / UNIT / 120);
        A.onscreen.uExitTall.push(uTall);
        const aTpeak = D * p.amax / T ** 2;
        cornerIdx.forEach((ci, order) => {
          const c = UNIT * ci, uc = inv(p, c / D), vc = D * p.v(uc) / T;
          A.vCornerUnits.push(vc); A.vCornerCssPx.push(vc * k); A.vCornerCells.push(vc / UNIT);
          A.impulseCssPx.push(Math.SQRT2 * vc * k); A.framesStep60Cells.push(vc / UNIT / 60); A.tCornerFrac.push(uc);
          A.morphMs.push(1000 * T * (uc - inv(p, (c - DRAW_R / 0.42) / D)));
          const capV = Math.sqrt(aTpeak * DRAW_R);
          if (vc > capV) A.overCap++;
          const run = (gs, suffix) => {
            for (const [gk, g] of Object.entries(gs)) {
              const sigma0 = c - g.d - order * (2 * g.d - g.L);
              const r = cornerKin(p, D, sigma0, g), G = A.geom[gk + suffix];
              G.peakAnCss.push(r.peakAn * k); G.peakACss.push(r.peakA * k); G.peakJCss.push(r.peakJ * k);
              G.jumpAnCss.push(r.jumpAnIn * k); G.dtMs.push(r.dt * 1000);
              G.ratioAnToTangentialPeak.push(r.peakAn / aTpeak);
              if (r.dt < 1 / 120) G.subFrame120++;
              if (r.dt < 1 / 60) G.subFrame60++;
              if (p === PROFILES[0] && suffix === '' && gk === 'circle' && example.length < 6 && n === 9) example.push({ level: L.id, arrow: aid, cells: cells.length, cornerIndex: ci, D, cssPxPerUnit: r3(k), tailCrossesAtMs: r1(1000 * T * uc), vTailUnitsPerS: r1(vc), vTailCssPxPerS: r1(vc * k), sharpImpulseCssPxPerS: r1(Math.SQRT2 * vc * k), circleR7_5_peakLateralCssPxPerS2: r1(r.peakAn * k), circleR7_5_timeInCornerMs: r3(r.dt * 1000) });
            }
          };
          run(geoms, '');
          if (p === PROFILES[0]) run(geomsWide, '_d11.76');
        });
      }
    }
  }
  const out = { arrows: arrowsSeen, corners, distanceD: summ(Ds), perProfile: {} };
  for (const p of PROFILES) {
    const A = acc[p.name], g = {};
    for (const [gk, G] of Object.entries(A.geom)) {
      if (!G.dtMs.length) continue;
      g[gk] = { peakLateralAccelCssPxPerS2: summ(G.peakAnCss), peakTotalAccelCssPxPerS2: summ(G.peakACss), peakJerkInsideCornerCssPxPerS3: summ(G.peakJCss),
        lateralAccelStepAtEntryCssPxPerS2: summ(G.jumpAnCss), timeInCornerMs: summ(G.dtMs), ratioPeakLateralToWholeFlightPeakTangential: summ(G.ratioAnToTangentialPeak),
        cornersTraversedWithinOne120HzFrame: G.subFrame120, cornersTraversedWithinOne60HzFrame: G.subFrame60 };
    }
    out.perProfile[p.name] = {
      tailSpeedAtCornerCssPxPerS: summ(A.vCornerCssPx), tailSpeedAtCornerCellsPerS: summ(A.vCornerCells), sharpCornerVelocityJumpCssPxPerS: summ(A.impulseCssPx),
      tailStepPer60HzFrameAtCornerCells: summ(A.framesStep60Cells), cornerCrossingTimeFractionU: summ(A.tCornerFrac), drawnCornerMorphDurationMs: summ(A.morphMs),
      cornersFasterThanCapForLateralLeqTangentialPeak_circle7_5: A.overCap,
      roundedCorners: g,
      onScreen: {
        maxSpeedSquareViewBoxCssPxPerS: summ(A.onscreen.vMaxSquareCssPx), maxSpeedTallBoundCssPxPerS: summ(A.onscreen.vMaxTallCssPx),
        maxSpeedTallBoundCellsPerS: summ(A.onscreen.vMaxTallCells), maxSpeedTallBoundMmPerS: summ(A.onscreen.vMaxTallMm),
        maxAccelTallBoundCssPxPerS2: summ(A.onscreen.aMaxTallCssPx), cellsPerFrameAt60Hz: summ(A.onscreen.cellsPerFrame60), cellsPerFrameAt120Hz: summ(A.onscreen.cellsPerFrame120),
        tailExitTimeFractionU: summ(A.onscreen.uExitTall)
      }
    };
  }
  out.example_n9_currentProfile = example;
  out.geometry = Object.fromEntries(Object.entries({ ...geoms, ...Object.fromEntries(Object.entries(geomsWide).map(([k, v]) => [k + '_d11.76', v])) }).map(([k, g]) => [k, {
    d: r3(g.d), arcLength: r6(g.L), kappaMax: r6(g.kappaMax), minRadiusOfCurvature: r6(1 / g.kappaMax), kappaAtEntry: r6(g.kappaEntry), maxGapFromSharpVertex: r6(g.vertexGap), continuity: g.G,
    ...(g.R ? { R: r6(g.R), Lc: r6(g.Lc), fresnelC: r6(g.fresnelC), fresnelS: r6(g.fresnelS), simpsonCheck: Object.fromEntries(Object.entries(clothoidSimpsonCheck(g)).map(([a, b]) => [a, r6(b)])) } : {})
  }]));
  out.geometry.sharp = { d: 0, arcLength: 2 * DRAW_R, kappa: 'Dirac: turning 90 deg at a point', velocityJump: '|dv| = sqrt(2) |v| (acceleration = sqrt(2)|v| delta(t - t_c))' };
  return out;
}

function partD() {
  const F1 = BEZ_F1, tStar = (1 - Math.sqrt(2 * F1 * F1 - 1)) / 2, d = DRAW_R, L = 2 * d * F1;
  const err = t => 2 * d * bezF(t) - L * t;
  let gridMax = 0;
  for (let i = 0; i <= 100000; i++) gridMax = Math.max(gridMax, Math.abs(err(i / 100000)));
  return {
    polyline: 'Touch.prepareTravel uses cumulative Euclidean segment lengths + linear interpolation: on straight segments parameter = arc length, so the error is 0 (see partA max errors).',
    indexUniformAlternative: { note: 'if each extended-polyline segment got equal parameter time, the extension segment (length D) would be traversed at D/28 times the speed of body segments', ratioRangeForShippedLevels: null },
    quadraticBezierCorner: {
      d, arcLength: r6(L), arcLengthOverD: r6(2 * F1), closedForm: 'L = 2d(1/2 + (sqrt2/4) ln(1+sqrt2))',
      paramSpeedRange: [r6(Math.SQRT2 * d), r6(2 * d)], speedRatioMaxOverMin: r6(Math.SQRT2),
      maxPositionErrorUniformT: r6(Math.abs(err(tStar))), atT: r6(tStar), gridCheck100001: r6(gridMax),
      relativeSpeedErrorRange: [r6(Math.SQRT2 * d / L - 1), r6(2 * d / L - 1)]
    }
  };
}

// ---------- F. rules-2 geometry handed to startFlight ----------
function arrowVisualPtsRepro(n, cells, st, id) { // game.js:559-571, copied verbatim in logic
  let pts = cells.map(point(n));
  if (st.reversed && st.reversed[id]) pts = pts.slice().reverse();
  const turns = (st.turns && st.turns[id]) || 0;
  if (turns) {
    const h = pts.at(-1), p = pts.at(-2);
    let dx = h[0] - p[0], dy = h[1] - p[1];
    for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
    pts = [...pts, [h[0] + dx * 0.25, h[1] + dy * 0.25]];
  }
  return pts;
}
const unitDir = pts => { const h = pts.at(-1), a = pts.at(-2), l = Math.hypot(h[0] - a[0], h[1] - a[1]); return [(h[0] - a[0]) / l, (h[1] - a[1]) / l]; };
function partF() {
  const Mechanics = require(path.join(ASSETS, 'mechanics.js'));
  const scenarios = [
    { name: 'rotate_once_then_escape', spec: { rules: 2, n: 5, paths: [[11, 12], [13, 14]], rotating: [0] }, moves: ['rotate', 'escape'] },
    { name: 'flip_then_escape', spec: { rules: 2, n: 5, paths: [[11, 12], [13, 14]], reversible: [0] }, moves: ['reverse', 'escape'] }
  ];
  const res = [];
  for (const sc of scenarios) {
    const mech = Mechanics.compile(sc.spec), ses = Mechanics.createSession(mech, false);
    let st = ses.getState(), seq = 0, before = null, events = [];
    for (const mv of sc.moves) {
      if (mv === 'escape') before = arrowVisualPtsRepro(sc.spec.n, sc.spec.paths[0], st, 0);
      const r = ses.dispatch({ type: mv, id: 0, seq: ++seq });
      events.push(r.event); st = r.state;
    }
    const after = arrowVisualPtsRepro(sc.spec.n, sc.spec.paths[0], st, 0);
    const dB = unitDir(before), dA = unitDir(after);
    res.push({ scenario: sc.name, spec: sc.spec, events, stateAfterEscape: { turns: st.turns, reversed: st.reversed, live: st.live },
      escapeDirectionUsedByEngine: dB, ghostDirectionFromPostEscapeState: dA, cosine: r6(dB[0] * dA[0] + dB[1] * dA[1]) });
  }
  // latent: if the pre-escape (rotated) geometry were passed, the extension uses (h-a)*distance/unit with |h-a| = 7
  const latent = [];
  const S = require(path.join(ASSETS, 'studio.js'));
  const specs = [{ src: 'synthetic', spec: scenarios[0].spec }];
  for (const ch of S.ADVENTURE_CHAPTERS) for (const lv of ch.levels || []) if ((lv.rotating || []).length) specs.push({ src: ch.id + '/' + (lv.id || lv.name || '?'), spec: lv });
  let total = 0, insideBoard = 0;
  for (const { src, spec } of specs) {
    for (const id of spec.rotating || []) for (const turns of [1, 2, 3]) {
      const st = { turns: spec.paths.map((_, i) => (i === id ? turns : 0)), reversed: spec.paths.map(() => false) };
      const pts = arrowVisualPtsRepro(spec.n, spec.paths[id], st, id), g = flightGeometry(spec.n, pts);
      const extLen = polyLen(g.extended) - g.length, end = g.travel(g.distance), sp = span(spec.n);
      const P = end.at(-1), inside = P[0] > 0 && P[0] < sp && P[1] > 0 && P[1] < sp;
      // head reaches the end of the extension when travel + L = total => s(u) = extLen / D
      const uStop = inv(PROFILES[0], Math.min(1, extLen / g.distance));
      total++; if (inside) insideBoard++;
      if (latent.length < 8) latent.push({ src, arrow: id, turns, D: g.distance, extensionLength: r3(extLen), extensionOverD: r6(extLen / g.distance),
        finalGhost: end.map(q => q.map(r3)), collapsedToPoint: Math.hypot(end[0][0] - P[0], end[0][1] - P[1]) < 1e-9, finalPointInsideViewBox: inside,
        headStopsAtMs: r1(1000 * T * uStop), headSpeedJustBeforeStopCssPxPerS: r1(PROFILES[0].v(uStop) * g.distance / T * kCss(spec.n)) });
    }
  }
  return { F1_postEscapeGeometry: res, F2_latentExtension: { cases: total, finalPointInsideViewBox: insideBoard, examples: latent } };
}

async function browserProbe() {
  process.env.CHROME_BIN = process.env.CHROME_BIN || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const { launch } = require(path.join(ROOT, 'research/lib/cdp.cjs'));
  const b = await launch({ width: Math.round(CSS_W), height: Math.round(CSS_H), scale: DPR, mobile: true });
  const out = { viewport: [Math.round(CSS_W), Math.round(CSS_H), DPR], scenarios: [] };
  try {
    await b.wait('typeof board !== "undefined" && board && document.querySelector("#board g[role=button]") !== null');
    out.boardRect = await b.js('(() => { const r = document.getElementById("board").getBoundingClientRect(); return { w: r.width, h: r.height, viewBox: document.getElementById("board").getAttribute("viewBox"), n: board.n, span: span() }; })()');
    for (const [name, extra, move] of [['rotate_once_then_escape', 'rotating: [0]', 'rotate'], ['flip_then_escape', 'reversible: [0]', 'reverse']]) {
      const r = await b.js(`(async () => {
        if (typeof close === 'function') close();
        book.prefs.reduced = false;
        board = wrapRules2({ rules: 2, n: 5, paths: [[11, 12], [13, 14]], ${extra} });
        state = startGame(board, 'classic');
        shapeCache.clear(); cachedBoardKey = null; boardComps = []; clearedRegions.clear(); selectedMech = -1; recoilId = -1; mark = -1;
        render();
        act(0, '${move}');
        const intended = arrowVisualPts(0).map(p => p.slice());
        const before = new Set(svg.querySelectorAll(':scope > path'));
        act(0, 'escape');
        const ghost = [...svg.querySelectorAll(':scope > path[pointer-events="none"]')].find(e => !before.has(e));
        const frames = [];
        const t0 = performance.now();
        while (ghost && ghost.isConnected && performance.now() - t0 < 600) {
          await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 40); });
          if (ghost.isConnected) frames.push({ t: performance.now() - t0, d: ghost.getAttribute('d') });
        }
        return { intended, turnsAfter: state.turns, reversedAfter: state.reversed, live: state.live, ghostFound: Boolean(ghost), frames, errors: [] };
      })()`);
      const heads = r.frames.map(f => { const nums = f.d.match(/M[^M]*$/)[0].match(/-?\d+(\.\d+)?/g).map(Number); return [nums[2], nums[3]]; });
      const dI = unitDir(r.intended);
      let ghostDir = null;
      if (heads.length >= 2) { const a = heads[0], z = heads.at(-1), l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1; ghostDir = [(z[0] - a[0]) / l, (z[1] - a[1]) / l]; }
      out.scenarios.push({ scenario: name, intendedDirection: dI, ghostHeadDirection: ghostDir, cosine: ghostDir ? r6(dI[0] * ghostDir[0] + dI[1] * ghostDir[1]) : null,
        turnsAfter: r.turnsAfter, reversedAfter: r.reversedAfter, liveAfter: r.live, ghostFound: r.ghostFound, framesSampled: r.frames.length,
        firstHead: heads[0], lastHead: heads.at(-1), sampleD: r.frames.slice(0, 2).map(f => f.d) });
    }
    out.pageErrors = b.errors.slice(0, 10);
  } finally { await b.close(); }
  return out;
}

async function main() {
  const t0 = Date.now();
  if (process.argv.includes('--browser')) {
    const rt = await browserProbe();
    const j = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    j.runtimeBrowser = { generatedAt: new Date().toISOString(), ...rt };
    fs.writeFileSync(OUT, JSON.stringify(j, null, 1));
    console.log(JSON.stringify(rt.boardRect));
    for (const s of rt.scenarios) console.log(s.scenario, 'intended', JSON.stringify(s.intendedDirection), 'ghost', JSON.stringify(s.ghostHeadDirection), 'cos', s.cosine, 'frames', s.framesSampled, 'turnsAfter', JSON.stringify(s.turnsAfter), 'reversedAfter', JSON.stringify(s.reversedAfter));
    console.log('pageErrors', JSON.stringify(rt.pageErrors));
    return;
  }
  const result = {
    generatedAt: new Date().toISOString(), node: process.version, command: 'node research/r002/r002_06c_curves.cjs',
    constants: { UNIT, PAD, T, DRAW_R, SW, phone: PHONE, DPR, CSS_W, CSS_H, BOARD_W, BOARD_H_MAX: r3(BOARD_H_MAX), mmPerCssPx: r6(MM_PER_CSS_PX),
      cssPxPerCell: Object.fromEntries([5, 7, 9, 11, 13, 15].map(n => [n, r3(kCss(n) * UNIT)])),
      widthBoundCondition: 'board is width-bound (scale = 354/span) iff 0.51*svh >= 354 CSS px, i.e. svh >= ' + r3(354 / 0.51) + ' CSS px (svh not measured in the WebView)' }
  };
  result.A_parameterisation = partA();
  result.B_profiles = { solvedCoefficients: { flashHogan: FH.map(r6), septic: SEPTIC.map(r6), sexticCurrentBC: SEXTIC.map(r6) }, table: partBTable() };
  const ce = partCE();
  result.C_E_corners_and_onscreen = ce;
  result.D_arcLength = partD();
  result.D_arcLength.indexUniformAlternative.ratioRangeForShippedLevels = { min: r3(ce.distanceD.min / UNIT), max: r3(ce.distanceD.max / UNIT) };
  result.F_rules2 = partF();
  result.runtimeSeconds = (Date.now() - t0) / 1000;
  if (fs.existsSync(OUT)) { try { const prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); if (prev.runtimeBrowser) result.runtimeBrowser = prev.runtimeBrowser; } catch {} }
  if (LIMIT_ARG < 0) fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  else console.log('--limit run: JSON not written');
  // console digest
  const A = result.A_parameterisation;
  console.log('A arrows', A.arrows, 'bent', A.bentArrows, 'samples', A.samplesChecked, 'maxTailErr', A.maxTailErrorUnits, 'maxHeadErr', A.maxHeadErrorUnits, 'maxLenErr', A.maxWindowLengthErrorUnits, 'offVertex', A.interiorPointsNotPolylineVertices, 'headLateral', A.maxHeadLateralDeviationUnits, 'nonUnitSeg', A.nonUnitSegments, 'reversals', A.reversalVertices);
  console.log('A morph', JSON.stringify(A.drawnCornerMorphAsTailApproaches));
  for (const r of result.B_profiles.table) console.log('B', r.name, 'vmax', r.peakSpeed, 'amax', r.peakAbsAccel, 'jmax', r.peakAbsJerk, 'exitV', r.exitSpeed, 'jerkL2', r.jerkL2, 'snapL2', r.snapL2);
  console.log('B coeffs FH', JSON.stringify(result.B_profiles.solvedCoefficients.flashHogan), 'septic', JSON.stringify(result.B_profiles.solvedCoefficients.septic), 'sextic', JSON.stringify(result.B_profiles.solvedCoefficients.sexticCurrentBC));
  console.log('C arrows', ce.arrows, 'corners', ce.corners, 'D', JSON.stringify(ce.distanceD));
  for (const [k, g] of Object.entries(ce.geometry)) console.log('C geom', k, JSON.stringify(g));
  for (const [name, P] of Object.entries(ce.perProfile)) {
    console.log('C', name, 'vCornerCss', JSON.stringify(P.tailSpeedAtCornerCssPxPerS), 'step60cells', JSON.stringify(P.tailStepPer60HzFrameAtCornerCells), 'overCap', P.cornersFasterThanCapForLateralLeqTangentialPeak_circle7_5);
    for (const [gk, g] of Object.entries(P.roundedCorners)) console.log('   ', gk, 'anPeak', JSON.stringify(g.peakLateralAccelCssPxPerS2), 'ratio', JSON.stringify(g.ratioPeakLateralToWholeFlightPeakTangential), 'dtMs', JSON.stringify(g.timeInCornerMs), 'sub120', g.cornersTraversedWithinOne120HzFrame, 'sub60', g.cornersTraversedWithinOne60HzFrame, 'jPeak', JSON.stringify(g.peakJerkInsideCornerCssPxPerS3), 'step', JSON.stringify(g.lateralAccelStepAtEntryCssPxPerS2));
    console.log('E', name, 'vMaxTallCss', JSON.stringify(P.onScreen.maxSpeedTallBoundCssPxPerS), 'vMaxSqCss', JSON.stringify(P.onScreen.maxSpeedSquareViewBoxCssPxPerS), 'mm', JSON.stringify(P.onScreen.maxSpeedTallBoundMmPerS), 'cells/frame60', JSON.stringify(P.onScreen.cellsPerFrameAt60Hz), 'uExit', JSON.stringify(P.onScreen.tailExitTimeFractionU));
  }
  console.log('C example', JSON.stringify(ce.example_n9_currentProfile.slice(0, 3)));
  console.log('D', JSON.stringify(result.D_arcLength.quadraticBezierCorner));
  for (const s of result.F_rules2.F1_postEscapeGeometry) console.log('F1', s.scenario, JSON.stringify(s.events), 'after', JSON.stringify(s.stateAfterEscape), 'engineDir', JSON.stringify(s.escapeDirectionUsedByEngine), 'ghostDir', JSON.stringify(s.ghostDirectionFromPostEscapeState), 'cos', s.cosine);
  console.log('F2', JSON.stringify({ cases: result.F_rules2.F2_latentExtension.cases, inside: result.F_rules2.F2_latentExtension.finalPointInsideViewBox }), JSON.stringify(result.F_rules2.F2_latentExtension.examples.slice(0, 3)));
  console.log('runtime s', result.runtimeSeconds, '->', path.relative(ROOT, OUT));
}
main().catch(e => { console.error(e); process.exit(1); });
