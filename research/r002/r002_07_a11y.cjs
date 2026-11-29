'use strict';
// R002 G07-A11Y: accessibility + usability audit of the shipped WebView UI (index.html, style.css, game.js).
// Harness: headless Edge/Chromium over CDP (research/lib/cdp.cjs) at 412x915 CSS px, DPR 2.625, mobile emulation.
// This is DESKTOP HEADLESS evidence (Chromium accessibility tree + DOM geometry), NOT Android WebView + TalkBack.
// Run (through the shared browser slot):
//   $env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
//   node .work\swarm\slot.cjs browser --tag G07-A11Y --timeout 25 -- node research\r002\r002_07_a11y.cjs
// Output: research/r002/results_r002_07_a11y.json and research/r002/evidence/a11y/*.png
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { launch, ROOT, ASSETS } = require('../lib/cdp.cjs');

const OUT = path.join(__dirname, 'results_r002_07_a11y.json');
const EVID = path.join(__dirname, 'evidence', 'a11y');
const VIEW = { width: 412, height: 915, scale: 2.625, mobile: true };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 200% WebView textZoom simulation. textZoom multiplies every computed font-size (and therefore em/rem lengths)
// but not px lengths. style.css sizes all text in rem/em except html{16/18/20px} and .mark{23px}, so doubling those
// roots doubles every HTML font-size. The script re-measures each element's computed font-size and reports the ratio.
const TZ200 = 'html{font-size:32px!important}html[data-font=large]{font-size:36px!important}html[data-font=xlarge]{font-size:40px!important}.mark{font-size:46px!important}';

const KEYS = {
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  BracketRight: { key: ']', code: 'BracketRight', windowsVirtualKeyCode: 221, text: ']' },
  h: { key: 'h', code: 'KeyH', windowsVirtualKeyCode: 72, text: 'h' }
};

/* eslint-disable no-undef */
function pageHelpers(TZ) {
  const sheet = document.getElementById('sheet');
  const R = v => Math.round(v * 100) / 100;
  const visible = el => {
    if (!el.isConnected || el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const inScope = el => sheet.open ? sheet.contains(el) : !sheet.contains(el);
  const root = () => sheet.open ? sheet : document.body;
  const describe = el => {
    if (!el || el === document.body) return { tag: el ? 'body' : null, id: null, cls: null, name: '' };
    let raw = el.getAttribute('aria-label');
    if (!raw) {
      if (el.tagName === 'SELECT') raw = '[select] ' + (el.selectedOptions[0] ? el.selectedOptions[0].text : '');
      else if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') raw = '[' + (el.type || 'text') + '] ' + ((el.closest('label') && el.closest('label').firstChild && el.closest('label').firstChild.nodeType === 3) ? el.closest('label').firstChild.data : '');
      else raw = el.textContent || '';
    }
    return { tag: el.tagName.toLowerCase(), id: el.id || null, cls: el.getAttribute('class') || null, name: raw.replace(/\s+/g, ' ').trim().slice(0, 60) };
  };
  const TARGETS = 'button, select, input, textarea, a[href], [role=button], [tabindex]:not([tabindex="-1"]), #minimap';

  function targets() {
    const els = [...document.querySelectorAll(TARGETS)].filter(el => inScope(el) && visible(el));
    const ui = [], arrows = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const row = { ...describe(el), x: R(r.left), y: R(r.top + scrollY), w: R(r.width), h: R(r.height), devW: R(r.width * devicePixelRatio), devH: R(r.height * devicePixelRatio), disabled: !!el.disabled };
      if (el.matches('g[role=button]')) { arrows.push(row); continue; }
      const lab = el.closest('label');
      if (lab && lab !== el) { const lr = lab.getBoundingClientRect(); row.labelArea = { w: R(lr.width), h: R(lr.height) }; }
      row.below48 = row.w < 48 || row.h < 48;
      row.below44 = row.w < 44 || row.h < 44;
      row.below24 = row.w < 24 || row.h < 24;
      row._el = el;
      ui.push(row);
    }
    // WCAG 2.2 SC 2.5.8 spacing exception: a 24px circle centred on an undersized target's bounding box must not
    // intersect another target or another undersized target's circle (ancestor/descendant pairs ignored).
    for (const t of ui.filter(x => x.below24)) {
      const r = t._el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const conflicts = [];
      for (const u of ui) {
        if (u === t || u._el.contains(t._el) || t._el.contains(u._el)) continue;
        const q = u._el.getBoundingClientRect();
        if (u.below24) {
          if (Math.hypot(q.left + q.width / 2 - cx, q.top + q.height / 2 - cy) < 24) conflicts.push(u.name);
        } else {
          const dx = Math.max(q.left - cx, 0, cx - q.right), dy = Math.max(q.top - cy, 0, cy - q.bottom);
          if (Math.hypot(dx, dy) < 12) conflicts.push(u.name);
        }
      }
      t.spacingExceptionOk = conflicts.length === 0;
      t.spacingConflicts = conflicts.slice(0, 5);
    }
    const overlaps = [];
    for (let i = 0; i < ui.length; i++) for (let j = i + 1; j < ui.length; j++) {
      const a = ui[i], b = ui[j];
      if (a._el.contains(b._el) || b._el.contains(a._el)) continue;
      const p = a._el.getBoundingClientRect(), q = b._el.getBoundingClientRect();
      const ix = Math.min(p.right, q.right) - Math.max(p.left, q.left), iy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (ix > 0.5 && iy > 0.5) overlaps.push([a.name, b.name, R(ix), R(iy)]);
    }
    ui.forEach(t => delete t._el);
    let arrowSummary = null;
    if (!sheet.open && arrows.length) {
      const svg = document.getElementById('board'), m = svg.getScreenCTM(), br = svg.getBoundingClientRect();
      arrowSummary = { count: arrows.length, cellPitchCss: R(28 * m.a), boardCss: { w: R(br.width), h: R(br.height) },
        minBBoxW: Math.min(...arrows.map(a => a.w)), minBBoxH: Math.min(...arrows.map(a => a.h)),
        names: arrows.map(a => a.name) };
    }
    return { ui, overlaps, arrows: arrowSummary };
  }

  function baseFonts() {
    window.__fontBase = new Map();
    for (const el of root().querySelectorAll('*')) {
      if (el instanceof SVGElement || !inScope(el) || !visible(el)) continue;
      window.__fontBase.set(el, parseFloat(getComputedStyle(el).fontSize));
    }
    return window.__fontBase.size;
  }

  function fonts(withRatio) {
    const rows = [], seen = new Set();
    const add = el => {
      if (seen.has(el)) return;
      seen.add(el);
      const cs = getComputedStyle(el), fsz = parseFloat(cs.fontSize);
      const lh = cs.lineHeight === 'normal' ? null : parseFloat(cs.lineHeight);
      rows.push({ ...describe(el), fontPx: R(fsz), lineHeightPx: lh === null ? 'normal' : R(lh), lineRatio: lh === null ? null : R(lh / fsz) });
    };
    const w = document.createTreeWalker(root(), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, el = t.parentElement;
      if (!t.data.trim() || !el || el instanceof SVGElement || !inScope(el) || !visible(el)) continue;
      add(el);
    }
    for (const el of root().querySelectorAll('select, input, textarea')) if (inScope(el) && visible(el)) add(el);
    const ratios = [];
    if (withRatio && window.__fontBase) {
      for (const [el, base] of window.__fontBase) {
        if (!el.isConnected || !visible(el)) continue;
        ratios.push({ el, r: parseFloat(getComputedStyle(el).fontSize) / base });
      }
    }
    const svgText = sheet.open ? [] : [...document.querySelectorAll('#board text')].filter(visible).map(t => {
      const u = parseFloat(getComputedStyle(t).fontSize);
      return { text: t.textContent, unitsPx: u, renderedPx: R(u * t.getScreenCTM().a) };
    });
    const sorted = rows.slice().sort((a, b) => a.fontPx - b.fontPx);
    const lr = rows.filter(r => r.lineRatio !== null).map(r => r.lineRatio);
    return {
      textElements: rows.length,
      minFontPx: sorted.length ? sorted[0].fontPx : null,
      maxFontPx: sorted.length ? sorted[sorted.length - 1].fontPx : null,
      smallest: sorted.slice(0, 6).map(r => ({ name: r.name, tag: r.tag, cls: r.cls, fontPx: r.fontPx, lineRatio: r.lineRatio })),
      under12: rows.filter(r => r.fontPx < 12).map(r => ({ name: r.name, cls: r.cls, fontPx: r.fontPx })),
      minLineRatio: lr.length ? Math.min(...lr) : null,
      lineRatioBelow1_5: rows.filter(r => r.lineRatio !== null && r.lineRatio < 1.495).map(r => ({ name: r.name, tag: r.tag, cls: r.cls, lineRatio: r.lineRatio })).slice(0, 10),
      zoomRatio: ratios.length ? { elements: ratios.length, min: R(Math.min(...ratios.map(x => x.r))), max: R(Math.max(...ratios.map(x => x.r))),
        offenders: ratios.filter(x => Math.abs(x.r - 2) > 0.01).slice(0, 8).map(x => ({ ...describe(x.el), ratio: R(x.r) })) } : null,
      svgText
    };
  }

  function selectTruncation() {
    const out = [];
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;left:-9999px;top:0';
    document.body.append(probe);
    for (const el of root().querySelectorAll('select')) {
      if (!inScope(el) || !visible(el)) continue;
      const cs = getComputedStyle(el);
      probe.style.font = cs.font;
      let worst = 0, worstText = '';
      for (const o of el.options) { probe.textContent = o.text; if (probe.offsetWidth > worst) { worst = probe.offsetWidth; worstText = o.text; } }
      probe.textContent = el.selectedOptions[0] ? el.selectedOptions[0].text : '';
      const selW = probe.offsetWidth;
      // Assumption: about 20 CSS px of the select box is used by the native drop-down arrow.
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 20;
      out.push({ ...describe(el), boxW: el.clientWidth, roomPx: R(room), selectedTextPx: selW, selectedTruncatedEstimate: selW > room, longestOption: worstText, longestOptionPx: worst, longestTruncatedEstimate: worst > room });
    }
    probe.remove();
    return out;
  }

  function overflow() {
    const flagged = [];
    for (const el of root().querySelectorAll('*')) {
      if (el instanceof SVGElement || !inScope(el) || !visible(el)) continue;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const over = el.clientWidth > 0 ? el.scrollWidth - el.clientWidth : 0;
      const offRight = r.right - innerWidth, offLeft = -r.left;
      if (over > 1 || offRight > 0.5 || offLeft > 0.5) {
        let culprit = null, worst = -Infinity;
        for (const c of el.children) { const q = c.getBoundingClientRect(); if (q.width && q.right > worst) { worst = q.right; culprit = c; } }
        flagged.push({ el, row: { ...describe(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overX: R(over), overflowX: cs.overflowX, offRight: R(offRight), offLeft: R(offLeft), widestChild: culprit ? describe(culprit) : null } });
      }
    }
    const leaves = flagged.filter(f => !flagged.some(g => g !== f && f.el.contains(g.el))).map(f => f.row);
    const de = document.documentElement;
    return {
      pageScrollWidth: de.scrollWidth, innerWidth, pageHorizontalOverflow: de.scrollWidth > innerWidth,
      pageScrollHeight: de.scrollHeight, innerHeight,
      flaggedCount: flagged.length, leaves: leaves.slice(0, 25),
      selects: selectTruncation(),
      dialog: sheet.open ? { scrollW: sheet.scrollWidth, clientW: sheet.clientWidth, scrollH: sheet.scrollHeight, clientH: sheet.clientHeight,
        horizontalScroll: sheet.scrollWidth > sheet.clientWidth + 1, verticalScroll: sheet.scrollHeight > sheet.clientHeight + 1 } : null
    };
  }

  function hud() {
    const q = id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: R(r.top + scrollY), bottom: R(r.bottom + scrollY), left: R(r.left), right: R(r.right), w: R(r.width), h: R(r.height) }; };
    const brand = document.querySelector('.brand').getBoundingClientRect(), acts = document.querySelector('.header-actions').getBoundingClientRect();
    const hint = q('hint');
    return { innerHeight, scrollHeight: document.documentElement.scrollHeight, board: q('board'), title: q('title'), message: q('message'),
      hint, pause: q('pause'), studioBtn: q('studioBtn'), toolbarBelowFoldPx: R(hint.bottom - innerHeight),
      toolbarFullyVisibleWithoutScroll: hint.bottom <= innerHeight, brandActionsOverlapPx: R(brand.right - acts.left) };
  }

  const describeActive = () => {
    const a = document.activeElement;
    const d = describe(a);
    d.inDialog = sheet.contains(a);
    d.isArrow = !!(a && a.matches && a.matches('g[role=button]'));
    d.dataId = a && a.dataset ? (a.dataset.id ?? null) : null;
    d.focusVisible = !!(a && a.matches && a.matches(':focus-visible'));
    if (a && a !== document.body) {
      const cs = getComputedStyle(a), r = a.getBoundingClientRect();
      d.outline = cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor;
      d.rect = { x: R(r.left), y: R(r.top), w: R(r.width), h: R(r.height) };
    }
    return d;
  };

  function setZoom(on) {
    let s = document.getElementById('__tz');
    if (on && !s) { s = document.createElement('style'); s.id = '__tz'; s.textContent = TZ; document.head.append(s); }
    if (!on && s) s.remove();
    scrollTo(0, 0);
    return !!document.getElementById('__tz');
  }

  function freeArrow() {
    for (let i = 0; i < board.arrows.length; i++) if (state.live[i] && board.blockers[i].every(b => !state.live[b])) return i;
    return -1;
  }
  function blockedArrow() {
    for (let i = 0; i < board.arrows.length; i++) if (state.live[i] && board.blockers[i].some(b => state.live[b])) return i;
    return -1;
  }
  function arrowStyle(id) {
    const g = document.querySelector('#board g[data-id="' + id + '"]');
    if (!g) return { present: false };
    const p = g.querySelector('path.ink'), cs = getComputedStyle(p), gs = getComputedStyle(g);
    const badge = [...g.querySelectorAll('text')].map(t => t.textContent).join('');
    return { present: true, cls: p.getAttribute('class'), stroke: cs.stroke, strokeWidth: cs.strokeWidth, dash: cs.strokeDasharray,
      opacity: cs.opacity, groupOpacity: gs.opacity, filter: cs.filter, badge, ariaLabel: g.getAttribute('aria-label'),
      ariaPressed: g.getAttribute('aria-pressed'), ariaDescribedby: g.getAttribute('aria-describedby') };
  }
  function animations() {
    getComputedStyle(document.getElementById('fill')).width;
    return document.getAnimations().map(a => ({ kind: a.constructor.name, name: a.animationName || a.transitionProperty || null,
      target: a.effect && a.effect.target ? (a.effect.target.id || a.effect.target.getAttribute('class') || a.effect.target.tagName) : null, playState: a.playState }));
  }
  function installObservers() {
    if (window.__mo) window.__mo.disconnect();
    window.__live = [];
    window.__fx = { confetti: 0, regionPulse: 0, ghosts: 0 };
    const msg = document.getElementById('message');
    const mo = window.__mo = new MutationObserver(records => {
      for (const r of records) {
        if (r.target === sheet && r.attributeName === 'open') window.__live.push({ t: Math.round(performance.now()), kind: 'dialog', open: sheet.hasAttribute('open'), title: (document.getElementById('sheetTitle') || {}).textContent || null });
        else if (msg.contains(r.target)) window.__live.push({ t: Math.round(performance.now()), kind: 'message', text: msg.textContent, sheetOpenAtCallback: sheet.open, lives: document.getElementById('lives').textContent });
        for (const n of r.addedNodes || []) {
          if (n.nodeType !== 1) continue;
          const c = n.getAttribute('class') || '';
          if (/\bconfetti\b/.test(c)) window.__fx.confetti++;
          if (/\bregion-pulse\b/.test(c)) window.__fx.regionPulse++;
          if (n.tagName === 'path' && n.getAttribute('pointer-events') === 'none' && /\bink\b/.test(c)) window.__fx.ghosts++;
        }
      }
    });
    mo.observe(msg, { childList: true, characterData: true, subtree: true });
    mo.observe(sheet, { attributes: true, attributeFilter: ['open'] });
    mo.observe(document.body, { childList: true, subtree: true });
    return true;
  }

  window.__A = { targets, baseFonts, fonts, overflow, hud, describeActive, setZoom, freeArrow, blockedArrow, arrowStyle, animations, installObservers, visible, describe,
    measure: withRatio => ({ targets: targets(), fonts: fonts(withRatio), overflow: overflow() }) };
  return true;
}
/* eslint-enable no-undef */

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function git(args) { try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) { return 'git failed: ' + e.message; } }

async function main() {
  fs.mkdirSync(EVID, { recursive: true });
  const t0 = Date.now();
  const results = {
    meta: {
      id: 'R002 G07-A11Y', generatedAt: new Date().toISOString(),
      harness: 'headless Edge/Chromium via research/lib/cdp.cjs (desktop). NOT Android WebView, NOT TalkBack.',
      viewport: VIEW, textZoomSimulation: TZ200,
      files: Object.fromEntries(['index.html', 'style.css', 'game.js'].map(f => [f, sha256(path.join(ASSETS, f))])),
      gitHead: git(['rev-parse', 'HEAD']),
      gitStatusUiFiles: git(['status', '--short', '--', 'app/src/main/assets/index.html', 'app/src/main/assets/style.css', 'app/src/main/assets/game.js'])
    },
    screens: {}, keyboard: {}, liveRegion: {}, indicators: {}, media: {}, motion: {}, harnessNotes: []
  };
  const page = await launch({ ...VIEW, initScript: "try{localStorage.removeItem('arrow-atlas-1');localStorage.removeItem('arrow-atlas-1.previous')}catch(e){}" });
  const step = async (label, fn) => {
    try { return await fn(); } catch (e) { results.harnessNotes.push(label + ': ' + (e && e.message)); console.error('[step failed]', label, e && e.message); return null; }
  };
  const press = async (name, modifiers = 0) => {
    const k = KEYS[name];
    await page.send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', modifiers, ...k });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.windowsVirtualKeyCode });
    await sleep(60);
  };
  // setEmulatedMedia replaces the whole override set, so features: [] clears every emulated media feature.
  const setMedia = features => page.send('Emulation.setEmulatedMedia', { media: '', features });
  // Close the sheet without calling terminal(), which would re-open the "Out of lives" panel on a lost board.
  const CLOSE = '(() => { const s = document.getElementById("sheet"); if (s.open) { s.close(); if (state.paused) command("resume"); render(); } return true; })()';
  const shot = name => page.shot(path.join(EVID, name + '.png'));
  const clip = async rect => (await page.send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, rect.x - 8), y: Math.max(0, rect.y - 8), width: rect.w + 16, height: rect.h + 16, scale: 1 } })).data;

  const SYMBOL = /[\u2022\u2160-\u217F\u2190-\u23FF\u2460-\u27BF\u2B00-\u2BFF]/;
  const INTERACTIVE = new Set(['button', 'checkbox', 'combobox', 'textbox', 'spinbutton', 'link', 'tab', 'slider', 'switch', 'menuitem', 'radio', 'searchbox', 'listbox', 'MenuListPopup']);
  const propsOf = n => Object.fromEntries((n.properties || []).map(p => [p.name, p.value ? p.value.value : null]));
  async function axSnapshot(full) {
    const { nodes } = await page.send('Accessibility.getFullAXTree', {});
    const rows = nodes.filter(n => !n.ignored).map(n => ({ role: n.role ? n.role.value : null, name: n.name ? String(n.name.value ?? '') : '', props: propsOf(n) }));
    const roleCounts = {};
    for (const r of rows) roleCounts[r.role] = (roleCounts[r.role] || 0) + 1;
    const interactive = rows.filter(r => INTERACTIVE.has(r.role));
    return {
      nonIgnoredNodes: rows.length, roleCounts,
      interactive: interactive.map(r => ({ role: r.role, name: r.name, focusable: r.props.focusable ?? null, disabled: r.props.disabled ?? null, checked: r.props.checked ?? null, pressed: r.props.pressed ?? null, selected: r.props.selected ?? null })),
      unnamedInteractive: interactive.filter(r => !r.name.trim()).map(r => r.role),
      symbolCharsInNames: interactive.filter(r => SYMBOL.test(r.name)).map(r => r.name),
      liveRegions: rows.filter(r => r.props.live).map(r => ({ role: r.role, name: r.name, live: r.props.live, atomic: r.props.atomic ?? null, relevant: r.props.relevant ?? null })),
      dialogs: rows.filter(r => r.role === 'dialog' || r.role === 'alertdialog').map(r => ({ role: r.role, name: r.name, modal: r.props.modal ?? null, description: r.props.describedby ?? null })),
      staticText: full ? rows.filter(r => r.role === 'StaticText').map(r => r.name).slice(0, 80) : undefined,
      images: rows.filter(r => /image|graphics|svg/i.test(r.role || '')).map(r => ({ role: r.role, name: r.name }))
    };
  }
  async function axOf(selector) {
    const r = await page.send('Runtime.evaluate', { expression: 'document.querySelector(' + JSON.stringify(selector) + ')' });
    if (!r.result || !r.result.objectId) return { selector, present: false };
    const { nodes } = await page.send('Accessibility.getPartialAXTree', { objectId: r.result.objectId, fetchRelatives: false });
    const n = nodes[0] || {};
    return { selector, present: true, role: n.role ? n.role.value : null, name: n.name ? n.name.value : null, ignored: !!n.ignored,
      ignoredReasons: (n.ignoredReasons || []).map(x => x.name), props: propsOf(n) };
  }
  async function measureCurrent(name, opts = {}) {
    const out = { name };
    await page.js('scrollTo(0,0); true');
    out.title = await page.js('document.getElementById("sheet").open ? (document.getElementById("sheetTitle") || {}).textContent : "(main page)"');
    out.focusOnOpen = await page.js('__A.describeActive()');
    await page.js('__A.setZoom(false); __A.baseFonts(); true');
    out.z100 = await page.js('__A.measure(false)');
    if (opts.hud) out.z100.hud = await page.js('__A.hud()');
    out.ax = await axSnapshot(!!opts.hud);
    if (opts.shot100) await shot(opts.shot100);
    await page.js('__A.setZoom(true)');
    await sleep(60);
    out.z200 = await page.js('__A.measure(true)');
    if (opts.hud) out.z200.hud = await page.js('__A.hud()');
    if (opts.shot200) await shot(opts.shot200);
    if (opts.xl200) {
      await page.js('document.documentElement.dataset.font = "xlarge"; true');
      out.xl250 = await page.js('__A.measure(false)');
      out.xl250.hud = await page.js('__A.hud()');
      await page.js('document.documentElement.dataset.font = book.prefs.fontScale; true');
    }
    await page.js('__A.setZoom(false)');
    results.screens[name] = out;
    console.log('[screen]', name, 'ui targets', out.z100.targets.ui.length, 'below48', out.z100.targets.ui.filter(t => t.below48).length,
      'overflow200 leaves', out.z200.overflow.leaves.length);
    return out;
  }

  try {
    await page.wait('typeof state !== "undefined" && document.querySelectorAll("#board g[role=button]").length > 0', 250);
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Accessibility.enable');
    await page.js('(' + pageHelpers.toString() + ')(' + JSON.stringify(TZ200) + ')');
    results.meta.page = await page.js('({ innerWidth, innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent, rootFontPx: getComputedStyle(document.documentElement).fontSize, lang: document.documentElement.lang, title: document.title, viewportMeta: document.querySelector("meta[name=viewport]").content })');

    // ---------- 1+2: targets, fonts, overflow per screen ----------
    const SCREENS = [
      { name: 'hud-classic', open: 'book.mode="classic"; load(0); true', hud: true, shot100: 'hud_classic_100', shot200: 'hud_classic_text200', xl200: true },
      { name: 'hud-zoomed-minimap', open: 'book.mode="classic"; load(0); by("fit").click(); true', hud: true, after: 'by("fit").click(); true' },
      { name: 'hud-adventure-mech', open: 'book.mode="adventure"; load(10); act(board.spec.rotating[0]); true', hud: true, shot200: 'hud_adventure_mech_text200' },
      { name: 'mode-chooser', open: 'book.mode="classic"; load(0); by("mode").click(); true', shot200: 'mode_chooser_text200' },
      { name: 'library', open: 'library(); true' },
      { name: 'settings', open: 'settings(); true', shot100: 'settings_100', shot200: 'settings_text200' },
      { name: 'shop', open: 'shopModal(); true' },
      { name: 'services', open: 'servicesStatusModal(); true' },
      { name: 'achievements', open: 'achievementsModal(); true' },
      { name: 'studio-editor', open: 'openStudio("editor"); true', shot100: 'studio_editor_100' },
      { name: 'studio-text', open: 'openStudio("text"); true' },
      { name: 'studio-solver', open: 'openStudio("solver"); true' },
      { name: 'studio-lab', open: 'openStudio("lab"); true' },
      { name: 'studio-replay', open: 'openStudio("replay"); true' },
      { name: 'workshop', open: 'workshop(); true' },
      { name: 'tutorial', open: 'tutorialModal(0); true' },
      { name: 'pause', open: 'pause(); true' }
    ];
    for (const s of SCREENS) {
      await step('screen ' + s.name, async () => {
        await page.js(CLOSE);
        await page.js(s.open);
        await sleep(150);
        await measureCurrent(s.name, s);
        if (s.after) await page.js(s.after);
      });
    }
    await page.js(CLOSE);

    // Specific AX nodes on the main page.
    await step('ax nodes', async () => {
      await page.js('book.mode="classic"; load(0); by("fit").click(); true');
      results.screens.axNodes = [];
      for (const sel of ['#board', '#minimap', '#lives', '#progressTrack', '#message', '#metaBadge', '#fit', '#mode', 'header .brand .mark', '#board path.dot-grid', '#sheet'])
        results.screens.axNodes.push(await axOf(sel));
      await page.js('by("fit").click(); true');
    });

    // Label row activation: a real mouse click on the label text toggles the 21x21 checkbox.
    await step('label activation', async () => {
      await page.js(CLOSE);
      await page.js('settings(); true');
      await sleep(100);
      const pt = await page.js('(() => { const lab = [...document.querySelectorAll("#sheet label")].find(l => /Thicker arrows/.test(l.textContent)); lab.scrollIntoView({ block: "center" }); const r = lab.getBoundingClientRect(); const cb = lab.querySelector("input"); return { x: r.left + 12, y: r.top + r.height / 2, before: cb.checked, labelW: r.width, labelH: r.height, cbW: cb.getBoundingClientRect().width, cbH: cb.getBoundingClientRect().height }; })()');
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await sleep(80);
      const after = await page.js('[...document.querySelectorAll("#sheet label")].find(l => /Thicker arrows/.test(l.textContent)).querySelector("input").checked');
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await sleep(80);
      const restored = await page.js('book.prefs.thick');
      results.keyboard.labelClickTogglesCheckbox = { ...pt, afterFirstClick: after, toggled: after !== pt.before, prefThickAfterSecondClick: restored };
      await page.js(CLOSE);
    });

    // ---------- 3: keyboard ----------
    await step('tab order hud', async () => {
      await page.js(CLOSE);
      await page.js('book.mode="classic"; load(0); document.activeElement && document.activeElement.blur(); true');
      const seq = [];
      let firstKey = null;
      for (let i = 0; i < 40; i++) {
        await press('Tab');
        const a = await page.js('__A.describeActive()');
        const k = a.tag + '#' + (a.id || '') + '|' + a.name;
        if (firstKey === k && i > 0) break;
        if (!firstKey && a.tag !== 'body') firstKey = k;
        seq.push(a);
        if (a.isArrow && !results.keyboard.arrowFocusShot) {
          await shot('focus_arrow_keyboard');
          const focused = await clip(a.rect);
          await page.js('document.activeElement.blur(); true');
          const blurred = await clip(a.rect);
          results.keyboard.arrowFocusShot = { arrowRect: a.rect, outline: a.outline, focusVisible: a.focusVisible, pixelsDifferWhenFocused: focused !== blurred };
          // Restore focus to the same arrow with a keyboard path: Shift+Tab then Tab.
          await page.js('document.querySelector(\'#board g[data-id="' + a.dataId + '"]\').focus(); true');
        }
        if (a.tag === 'button' && a.id === 'hint' && !results.keyboard.buttonFocusShot) {
          const focused = await clip(a.rect);
          await page.js('document.activeElement.blur(); true');
          const blurred = await clip(a.rect);
          results.keyboard.buttonFocusShot = { rect: a.rect, outline: a.outline, focusVisible: a.focusVisible, pixelsDifferWhenFocused: focused !== blurred };
          await page.js('by("hint").focus(); true');
        }
      }
      results.keyboard.hudTabOrder = seq.map(a => ({ tag: a.tag, id: a.id, name: a.name, isArrow: a.isArrow, focusVisible: a.focusVisible, outline: a.outline, y: a.rect ? a.rect.y : null, x: a.rect ? a.rect.x : null }));
    });

    await step('hud button activation', async () => {
      await page.js(CLOSE);
      const ids = ['achievementsBtn', 'settings', 'mode', 'library', 'fit', 'hint', 'pause', 'guide', 'studioBtn', 'undo'];
      const rows = [];
      for (const id of ids) {
        for (const key of ['Enter', 'Space']) {
          await page.js(CLOSE);
          await page.js('book.mode="classic"; load(0); true');
          if (id === 'undo') await page.js('act(__A.blockedArrow()); true');
          const before = await page.js('({ zoom: by("zoom").textContent, msg: by("message").textContent, lives: state.lives, disabled: by(' + JSON.stringify(id) + ').disabled })');
          await page.js('by(' + JSON.stringify(id) + ').focus(); true');
          await press(key);
          await sleep(120);
          const after = await page.js('({ sheetOpen: document.getElementById("sheet").open, title: document.getElementById("sheet").open ? by("sheetTitle").textContent : null, zoom: by("zoom").textContent, msg: by("message").textContent, lives: state.lives, focus: __A.describeActive() })');
          let escape = null;
          if (after.sheetOpen) {
            await press('Escape');
            await sleep(120);
            escape = await page.js('({ sheetOpen: document.getElementById("sheet").open, focusAfterClose: __A.describeActive() })');
          }
          if (id === 'fit' && after.zoom !== before.zoom) await page.js('by("fit").click(); true');
          const activated = after.sheetOpen || after.zoom !== before.zoom || after.msg !== before.msg || after.lives !== before.lives;
          rows.push({ id, key, disabledBefore: before.disabled, activated, effect: after.sheetOpen ? 'dialog: ' + after.title : after.zoom !== before.zoom ? 'zoom ' + before.zoom + ' -> ' + after.zoom : after.lives !== before.lives ? 'lives ' + before.lives + ' -> ' + after.lives + '; ' + after.msg : after.msg !== before.msg ? 'message: ' + after.msg : 'none',
            focusInDialog: after.focus.inDialog, focusOnOpen: after.focus.name, escapeClosed: escape ? !escape.sheetOpen : null,
            focusRestoredTo: escape ? (escape.focusAfterClose.id || escape.focusAfterClose.tag) : null });
        }
      }
      results.keyboard.hudButtons = rows;
    });

    await step('arrow keyboard', async () => {
      await page.js(CLOSE);
      await page.js('book.mode="classic"; load(0); true');
      const out = {};
      const free = await page.js('__A.freeArrow()');
      await page.js('document.querySelector(\'#board g[data-id="\' + ' + free + ' + \'"]\').focus(); true');
      out.beforeEnter = await page.js('__A.describeActive()');
      await press('Enter');
      out.afterEnter = await page.js('({ removed: !state.live[' + free + '], msg: by("message").textContent, focus: __A.describeActive() })');
      await page.js(CLOSE);
      const blocked = await page.js('__A.blockedArrow()');
      if (blocked >= 0) {
        await page.js('document.querySelector(\'#board g[data-id="\' + ' + blocked + ' + \'"]\').focus(); true');
        const livesBefore = await page.js('state.lives');
        await press('Space');
        out.afterSpaceOnBlocked = await page.js('({ arrow: ' + blocked + ', stillLive: state.live[' + blocked + '], livesBefore: ' + livesBefore + ', livesAfter: state.lives, msg: by("message").textContent, sameArrowNodeExists: !!document.querySelector(\'#board g[data-id="' + blocked + '"]\'), focus: __A.describeActive() })');
      }
      await page.js('document.activeElement && document.activeElement.blur(); true');
      await press('BracketRight');
      out.afterBracketFromBody = await page.js('__A.describeActive()');
      await press('h');
      out.afterHKey = await page.js('({ msg: by("message").textContent, focus: __A.describeActive() })');
      results.keyboard.arrows = out;
    });

    await step('dialog keyboard', async () => {
      const out = {};
      await page.js(CLOSE);
      await page.js('settings(); true');
      await sleep(100);
      const seq = [];
      for (let i = 0; i < 30; i++) { await press('Tab'); seq.push(await page.js('__A.describeActive()')); }
      out.settingsTabCycle = { steps: seq.length, leftDialog: seq.filter(a => !a.inDialog).map(a => a.tag + '#' + (a.id || '') + ' ' + a.name), order: seq.slice(0, 18).map(a => a.tag + ':' + a.name) };
      const cb = await page.js('(() => { const cb = [...document.querySelectorAll("#sheet label")].find(l => /Thicker arrows/.test(l.textContent)).querySelector("input"); cb.focus(); return cb.checked; })()');
      await press('Space');
      out.checkboxSpace = { before: cb, after: await page.js('document.activeElement.checked') };
      await press('Space');
      await page.js(CLOSE);
      await page.js('tutorialModal(0); true');
      await sleep(80);
      await page.js('document.querySelector("#sheet .rows button").focus(); true');
      await press('Enter');
      out.tutorialNextEnter = await page.js('({ title: by("sheetTitle").textContent, focus: __A.describeActive() })');
      await page.js('document.querySelector("#sheet .rows button").focus(); true');
      await press('Space');
      out.tutorialNextSpace = await page.js('({ title: by("sheetTitle").textContent })');
      await page.js(CLOSE);
      await page.js('openStudio("editor"); true');
      await sleep(80);
      await page.js('[...document.querySelectorAll("#sheet .tabs button")].find(b => b.textContent === "Solver Graph").focus(); true');
      await press('Enter');
      out.studioTabEnter = await page.js('({ active: (document.querySelector("#sheet .tabs button.active") || {}).textContent, focus: __A.describeActive() })');
      await page.js(CLOSE);
      await page.js('openStudio("editor"); true');
      await sleep(80);
      await page.js('document.querySelector("#sheet .grid-cell").focus(); true');
      await press('Enter');
      out.gridCellEnter = await page.js('({ firstCellText: document.querySelector("#sheet .grid-cell").textContent, firstCellActive: document.querySelector("#sheet .grid-cell").classList.contains("active"), focus: __A.describeActive() })');
      out.gridCellAxNames = (await axSnapshot(false)).interactive.filter(r => r.role === 'button').slice(5, 12).map(r => r.name);
      await page.js(CLOSE);
      results.keyboard.dialogs = out;
    });

    // ---------- 3b + 5: live region, win/lost dialogs, reduced motion ----------
    await step('live region + reduced motion', async () => {
      await page.js(CLOSE);
      await setMedia([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.js('book.mode="classic"; load(0); __A.installObservers(); true');
      results.liveRegion.messageNode = await axOf('#message');
      const blocked = await page.js('__A.blockedArrow()');
      await page.js('act(' + blocked + '); true');
      const afterBlocked = await page.js('(() => { const g = document.querySelector(\'#board g[data-id="' + blocked + '"]\'); getComputedStyle(g).animationName; return { recoilClass: g.classList.contains("recoil"), animationName: getComputedStyle(g).animationName, running: g.getAnimations().length, animations: __A.animations() }; })()');
      await page.js('by("hint").click(); true');
      await page.js('by("hint").click(); true');
      const free = await page.js('__A.freeArrow()');
      await page.js('act(' + free + '); true');
      const afterRemoval = await page.js('({ flights: flights.size, busy, ghostsInDom: document.querySelectorAll("#board path.ink[pointer-events=none]").length, animations: __A.animations() })');
      await page.js('(() => { let guard = 0; while (Engine.status(state) === "playing" && guard++ < 50) { const id = __A.freeArrow(); if (id < 0) break; act(id); } return true; })()');
      await sleep(250);
      results.motion.osReduced = { afterBlocked, afterRemoval, fxCountsThroughWin: await page.js('window.__fx') };
      results.liveRegion.winSequence = await page.js('window.__live');
      results.liveRegion.messageNodeWhileDialogOpen = await axOf('#message');
      results.liveRegion.winDialogAx = await axOf('#sheet');
      await measureCurrent('win-dialog', { shot200: 'win_dialog_text200' });
      // Lost: three blocked attempts in Classic.
      await page.js(CLOSE);
      await page.js('book.mode="classic"; load(0); window.__live.length = 0; true');
      for (let i = 0; i < 3; i++) await page.js('act(__A.blockedArrow()); true');
      await sleep(100);
      results.liveRegion.lostSequence = await page.js('window.__live');
      await measureCurrent('lost-dialog');
      await page.js(CLOSE);
      await setMedia([]);
    });

    await step('motion baseline + in-app reduced', async () => {
      const probe = async () => {
        await page.js(CLOSE);
        await page.js('book.mode="classic"; load(0); __A.installObservers(); true');
        const blocked = await page.js('__A.blockedArrow()');
        await page.js('act(' + blocked + '); true');
        const afterBlocked = await page.js('(() => { const g = document.querySelector(\'#board g[data-id="' + blocked + '"]\'); getComputedStyle(g).animationName; return { recoilClass: g.classList.contains("recoil"), animationName: getComputedStyle(g).animationName, running: g.getAnimations().length }; })()');
        const free = await page.js('__A.freeArrow()');
        await page.js('act(' + free + '); true');
        const afterRemoval = await page.js('({ flights: flights.size, busy, animations: __A.animations() })');
        await sleep(500);
        return { afterBlocked, afterRemoval, fx: await page.js('window.__fx'), matchesReduce: await page.js('matchMedia("(prefers-reduced-motion: reduce)").matches') };
      };
      results.motion.defaultMotion = await probe();
      await page.js('book.prefs.reduced = true; true');
      results.motion.inAppReduced = await probe();
      await page.js('book.prefs.reduced = false; persist(); true');
    });

    // ---------- 4: non-colour indicators (behaviour), + forced-colors / prefers-contrast ----------
    const indicatorRun = async label => {
      const out = {};
      await page.js(CLOSE);
      await page.js('book.mode="adventure"; load(10); true');
      const ids = await page.js('(() => { const s = board.spec; const locked = (s.locks || []).filter(([a, k]) => state.live[k]).map(([a]) => a); const rot = (s.rotating || [])[0] ?? -1, rev = (s.reversible || [])[0] ?? -1; const plain = board.arrows.map((_, i) => i).filter(i => !locked.includes(i) && i !== rot && i !== rev && !(s.rotating || []).includes(i) && !(s.reversible || []).includes(i)); return { locked, rot, rev, plain, gates: (s.gates || []).length, n: board.n, arrows: board.arrows.length }; })()');
      out.ids = ids;
      const plain = ids.plain.length ? ids.plain[0] : ids.rev;
      out.normal = await page.js('__A.arrowStyle(' + plain + ')');
      if (ids.locked.length) out.locked = await page.js('__A.arrowStyle(' + ids.locked[0] + ')');
      out.rotatingIdle = await page.js('__A.arrowStyle(' + ids.rot + ')');
      out.reversibleIdle = await page.js('__A.arrowStyle(' + ids.rev + ')');
      await page.js('setPreview(' + plain + '); true');
      out.preview = await page.js('__A.arrowStyle(' + plain + ')');
      await page.js('setPreview(-1); breakthroughIds.add(' + plain + '); drawBoard(); true');
      out.breakthrough = await page.js('__A.arrowStyle(' + plain + ')');
      await page.js('breakthroughIds.clear(); act(' + ids.rot + '); true');
      out.selected = await page.js('__A.arrowStyle(' + ids.rot + ')');
      out.selectedMessage = await page.js('by("message").textContent');
      await page.js('load(10); by("hint").click(); true');
      const hinted = await page.js('mark');
      out.hint = { id: hinted, style: await page.js('__A.arrowStyle(' + hinted + ')'), rayGuide: await page.js('document.querySelectorAll("#board .ray-guide").length'), msg: await page.js('by("message").textContent') };
      if (ids.locked.length) {
        await page.js('load(10); act(' + ids.locked[0] + '); true');
        out.lockedAttempt = { msg: await page.js('by("message").textContent'), markedBlocker: await page.js('mark'), lockedStyleAfter: await page.js('__A.arrowStyle(' + ids.locked[0] + ')') };
      }
      out.boardGlyphs = await page.js('[...document.querySelectorAll("#board text.glyph")].map(t => ({ text: t.textContent, insideArrow: !!t.closest("g[role=button]"), ariaHidden: t.closest("[aria-hidden=true]") ? true : false }))');
      out.chrome = await page.js('(() => { const cs = e => getComputedStyle(e); const b = document.body, btn = by("hint"), fill = by("fill"), track = by("progressTrack"); return { bodyBg: cs(b).backgroundColor, bodyColor: cs(b).color, buttonBg: cs(btn).backgroundColor, buttonBorder: cs(btn).borderTopColor, fillBg: cs(fill).backgroundColor, trackBg: cs(track).backgroundColor, stageBg: cs(by("stage")).backgroundColor, focusOutlineColor: (by("hint").focus(), cs(by("hint")).outlineColor), forcedColorAdjust: cs(b).forcedColorAdjust }; })()');
      out.axGlyphText = (await axSnapshot(true)).staticText;
      return out;
    };
    await step('indicators default', async () => { results.indicators.default = await indicatorRun('default'); });
    await step('portal level glyphs', async () => {
      await page.js(CLOSE);
      await page.js('book.mode="adventure"; load(8); true');
      results.indicators.portalLevel = { glyphs: await page.js('[...document.querySelectorAll("#board text.glyph")].map(t => t.textContent)'), axStaticText: (await axSnapshot(true)).staticText };
    });
    await step('forced-colors', async () => {
      await setMedia([{ name: 'forced-colors', value: 'active' }]);
      results.media.forcedColors = { matches: await page.js('matchMedia("(forced-colors: active)").matches'), indicators: await indicatorRun('forced') };
      await page.js('book.mode="adventure"; load(10); act(board.spec.rotating[0]); true');
      await shot('forced_colors_adventure_selected');
      await setMedia([]);
    });
    await step('prefers-contrast', async () => {
      await setMedia([{ name: 'prefers-contrast', value: 'more' }]);
      await page.js(CLOSE);
      await page.js('book.mode="classic"; load(0); true');
      results.media.prefersContrastMore = await page.js('({ matches: matchMedia("(prefers-contrast: more)").matches, themePref: book.prefs.theme, bodyTheme: document.body.dataset.theme, bodyBg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color, soft: getComputedStyle(by("remaining")).color })');
      await setMedia([]);
      results.media.prefersContrastNone = await page.js('({ matches: matchMedia("(prefers-contrast: more)").matches, bodyBg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color, soft: getComputedStyle(by("remaining")).color })');
    });
    // Run 2: the run-1 arrow clip diff (focused vs blurred) was equal although the screenshot shows the ring.
    // Compare against a clip of the arrow before it was ever focused, and after blur and after a redraw.
    await step('arrow focus ring repaint', async () => {
      await page.js(CLOSE);
      await page.js('book.mode="classic"; load(0); if (document.activeElement) document.activeElement.blur(); true');
      await sleep(200);
      const rect = await page.js('(() => { const r = document.querySelector(\'#board g[data-id="0"]\').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()');
      const raf2 = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
      const never = await clip(rect);
      await page.js('by("library").focus(); true');
      await press('Tab');
      const active = await page.js('(() => { const a = document.activeElement; return { tag: a.tagName, dataId: a.dataset ? a.dataset.id : null, focusVisible: a.matches(":focus-visible") }; })()');
      await page.js(raf2);
      const focused = await clip(rect);
      await page.js('document.activeElement.blur(); true');
      await page.js(raf2);
      const afterBlur = await clip(rect);
      await shot('focus_arrow_after_blur');
      await page.js('render(); true');
      await page.js(raf2);
      const afterRender = await clip(rect);
      results.keyboard.arrowFocusRepaint = {
        rect, active,
        focusedDiffersFromNeverFocused: focused !== never,
        afterBlurEqualsNeverFocused: afterBlur === never,
        afterBlurEqualsFocused: afterBlur === focused,
        afterRenderEqualsNeverFocused: afterRender === never
      };
    });
    await step('aria-label after rotate/flip', async () => {
      await page.js(CLOSE);
      await page.js('book.mode="adventure"; load(10); true');
      const rot = await page.js('board.spec.rotating[0]'), rev = await page.js('board.spec.reversible[0]');
      const lab = id => page.js('(() => { const g = document.querySelector(\'#board g[data-id="' + id + '"]\'); return g ? g.getAttribute("aria-label") : null; })()');
      const visual = id => page.js('(() => { const p = arrowVisualPts(' + id + '), h = p.at(-1), a = p.at(-2), dx = h[0] - a[0], dy = h[1] - a[1]; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"); })()');
      const out = { rot, rev, rotLabelBefore: await lab(rot), rotVisualBefore: await visual(rot) };
      await page.js('act(' + rot + '); act(' + rot + ', "rotate"); true');
      Object.assign(out, { rotLabelAfter: await lab(rot), rotVisualAfter: await visual(rot), rotTurns: await page.js('state.turns ? state.turns[' + rot + '] : null'), rotMsg: await page.js('by("message").textContent') });
      Object.assign(out, { revLabelBefore: await lab(rev), revVisualBefore: await visual(rev) });
      await page.js('act(' + rev + '); act(' + rev + ', "reverse"); true');
      Object.assign(out, { revLabelAfter: await lab(rev), revVisualAfter: await visual(rev), revFlag: await page.js('state.reversed ? state.reversed[' + rev + '] : null'), revMsg: await page.js('by("message").textContent') });
      results.indicators.labelAfterMech = out;
    });
    const stylesheet = fs.readFileSync(path.join(ASSETS, 'style.css'), 'utf8');
    results.media.stylesheetMediaQueries = [...stylesheet.matchAll(/@media\s*\(([^)]*)\)/g)].map(m => m[1]);
  } finally {
    results.pageErrors = page.errors.slice(0, 20);
    await page.close();
  }

  // ---------- summary ----------
  const summary = { screensMeasured: Object.keys(results.screens).filter(k => k !== 'axNodes').length };
  const t100 = [], t200 = [];
  for (const [screen, s] of Object.entries(results.screens)) {
    if (!s || !s.z100) continue;
    for (const t of s.z100.targets.ui) t100.push({ screen, ...t });
    for (const t of s.z200.targets.ui) t200.push({ screen, ...t });
  }
  const count = (list, f) => list.filter(f).length;
  summary.targets100 = { total: t100.length, below48: count(t100, t => t.below48), below44: count(t100, t => t.below44), below24: count(t100, t => t.below24),
    below24FailingSpacing: count(t100, t => t.below24 && t.spacingExceptionOk === false) };
  summary.targets200 = { total: t200.length, below48: count(t200, t => t.below48), below44: count(t200, t => t.below44), below24: count(t200, t => t.below24) };
  const groups = {};
  for (const t of t100.filter(x => x.below48)) {
    const key = t.screen + ' | ' + (t.cls === 'grid-cell' ? '[grid-cell x' + t100.filter(u => u.screen === t.screen && u.cls === 'grid-cell').length + ']' : t.name);
    if (!groups[key]) groups[key] = { screen: t.screen, control: t.cls === 'grid-cell' ? 'grid-cell (editor)' : t.name, tag: t.tag, id: t.id, cls: t.cls, w: t.w, h: t.h, below44: t.below44, below24: t.below24, spacingExceptionOk: t.spacingExceptionOk ?? null, labelArea: t.labelArea || null };
  }
  summary.below48Controls = Object.values(groups);
  summary.overflow200 = Object.entries(results.screens).filter(([, s]) => s && s.z200).map(([screen, s]) => ({ screen,
    pageHorizontalOverflow: s.z200.overflow.pageHorizontalOverflow, leaves: s.z200.overflow.leaves.length,
    dialogHorizontalScroll: s.z200.overflow.dialog ? s.z200.overflow.dialog.horizontalScroll : null,
    selectTruncatedEstimate: s.z200.overflow.selects.filter(x => x.selectedTruncatedEstimate || x.longestTruncatedEstimate).map(x => x.name),
    overlaps: s.z200.targets.overlaps.length, zoomRatioMin: s.z200.fonts.zoomRatio ? s.z200.fonts.zoomRatio.min : null, zoomRatioMax: s.z200.fonts.zoomRatio ? s.z200.fonts.zoomRatio.max : null }));
  summary.minFontPx100 = Math.min(...Object.values(results.screens).filter(s => s && s.z100 && s.z100.fonts.minFontPx !== null).map(s => s.z100.fonts.minFontPx));
  summary.runtimeMs = Date.now() - t0;
  results.summary = summary;
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ summary, harnessNotes: results.harnessNotes, pageErrors: results.pageErrors }, null, 2));
  console.log('wrote', path.relative(ROOT, OUT));
}

main().catch(e => { console.error(e); process.exit(1); });
