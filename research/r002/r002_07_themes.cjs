'use strict';
// R002-07 G07-THEMES: audit the ACTUAL rendered screens of all six themes (not just palette pairs).
// For each theme it drives the real app (app/src/main/assets) in headless Edge/Chrome through research/lib/cdp.cjs
// at a Galaxy-A54-like viewport (412x915 CSS px, DPR 2.625, mobile emulation), captures PNG screenshots of
// home/menu, classic mid-game states (normal, pressed, hint, blocked shake, escaping), win, settings and rules-2
// Adventure boards, decodes each PNG with node:zlib and measures WCAG 2.x contrast from real pixels.
// This is desktop headless evidence, NOT an Android device run (fonts and rasterisation can differ on Android).
// Run: node .work\swarm\slot.cjs browser --tag G07-THEMES --timeout 30 -- node research\r002\r002_07_themes.cjs
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { launch, ROOT } = require('../lib/cdp.cjs');

const OUT_DIR = path.join(__dirname, 'evidence', 'themes');
const OUT_JSON = path.join(__dirname, 'results_r002_07_themes.json');
const FLAG = path.join(ROOT, '.work', 'swarm', 'THEMES_DONE');
const THEMES = (process.env.THEMES || 'light,night,contrast,neon,pastel,nature').split(',');
const CLASSIC_INDEX = 100; // "Puzzle 101": n=8, 11 arrows, family Masterpiece (a typical mid-curriculum board)
const ADV = { vault: 10, portals: 8, links: 5 }; // studio.js ADVENTURE_CHAPTERS flattened indices
const VIEW = { width: 412, height: 915, scale: 2.625, mobile: true };
const T_TEXT = 4.5, T_LARGE = 3, T_GRAPHIC = 3;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- PNG decode (8-bit, non-interlaced, colour type 2 or 6) ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw Error('not a PNG');
  let pos = 8, width, height, depth, ctype, interlace; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || ![2, 6].includes(ctype) || interlace) throw Error(`unsupported PNG depth=${depth} type=${ctype} interlace=${interlace}`);
  const bpp = ctype === 6 ? 4 : 3, stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(width * height * 3);
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) { px[(y * width + x) * 3] = cur[x * bpp]; px[(y * width + x) * 3 + 1] = cur[x * bpp + 1]; px[(y * width + x) * 3 + 2] = cur[x * bpp + 2]; }
    [prev, cur] = [cur, prev];
  }
  return { width, height, px };
}

// ---------- WCAG 2.x maths ----------
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;
const hex = c => c ? '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('') : null;
function parseColor(s) {
  const m = /rgba?\(([^)]+)\)/.exec(s || '');
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
}
const over = (fg, bg, alpha = 1) => { const a = (fg[3] ?? 1) * alpha; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)); };
function compositeLayers(layers) { // layers inner -> outer, outermost opaque; returns opaque rgb
  let acc = [255, 255, 255];
  for (const l of [...layers].reverse()) { const c = parseColor(l); if (c) acc = over(c, acc); }
  return acc;
}

// ---------- pixel helpers ----------
const keyOf = c => (c[0] << 16) | (c[1] << 8) | c[2];
const fromKey = k => [k >> 16 & 255, k >> 8 & 255, k & 255];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
function pix(img, x, y) {
  const X = Math.round(x * img.s), Y = Math.round(y * img.s);
  if (X < 0 || Y < 0 || X >= img.width || Y >= img.height) return null;
  const o = (Y * img.width + X) * 3; return [img.px[o], img.px[o + 1], img.px[o + 2]];
}
function modeOf(colors) {
  const h = new Map(); let best = null, bn = 0;
  for (const c of colors) { if (!c) continue; const k = keyOf(c), n = (h.get(k) || 0) + 1; h.set(k, n); if (n > bn) { bn = n; best = k; } }
  return best == null ? null : { color: fromKey(best), share: bn / colors.filter(Boolean).length };
}
function regionPixels(img, r) {
  const out = [], x0 = Math.max(0, Math.floor(r.x * img.s)), y0 = Math.max(0, Math.floor(r.y * img.s));
  const x1 = Math.min(img.width, Math.ceil((r.x + r.w) * img.s)), y1 = Math.min(img.height, Math.ceil((r.y + r.h) * img.s));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * img.width + x) * 3; out.push([img.px[o], img.px[o + 1], img.px[o + 2]]); }
  return out;
}
// Text-like region: background = most frequent colour; ink = most frequent colour clearly different from it.
function textPixelStats(img, r) {
  const all = regionPixels(img, r); if (all.length < 4) return null;
  const bg = modeOf(all); const inkPx = all.filter(c => dist(c, bg.color) > 30);
  if (!inkPx.length) return { bg: hex(bg.color), fg: null, ratio: 1, p98: 1, inkShare: 0 };
  const fg = modeOf(inkPx);
  const rs = inkPx.map(c => ratio(c, bg.color)).sort((a, b) => a - b);
  return { bg: hex(bg.color), fg: hex(fg.color), ratio: r2(ratio(fg.color, bg.color)), p98: r2(rs[Math.floor(rs.length * 0.98)]), inkShare: r2(inkPx.length / all.length) };
}
// Stroke-like object: centre-line samples vs samples just outside the stroke (adjacent) and ~8 CSS px out (far).
// Off-samples that land on the object's own geometry (arrow-head barbs, glow core) are dropped by excluding
// colours within distance 30 of the stroke colour before taking the background mode.
function strokePixelStats(img, on, off, far) {
  const get = pts => (pts || []).map(p => pix(img, p[0], p[1])).filter(Boolean);
  const offPx = get(off), onPx = get(on), farPx = get(far);
  if (!offPx.length || !onPx.length) return null;
  const st0 = modeOf(onPx).color;
  const bgPool = offPx.filter(c => dist(c, st0) > 30);
  if (!bgPool.length) return { stroke: hex(st0), bg: null, ratio: null, gapFraction: 0, n: onPx.length, note: 'no off-stroke background sample' };
  const bg = modeOf(bgPool); const cand = onPx.filter(c => dist(c, bg.color) > 30);
  if (!cand.length) return { stroke: null, bg: hex(bg.color), ratio: 1, gapFraction: 1, n: onPx.length };
  const st = modeOf(cand);
  const out = { stroke: hex(st.color), bg: hex(bg.color), bgShare: r2(bg.share), ratio: r2(ratio(st.color, bg.color)), gapFraction: r2(1 - cand.length / onPx.length), n: onPx.length, offOnStroke: r2(1 - bgPool.length / offPx.length) };
  const farPool = farPx.filter(c => dist(c, st.color) > 30);
  if (farPool.length) { const fb = modeOf(farPool); out.farBg = hex(fb.color); out.farRatio = r2(ratio(st.color, fb.color)); }
  return out;
}

// ---------- in-page collector (runs inside the app page) ----------
function collectInPage() {
  const vw = innerWidth, vh = innerHeight, dialogOpen = sheet.open, root = dialogOpen ? sheet : document.body;
  const bodyCs = getComputedStyle(document.body), vars = {};
  for (const k of ['bg', 'card', 'ink', 'soft', 'line', 'accent', 'tint', 'ok', 'warn']) vars[k] = bodyCs.getPropertyValue('--' + k).trim();
  const desc = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
  const bgLayers = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const b = getComputedStyle(e).backgroundColor, m = /rgba?\(([^)]+)\)/.exec(b);
      if (!m) continue;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number), a = p.length > 3 ? p[3] : 1;
      if (a > 0) { layers.push(b); if (a >= 0.99) break; }
    }
    return layers;
  };
  const opac = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement || e.parentNode) o *= Number(getComputedStyle(e).opacity); return o; };
  const clip = dialogOpen ? sheet.getBoundingClientRect() : { left: 0, top: 0, right: vw, bottom: vh };
  const clipRect = r => {
    const x0 = Math.max(r.left, clip.left, 0), y0 = Math.max(r.top, clip.top, 0), x1 = Math.min(r.right, clip.right, vw), y1 = Math.min(r.bottom, clip.bottom, vh);
    return x1 - x0 > 0.5 && y1 - y0 > 0.5 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  const union = rs => { const x0 = Math.min(...rs.map(r => r.left)), y0 = Math.min(...rs.map(r => r.top)), x1 = Math.max(...rs.map(r => r.right)), y1 = Math.max(...rs.map(r => r.bottom)); return { left: x0, top: y0, right: x1, bottom: y1 }; };
  const texts = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const t = n.textContent.trim(); if (!t) continue;
    const el = n.parentElement;
    if (!el || el.closest('svg') || el.closest('select') || el.closest('script') || el.closest('option')) continue;
    if (!dialogOpen && el.closest('dialog')) continue;
    const st = getComputedStyle(el); if (st.visibility !== 'visible') continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const rr = [...range.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5); if (!rr.length) continue;
    const rect = clipRect(union(rr)); if (!rect) continue;
    const btn = el.closest('button');
    texts.push({ kind: 'text', text: t.slice(0, 48), sel: desc(el), rect, color: st.color, bgLayers: bgLayers(el), opacity: opac(el),
      fontPx: parseFloat(st.fontSize), weight: Number(st.fontWeight) || (st.fontWeight === 'bold' ? 700 : 400),
      disabled: Boolean(btn && btn.disabled), ariaHidden: Boolean(el.closest('[aria-hidden=true]')) });
  }
  for (const el of root.querySelectorAll('select, input[type=number], input[type=text]')) {
    const st = getComputedStyle(el), rect = clipRect(el.getBoundingClientRect()); if (!rect || st.display === 'none') continue;
    const t = el.tagName === 'SELECT' ? (el.selectedOptions[0]?.text || '') : el.value;
    // Inset past border + padding (and the dropdown chevron on selects) so only text and its fill are sampled.
    const px = k => parseFloat(st[k]) || 0, chev = el.tagName === 'SELECT' ? 20 : 0;
    rect.x += px('borderLeftWidth') + px('paddingLeft'); rect.w -= px('borderLeftWidth') + px('paddingLeft') + px('borderRightWidth') + px('paddingRight') + chev;
    rect.y += px('borderTopWidth') + px('paddingTop') * 0.5; rect.h -= px('borderTopWidth') + px('borderBottomWidth') + (px('paddingTop') + px('paddingBottom')) * 0.5;
    if (rect.w < 6 || rect.h < 6) continue;
    texts.push({ kind: 'control-text', text: t.slice(0, 48), sel: desc(el), rect, color: st.color, bgLayers: bgLayers(el), opacity: opac(el), fontPx: parseFloat(st.fontSize), weight: Number(st.fontWeight) || 400, disabled: el.disabled, ariaHidden: false, borderColor: st.borderTopColor });
  }
  const checkboxes = [];
  for (const el of root.querySelectorAll('input[type=checkbox]')) { const rect = clipRect(el.getBoundingClientRect()); if (rect) checkboxes.push({ sel: desc(el), label: el.parentElement.textContent.trim().slice(0, 30), checked: el.checked, rect, accent: getComputedStyle(el).accentColor }); }

  // ---- SVG board graphics ----
  const bsvg = document.getElementById('board'), bRect = bsvg.getBoundingClientRect();
  const visibleBoard = !dialogOpen;
  const inBoard = p => p[0] > bRect.left + 2 && p[0] < bRect.right - 2 && p[1] > bRect.top + 2 && p[1] < bRect.bottom - 2;
  const toClient = (node, x, y) => { const m = node.getScreenCTM(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; };
  const scaleOf = node => { const m = node.getScreenCTM(); return Math.hypot(m.a, m.b); };
  const pathSamples = (p, swUnits) => {
    const L = p.getTotalLength(), sc = scaleOf(p), N = Math.max(16, Math.min(90, Math.round(L / 2))), on = [], off = [], far = [];
    const d = swUnits / 2 + 3 / sc, dFar = swUnits / 2 + 8 / sc; // 3 and 8 CSS px beyond the stroke edge
    for (let i = 0; i <= N; i++) {
      const s = L * i / N, a = p.getPointAtLength(Math.max(0, s - 0.4)), b = p.getPointAtLength(Math.min(L, s + 0.4)), c = p.getPointAtLength(s);
      let tx = b.x - a.x, ty = b.y - a.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      on.push(toClient(p, c.x, c.y));
      off.push(toClient(p, c.x - ty * d, c.y + tx * d), toClient(p, c.x + ty * d, c.y - tx * d));
      far.push(toClient(p, c.x - ty * dFar, c.y + tx * dFar), toClient(p, c.x + ty * dFar, c.y - tx * dFar));
    }
    return { on: on.filter(inBoard), off: off.filter(inBoard), far: far.filter(inBoard), scale: sc };
  };
  const arrows = [];
  if (visibleBoard) for (const g of bsvg.querySelectorAll('g[role=button]')) {
    const p = g.querySelector('path.ink'); if (!p) continue;
    const cs = getComputedStyle(p), sw = Number(p.getAttribute('stroke-width')), smp = pathSamples(p, sw);
    const badge = g.querySelector('text.glyph');
    arrows.push({ id: Number(g.dataset.id), cls: p.getAttribute('class'), stroke: cs.stroke, dash: cs.strokeDasharray, opacity: opac(p), filter: cs.filter,
      swCss: Math.round(sw * smp.scale * 100) / 100, badge: badge ? badge.textContent : '', recoil: g.classList.contains('recoil'),
      transform: getComputedStyle(g).transform, anims: g.getAnimations().map(a => ({ name: a.animationName, state: a.playState, t: a.currentTime })),
      on: smp.on, off: smp.off, far: smp.far });
  }
  const extraPaths = [];
  if (visibleBoard) for (const p of bsvg.querySelectorAll(':scope > path.ink, :scope > path.ray-guide')) {
    const cs = getComputedStyle(p), sw = Number(p.getAttribute('stroke-width') || parseFloat(cs.strokeWidth)), smp = pathSamples(p, sw);
    extraPaths.push({ kind: p.classList.contains('ray-guide') ? 'ray-guide' : 'escaping-ghost', cls: p.getAttribute('class'), stroke: cs.stroke, dash: cs.strokeDasharray, opacity: opac(p), filter: cs.filter, swCss: Math.round(sw * smp.scale * 100) / 100, on: smp.on, off: smp.off, far: smp.far });
  }
  const glyphs = [];
  if (visibleBoard) for (const t of bsvg.querySelectorAll('text.glyph')) {
    const r = t.getBoundingClientRect(), cs = getComputedStyle(t), host = t.closest('g[role=button]');
    glyphs.push({ text: t.textContent, host: host ? 'arrow ' + host.dataset.id : 'board', fill: cs.fill, opacity: opac(t), fontPx: Math.round(parseFloat(cs.fontSize) * scaleOf(t) * 100) / 100, weight: Number(cs.fontWeight) || 700,
      rect: { x: r.left, y: r.top, w: r.width, h: r.height } });
  }
  const rings = [], gates = [];
  if (visibleBoard) {
    for (const c of bsvg.querySelectorAll('circle.portal-ring')) {
      const cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy'), r = +c.getAttribute('r'), cs = getComputedStyle(c), sw = parseFloat(cs.strokeWidth), sc = scaleOf(c), on = [], off = [];
      for (let k = 0; k < 48; k++) { const a = k * Math.PI / 24; on.push(toClient(c, cx + r * Math.cos(a), cy + r * Math.sin(a))); const ro = r + sw / 2 + 3 / sc; off.push(toClient(c, cx + ro * Math.cos(a), cy + ro * Math.sin(a))); }
      rings.push({ stroke: cs.stroke, swCss: Math.round(sw * sc * 100) / 100, on: on.filter(inBoard), off: off.filter(inBoard) });
    }
    for (const g of bsvg.querySelectorAll('rect.gate-box')) {
      const x = +g.getAttribute('x'), y = +g.getAttribute('y'), w = +g.getAttribute('width'), h = +g.getAttribute('height'), cs = getComputedStyle(g), sw = parseFloat(cs.strokeWidth), sc = scaleOf(g), on = [], off = [], fill = [];
      const d = sw / 2 + 3 / sc;
      for (let k = 1; k < 12; k++) {
        const f = k / 12;
        on.push(toClient(g, x + w * f, y), toClient(g, x + w * f, y + h), toClient(g, x, y + h * f), toClient(g, x + w, y + h * f));
        off.push(toClient(g, x + w * f, y - d), toClient(g, x + w * f, y + h + d), toClient(g, x - d, y + h * f), toClient(g, x + w + d, y + h * f));
      }
      const ins = sw / 2 + 0.6;
      fill.push(toClient(g, x + ins, y + ins), toClient(g, x + w - ins, y + ins), toClient(g, x + ins, y + h - ins), toClient(g, x + w - ins, y + h - ins));
      gates.push({ stroke: cs.stroke, fill: cs.fill, swCss: Math.round(sw * sc * 100) / 100, on: on.filter(inBoard), off: off.filter(inBoard), fillPts: fill.filter(inBoard) });
    }
  }
  const dots = bsvg.querySelector('path.dot-grid');
  const fill = document.getElementById('fill'), track = document.getElementById('progressTrack');
  const confetti = [...document.querySelectorAll('.confetti')].map(l => {
    const pieces = [...l.querySelectorAll('i')];
    const r = pieces[0]?.getBoundingClientRect(), cs = pieces[0] ? getComputedStyle(pieces[0]) : null;
    return { cls: l.className, host: desc(l.parentElement), pieces: pieces.length, firstPiece: r ? { w: r.width, h: r.height, display: cs.display, background: cs.backgroundColor, animation: cs.animationName } : null };
  });
  return {
    vw, vh, dpr: devicePixelRatio, theme: document.body.dataset.theme, dialogOpen, dialogTitle: dialogOpen ? (document.getElementById('sheetTitle')?.textContent || '') : '',
    vars, message: document.getElementById('message').textContent, lives: document.getElementById('lives').textContent,
    mechBarVisible: !document.getElementById('mechActions').hidden, mode: book.mode, index, rules: board.rules,
    fonts: getComputedStyle(document.body).fontFamily, texts, checkboxes, arrows, extraPaths, glyphs, rings, gates,
    dotGrid: dots ? { stroke: getComputedStyle(dots).stroke } : null,
    progress: fill && track && !dialogOpen ? { fill: getComputedStyle(fill).backgroundColor, track: getComputedStyle(track).backgroundColor, fillRect: (r => ({ x: r.left, y: r.top, w: r.width, h: r.height }))(fill.getBoundingClientRect()), trackRect: (r => ({ x: r.left, y: r.top, w: r.width, h: r.height }))(track.getBoundingClientRect()) } : null,
    confetti
  };
}

// ---------- analysis in Node ----------
function analyse(shotName, data, img) {
  const card = parseColor(getVarRgb(data.vars.card));
  const texts = data.texts.map(t => {
    const bg = compositeLayers(t.bgLayers.length ? t.bgLayers : ['rgb(255,255,255)']);
    const fgC = parseColor(t.color), fg = over(fgC, bg, t.opacity);
    const large = t.fontPx >= 24 || (t.fontPx >= 18.66 && t.weight >= 700);
    const threshold = large ? T_LARGE : T_TEXT;
    const declared = ratio(fg, bg);
    const pixel = textPixelStats(img, t.rect);
    const exempt = t.disabled ? 'disabled control (WCAG 1.4.3 exception)' : t.ariaHidden ? 'aria-hidden decoration/logo' : t.sel.includes('.brand') ? 'logotype (WCAG 1.4.3 exception)' : '';
    return { kind: t.kind, text: t.text, sel: t.sel, fontPx: t.fontPx, weight: t.weight, large, threshold,
      declared: { fg: hex(fg), bg: hex(bg), ratio: r2(declared) }, pixel, exempt,
      pass: declared >= threshold, pixelPass: pixel ? pixel.ratio >= threshold : null, rect: t.rect };
  });
  const graphics = [];
  for (const a of data.arrows) {
    const declared = ratio(over(parseColor(a.stroke), card, a.opacity), card);
    const px = strokePixelStats(img, a.on, a.off, a.far);
    graphics.push({ kind: 'arrow', id: a.id, cls: a.cls, badge: a.badge, dash: a.dash, filter: a.filter, opacity: r2(a.opacity), swCss: a.swCss, recoil: a.recoil, transform: a.transform, anims: a.anims,
      declared: { stroke: hex(over(parseColor(a.stroke), card, a.opacity)), bg: hex(card), ratio: r2(declared) }, pixel: px, pass: px && px.ratio != null ? px.ratio >= T_GRAPHIC : null });
  }
  for (const p of data.extraPaths) {
    const declared = ratio(over(parseColor(p.stroke), card, p.opacity), card);
    const px = strokePixelStats(img, p.on, p.off, p.far);
    graphics.push({ kind: p.kind, cls: p.cls, dash: p.dash, opacity: r2(p.opacity), swCss: p.swCss, declared: { stroke: hex(over(parseColor(p.stroke), card, p.opacity)), bg: hex(card), ratio: r2(declared) }, pixel: px, pass: px && px.ratio != null ? px.ratio >= T_GRAPHIC : null });
  }
  for (const g of data.glyphs) {
    const large = g.fontPx >= 24 || (g.fontPx >= 18.66 && g.weight >= 700);
    const px = textPixelStats(img, g.rect);
    const threshold = large ? T_LARGE : T_TEXT;
    graphics.push({ kind: 'glyph', text: g.text, host: g.host, fontPx: g.fontPx, large, threshold,
      declared: { fill: hex(parseColor(g.fill)), bg: hex(card), ratio: r2(ratio(parseColor(g.fill), card)) }, pixel: px, pass: px ? px.ratio >= threshold : null });
  }
  for (const r of data.rings) {
    const px = strokePixelStats(img, r.on, r.off);
    graphics.push({ kind: 'portal-ring', swCss: r.swCss, declared: { stroke: hex(parseColor(r.stroke)), bg: hex(card), ratio: r2(ratio(parseColor(r.stroke), card)) },     pixel: px, pass: px && px.ratio != null ? px.ratio >= T_GRAPHIC : null });
  }
  for (const g of data.gates) {
    const px = strokePixelStats(img, g.on, g.off);
    const fillPx = modeOf(g.fillPts.map(p => pix(img, p[0], p[1])));
    const outside = px && px.bg ? px.bg : null;
    graphics.push({ kind: 'gate-box', swCss: g.swCss, declared: { stroke: hex(parseColor(g.stroke)), fill: hex(parseColor(g.fill)), bg: hex(card), strokeRatio: r2(ratio(parseColor(g.stroke), card)), fillRatio: r2(ratio(parseColor(g.fill), card)) },
      pixel: px, fillPixel: fillPx ? hex(fillPx.color) : null, fillVsOutside: fillPx && outside ? r2(ratio(fillPx.color, hexToRgb(outside))) : null, pass: px && px.ratio != null ? px.ratio >= T_GRAPHIC : null });
  }
  if (data.dotGrid) graphics.push({ kind: 'dot-grid (decorative)', declared: { stroke: hex(parseColor(data.dotGrid.stroke)), bg: hex(card), ratio: r2(ratio(parseColor(data.dotGrid.stroke), card)) }, pass: null, exempt: 'decorative grid; cells are not interactive' });
  for (const c of data.checkboxes) {
    const inside = regionPixels(img, c.rect);
    const ringPts = [], { x, y, w, h } = c.rect;
    for (let k = 0; k <= 20; k++) { const f = k / 20; ringPts.push([x + w * f, y - 3], [x + w * f, y + h + 3], [x - 3, y + h * f], [x + w + 3, y + h * f]); }
    const outside = modeOf(ringPts.map(p => pix(img, p[0], p[1])));
    let best = 1, bestC = null;
    for (const p of inside) { const q = ratio(p, outside.color); if (q > best) { best = q; bestC = p; } }
    const insideMode = modeOf(inside);
    graphics.push({ kind: 'checkbox', label: c.label, checked: c.checked, accent: c.accent, pixel: { insideMode: hex(insideMode.color), outside: hex(outside.color), maxRatio: r2(best), maxColor: hex(bestC), modeRatio: r2(ratio(insideMode.color, outside.color)) }, pass: best >= T_GRAPHIC });
  }
  if (data.progress) {
    const fillC = parseColor(data.progress.fill), trackC = parseColor(data.progress.track);
    const fr = data.progress.fillRect, tr = data.progress.trackRect;
    const fillPx = fr.w > 2 ? pix(img, fr.x + fr.w / 2, fr.y + fr.h / 2) : null, trackPx = tr.w - fr.w > 2 ? pix(img, fr.x + fr.w + (tr.w - fr.w) / 2, tr.y + tr.h / 2) : null;
    graphics.push({ kind: 'progress-bar', declared: { fill: hex(fillC), track: hex(trackC), ratio: r2(ratio(fillC, trackC)), trackVsBg: r2(ratio(trackC, parseColor(getVarRgb(data.vars.bg)))) },
      pixel: { fill: hex(fillPx), track: hex(trackPx), ratio: fillPx && trackPx ? r2(ratio(fillPx, trackPx)) : null }, pass: fillPx && trackPx ? ratio(fillPx, trackPx) >= T_GRAPHIC : null, note: 'progress is also stated in text ("N of M arrows left")' });
  }
  return { texts, graphics };
}
function hexToRgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
function getVarRgb(v) { return /^#[0-9a-f]{6}$/i.test(v) ? 'rgb(' + hexToRgb(v).join(',') + ')' : v; }

// ---------- driving the app ----------
const READY = 'typeof state !== "undefined" && typeof board !== "undefined" && document.querySelectorAll("svg g[role=button]").length > 0';
const FREE_ID = `(() => { const h = queryHint(board, state); return h && Number.isInteger(h.id) ? h.id : -1; })()`;
const BLOCKED_ID = `(() => { for (let id = 0; id < board.arrows.length; id++) if (state.live[id] && board.blockers[id].some(b => state.live[b])) return id; return -1; })()`;
const CLOSE = 'if (sheet.open) sheet.close(); true';

async function runTheme(theme, manifest) {
  const init = `try { if (!sessionStorage.getItem('g07-init')) { sessionStorage.setItem('g07-init', '1'); localStorage.clear();
    localStorage.setItem('arrow-atlas-1', JSON.stringify({ version: 2, mode: 'classic', tutorialDone: true, prefs: { theme: ${JSON.stringify(theme)}, quiet: true, reduced: false, haptic: false, ambient: false } })); } } catch (e) {}`;
  const page = await launch({ ...VIEW, initScript: init });
  const shots = {}, steps = [];
  const capture = async (name, settle = 180) => {
    await sleep(settle);
    const data = await page.js(`(${collectInPage.toString()})()`);
    const buf = await page.shot();
    const file = path.join(OUT_DIR, `${theme}-${name}.png`);
    fs.writeFileSync(file, buf);
    const img = decodePng(buf); img.s = img.width / data.vw;
    const a = analyse(name, data, img);
    shots[name] = { png: path.relative(ROOT, file).split(path.sep).join('/'), pngBytes: buf.length, size: [img.width, img.height], scale: r2(img.s), dialogTitle: data.dialogTitle,
      message: data.message, lives: data.lives, mechBarVisible: data.mechBarVisible, mode: data.mode, index: data.index, fonts: data.fonts, confetti: data.confetti, ...a };
    manifest.push(shots[name].png);
    steps.push(name);
    return data;
  };
  try {
    await page.wait(READY, 250);
    await page.js('document.fonts.ready.then(() => true)');
    const vars = await page.js(`(() => { const cs = getComputedStyle(document.body); const o = { dataTheme: document.body.dataset.theme }; for (const k of ['bg','card','ink','soft','line','accent','tint','ok','warn']) o[k] = cs.getPropertyValue('--' + k).trim(); return o; })()`);
    if (vars.dataTheme !== theme) throw Error('theme not applied: ' + vars.dataTheme);
    // 1. home + menu
    await capture('home');
    await page.js(`by('mode').click(); true`); await page.wait('sheet.open');
    await capture('menu');
    await page.js(CLOSE);
    // 2. classic mid-game: two arrows removed without flights, then motion back on
    await page.js(`book.mode = 'classic'; book.prefs.reduced = true; load(${CLASSIC_INDEX}); true`);
    for (let k = 0; k < 2; k++) { const id = await page.js(FREE_ID); await page.js(`act(${id}); true`); }
    await page.js(`book.prefs.reduced = false; viewMessage = ''; mark = -1; hintRay = -1; breakthroughIds.clear(); render(); true`);
    if (await page.js('sheet.open')) await page.js(CLOSE);
    await capture('classic-normal');
    // (b) pressed: exactly what svg.onpointerdown does on a hit (setPreview(hit.id)), done directly for determinism
    const pressId = await page.js(BLOCKED_ID);
    await page.js(`setPreview(${pressId}); true`);
    await capture('classic-pressed');
    await page.js('setPreview(-1); true');
    // (d) hint highlight (real button)
    await page.js(`by('hint').click(); true`);
    await capture('classic-hint');
    // (c) blocked tap: recoil animation frozen at its 16% keyframe (peak displacement)
    const blockedId = await page.js(BLOCKED_ID);
    await page.js(`act(${blockedId}); true`);
    const recoil = await page.js(`(() => { const g = svg.querySelector('g[data-id="${blockedId}"]'); if (!g) return { found: false };
      const an = g.getAnimations(); an.forEach(a => { a.pause(); a.currentTime = 0.16 * 220; }); return { found: true, animations: an.length, cls: g.getAttribute('class'), blocker: mark }; })()`);
    await capture('classic-blocked', 120);
    await page.js(`svg.querySelectorAll('g').forEach(g => g.getAnimations().forEach(a => a.finish())); true`);
    await sleep(60);
    // (e) escaping: hold requestAnimationFrame so the flight is frozen at 150 ms of its 360 ms
    const escId = await page.js(FREE_ID);
    const flight = await page.js(`(() => {
      window.__g07raf = window.requestAnimationFrame; window.__g07q = [];
      window.requestAnimationFrame = cb => { window.__g07q.push(cb); return 1; };
      act(${escId});
      const f = [...flights.values()][0]; if (!f) { window.requestAnimationFrame = window.__g07raf; return { started: false }; }
      const cb = window.__g07q.shift(); cb(f.start + 150);
      return { started: true, frac: 150 / 360, breakthrough: [...breakthroughIds] };
    })()`);
    await capture('classic-escaping', 120);
    await page.js(`(() => { window.requestAnimationFrame = window.__g07raf; const f = [...flights.values()][0]; const cb = window.__g07q.shift(); if (cb && f) cb(f.start + 1000); return true; })()`);
    await page.wait('!busy && flights.size === 0');
    if (await page.js('sheet.open')) await page.js(CLOSE);
    // 3. win: finish the board with motion on (finale confetti path)
    for (let guard = 0; guard < 40 && await page.js(`Engine.status(state) === 'playing'`); guard++) {
      if (await page.js('sheet.open')) await page.js(CLOSE);
      const id = await page.js(FREE_ID); if (id < 0) break;
      await page.js(`act(${id}); true`);
      await page.wait('!busy && flights.size === 0', 200);
    }
    await page.wait('sheet.open', 200);
    await capture('win', 220);
    await page.js(CLOSE);
    // 4. settings
    await page.js(`by('settings').click(); true`); await page.wait('sheet.open');
    await capture('settings');
    await page.js(CLOSE);
    // 5. rules-2 Adventure: Clockwork Vault (lock, gate, rotating, reversible) then select the rotating arrow
    await page.js(`book.mode = 'adventure'; load(${ADV.vault}); true`);
    if (await page.js('sheet.open')) await page.js(CLOSE);
    await capture('adventure-vault');
    await page.js(`act((board.spec.rotating || [0])[0]); true`);
    await capture('adventure-selected');
    await page.js(`load(${ADV.portals}); true`);
    if (await page.js('sheet.open')) await page.js(CLOSE);
    await capture('adventure-portals');
    if (theme === 'light') {
      await page.js(`load(${ADV.links}); true`);
      if (await page.js('sheet.open')) await page.js(CLOSE);
      await capture('adventure-links');
      shots['adventure-links'].linkSpec = await page.js('JSON.stringify(board.spec.links || [])');
      shots['adventure-links'].svgElementCounts = await page.js(`(() => { const o = {}; for (const e of svg.querySelectorAll('*')) { const k = e.tagName + (e.getAttribute('class') ? '.' + e.getAttribute('class').split(' ')[0] : ''); o[k] = (o[k] || 0) + 1; } return o; })()`);
    }
    return { vars, shots, steps, details: { pressId, blockedId, recoil, escId, flight }, errors: page.errors.slice(0, 10) };
  } catch (e) {
    return { error: String(e && e.stack || e), shots, steps, errors: page.errors.slice(0, 10) };
  } finally {
    await page.close();
  }
}

// ---------- non-colour cue audit (from computed styles captured above) ----------
function cueAudit(themeRes) {
  const s = themeRes.shots, arrowsIn = name => (s[name]?.graphics || []).filter(g => g.kind === 'arrow');
  const normal = arrowsIn('classic-normal').find(a => a.cls === 'ink');
  const describe = (state, a, extra = []) => {
    if (!a) return { state, found: false };
    const cues = [];
    if (a.dash && a.dash !== 'none' && a.dash !== (normal?.dash)) cues.push('dash pattern ' + a.dash);
    if (a.badge) cues.push('glyph "' + a.badge + '"');
    if (a.anims && a.anims.length) cues.push('motion (' + a.anims.map(x => x.name).join(',') + ')');
    const nonColour = [...cues, ...extra];
    const colourish = [];
    if (a.declared.stroke !== normal?.declared.stroke) colourish.push('stroke colour ' + normal?.declared.stroke + ' -> ' + a.declared.stroke);
    if (a.filter && a.filter !== 'none') colourish.push('coloured glow ' + a.filter);
    if (a.opacity !== normal?.opacity) colourish.push('opacity ' + a.opacity);
    return { state, found: true, cls: a.cls, onBoardNonColourCues: cues, offBoardCues: extra, colourCues: colourish, onBoardColourOnly: cues.length === 0 };
  };
  const out = [];
  out.push(describe('pressed (preview)', arrowsIn('classic-pressed').find(a => /preview/.test(a.cls))));
  const hintArrow = arrowsIn('classic-hint').find(a => /signal/.test(a.cls));
  const ray = (s['classic-hint']?.graphics || []).find(g => g.kind === 'ray-guide');
  out.push(describe('hint', hintArrow, [ray ? 'dashed ray guide ' + ray.dash : null, 'status text: ' + JSON.stringify(s['classic-hint']?.message)].filter(Boolean)));
  out.push(describe('blocker of blocked tap (signal)', arrowsIn('classic-blocked').find(a => /signal/.test(a.cls)), ['status text: ' + JSON.stringify(s['classic-blocked']?.message), 'life lost: ' + s['classic-blocked']?.lives]));
  out.push(describe('tapped blocked arrow', arrowsIn('classic-blocked').find(a => a.recoil), []));
  out.push(describe('breakthrough (freed arrow)', [...arrowsIn('classic-escaping'), ...arrowsIn('classic-hint')].find(a => /breakthrough/.test(a.cls)), ['status text (only when >= 2 freed): ' + JSON.stringify(s['classic-escaping']?.message)]));
  out.push(describe('rules-2 selected', arrowsIn('adventure-selected').find(a => /selected/.test(a.cls)), [s['adventure-selected']?.mechBarVisible ? 'Exit/Rotate/Flip action bar appears' : null, 'status text: ' + JSON.stringify(s['adventure-selected']?.message)].filter(Boolean)));
  out.push(describe('rules-2 locked', arrowsIn('adventure-vault').find(a => /locked/.test(a.cls))));
  const glyphs = (s['adventure-vault']?.graphics || []).filter(g => g.kind === 'glyph').map(g => g.text);
  out.push({ state: 'gate', found: (s['adventure-vault']?.graphics || []).some(g => g.kind === 'gate-box'), onBoardNonColourCues: ['rounded box shape', 'text ' + glyphs.filter(t => /^G/.test(t)).join(',')], onBoardColourOnly: false });
  out.push({ state: 'portal', found: (s['adventure-portals']?.graphics || []).some(g => g.kind === 'portal-ring'), onBoardNonColourCues: ['ring shape', 'letters ' + (s['adventure-portals']?.graphics || []).filter(g => g.kind === 'glyph').map(g => g.text).join(',')], onBoardColourOnly: false });
  out.push({ state: 'rotating / reversible', found: glyphs.includes('↻') || glyphs.includes('⇄'), onBoardNonColourCues: glyphs.filter(t => t === '↻' || t === '⇄').map(t => 'glyph ' + t), onBoardColourOnly: false });
  return out;
}

module.exports = { decodePng, ratio, textPixelStats, strokePixelStats };
if (require.main === module) (async () => {
  const t0 = Date.now();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [], results = {};
  for (const theme of THEMES) {
    const t = Date.now();
    results[theme] = await runTheme(theme, manifest);
    results[theme].ms = Date.now() - t;
    if (!results[theme].error) results[theme].cueAudit = cueAudit(results[theme]);
    console.log(theme, results[theme].error ? 'ERROR ' + results[theme].error.split('\n')[0] : 'ok', Object.keys(results[theme].shots).length + ' shots', results[theme].ms + ' ms');
  }
  // ---- summary of failures ----
  const fails = [];
  for (const [theme, r] of Object.entries(results)) for (const [shot, s] of Object.entries(r.shots || {})) {
    for (const t of s.texts) if (!t.exempt && (!t.pass || t.pixelPass === false)) fails.push({ theme, shot, type: 'text', declaredFail: !t.pass, pixelFail: t.pixelPass === false, what: t.sel + ' "' + t.text + '"', fontPx: t.fontPx, threshold: t.threshold, declared: t.declared.ratio, pixel: t.pixel?.ratio ?? null, fg: t.declared.fg, bg: t.declared.bg, pixelFg: t.pixel?.fg, pixelBg: t.pixel?.bg });
    for (const g of s.graphics) if (g.pass === false) fails.push({ theme, shot, type: g.kind, what: g.kind + (g.id != null ? ' #' + g.id : '') + (g.cls ? ' .' + g.cls : '') + (g.text ? ' "' + g.text + '"' : '') + (g.label ? ' ' + g.label : ''), threshold: g.threshold || T_GRAPHIC, declared: g.declared?.ratio ?? g.declared?.strokeRatio ?? null, pixel: g.pixel?.ratio ?? g.pixel?.maxRatio ?? null, farRatio: g.pixel?.farRatio ?? null, pixelFg: g.pixel?.stroke || g.pixel?.fg || g.pixel?.maxColor, pixelBg: g.pixel?.bg || g.pixel?.outside });
  }
  const counts = {};
  for (const [theme, r] of Object.entries(results)) {
    let texts = 0, graphics = 0;
    for (const s of Object.values(r.shots || {})) { texts += s.texts.length; graphics += s.graphics.length; }
    counts[theme] = { shots: Object.keys(r.shots || {}).length, textsMeasured: texts, graphicsMeasured: graphics, fails: fails.filter(f => f.theme === theme).length, error: r.error ? r.error.split('\n')[0] : null };
  }
  const out = {
    generatedAt: new Date().toISOString(), agent: 'G07-THEMES', environment: 'desktop headless ' + (process.env.CHROME_BIN || 'default Edge') + ' via research/lib/cdp.cjs; NOT an Android device',
    viewport: VIEW, thresholds: { textNormal: T_TEXT, textLarge: T_LARGE, graphic: T_GRAPHIC, largeTextRule: 'fontPx >= 24 or (fontPx >= 18.66 and weight >= 700)' },
    formula: 'WCAG 2.x relative luminance, sRGB linearisation threshold 0.04045, ratio=(L1+0.05)/(L2+0.05)',
    pixelMethod: 'text: mode colour of region = background, mode of pixels with |dRGB|>30 = ink; strokes: mode of centre-line samples (|dRGB|>30 from bg) vs mode of samples 3 CSS px outside the stroke edge',
    setup: { classicIndex: CLASSIC_INDEX, adventure: ADV, pressedState: 'setPreview(id) called directly (same call svg.onpointerdown makes on a hit)', blockedShake: 'recoil animation paused at currentTime=0.16*220ms (peak keyframe)', escaping: 'requestAnimationFrame held; flight tick called once at start+150ms of 360ms' },
    counts, fails, manifestCount: manifest.length, runtimeMs: Date.now() - t0, results
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 1));
  if (manifest.length) fs.writeFileSync(FLAG, manifest.join('\n') + '\n');
  console.log(JSON.stringify(counts, null, 1));
  const uniq = new Map();
  for (const f of fails) { const k = f.type + '|' + f.what.replace(/#\d+/, '#n').slice(0, 60) + '|' + f.theme; if (!uniq.has(k)) uniq.set(k, f); }
  console.log('unique failing items (theme-scoped):', uniq.size);
  for (const f of [...uniq.values()].slice(0, 45)) console.log(` ${f.theme}/${f.shot} ${f.what} decl=${f.declared} px=${f.pixel} thr=${f.threshold}`);
  console.log('PNGs:', manifest.length, 'runtime ms:', Date.now() - t0);
  console.log('Reproduce: $env:CHROME_BIN="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"; node .work\\swarm\\slot.cjs browser --tag G07-THEMES --timeout 30 -- node research\\r002\\r002_07_themes.cjs');
  if (Object.values(results).some(r => r.error)) process.exitCode = 1;
})().catch(e => { console.error(e); process.exit(1); });
