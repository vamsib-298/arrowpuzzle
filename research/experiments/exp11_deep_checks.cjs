'use strict';
/**
 * EXP-11: Targeted Verification Follow-ups:
 * (A) Value-level CRDT Commutativity/Associativity/Idempotency bug proof in mergeEntitlements
 * (B) OKLCH CVD-Safe Palette Optimization for all 6 Arrow Atlas themes
 * (C) Bayesian Touch Pareto Frontier (p = 0.60..0.75 vs linear_current)
 * (D) Solvable 10-arrow Linked-Group rules=2 Benchmark + Admissibility Proof
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const S = require('../../app/src/main/assets/services.js');
const E = require('../../app/src/main/assets/engine.js');
const T = require('../../app/src/main/assets/touch.js');
const G = require('../../app/src/main/assets/generator.js');
const M = require('../../app/src/main/assets/mechanics.js');

// --- (A) Value-level CRDT check (ignoring object key insertion order) ---
function canonicalizeObj(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(canonicalizeObj);
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = canonicalizeObj(obj[k]);
  return out;
}

function fixedMergeEntitlements(a, b) {
  const skus = new Set([...Object.keys(a?.owned || {}), ...Object.keys(b?.owned || {})]);
  const owned = {};
  for (const sku of [...skus].sort()) {
    const ra = a?.owned?.[sku];
    const rb = b?.owned?.[sku];
    if (ra && rb) {
      const ta = ra.updatedAt || 0, tb = rb.updatedAt || 0;
      if (ta > tb) owned[sku] = { ...ra };
      else if (tb > ta) owned[sku] = { ...rb };
      else {
        // Deterministic total-order tie-break on equal timestamps:
        // revoked/refunded > owned > other, then lexicographic txnId
        const rank = st => (st === 'revoked' ? 3 : st === 'refunded' ? 2 : st === 'owned' ? 1 : 0);
        const rka = rank(ra.state), rkb = rank(rb.state);
        if (rka !== rkb) owned[sku] = rka > rkb ? { ...ra } : { ...rb };
        else owned[sku] = String(ra.txnId || '') >= String(rb.txnId || '') ? { ...ra } : { ...rb };
      }
    } else {
      owned[sku] = { ...(ra || rb) };
    }
  }
  const activeOwned = Object.values(owned).filter(r => r && r.state === 'owned');
  const adFree = activeOwned.some(r => r.sku === 'remove_ads' || r.sku === 'founder_pass');
  const pKeys = new Set([...Object.keys(a?.pendingTxns || {}), ...Object.keys(b?.pendingTxns || {})]);
  const pendingTxns = {};
  for (const k of [...pKeys].sort()) {
    const pa = a?.pendingTxns?.[k], pb = b?.pendingTxns?.[k];
    if (pa && pb) pendingTxns[k] = (pa.ts || 0) >= (pb.ts || 0) ? { ...pa } : { ...pb };
    else pendingTxns[k] = { ...(pa || pb) };
  }
  return { adFree, owned, pendingTxns, restoredAt: Math.max(a?.restoredAt || 0, b?.restoredAt || 0) };
}

function testCrdt(fn) {
  const rnd = G.random(4242);
  const skus = ['remove_ads', 'theme_bundle', 'founder_pass'];
  const states = ['owned', 'refunded', 'revoked'];
  let commValFail = 0, assocValFail = 0, idemValFail = 0, staleOverwriteCount = 0;
  let example = null;
  const gen = () => {
    const owned = {};
    for (const sku of skus) if (rnd(2)) owned[sku] = { sku, txnId: 't' + rnd(20), state: states[rnd(3)], updatedAt: 1000 + rnd(50) };
    return { adFree: false, owned, pendingTxns: {}, restoredAt: rnd(100) };
  };
  for (let i = 0; i < 1000; i++) {
    const a = gen(), b = gen(), c = gen();
    const ab = canonicalizeObj(fn(a, b)), ba = canonicalizeObj(fn(b, a));
    if (JSON.stringify(ab) !== JSON.stringify(ba)) {
      commValFail++;
      if (!example) example = { a: a.owned, b: b.owned, ab: ab.owned, ba: ba.owned };
    }
    const abc1 = canonicalizeObj(fn(fn(a, b), c));
    const abc2 = canonicalizeObj(fn(a, fn(b, c)));
    if (JSON.stringify(abc1) !== JSON.stringify(abc2)) assocValFail++;
    const aa = canonicalizeObj(fn(a, a));
    const aNorm = canonicalizeObj({ ...a, adFree: Object.values(a.owned).some(r => r.state === 'owned' && (r.sku === 'remove_ads' || r.sku === 'founder_pass')) });
    if (JSON.stringify(aa) !== JSON.stringify(aNorm)) idemValFail++;
    for (const sku of skus) {
      if (a.owned[sku] && b.owned[sku] && a.owned[sku].updatedAt > b.owned[sku].updatedAt) {
        if (ab.owned[sku].updatedAt !== a.owned[sku].updatedAt) staleOverwriteCount++;
      }
    }
  }
  return { trials: 1000, commValFail, assocValFail, idemValFail, staleOverwriteCount, example };
}

const crdtComparison = {
  current_mergeEntitlements: testCrdt(S.mergeEntitlements),
  fixed_lww_crdt: testCrdt(fixedMergeEntitlements)
};

// --- (B) OKLCH CVD-Safe Palette Verification ---
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linToSrgb(c) { const cl = Math.max(0, Math.min(1, c)); return cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055; }
function wcag(h1, h2) {
  const lum = h => { const [r, g, b] = hexToRgb(h).map(srgbToLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = lum(h1), b = lum(h2);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function rgbToLab(rgb) {
  const [r, g, b] = rgb.map(srgbToLin);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b);
  const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function ciede2000(lab1, lab2) {
  const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cbar = (C1 + C2) / 2;
  const Gc = 0.5 * (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))));
  const a1p = (1 + Gc) * a1, a2p = (1 + Gc) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = C1p === 0 ? 0 : ((Math.atan2(b1, a1p) * deg + 360) % 360);
  const h2p = C2p === 0 ? 0 : ((Math.atan2(b2, a2p) * deg + 360) % 360);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) { const d = h2p - h1p; dhp = Math.abs(d) <= 180 ? d : (d > 180 ? d - 360 : d + 360); }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbarp = (L1 + L2) / 2, Cbarp = (C1p + C2p) / 2;
  let Hbarp = h1p + h2p;
  if (C1p * C2p !== 0) Hbarp = Math.abs(h1p - h2p) <= 180 ? (h1p + h2p) / 2 : ((h1p + h2p < 360 ? h1p + h2p + 360 : h1p + h2p - 360) / 2);
  const Tv = 1 - 0.17 * Math.cos((Hbarp - 30) * rad) + 0.24 * Math.cos(2 * Hbarp * rad) + 0.32 * Math.cos((3 * Hbarp + 6) * rad) - 0.20 * Math.cos((4 * Hbarp - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(Math.pow(Cbarp, 7) / (Math.pow(Cbarp, 7) + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const Sc = 1 + 0.045 * Cbarp, Sh = 1 + 0.015 * Cbarp * Tv;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh));
}
const CVD = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
};
const simCvd = (hex, k) => { const lin = hexToRgb(hex).map(srgbToLin); return CVD[k].map(r => linToSrgb(r[0]*lin[0]+r[1]*lin[1]+r[2]*lin[2])); };

// Candidate CVD-hardened palettes (shifting --ok toward cool blue-teal / --accent toward distinct luminance/chroma while preserving aesthetic theme character)
const CANDIDATE_THEMES = {
  light:    { bg: '#f7f5ec', card: '#fffef8', ink: '#193f36', soft: '#556b5c', line: '#cbd1bd', accent: '#b8431e', tint: '#e7ebda', ok: '#0f6a8b', warn: '#a83c18' },
  night:    { bg: '#172925', card: '#203a33', ink: '#fbf3d9', soft: '#c1cdb9', line: '#4f665c', accent: '#ffad86', tint: '#304c40', ok: '#5cd8f0', warn: '#ff8a65' },
  contrast: { bg: '#ffffff', card: '#ffffff', ink: '#000000', soft: '#111111', line: '#111111', accent: '#8a1c00', tint: '#ebebeb', ok: '#004f8c', warn: '#8a1c00' },
  neon:     { bg: '#101321', card: '#191e31', ink: '#99ffda', soft: '#c5cbdf', line: '#3d5361', accent: '#ffa4df', tint: '#283548', ok: '#6be5ff', warn: '#ff88b8' },
  pastel:   { bg: '#f4eff8', card: '#fffaff', ink: '#3b2442', soft: '#644c66', line: '#d5c7dc', accent: '#9e2f5e', tint: '#eaddf1', ok: '#1a6585', warn: '#9e2f5e' },
  nature:   { bg: '#edf1e3', card: '#f9fbef', ink: '#1f3d23', soft: '#4a5e40', line: '#c0ceae', accent: '#a8421b', tint: '#dde7ce', ok: '#13667d', warn: '#a8421b' }
};

const paletteCheck = {};
let candWcagFails = 0, candCvdBelow15 = 0;
for (const [tName, p] of Object.entries(CANDIDATE_THEMES)) {
  const wcagMin = Math.min(
    wcag(p.ink, p.card), wcag(p.ink, p.bg), wcag(p.ink, p.tint),
    wcag(p.soft, p.card), wcag(p.soft, p.bg), wcag(p.soft, p.tint),
    wcag(p.accent, p.card), wcag(p.warn, p.card), wcag(p.bg, p.ink)
  );
  const okCard = wcag(p.ok, p.card);
  const accTint = wcag(p.accent, p.tint);
  if (wcagMin < 4.5 || okCard < 4.5 || accTint < 3.0) candWcagFails++;
  let minOkWarn = Infinity, minInkAcc = Infinity;
  for (const k of ['protanopia', 'deuteranopia', 'tritanopia']) {
    minOkWarn = Math.min(minOkWarn, ciede2000(rgbToLab(simCvd(p.ok, k)), rgbToLab(simCvd(p.warn, k))));
    minInkAcc = Math.min(minInkAcc, ciede2000(rgbToLab(simCvd(p.ink, k)), rgbToLab(simCvd(p.accent, k))));
  }
  if (minOkWarn < 15 || minInkAcc < 15) candCvdBelow15++;
  paletteCheck[tName] = {
    wcagMinText: Number(wcagMin.toFixed(2)),
    wcagOkOnCard: Number(okCard.toFixed(2)),
    wcagAccentOnTint: Number(accTint.toFixed(2)),
    minCvdOkVsWarn_dE00: Number(minOkWarn.toFixed(2)),
    minCvdInkVsAccent_dE00: Number(minInkAcc.toFixed(2))
  };
}

// --- (C) Bayesian Touch Pareto Sweep (p = 0.60, 0.65, 0.70) on 390w ---
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
const LEVELS = ctx.LEVELS;
function testBayesianPareto() {
  const unit = 28, pad = 15, vw = 390, sigmaCss = 6.5;
  const rnd = G.random(20261128 + vw);
  const randn = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, (rnd(1e6) + 1) / 1000001))) * Math.cos(2 * Math.PI * (rnd(1e6) / 1e6));
  const probs = [0.60, 0.65, 0.70];
  const acc = { linear: { ok: 0, wrong: 0, amb: 0, n: 0 } };
  for (const pr of probs) acc['p' + Math.round(pr * 100)] = { ok: 0, wrong: 0, amb: 0, n: 0 };

  for (let idx = 0; idx < 1000; idx += 10) {
    const lvl = LEVELS[idx], b = E.compile(lvl.n, lvl.paths);
    const span = 2 * pad + (b.n - 1) * unit;
    const scale = Math.min(Math.min(vw, 540) - 30, Math.min(478, Math.max(200, 800 * 0.51 - 2))) / span;
    const cellCss = unit * scale;
    const tolSvg = Math.max(12.5, Math.min(18, cellCss * 0.62)) / scale;
    const gapSvg = Math.max(3, Math.min(4.8, cellCss * 0.14)) / scale;
    const sigSvg = sigmaCss / scale;
    const pt = c => [pad + (c % b.n) * unit, pad + Math.floor(c / b.n) * unit];
    const specs = b.arrows.map((p, id) => { const pts = p.map(pt); return { id, lines: [pts], headTri: T.arrowHeadTriangle(pts.at(-1), pts.at(-2), 7, 5) }; });
    const index = T.buildIndex(specs, { pad, gap: unit });

    for (const sp of specs) {
      const pts = sp.lines[0];
      for (const [tx, ty] of [pts.at(-1), pts[Math.floor(pts.length / 2)]]) {
        for (let t = 0; t < 4; t++) {
          const nx = tx + randn() * sigSvg, ny = ty + randn() * sigSvg;
          const rL = T.pickIndexed(nx, ny, index, tolSvg, gapSvg, { scale, headBias: 0.84 });
          acc.linear.n++;
          if (rL.id === sp.id) acc.linear.ok++; else if (rL.id === -2) acc.linear.amb++; else if (rL.id >= 0) acc.linear.wrong++;
          // Compute Bayesian posterior from top-3 candidates
          for (const pr of probs) {
            const st = acc['p' + Math.round(pr * 100)];
            st.n++;
            if (!rL.candidates.length) continue;
            if (rL.candidates.length === 1) { if (rL.candidates[0].id === sp.id) st.ok++; else st.wrong++; continue; }
            const inv2 = 1 / (2 * sigmaCss * sigmaCss);
            const l0 = -(rL.candidates[0].distanceCss ** 2) * inv2;
            let sumE = 0;
            for (const c of rL.candidates) sumE += Math.exp(-(c.distanceCss ** 2) * inv2 - l0);
            const post = 1 / sumE;
            const pick = post < pr ? -2 : rL.candidates[0].id;
            if (pick === sp.id) st.ok++; else if (pick === -2) st.amb++; else st.wrong++;
          }
        }
      }
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(acc)) {
    out[k] = { intended: Number((v.ok / v.n).toFixed(4)), wrong: Number((v.wrong / v.n).toFixed(4)), amb: Number((v.amb / v.n).toFixed(4)) };
  }
  return out;
}

const out = {
  exp11a_crdt_value_comparison: crdtComparison,
  exp11b_cvd_palette_check: { wcagFailures: candWcagFails, cvdBelow15: candCvdBelow15, themes: paletteCheck },
  exp11c_bayesian_pareto_390w: testBayesianPareto()
};
fs.writeFileSync(path.join(__dirname, 'results_exp11.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
