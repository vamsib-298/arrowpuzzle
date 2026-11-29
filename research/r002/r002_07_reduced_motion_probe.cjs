'use strict';
// R002-07 probe: what does a blocked arrow look like under reduced motion, and does the recoil replay on later redraws?
// Run: node research/r002/r002_07_reduced_motion_probe.cjs  (CHROME_BIN may point to Edge or Chrome)
const fs = require('node:fs');
const path = require('node:path');
const { launch } = require('../lib/cdp.cjs');

const FIND_BLOCKED = `(() => {
  for (let id = 0; id < board.arrows.length; id++) {
    if (state.live[id] && board.blockers[id].some(b => state.live[b])) return id;
  }
  return -1;
})()`;

const SNAPSHOT = id => `(() => {
  const g = document.querySelector('svg g[data-id="${id}"]');
  if (!g) return { present: false };
  const cs = getComputedStyle(g);
  return {
    present: true,
    recoilClass: g.classList.contains('recoil'),
    opacity: Number(cs.opacity),
    animationName: cs.animationName,
    runningAnimations: g.getAnimations().filter(a => a.playState === 'running').length
  };
})()`;

async function scenario(name, { media = null, inAppReduced = false }) {
  const page = await launch({ assets: process.env.PROBE_ASSETS || undefined, media, initScript: "localStorage.removeItem('arrow-atlas-1');localStorage.removeItem('arrow-atlas-1.previous');" });
  try {
    await page.wait('typeof state !== "undefined" && document.querySelectorAll("svg g[role=button]").length > 0', 250);
    if (inAppReduced) await page.js('book.prefs.reduced = true; render(); true');
    const id = await page.js(FIND_BLOCKED);
    if (id < 0) throw Error('No blocked arrow on the first board');
    await page.js(`act(${id}); true`);
    const immediately = await page.js(SNAPSHOT(id));
    await new Promise(r => setTimeout(r, 400));
    const after400ms = await page.js(SNAPSHOT(id));
    await page.js('render(); true');
    const afterRedraw = await page.js(SNAPSHOT(id));
    const matchesReduce = await page.js('matchMedia("(prefers-reduced-motion: reduce)").matches');
    return { name, blockedArrow: id, osReducedMotion: matchesReduce, inAppReduced, immediately, after400ms, afterRedraw, errors: page.errors };
  } finally {
    await page.close();
  }
}

(async () => {
  const results = [];
  results.push(await scenario('default motion', {}));
  results.push(await scenario('OS prefers-reduced-motion', { media: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }));
  results.push(await scenario('in-app reduced motion', { inAppReduced: true }));
  const label = process.env.PROBE_LABEL || 'current';
  const out = path.join(__dirname, `results_r002_07_reduced_motion_probe_${label}.json`);
  fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), label, assets: process.env.PROBE_ASSETS || 'app/src/main/assets', results }, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
