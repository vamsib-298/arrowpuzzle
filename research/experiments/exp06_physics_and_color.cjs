'use strict';
/**
 * EXP-06 (Physics & Numerical Methods: Minimum-Jerk vs Quadratic vs Analytical Spring-Damper
 * vs Euler/RK4 Integration + 16-Point Gauss-Legendre Quadrature for Quadratic Bezier Arc-Length)
 * EXP-07 (Perceptual Color Science: sRGB -> XYZ -> CIELAB/CIEDE2000, OKLab/OKLCH, WCAG 2.1,
 * and Machado 2009 CVD Simulation across all 6 Arrow Atlas themes)
 * Isolated laboratory experiment — does NOT modify production code.
 */
const fs = require('node:fs');
const path = require('node:path');

// =========================================================================
// EXP-06A: Escape Trajectory Smoothness (Quadratic vs C2 Accelerating vs Min-Jerk)
// =========================================================================
function analyzeTrajectory(name, sFn) {
  const N = 1000, dt = 1 / N;
  const s = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) s[i] = sFn(i * dt);
  // Central finite differences for v, a, jerk
  let maxV = 0, maxA = 0, maxJerk = 0, jerkL2 = 0;
  const v = new Float64Array(N + 1);
  const a = new Float64Array(N + 1);
  for (let i = 1; i < N; i++) v[i] = (s[i + 1] - s[i - 1]) / (2 * dt);
  v[0] = (s[1] - s[0]) / dt;
  v[N] = (s[N] - s[N - 1]) / dt;
  for (let i = 1; i < N; i++) a[i] = (v[i + 1] - v[i - 1]) / (2 * dt);
  a[0] = (v[1] - v[0]) / dt;
  a[N] = (v[N] - v[N - 1]) / dt;
  for (let i = 0; i <= N; i++) {
    if (Math.abs(v[i]) > maxV) maxV = Math.abs(v[i]);
    if (Math.abs(a[i]) > maxA) maxA = Math.abs(a[i]);
  }
  for (let i = 1; i < N; i++) {
    const j = (a[i + 1] - a[i - 1]) / (2 * dt);
    if (Math.abs(j) > maxJerk) maxJerk = Math.abs(j);
    jerkL2 += j * j * dt;
  }
  return {
    curve: name,
    v0: Number(v[0].toFixed(4)),
    a0: Number(a[0].toFixed(4)),
    vEnd: Number(v[N].toFixed(4)),
    maxV: Number(maxV.toFixed(3)),
    maxA: Number(maxA.toFixed(3)),
    jerkIntegralL2: Number(jerkL2.toFixed(2)),
    c1StartSmooth: Math.abs(v[0]) < 1e-2,
    c2StartSmooth: Math.abs(a[0]) < 1e-2
  };
}

const trajectories = [
  analyzeTrajectory('current_quadratic_u2', u => u * u),
  analyzeTrajectory('cubic_ease_in_u3', u => u * u * u),
  analyzeTrajectory('quartic_c2_exit_2u3_minus_u4', u => u * u * u * (2 - u)),
  analyzeTrajectory('flash_hogan_1985_min_jerk', u => u * u * u * (10 - 15 * u + 6 * u * u))
];

// =========================================================================
// EXP-06B: Damped Spring-Damper ODE Stability (Analytical vs Euler vs Semi-Implicit vs RK4)
// Equation: x'' + 2*zeta*wn*x' + wn^2*x = 0, x(0)=0, x'(0)=v0 (blocked-arrow recoil impulse)
// =========================================================================
function analyticalSpring(t, wn, zeta, v0) {
  if (zeta < 1) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    return (v0 / wd) * Math.exp(-zeta * wn * t) * Math.sin(wd * t);
  }
  if (Math.abs(zeta - 1) < 1e-9) {
    return v0 * t * Math.exp(-wn * t);
  }
  const s = wn * Math.sqrt(zeta * zeta - 1);
  return (v0 / (2 * s)) * (Math.exp((-zeta * wn + s) * t) - Math.exp((-zeta * wn - s) * t));
}

function testOdeIntegrators(wn = 34, zeta = 0.55, v0 = 320, duration = 0.24) {
  const dts = [1 / 120, 1 / 60, 1 / 30, 1 / 15]; // 120Hz, 60Hz, 30Hz, 15Hz (lag spike!)
  const rows = [];
  for (const dt of dts) {
    const steps = Math.round(duration / dt);
    // Explicit Euler
    let xe = 0, ve = v0, maxErrE = 0;
    // Semi-implicit (Symplectic) Euler
    let xs = 0, vs = v0, maxErrS = 0;
    // Classical RK4
    let xr = 0, vr = v0, maxErrR = 0;
    const acc = (x, v) => -2 * zeta * wn * v - wn * wn * x;

    for (let k = 1; k <= steps; k++) {
      const t = k * dt;
      const exact = analyticalSpring(t, wn, zeta, v0);

      // Explicit Euler
      const ae = acc(xe, ve);
      xe += dt * ve; ve += dt * ae;
      maxErrE = Math.max(maxErrE, Math.abs(xe - exact));

      // Semi-implicit Euler
      vs += dt * acc(xs, vs);
      xs += dt * vs;
      maxErrS = Math.max(maxErrS, Math.abs(xs - exact));

      // RK4
      const k1x = vr, k1v = acc(xr, vr);
      const k2x = vr + 0.5 * dt * k1v, k2v = acc(xr + 0.5 * dt * k1x, vr + 0.5 * dt * k1v);
      const k3x = vr + 0.5 * dt * k2v, k3v = acc(xr + 0.5 * dt * k2x, vr + 0.5 * dt * k2v);
      const k4x = vr + dt * k3v, k4v = acc(xr + dt * k3x, vr + dt * k3v);
      xr += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
      vr += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
      maxErrR = Math.max(maxErrR, Math.abs(xr - exact));
    }
    rows.push({
      fps: Math.round(1 / dt),
      dtMs: Number((dt * 1000).toFixed(2)),
      explicitEulerMaxErrPx: Number(maxErrE.toFixed(4)),
      symplecticEulerMaxErrPx: Number(maxErrS.toFixed(4)),
      rk4MaxErrPx: Number(maxErrR.toFixed(6)),
      analyticalMaxErrPx: 0
    });
  }
  return rows;
}

// =========================================================================
// EXP-06C: Exact Orthogonal Quadratic Bezier Corner Arc-Length vs 16-pt Gauss-Legendre
// P0=(-r,0), P1=(0,0), P2=(0,r): ||B'(t)|| = 2r * sqrt((1-t)^2 + t^2)
// Closed form: L(r) = r * (1 + ln(1 + sqrt(2)) / sqrt(2))
// =========================================================================
function verifyBezierCornerLength(r = 7.5, unitLen = 28) {
  const closedForm = r * (1 + Math.log(1 + Math.SQRT2) / Math.SQRT2);
  // 8-point symmetric Gauss-Legendre nodes/weights on [0,1] (exact for degree <= 15 polynomials)
  const nodes = [-0.9602898565, -0.7966664774, -0.5255324099, -0.1834346425, 0.1834346425, 0.5255324099, 0.7966664774, 0.9602898565];
  const weights = [0.1012285363, 0.2223810345, 0.3137066459, 0.3626837834, 0.3626837834, 0.3137066459, 0.2223810345, 0.1012285363];
  let quad = 0;
  for (let i = 0; i < nodes.length; i++) {
    const t = 0.5 * (nodes[i] + 1);
    const speed = 2 * r * Math.hypot(1 - t, t);
    quad += 0.5 * weights[i] * speed;
  }
  const sharpCornerLen = 2 * r;
  const deficitPerBend = sharpCornerLen - closedForm;
  return {
    cornerRadiusUnits: r,
    sharpCornerUnits: sharpCornerLen,
    closedFormArcUnits: Number(closedForm.toFixed(6)),
    gaussLegendre8ArcUnits: Number(quad.toFixed(6)),
    quadratureAgreementErr: Number(Math.abs(closedForm - quad).toExponential(2)),
    lengthDeficitPer90DegBendUnits: Number(deficitPerBend.toFixed(4)),
    relativePulsationOn2CellBendPct: Number((100 * deficitPerBend / (2 * unitLen)).toFixed(2))
  };
}

// =========================================================================
// EXP-07: Perceptual Color Science Audit of All 6 Themes in style.css
// - Exact sRGB -> Linear -> CIE XYZ (D65) -> CIELAB + CIEDE2000 (Sharma et al. 2005)
// - OKLab / OKLCH (Ottosson 2020)
// - WCAG 2.1 Contrast Ratios (AA >= 4.5 text, >= 3.0 large/UI)
// - Machado, Oliveira & Fernandes (2009) CVD Simulation (Protanopia, Deuteranopia, Tritanopia)
// =========================================================================
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linToSrgb(c) {
  const cl = Math.max(0, Math.min(1, c));
  return cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
}
function relLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(srgbToLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function wcagContrast(hex1, hex2) {
  const l1 = relLuminance(hex1), l2 = relLuminance(hex2);
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

// CIE Lab (D65)
function rgbToLab(rgb) {
  const [r, g, b] = rgb.map(srgbToLin);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / 1.00000;
  const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// Exact CIEDE2000 (Sharma, Wu, Dalal 2005, Color Research & Application 30(1):21-30)
function ciede2000(lab1, lab2) {
  const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = (C1p === 0) ? 0 : ((Math.atan2(b1, a1p) * deg + 360) % 360);
  const h2p = (C2p === 0) ? 0 : ((Math.atan2(b2, a2p) * deg + 360) % 360);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const d = h2p - h1p;
    dhp = Math.abs(d) <= 180 ? d : (d > 180 ? d - 360 : d + 360);
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbarp = (L1 + L2) / 2, Cbarp = (C1p + C2p) / 2;
  let Hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    Hbarp = Math.abs(h1p - h2p) <= 180 ? (h1p + h2p) / 2 : ((h1p + h2p < 360 ? h1p + h2p + 360 : h1p + h2p - 360) / 2);
  }
  const T = 1 - 0.17 * Math.cos((Hbarp - 30) * rad) + 0.24 * Math.cos((2 * Hbarp) * rad)
    + 0.32 * Math.cos((3 * Hbarp + 6) * rad) - 0.20 * Math.cos((4 * Hbarp - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(Math.pow(Cbarp, 7) / (Math.pow(Cbarp, 7) + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh)
  );
}

// OKLab (Bjorn Ottosson, 2020)
function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map(srgbToLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return { L: Number(L.toFixed(4)), C: Number(Math.hypot(a, b2).toFixed(4)), H: Number(((Math.atan2(b2, a) * 180 / Math.PI + 360) % 360).toFixed(1)) };
}

// Machado, Oliveira & Fernandes (2009) severity=1.0 dichromacy matrices (linear RGB)
const CVD_MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281,  0.099216],
    [-0.003882, -0.048116, 1.051998]
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501,  0.047413],
    [-0.011820, 0.042940, 0.968881]
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809,  0.147602],
    [0.004733,  0.691367,  0.303900]
  ]
};

function simCvd(hex, kind) {
  const lin = hexToRgb(hex).map(srgbToLin);
  const M = CVD_MATRICES[kind];
  const out = M.map(row => linToSrgb(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]));
  return out;
}

const THEMES = {
  light:    { bg: '#f7f5ec', card: '#fffef8', ink: '#193f36', soft: '#556b5c', line: '#cbd1bd', accent: '#bd512f', tint: '#e7ebda', ok: '#256d4f', warn: '#a84220' },
  night:    { bg: '#172925', card: '#203a33', ink: '#fbf3d9', soft: '#c1cdb9', line: '#4f665c', accent: '#ffad86', tint: '#304c40', ok: '#7ce0b2', warn: '#ff9b7b' },
  contrast: { bg: '#ffffff', card: '#ffffff', ink: '#000000', soft: '#111111', line: '#111111', accent: '#8a1c00', tint: '#ebebeb', ok: '#005a2b', warn: '#8a1c00' },
  neon:     { bg: '#101321', card: '#191e31', ink: '#99ffda', soft: '#c5cbdf', line: '#3d5361', accent: '#ffa4df', tint: '#283548', ok: '#7affc0', warn: '#ff88b8' },
  pastel:   { bg: '#f4eff8', card: '#fffaff', ink: '#49334f', soft: '#6c546c', line: '#d5c7dc', accent: '#84426b', tint: '#eaddf1', ok: '#3d6b58', warn: '#9e3f5c' },
  nature:   { bg: '#edf1e3', card: '#f9fbef', ink: '#2b492b', soft: '#516544', line: '#c0ceae', accent: '#974529', tint: '#dde7ce', ok: '#2f6835', warn: '#974529' }
};

const colorAudit = {};
const wcagFailures = [];
const cvdWarnings = [];

for (const [themeName, pal] of Object.entries(THEMES)) {
  const pairs = [
    ['ink_on_card', pal.ink, pal.card, 4.5],
    ['ink_on_bg', pal.ink, pal.bg, 4.5],
    ['ink_on_tint', pal.ink, pal.tint, 4.5],
    ['soft_on_card', pal.soft, pal.card, 4.5],
    ['soft_on_bg', pal.soft, pal.bg, 4.5],
    ['soft_on_tint', pal.soft, pal.tint, 4.5],
    ['accent_on_card', pal.accent, pal.card, 4.5],
    ['accent_on_tint', pal.accent, pal.tint, 3.0],
    ['ok_on_card', pal.ok, pal.card, 3.0],
    ['warn_on_card', pal.warn, pal.card, 4.5],
    ['bg_on_ink_primaryBtn', pal.bg, pal.ink, 4.5]
  ];
  const pairResults = {};
  for (const [label, fg, bg, req] of pairs) {
    const cr = Number(wcagContrast(fg, bg).toFixed(2));
    pairResults[label] = { contrast: cr, required: req, pass: cr >= req };
    if (cr < req) wcagFailures.push({ theme: themeName, pair: label, fg, bg, contrast: cr, required: req });
  }

  // CVD discriminability between semantic signals: ink vs accent, ok vs warn, ink vs ok
  const cvd = {};
  for (const kind of ['protanopia', 'deuteranopia', 'tritanopia']) {
    const dInkAcc = Number(ciede2000(rgbToLab(simCvd(pal.ink, kind)), rgbToLab(simCvd(pal.accent, kind))).toFixed(2));
    const dOkWarn = Number(ciede2000(rgbToLab(simCvd(pal.ok, kind)), rgbToLab(simCvd(pal.warn, kind))).toFixed(2));
    const dInkOk = Number(ciede2000(rgbToLab(simCvd(pal.ink, kind)), rgbToLab(simCvd(pal.ok, kind))).toFixed(2));
    cvd[kind] = { dE00_ink_vs_accent: dInkAcc, dE00_ok_vs_warn: dOkWarn, dE00_ink_vs_ok: dInkOk };
    if (dOkWarn < 12) cvdWarnings.push({ theme: themeName, cvd: kind, pair: 'ok_vs_warn', dE00: dOkWarn });
    if (dInkAcc < 12) cvdWarnings.push({ theme: themeName, cvd: kind, pair: 'ink_vs_accent', dE00: dInkAcc });
  }

  colorAudit[themeName] = {
    wcag: pairResults,
    oklch: {
      ink: rgbToOklch(hexToRgb(pal.ink)),
      accent: rgbToOklch(hexToRgb(pal.accent)),
      ok: rgbToOklch(hexToRgb(pal.ok)),
      warn: rgbToOklch(hexToRgb(pal.warn))
    },
    cvd
  };
}

const out = {
  exp06_trajectories: trajectories,
  exp06_spring_damper_integrators: testOdeIntegrators(),
  exp06_bezier_corner_quadrature: verifyBezierCornerLength(),
  exp07_wcag_failures: wcagFailures,
  exp07_cvd_low_discriminability_warnings: cvdWarnings,
  exp07_theme_audit: colorAudit
};

fs.writeFileSync(path.join(__dirname, 'results_exp06_exp07.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  trajectories,
  springIntegrators: out.exp06_spring_damper_integrators,
  bezierCorner: out.exp06_bezier_corner_quadrature,
  wcagFailures,
  cvdWarnings
}, null, 2));
