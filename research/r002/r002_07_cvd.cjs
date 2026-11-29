'use strict';
// R002-07 CVD (agent G07-CVD): perceptual colour science audit of the six Arrow Atlas themes.
// Part 1: extract semantic colours (file:line), sRGB -> linear -> XYZ(D65) -> CIELAB, OKLab/OKLCH,
//         CIEDE2000 (validated on Sharma/Wu/Dalal 2005 test data), WCAG 2.2 contrast, CVD simulation
//         (Machado 2009 severity 1.0; Brettel 1997 and Vienot 1999 via DaltonLens precomputed params).
// Part 2: apply the same simulations to theme screenshots (PNG decoded with node:zlib) and measure
//         separability on real pixels.
// Reproduce: node research\r002\r002_07_cvd.cjs [--png-dir <dir>] [--no-png-out]
// Deterministic: no randomness; inputs are repo files + cached sources in research\r002\evidence\cvd\.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSETS = path.join(ROOT, 'app', 'src', 'main', 'assets');
const EVID = path.join(__dirname, 'evidence', 'cvd');
const OUT = path.join(__dirname, 'results_r002_07_cvd.json');
const argv = process.argv.slice(2);
const argVal = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const t0 = Date.now();

// ---------------------------------------------------------------- colour maths
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const srgbToLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const linToSrgb = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const mul = (M, v) => [0, 1, 2].map(i => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]);
const clamp01 = v => Math.min(1, Math.max(0, v));
// sRGB (IEC 61966-2-1) primaries, D65; higher-precision matrix (Lindbloom tabulation). White = M*[1,1,1].
const M_RGB2XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const WHITE = mul(M_RGB2XYZ, [1, 1, 1]);
function xyzToLab(xyz) {
  const e = Math.pow(6 / 29, 3), k = 1 / (3 * Math.pow(6 / 29, 2));
  const f = t => (t > e ? Math.cbrt(t) : k * t + 4 / 29);
  const [fx, fy, fz] = [f(xyz[0] / WHITE[0]), f(xyz[1] / WHITE[1]), f(xyz[2] / WHITE[2])];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const linToLab = lin => xyzToLab(mul(M_RGB2XYZ, lin));
// OKLab (Ottosson 2020, web article, not peer reviewed). Matrices copied from the article (2021-01-25 update).
const OK_LIN2LMS = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]];
const OK_XYZ2LMS = [[0.8189330101, 0.3618667424, -0.1288597137], [0.0329845436, 0.9293118715, 0.0361456387], [0.0482003018, 0.2643662691, 0.6338517070]];
const OK_LMS2LAB = [[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]];
const OK_LAB2LMS = [[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.2914855480]];
const OK_LMS2LIN = [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.7076147010]];
const linToOklab = lin => mul(OK_LMS2LAB, mul(OK_LIN2LMS, lin).map(Math.cbrt));
const xyzToOklab = xyz => mul(OK_LMS2LAB, mul(OK_XYZ2LMS, xyz).map(Math.cbrt));
const oklabToLin = lab => mul(OK_LMS2LIN, mul(OK_LAB2LMS, lab).map(v => v * v * v));
const oklch = ([L, a, b]) => [L, Math.hypot(a, b), (deg(Math.atan2(b, a)) + 360) % 360];

// CIEDE2000, following Sharma, Wu & Dalal (2005) implementation notes (kL = kC = kH = 1).
function de2000(l1, l2) {
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const Cb7 = Math.pow(Cb, 7), G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + Math.pow(25, 7))));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hp = (b, a) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
  const h1p = hp(b1, a1p), h2p = hp(b2, a2p);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp;
  if (C1p * C2p === 0) hbp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
  else if (h1p + h2p < 360) hbp = (h1p + h2p + 360) / 2;
  else hbp = (h1p + h2p - 360) / 2;
  const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp)) + 0.32 * Math.cos(rad(3 * hbp + 6)) - 0.20 * Math.cos(rad(4 * hbp - 63));
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Cbp7 = Math.pow(Cbp, 7), RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + Math.pow(25, 7)));
  const SL = 1 + 0.015 * Math.pow(Lbp - 50, 2) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T, RT = -Math.sin(rad(2 * dTheta)) * RC;
  const l = dLp / SL, c = dCp / SC, h = dHp / SH;
  return Math.sqrt(l * l + c * c + h * h + RT * c * h);
}
// WCAG 2.2 relative luminance / contrast ratio (same 0.04045 linearisation as sRGB).
const relLum = lin => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
const contrast = (x, y) => { const a = relLum(x), b = relLum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };

// ---------------------------------------------------------------- CVD simulation (all in linear RGB)
// Machado, Oliveira & Fernandes 2009, severity 1.0 (Table 1 of the authors' page, fetched 2026-11-28).
const MACHADO = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
// Brettel, Vienot & Mollon 1997 / Vienot, Brettel & Mollon 1999, as precomputed by libDaltonLens
// (public domain; sRGB + Smith-Pokorny 1975 LMS; Brettel planes use RGB white as neutral). Cached copy:
// research\r002\evidence\cvd\libDaltonLens.c.txt. Not recomputed from cone fundamentals here.
const BRETTEL = {
  protan: { m1: [[0.14980, 1.19548, -0.34528], [0.10764, 0.84864, 0.04372], [0.00384, -0.00540, 1.00156]], m2: [[0.14570, 1.16172, -0.30742], [0.10816, 0.85291, 0.03892], [0.00386, -0.00524, 1.00139]], n: [0.00048, 0.00393, -0.00441] },
  deutan: { m1: [[0.36477, 0.86381, -0.22858], [0.26294, 0.64245, 0.09462], [-0.02006, 0.02728, 0.99278]], m2: [[0.37298, 0.88166, -0.25464], [0.25954, 0.63506, 0.10540], [-0.01980, 0.02784, 0.99196]], n: [-0.00281, -0.00611, 0.00892] },
  tritan: { m1: [[1.01277, 0.13548, -0.14826], [-0.01243, 0.86812, 0.14431], [0.07589, 0.80500, 0.11911]], m2: [[0.93678, 0.18979, -0.12657], [0.06154, 0.81526, 0.12320], [-0.37562, 1.12767, 0.24796]], n: [0.03901, -0.02788, -0.01113] },
};
const VIENOT = {
  protan: [[0.11238, 0.88762, 0.00000], [0.11238, 0.88762, -0.00000], [0.00401, -0.00401, 1.00000]],
  deutan: [[0.29275, 0.70725, 0.00000], [0.29275, 0.70725, -0.00000], [-0.02234, 0.02234, 1.00000]],
};
const SIMS = {
  normal: lin => lin.slice(),
  machado_protan: lin => mul(MACHADO.protan, lin).map(clamp01),
  machado_deutan: lin => mul(MACHADO.deutan, lin).map(clamp01),
  machado_tritan: lin => mul(MACHADO.tritan, lin).map(clamp01),
  brettel_protan: lin => brettel('protan', lin),
  brettel_deutan: lin => brettel('deutan', lin),
  brettel_tritan: lin => brettel('tritan', lin),
  vienot_protan: lin => mul(VIENOT.protan, lin).map(clamp01),
  vienot_deutan: lin => mul(VIENOT.deutan, lin).map(clamp01),
};
function brettel(kind, lin) {
  const p = BRETTEL[kind], d = p.n[0] * lin[0] + p.n[1] * lin[1] + p.n[2] * lin[2];
  return mul(d >= 0 ? p.m1 : p.m2, lin).map(clamp01);
}
const SIM_NAMES = Object.keys(SIMS);
const CVD_SIMS = SIM_NAMES.filter(s => s !== 'normal');

// ---------------------------------------------------------------- validation
function validate() {
  const out = {};
  const tdPath = path.join(EVID, 'ciede2000testdata.txt');
  if (fs.existsSync(tdPath)) {
    const rows = fs.readFileSync(tdPath, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+/).map(Number));
    let maxErr = 0, worst = -1;
    rows.forEach((r, i) => { const e = Math.abs(de2000(r.slice(0, 3), r.slice(3, 6)) - r[6]); if (e > maxErr) { maxErr = e; worst = i + 1; } });
    const sym = Math.max(...rows.map(r => Math.abs(de2000(r.slice(0, 3), r.slice(3, 6)) - de2000(r.slice(3, 6), r.slice(0, 3)))));
    out.ciede2000 = { source: 'Sharma ciede2000testdata.txt (hajim.rochester.edu/ece/sites/gsharma/ciede2000/)', pairs: rows.length, maxAbsError: maxErr, worstRow: worst, tolerance: 5e-5, pass: maxErr < 5e-5, symmetryMaxDiff: sym };
  } else out.ciede2000 = { pass: false, note: 'test data not cached; implementation NOT validated' };
  const okCases = [[[0.950, 1.000, 1.089], [1.000, 0.000, 0.000]], [[1, 0, 0], [0.450, 1.236, -0.019]], [[0, 1, 0], [0.922, -0.671, 0.263]], [[0, 0, 1], [0.153, -1.415, -0.449]]];
  const okErr = Math.max(...okCases.map(([x, e]) => Math.max(...xyzToOklab(x).map((v, i) => Math.abs(v - e[i])))));
  out.oklab = { source: 'Ottosson 2020 article example XYZ->Oklab table (3 decimals)', cases: okCases.length, maxAbsError: okErr, pass: okErr <= 0.0005 + 1e-9 };
  const lw = linToLab([1, 1, 1]), lb = linToLab([0, 0, 0]);
  out.labWhiteBlack = { white: lw, black: lb, pass: Math.abs(lw[0] - 100) < 1e-9 && Math.hypot(lw[1], lw[2]) < 1e-9 && Math.abs(lb[0]) < 1e-9 };
  out.simWhitePreserved = Object.fromEntries(CVD_SIMS.map(s => [s, SIMS[s]([1, 1, 1]).map(v => +v.toFixed(5))]));
  out.wcagSanity = { blackWhite: contrast([0, 0, 0], [1, 1, 1]), pass: Math.abs(contrast([0, 0, 0], [1, 1, 1]) - 21) < 1e-9 };
  return out;
}

// ---------------------------------------------------------------- source extraction
const readLines = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/);
const CSS = 'app/src/main/assets/style.css', GAME = 'app/src/main/assets/game.js';
const files = { [CSS]: readLines(CSS), [GAME]: readLines(GAME) };
const evidenceLog = [];
function ev(file, line, contains) {
  const text = (files[file] || (files[file] = readLines(file)))[line - 1] || '';
  const ok = text.includes(contains);
  evidenceLog.push({ ref: file.split('/').pop() + ':' + line, contains, ok });
  return file.split('/').pop() + ':' + line + (ok ? '' : ' [MISMATCH]');
}
function extractThemes() {
  const gl = files[GAME].findIndex(l => l.startsWith('const themes = {'));
  const names = [...files[GAME][gl].matchAll(/(\w+):\s*'([^']*)'/g)].map(m => ({ id: m[1], label: m[2] }));
  const blocks = {};
  files[CSS].forEach((l, i) => {
    const m = l.match(/^body(?:\[data-theme=(\w+)\])?\{(.*)\}$/);
    if (!m) return;
    const vars = {};
    for (const v of m[2].matchAll(/(--[a-z]+):(#[0-9a-fA-F]{6})/g)) vars[v[1]] = v[2].toLowerCase();
    blocks[m[1] || 'light'] = { line: i + 1, vars };
  });
  const themes = {};
  for (const { id, label } of names) {
    const base = blocks.light.vars, own = blocks[id];
    if (!own) throw Error('No CSS block for theme ' + id);
    themes[id] = { label, cssLine: 'style.css:' + own.line, vars: { ...base, ...own.vars } };
  }
  return { gameLine: 'game.js:' + (gl + 1), themes, blockLines: Object.fromEntries(Object.entries(blocks).map(([k, v]) => [k, v.line])) };
}
const hexToRgb8 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb8ToHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const rgb8ToLin = c => c.map(v => srgbToLin(v / 255));
// Chromium composites opacity on gamma-encoded 8-bit sRGB values (assumption; checked on real pixels in Part 2).
const over = (fg, alpha, bg) => fg.map((v, i) => Math.round(alpha * v + (1 - alpha) * bg[i]));

// Semantic roles: how each is coloured, with machine-checked file:line evidence.
function roleDefs() {
  return {
    pageBg: { v: '--bg', src: [ev(CSS, 5, 'background:var(--bg)')] },
    boardBg: { v: '--card', src: [ev(CSS, 32, '#stage{position:relative;background:var(--card)')] },
    arrowNormal: { v: '--ink', src: [ev(CSS, 78, 'svg .ink{fill:none;stroke:var(--ink)'), ev(GAME, 669, "let cls = 'ink'")] },
    arrowRemovedGhost: { v: '--ink', src: [ev(GAME, 891, "svgEl('path', { class: 'ink'")], note: 'in-flight ghost of a removed arrow uses plain .ink' },
    arrowKey: { v: '--ink', src: [ev(GAME, 668, 'const isLocked')], note: 'lock key arrows (locks [a,k]) and gate key arrows get no class/colour of their own (drawBoard L668-674 only checks the locked arrow)' },
    arrowSelected: { v: '--ok', src: [ev(CSS, 80, 'svg .ink.selected{stroke:var(--ok)}'), ev(GAME, 672, "cls += ' selected'")] },
    arrowHintOrBlocker: { v: '--accent', src: [ev(CSS, 82, 'svg .ink.signal{stroke:var(--accent);stroke-dasharray:6 2'), ev(GAME, 670, "cls += ' signal'"), ev(GAME, 935, 'mark = r.blocker >= 0 ? r.blocker : -1'), ev(GAME, 1507, 'mark = id;')] },
    arrowPreview: { v: '--accent', src: [ev(CSS, 81, 'svg .ink.preview{stroke:var(--accent);filter:drop-shadow'), ev(GAME, 671, "cls += ' preview'")] },
    arrowBreakthrough: { v: '--ok', src: [ev(CSS, 83, 'svg .ink.breakthrough{stroke:var(--ok);filter:drop-shadow'), ev(GAME, 673, "cls += ' breakthrough'")] },
    arrowLocked: { v: '--ink', alpha: 0.58, over: '--card', src: [ev(CSS, 79, 'svg .ink.locked{opacity:.58;stroke-dasharray:3 3}'), ev(GAME, 674, "cls += ' locked'")] },
    glyph: { v: '--accent', src: [ev(CSS, 89, 'svg .glyph{fill:var(--accent)'), ev(GAME, 692, "class: 'glyph'")], note: "badges '!', 'L', '↻', '⇄', portal 'A'/'B', gate 'G<n>'" },
    portalRing: { v: '--accent', src: [ev(CSS, 87, 'svg .portal-ring{fill:none;stroke:var(--accent)'), ev(GAME, 601, "class: 'portal-ring'")] },
    gateStroke: { v: '--warn', src: [ev(CSS, 88, 'stroke:var(--warn)'), ev(GAME, 610, "class: 'gate-box'")] },
    gateFill: { v: '--tint', src: [ev(CSS, 88, 'svg .gate-box{fill:var(--tint)')] },
    dotGrid: { v: '--line', src: [ev(CSS, 85, 'svg .dot-grid{fill:none;stroke:var(--line)'), ev(GAME, 594, "class: 'dot-grid'")] },
    hintRay: { v: '--accent', alpha: 0.75, over: '--card', src: [ev(CSS, 90, 'svg .ray-guide{fill:none;stroke:var(--accent)'), ev(CSS, 90, 'opacity:.75'), ev(GAME, 650, "class: 'ray-guide'")] },
    regionPulseStroke: { v: '--ok', src: [ev(CSS, 94, 'stroke:var(--ok)')] },
    minimapArrow: { v: '--ink', alpha: 0.72, over: '--card', src: [ev(CSS, 36, 'stroke:var(--ink)'), ev(CSS, 36, 'opacity:.72')] },
    text: { v: '--ink', src: [ev(CSS, 5, 'color:var(--ink)')] },
    textSoft: { v: '--soft', src: [ev(CSS, 50, '#message{min-height:2.8em;color:var(--soft)'), ev(CSS, 42, '.readout{font-size:.82rem;color:var(--soft)')] },
    buttonFace: { v: '--card', src: [ev(CSS, 13, 'button{border:1px solid var(--line);border-radius:12px;background:var(--card)')] },
    buttonBorder: { v: '--line', src: [ev(CSS, 13, 'border:1px solid var(--line)')] },
    buttonPrimaryFace: { v: '--ink', src: [ev(CSS, 63, '.primary{background:var(--ink);color:var(--bg)}')] },
    buttonPrimaryText: { v: '--bg', src: [ev(CSS, 63, 'color:var(--bg)')] },
    pillFace: { v: '--tint', src: [ev(CSS, 24, '.top button{border:0;border-radius:20px;background:var(--tint)'), ev(CSS, 26, '.meta-pill{font-size:.75rem;color:var(--soft);background:var(--tint)')] },
    focusRing: { v: '--accent', src: [ev(CSS, 14, 'outline:3px solid var(--accent)')] },
    progressFill: { v: '--accent', src: [ev(CSS, 31, '.progress i{display:block;background:var(--accent)')] },
    progressTrack: { v: '--line', src: [ev(CSS, 30, 'background:var(--line)')] },
    editorActiveCell: { v: '--accent', src: [ev(CSS, 66, '.grid-cell.active{background:var(--accent);color:var(--bg)}')] },
  };
}
function resolveRole(theme, r) {
  const fg = hexToRgb8(theme.vars[r.v]);
  return r.alpha ? over(fg, r.alpha, hexToRgb8(theme.vars[r.over])) : fg;
}

// Pairs that must be distinguished. kind: state (stroke vs stroke on the board), object (vs board bg),
// text (WCAG 1.4.3, 4.5:1), ui (WCAG 1.4.11, 3:1), info (reported, no requirement).
function pairDefs() {
  const cue = (what, ...src) => ({ what, src });
  return [
    { id: 'S1', a: 'arrowSelected', b: 'arrowNormal', kind: 'state', what: 'selected rotating/reversible arrow vs other arrows',
      coOccur: [ev(GAME, 924, 'selectedMech !== id'), ev(GAME, 925, 'selectedMech = id;')],
      cues: [cue('mech bar (Escape/Rotate/Flip) appears, but it does not say WHICH arrow; arrow numbers are not drawn on the board', ev(GAME, 736, 'const showMech')), cue("status text 'Arrow N selected.'", ev(GAME, 926, "' selected. Tap again to exit"))],
      onArrowNonColourCue: false },
    { id: 'S2', a: 'arrowHintOrBlocker', b: 'arrowNormal', kind: 'state', what: 'hint / blocker arrow vs other arrows',
      coOccur: [ev(GAME, 935, 'mark = r.blocker')],
      cues: [cue('dash pattern 6 2', ev(CSS, 82, 'stroke-dasharray:6 2')), cue("'!' badge", ev(GAME, 685, "badge = '!'")), cue('hint ray (dashed line ahead of head)', ev(GAME, 650, 'ray-guide')), cue('status text', ev(GAME, 943, 'Its dashed outline marks the blocker'))],
      onArrowNonColourCue: true },
    { id: 'S3', a: 'arrowPreview', b: 'arrowNormal', kind: 'state', what: 'touch-down preview vs other arrows',
      coOccur: [ev(GAME, 1564, "el.classList.toggle('preview'")],
      cues: [cue('drop-shadow glow 3px (also accent-coloured)', ev(CSS, 81, 'filter:drop-shadow(0 0 3px var(--accent))'))],
      onArrowNonColourCue: false, note: 'glow is itself accent-coloured: luminance/blur cue only' },
    { id: 'S4', a: 'arrowBreakthrough', b: 'arrowNormal', kind: 'state', what: 'newly freed (breakthrough) arrows vs other arrows (rules-1 only)',
      coOccur: [ev(GAME, 953, 'freed.forEach(u => breakthroughIds.add(u))')],
      cues: [cue('drop-shadow glow 4px (ok-coloured)', ev(CSS, 83, 'filter:drop-shadow(0 0 4px var(--ok))')), cue("status text 'Breakthrough! ... unlocked N paths'", ev(GAME, 972, "'Breakthrough! Arrow '"))],
      onArrowNonColourCue: false, note: 'glow is itself ok-coloured: luminance/blur cue only' },
    { id: 'S5', a: 'arrowLocked', b: 'arrowNormal', kind: 'state', what: 'locked arrow vs free arrow',
      coOccur: [ev(GAME, 668, 'const isLocked')],
      cues: [cue('dash 3 3 + opacity .58', ev(CSS, 79, 'stroke-dasharray:3 3')), cue("'L' badge", ev(GAME, 687, "badge = 'L'"))], onArrowNonColourCue: true },
    { id: 'S6', a: 'arrowHintOrBlocker', b: 'arrowSelected', kind: 'state', what: 'hint/blocker vs selected (both can be on board: hint does not clear selectedMech)',
      coOccur: [ev(GAME, 1507, 'mark = id;')],
      cues: [cue('signal is dashed 6 2 with ! badge; selected is solid', ev(CSS, 82, 'stroke-dasharray:6 2'))], onArrowNonColourCue: true },
    { id: 'S7', a: 'arrowHintOrBlocker', b: 'arrowBreakthrough', kind: 'state', what: 'hint vs breakthrough glow (hint after a breakthrough keeps breakthroughIds)',
      coOccur: [ev(GAME, 1508, 'hintRay = id;')],
      cues: [cue('signal dashed + ! badge', ev(CSS, 82, 'stroke-dasharray:6 2'))], onArrowNonColourCue: true },
    { id: 'S8', a: 'arrowHintOrBlocker', b: 'arrowLocked', kind: 'state', what: 'blocker vs locked arrows',
      coOccur: [ev(GAME, 935, 'mark = r.blocker')],
      cues: [cue("dash 6 2 vs 3 3; '!' vs 'L' badge", ev(GAME, 685, "badge = '!'"), ev(GAME, 687, "badge = 'L'"))], onArrowNonColourCue: true },
    { id: 'S9', a: 'arrowSelected', b: 'arrowLocked', kind: 'state', what: 'selected vs locked arrows', coOccur: [ev(GAME, 925, 'selectedMech = id;')],
      cues: [cue("locked is dashed + 'L'", ev(CSS, 79, 'stroke-dasharray:3 3'))], onArrowNonColourCue: true },
    { id: 'S10', a: 'portalRing', b: 'gateStroke', kind: 'state', what: 'portal vs gate markers',
      coOccur: [ev(GAME, 598, 'board.spec.portals'), ev(GAME, 608, 'board.spec.gates')],
      cues: [cue('circle r=7 vs rounded square 12x12; glyph A/B vs G<n>', ev(GAME, 601, "svgEl('circle'"), ev(GAME, 610, "svgEl('rect'"))], onArrowNonColourCue: true },
    { id: 'S11', a: 'dotGrid', b: 'arrowNormal', kind: 'state', what: 'grid dots vs arrows', coOccur: [ev(GAME, 594, 'dot-grid')],
      cues: [cue('dots are 2.2-wide points; arrows are 3.5/4.8-wide polylines with heads', ev(GAME, 594, "'stroke-width': 2.2"))], onArrowNonColourCue: true },
    { id: 'S12', a: 'arrowSelected', b: 'arrowBreakthrough', kind: 'info', what: 'selected vs breakthrough share --ok; never co-occur (breakthrough only rules-1, selection only rules-2)',
      coOccur: [ev(GAME, 952, 'board.rules === 2 ? [] :'), ev(GAME, 924, 'board.rules === 2 &&')], cues: [], onArrowNonColourCue: true },
    { id: 'O1', a: 'arrowNormal', b: 'boardBg', kind: 'object', wcag: 3, what: 'arrow vs board' },
    { id: 'O2', a: 'arrowLocked', b: 'boardBg', kind: 'object', wcag: 3, what: 'locked arrow vs board' },
    { id: 'O3', a: 'arrowHintOrBlocker', b: 'boardBg', kind: 'object', wcag: 3, what: 'hint/blocker/preview/portal (accent) vs board' },
    { id: 'O4', a: 'arrowSelected', b: 'boardBg', kind: 'object', wcag: 3, what: 'selected/breakthrough (ok) vs board' },
    { id: 'O5', a: 'gateStroke', b: 'gateFill', kind: 'object', wcag: 3, what: 'gate outline vs gate fill' },
    { id: 'O6', a: 'gateStroke', b: 'boardBg', kind: 'object', wcag: 3, what: 'gate outline vs board' },
    { id: 'O7', a: 'hintRay', b: 'boardBg', kind: 'object', wcag: 3, what: 'hint ray (accent @ .75) vs board' },
    { id: 'O8', a: 'glyph', b: 'boardBg', kind: 'text', wcag: 4.5, what: 'badge glyphs (8px bold SVG text) vs board' },
    { id: 'O9', a: 'minimapArrow', b: 'boardBg', kind: 'object', wcag: 3, what: 'minimap arrows (ink @ .72) vs minimap card' },
    { id: 'O10', a: 'dotGrid', b: 'boardBg', kind: 'info', what: 'grid dots vs board (decorative, aria-hidden)' },
    { id: 'T1', a: 'text', b: 'pageBg', kind: 'text', wcag: 4.5, what: 'body text' },
    { id: 'T2', a: 'textSoft', b: 'pageBg', kind: 'text', wcag: 4.5, what: 'message / readout text (soft)' },
    { id: 'T3', a: 'text', b: 'buttonFace', kind: 'text', wcag: 4.5, what: 'button / dialog text' },
    { id: 'T4', a: 'buttonPrimaryText', b: 'buttonPrimaryFace', kind: 'text', wcag: 4.5, what: 'primary button text' },
    { id: 'T5', a: 'text', b: 'pillFace', kind: 'text', wcag: 4.5, what: 'top pill buttons / stat cards' },
    { id: 'T6', a: 'textSoft', b: 'pillFace', kind: 'text', wcag: 4.5, what: 'meta pill (.75rem soft on tint)' },
    { id: 'T7', a: 'buttonPrimaryText', b: 'editorActiveCell', kind: 'text', wcag: 4.5, what: 'workshop editor active cell label' },
    { id: 'U1', a: 'focusRing', b: 'pageBg', kind: 'ui', wcag: 3, what: 'focus outline vs page' },
    { id: 'U2', a: 'progressFill', b: 'progressTrack', kind: 'ui', wcag: 3, what: 'progress fill vs track' },
    { id: 'U3', a: 'buttonBorder', b: 'buttonFace', kind: 'info', what: 'button border vs face (WCAG 1.4.11 does not require a border when the label identifies the button)' },
  ];
}

// Thresholds (engineering heuristic, see report): state pairs need DeltaE00 >= 10 at every simulated
// vision type to be called 'ok'; 5..10 'weak'; < 5 'poor'.
const TH = { poor: 5, weak: 10 };
const grade = d => (d < TH.poor ? 'poor' : d < TH.weak ? 'weak' : 'ok');
const r3 = v => Math.round(v * 1000) / 1000;

function colourRecord(rgb8) {
  const lin = rgb8ToLin(rgb8), lab = linToLab(lin), ok = linToOklab(lin), lch = oklch(ok);
  const back = oklabToLin(ok);
  return { hex: rgb8ToHex(rgb8), rgb8, lab: lab.map(r3), oklab: ok.map(v => +v.toFixed(4)), oklch: [+lch[0].toFixed(4), +lch[1].toFixed(4), +lch[2].toFixed(2)],
    oklabRoundTripMaxErr: Math.max(...back.map((v, i) => Math.abs(v - lin[i]))), inSrgbGamut: back.every(v => v >= -1e-6 && v <= 1 + 1e-6) };
}

function part1() {
  const ex = extractThemes(), roles = roleDefs(), pairs = pairDefs();
  const themes = {};
  for (const [tid, th] of Object.entries(ex.themes)) {
    const colours = {};
    for (const [rid, r] of Object.entries(roles)) {
      const rgb8 = resolveRole(th, r);
      colours[rid] = { var: r.v, ...(r.alpha ? { alpha: r.alpha, over: r.over, compositedIn: '8-bit sRGB (assumed)' } : {}), ...colourRecord(rgb8), src: r.src, ...(r.note ? { note: r.note } : {}) };
    }
    const pairOut = [];
    for (const p of pairs) {
      const A = rgb8ToLin(colours[p.a].rgb8), B = rgb8ToLin(colours[p.b].rgb8);
      const per = {};
      for (const s of SIM_NAMES) {
        const sa = SIMS[s](A), sb = SIMS[s](B);
        const oa = linToOklab(sa), ob = linToOklab(sb);
        per[s] = { dE00: r3(de2000(linToLab(sa), linToLab(sb))), dEok: r3(Math.hypot(oa[0] - ob[0], oa[1] - ob[1], oa[2] - ob[2])), cr: r3(contrast(sa, sb)) };
      }
      const cvdMin = Math.min(...CVD_SIMS.map(s => per[s].dE00));
      const worstSim = CVD_SIMS.reduce((m, s) => (per[s].dE00 < per[m].dE00 ? s : m), CVD_SIMS[0]);
      const machMin = Math.min(...['machado_protan', 'machado_deutan', 'machado_tritan'].map(s => per[s].dE00));
      const crMin = Math.min(...SIM_NAMES.map(s => per[s].cr));
      const rec = { id: p.id, kind: p.kind, what: p.what, a: p.a, b: p.b, hexA: colours[p.a].hex, hexB: colours[p.b].hex, per,
        dE00normal: per.normal.dE00, dE00minCVD: cvdMin, dE00minMachado: machMin, worstSim, crNormal: per.normal.cr, crMinAllSims: crMin };
      if (p.kind === 'state') {
        rec.gradeNormal = grade(per.normal.dE00); rec.gradeCVD = grade(cvdMin);
        rec.onArrowNonColourCue = p.onArrowNonColourCue; rec.cues = p.cues; rec.coOccur = p.coOccur; if (p.note) rec.note = p.note;
        rec.flag = rec.gradeCVD !== 'ok' || rec.gradeNormal !== 'ok' ? (p.onArrowNonColourCue ? 'low-dE-but-has-non-colour-cue' : 'LOW-dE-COLOUR-ONLY') : 'ok';
      } else if (p.kind === 'info') { rec.cues = p.cues; rec.coOccur = p.coOccur; rec.flag = 'info'; }
      else {
        rec.wcagMin = p.wcag; rec.wcagPassNormal = per.normal.cr >= p.wcag; rec.wcagPassAllSims = crMin >= p.wcag;
        rec.flag = !rec.wcagPassNormal ? 'FAIL-WCAG-normal' : !rec.wcagPassAllSims ? 'fail-under-CVD-sim' : 'ok';
      }
      pairOut.push(rec);
    }
    themes[tid] = { label: th.label, cssBlock: th.cssLine, vars: th.vars, colours, pairs: pairOut };
  }
  return { themeList: ex.gameLine, cssBlockLines: ex.blockLines, themes };
}

// ---------------------------------------------------------------- gamut / modern colour syntax scan
function gamutScan() {
  const hits = [];
  const rx = /\b(oklch|oklab|lab|lch|color-mix|color|hwb)\s*\(/g;
  for (const f of fs.readdirSync(ASSETS)) {
    if (!/\.(css|html|js)$/.test(f)) continue;
    fs.readFileSync(path.join(ASSETS, f), 'utf8').split(/\r?\n/).forEach((l, i) => {
      for (const m of l.matchAll(rx)) {
        if (m[1] === 'color' && !/color\(\s*(srgb|display-p3|rec2020|a98-rgb|prophoto-rgb|xyz)/.test(l.slice(m.index))) continue;
        hits.push({ file: f, line: i + 1, fn: m[1], text: l.trim().slice(0, 120) });
      }
    });
  }
  const colourLits = (fs.readFileSync(path.join(ASSETS, 'style.css'), 'utf8').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || []);
  return { scannedDir: 'app/src/main/assets/*.{css,html,js}', modernColourFunctionHits: hits, styleCssColourLiterals: colourLits.length,
    note: 'All theme colours are #rrggbb hex, so they are sRGB by definition; OKLab round-trip checked per colour.' };
}

// ---------------------------------------------------------------- PNG codec (node:zlib only)
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw Error('not a PNG');
  let pos = 8, W, H, depth, ctype, interlace, plte = null; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { W = data.readUInt32BE(0); H = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === 'PLTE') plte = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (interlace) throw Error('interlaced PNG not supported');
  if (depth !== 8 && depth !== 16) throw Error('bit depth ' + depth + ' not supported');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype], bpp = ch * depth / 8, stride = W * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * H);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 0xff;
    }
  }
  const rgb = Buffer.alloc(W * H * 3), step = depth / 8;
  for (let i = 0; i < W * H; i++) {
    const o = i * bpp;
    if (ctype === 3) { const k = px[o] * 3; rgb[i * 3] = plte[k]; rgb[i * 3 + 1] = plte[k + 1]; rgb[i * 3 + 2] = plte[k + 2]; }
    else if (ch <= 2) { rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = px[o]; }
    else { rgb[i * 3] = px[o]; rgb[i * 3 + 1] = px[o + step]; rgb[i * 3 + 2] = px[o + 2 * step]; }
  }
  return { W, H, rgb, ctype, depth };
}
function encodePNG(W, H, rgb) {
  const stride = W * 3, raw = Buffer.alloc((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (stride + 1)] = 1; // Sub filter
    for (let x = 0; x < stride; x++) { const v = rgb[y * stride + x], a = x >= 3 ? rgb[y * stride + x - 3] : 0; raw[y * (stride + 1) + 1 + x] = (v - a) & 0xff; }
  }
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- Part 2: real pixels
const LIN8 = Float64Array.from({ length: 256 }, (_, v) => srgbToLin(v / 255));
const to8 = v => Math.round(255 * clamp01(linToSrgb(clamp01(v))));
function themeOfFile(name, ids) { const low = name.toLowerCase(); return ids.find(t => new RegExp('(^|[^a-z])' + t + '([^a-z]|$)').test(low)) || null; }
function part2(p1, pngFiles, writePng) {
  const res = { inputs: [], method: 'Per unique colour: nearest theme palette entry by DeltaE00 (normal vision); "core" pixels are within DeltaE00 <= 3 of it. Class mode colour = most frequent exact colour in that class. Each simulation is applied per pixel (linear RGB, clamp, round to 8-bit) and class modes are compared with DeltaE00 and WCAG contrast; confusion = share of core pixels of class A whose simulated colour is nearer (DeltaE00) to the simulated mode of another class.' };
  const ids = Object.keys(p1.themes), outSims = ['machado_protan', 'machado_deutan', 'machado_tritan', 'brettel_protan', 'brettel_deutan', 'brettel_tritan'];
  // Saved PNGs are limited to board states that carry state colours (keeps evidence small); all inputs are analysed.
  const saveAll = argv.includes('--save-all'), saveSims = saveAll ? outSims : ['machado_protan', 'machado_deutan', 'machado_tritan'];
  const saveRx = saveAll ? /./ : /(classic-hint|classic-blocked|adventure-selected)$/;
  res.saved = { sims: saveSims, filter: String(saveRx) };
  for (const file of pngFiles) {
    const base = path.basename(file, '.png'), tid = themeOfFile(base, ids);
    const rec = { file: path.relative(ROOT, file), theme: tid };
    let img;
    try { img = decodePNG(fs.readFileSync(file)); } catch (e) { rec.error = e.message; res.inputs.push(rec); continue; }
    rec.size = [img.W, img.H]; rec.pngColourType = img.ctype; rec.bitDepth = img.depth;
    const N = img.W * img.H, hist = new Map();
    for (let i = 0; i < N; i++) { const k = (img.rgb[i * 3] << 16) | (img.rgb[i * 3 + 1] << 8) | img.rgb[i * 3 + 2]; hist.set(k, (hist.get(k) || 0) + 1); }
    rec.uniqueColours = hist.size;
    const keyRgb = k => [(k >> 16) & 255, (k >> 8) & 255, k & 255];
    const keyLin = k => { const c = keyRgb(k); return [LIN8[c[0]], LIN8[c[1]], LIN8[c[2]]]; };
    // simulated image + simulated unique-colour table
    const simTab = {};
    for (const s of outSims.concat(['machado_protan', 'vienot_protan', 'vienot_deutan']).filter((v, i, a) => a.indexOf(v) === i)) {
      const m = new Map(); for (const k of hist.keys()) m.set(k, SIMS[s](keyLin(k)).map(to8)); simTab[s] = m;
      if (writePng && saveSims.includes(s) && saveRx.test(base)) {
        const out = Buffer.alloc(N * 3);
        for (let i = 0; i < N; i++) { const c = m.get((img.rgb[i * 3] << 16) | (img.rgb[i * 3 + 1] << 8) | img.rgb[i * 3 + 2]); out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2]; }
        const op = path.join(EVID, base + '__' + s + '.png'); fs.writeFileSync(op, encodePNG(img.W, img.H, out));
        (rec.simulatedPngs = rec.simulatedPngs || []).push(path.relative(ROOT, op));
      }
    }
    if (!tid) { rec.note = 'theme not identifiable from file name; simulated only'; res.inputs.push(rec); continue; }
    const cols = p1.themes[tid].colours;
    const palette = {};
    for (const [rid, c] of Object.entries({ card: cols.boardBg, bg: cols.pageBg, ink: cols.arrowNormal, locked: cols.arrowLocked, accent: cols.arrowHintOrBlocker, ok: cols.arrowSelected, line: cols.dotGrid, tint: cols.gateFill, warn: cols.gateStroke, ray: cols.hintRay, soft: cols.textSoft, mmInk: cols.minimapArrow })) {
      const dup = Object.entries(palette).find(([, v]) => v.hex === c.hex);
      if (dup) { dup[1].alias.push(rid); continue; }
      palette[rid] = { hex: c.hex, lab: linToLab(rgb8ToLin(c.rgb8)), alias: [rid] };
    }
    const cls = new Map(), classes = {};
    for (const [k, n] of hist) {
      const lab = linToLab(keyLin(k)); let best = null, bd = Infinity;
      for (const [pid, p] of Object.entries(palette)) { const d = de2000(lab, p.lab); if (d < bd) { bd = d; best = pid; } }
      if (bd <= 3) { cls.set(k, best); const c = classes[best] || (classes[best] = { pixels: 0, modeKey: k, modeN: 0 }); c.pixels += n; if (n > c.modeN) { c.modeN = n; c.modeKey = k; } }
    }
    const corePx = Object.values(classes).reduce((s, c) => s + c.pixels, 0);
    rec.corePixelShare = r3(corePx / N);
    rec.classes = Object.fromEntries(Object.entries(classes).sort((a, b) => b[1].pixels - a[1].pixels).map(([pid, c]) => {
      const mode = keyRgb(c.modeKey);
      return [pid, { alias: palette[pid].alias, pixels: c.pixels, share: +(c.pixels / N).toFixed(5), predictedHex: palette[pid].hex, measuredModeHex: rgb8ToHex(mode), dE00predVsMeasured: r3(de2000(palette[pid].lab, linToLab(rgb8ToLin(mode)))) }];
    }));
    const present = Object.keys(classes).filter(p => classes[p].pixels >= 30);
    const pairsOut = [];
    for (let i = 0; i < present.length; i++) for (let j = i + 1; j < present.length; j++) {
      const A = present[i], B = present[j], per = {};
      for (const s of SIM_NAMES) {
        const ma = s === 'normal' ? keyRgb(classes[A].modeKey) : (simTab[s] ? simTab[s].get(classes[A].modeKey) : SIMS[s](keyLin(classes[A].modeKey)).map(to8));
        const mb = s === 'normal' ? keyRgb(classes[B].modeKey) : (simTab[s] ? simTab[s].get(classes[B].modeKey) : SIMS[s](keyLin(classes[B].modeKey)).map(to8));
        per[s] = { dE00: r3(de2000(linToLab(rgb8ToLin(ma)), linToLab(rgb8ToLin(mb)))), cr: r3(contrast(rgb8ToLin(ma), rgb8ToLin(mb))) };
      }
      pairsOut.push({ a: A, b: B, per, dE00normal: per.normal.dE00, dE00minCVD: Math.min(...CVD_SIMS.map(s => per[s].dE00)), crMin: Math.min(...SIM_NAMES.map(s => per[s].cr)) });
    }
    rec.classPairs = pairsOut.sort((x, y) => x.dE00minCVD - y.dE00minCVD);
    // confusion of core pixels under each simulation
    rec.confusion = {};
    for (const s of ['normal', ...outSims]) {
      const modes = present.map(p => [p, linToLab(rgb8ToLin(s === 'normal' ? keyRgb(classes[p].modeKey) : simTab[s].get(classes[p].modeKey)))]);
      const wrong = {}, tot = {};
      for (const [k, n] of hist) {
        const p = cls.get(k); if (!p || !present.includes(p)) continue;
        const lab = linToLab(rgb8ToLin(s === 'normal' ? keyRgb(k) : simTab[s].get(k)));
        let best = null, bd = Infinity; for (const [q, ql] of modes) { const d = de2000(lab, ql); if (d < bd) { bd = d; best = q; } }
        tot[p] = (tot[p] || 0) + n; if (best !== p) wrong[p] = (wrong[p] || 0) + n;
      }
      rec.confusion[s] = Object.fromEntries(present.map(p => [p, +((wrong[p] || 0) / tot[p]).toFixed(5)]));
    }
    const ab = pairsOut.find(q => (q.a === 'ink' && q.b === 'card') || (q.a === 'card' && q.b === 'ink'));
    if (ab) rec.arrowVsBoard = { dE00: Object.fromEntries(SIM_NAMES.map(s => [s, ab.per[s].dE00])), contrast: Object.fromEntries(SIM_NAMES.map(s => [s, ab.per[s].cr])) };
    res.inputs.push(rec);
  }
  return res;
}
function findPngs() {
  const dirArg = argVal('--png-dir');
  const dirs = dirArg ? [path.resolve(dirArg)] : [];
  const flag = path.join(ROOT, '.work', 'swarm', 'THEMES_DONE');
  if (!dirArg && fs.existsSync(flag)) {
    const txt = fs.readFileSync(flag, 'utf8');
    for (const m of txt.matchAll(/[A-Za-z]:\\[^\r\n"'<>|*?]+|[\w.\\/-]+\.png/g)) {
      const p = path.isAbsolute(m[0]) ? m[0].trim() : path.join(ROOT, m[0].trim());
      if (fs.existsSync(p)) dirs.push(p);
    }
    const def = path.join(__dirname, 'evidence', 'themes'); if (fs.existsSync(def)) dirs.push(def);
  }
  const out = new Set();
  const walk = p => { const st = fs.statSync(p); if (st.isDirectory()) { for (const f of fs.readdirSync(p)) walk(path.join(p, f)); } else if (/\.png$/i.test(p) && !p.includes(path.sep + 'cvd' + path.sep)) out.add(p); };
  for (const d of dirs) walk(d);
  return [...out].sort();
}

// Reach of the colour-only 'selected' cue: shipped rules-2 boards with >= 2 selectable (rotating/reversible) arrows.
function selectableAudit() {
  const S = require(path.join(ASSETS, 'studio.js'));
  const out = [];
  for (const ch of S.ADVENTURE_CHAPTERS) for (const lv of ch.levels || []) {
    if (lv.rules !== 2) continue;
    const rot = lv.rotating || [], rev = lv.reversible || [];
    out.push({ chapter: ch.id, name: lv.name, arrows: (lv.paths || []).length, rotating: rot.length, reversible: rev.length,
      selectable: new Set([...rot, ...rev]).size, sameBadgeSelectable: Math.max(rot.filter(x => !rev.includes(x)).length, rev.filter(x => !rot.includes(x)).length) });
  }
  return { levels: out.length, withTwoOrMoreSelectable: out.filter(l => l.selectable >= 2).length, withTwoOrMoreSameBadge: out.filter(l => l.sameBadgeSelectable >= 2).length, detail: out,
    note: 'rotating and reversible arrows carry different badges (game.js:688-689) and the mech bar disables the inapplicable button (game.js:739-740); two selectable arrows with the SAME badge are distinguishable only by --ok colour + status text.' };
}

// ---------------------------------------------------------------- main
function main() {
  const validation = validate();
  const p1 = part1();
  const gamut = gamutScan();
  const allColours = Object.values(p1.themes).flatMap(t => Object.values(t.colours));
  gamut.allInGamut = allColours.every(c => c.inSrgbGamut);
  gamut.maxOklabRoundTripErr = Math.max(...allColours.map(c => c.oklabRoundTripMaxErr));
  const selectable = selectableAudit();
  const pngs = findPngs();
  const p2 = pngs.length ? part2(p1, pngs, !argv.includes('--no-png-out')) : { status: 'no screenshots found (flag ' + (fs.existsSync(path.join(ROOT, '.work', 'swarm', 'THEMES_DONE')) ? 'present' : 'absent') + ')' };
  const summary = {};
  for (const [tid, t] of Object.entries(p1.themes)) {
    summary[tid] = {
      statePairs: t.pairs.filter(p => p.kind === 'state').map(p => `${p.id} ${p.a}~${p.b} dE00 n=${p.dE00normal} minCVD=${p.dE00minCVD}(${p.worstSim}) ${p.flag}`),
      wcag: t.pairs.filter(p => p.wcagMin).map(p => `${p.id} cr=${p.crNormal} minSim=${p.crMinAllSims} need ${p.wcagMin} ${p.flag}`),
    };
  }
  const evidenceMismatches = evidenceLog.filter(e => !e.ok);
  const result = {
    agent: 'G07-CVD', script: 'research/r002/r002_07_cvd.cjs', command: 'node research\\r002\\r002_07_cvd.cjs', generatedAt: new Date().toISOString(), runtimeMs: Date.now() - t0,
    thresholds: { dE00: TH, wcagText: 4.5, wcagNonText: 3, rationale: 'dE00 thresholds are an engineering heuristic for thin (3.5-4.8 px) strokes, not a cited standard; WCAG 2.2 SC 1.4.3/1.4.11 values are normative.' },
    sources: {
      machado: 'Machado, Oliveira, Fernandes 2009, IEEE TVCG 15(6):1291-1298, doi:10.1109/TVCG.2009.113; severity-1.0 matrices from authors page Table 1',
      brettelVienot: 'Brettel, Vienot, Mollon 1997 JOSA A 14(10):2647, doi:10.1364/JOSAA.14.002647; Vienot, Brettel, Mollon 1999 Color Res Appl 24(4):243-252; parameters precomputed by libDaltonLens (public domain)',
      ciede2000: 'Sharma, Wu, Dalal 2005 Color Res Appl 30(1):21-30, doi:10.1002/col.20070; test data file from G. Sharma web page',
      oklab: 'Ottosson 2020 "A perceptual color space for image processing" (web article, NOT peer reviewed)',
      wcag: 'W3C WCAG 2.2 (relative luminance, contrast ratio, SC 1.4.1, 1.4.3, 1.4.11)',
    },
    validation, selectable, evidenceChecks: { total: evidenceLog.length, mismatches: evidenceMismatches }, gamut, summary, part1: p1, part2: p2,
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log('validation:', JSON.stringify({ ciede2000: validation.ciede2000.pass, maxErr: validation.ciede2000.maxAbsError, pairs: validation.ciede2000.pairs, oklab: validation.oklab.pass, oklabErr: validation.oklab.maxAbsError, lab: validation.labWhiteBlack.pass, wcag: validation.wcagSanity.pass }));
  console.log('evidence checks:', evidenceLog.length, 'mismatches:', evidenceMismatches.length, evidenceMismatches.map(e => e.ref).join(' '));
  console.log('selectable audit:', JSON.stringify({ levels: selectable.levels, twoPlus: selectable.withTwoOrMoreSelectable, twoPlusSameBadge: selectable.withTwoOrMoreSameBadge }));
  console.log('gamut: modern colour fn hits =', gamut.modernColourFunctionHits.length, 'allInGamut =', gamut.allInGamut, 'maxOklabRoundTripErr =', gamut.maxOklabRoundTripErr.toExponential(2));
  for (const [tid, s] of Object.entries(summary)) { console.log('== ' + tid); for (const l of s.statePairs) console.log('  ' + l); for (const l of s.wcag) if (!l.endsWith(' ok')) console.log('  ' + l); }
  if (p2.inputs) for (const r of p2.inputs) console.log('PNG', r.file, r.theme, r.size && r.size.join('x'), 'core', r.corePixelShare, r.error || '', r.arrowVsBoard ? 'ink/card dE00 ' + JSON.stringify(r.arrowVsBoard.dE00) : '');
  else console.log('part2:', p2.status);
  console.log('wrote', path.relative(ROOT, OUT), 'in', Date.now() - t0, 'ms');
}
main();
