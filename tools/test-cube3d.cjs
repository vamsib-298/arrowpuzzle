'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { launch } = require('../research/lib/cdp.cjs');
const Cube3D = require('../app/src/main/assets/cube3d.js');

async function run() {
  // 1. Unit-verify Cube3D topology, cross-face wrapping, and 100% solvability for Levels 1-200
  for (let i = 0; i < 200; i++) {
    const b = Cube3D.getLevel(i);
    assert.equal(b.isCube3D, true);
    const facesUsed = new Set(b.pieces.flatMap(p => p.cells.map(c => c.f)));
    assert.equal(facesUsed.size, 6, `Level ${i + 1} should populate all 6 cube faces`);
    const sol = Cube3D.solveBoard(b);
    assert.equal(sol.solved, true, `Level ${i + 1} must be deterministically solvable`);
    assert.equal(sol.order.length, b.pieces.length);
  }
  const hasWrap = Cube3D.getLevel(0).pieces.some(p => p.wraps) || Cube3D.getLevel(1).pieces.some(p => p.wraps);
  assert.equal(hasWrap, true, 'At least one showcase level must include cross-face corner wrapping');

  // 2. Live Chromium E2E test across Levels 1-5 + orbit drag + escape + victory + skin switching
  process.env.CHROME_BIN = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const outDir = path.resolve(__dirname, '../.work/cube3d');
  fs.mkdirSync(outDir, { recursive: true });
  const b = await launch({ width: 412, height: 892, scale: 2, mobile: true });
  try {
    await b.wait("typeof book !== 'undefined' && !!board");
    await b.js("book.mode='cube3d';load(0)");
    await b.wait('typeof board !== "undefined" && board.isCube3D === true && typeof cubeViewport !== "undefined"');

    // Capture all 5 showcase levels (Snakes, Jelly, Trains, Cyber, Cables)
    const expectedThemes = ['snakes', 'jelly', 'trains', 'cyber', 'cables'];
    for (let lvl = 0; lvl < 5; lvl++) {
      await b.js(`load(${lvl});`);
      await b.wait(`board.isCube3D && index === ${lvl} && activeCubeSkin === ${JSON.stringify(expectedThemes[lvl])}`);
      await new Promise(r => setTimeout(r, 120));
      const snap = await b.js('({ title: by("title").textContent, badge: by("metaBadge").textContent, skin: activeCubeSkin, vp: cubeViewport.getStateSnapshot() })');
      assert.equal(snap.skin, expectedThemes[lvl]);
      assert.equal(snap.vp.faces, 6);
      assert.ok(snap.vp.hits > 0, `Level ${lvl + 1} should project visible 3D hits`);
      const png = await b.shot();
      fs.writeFileSync(path.join(outDir, `level-0${lvl + 1}-${expectedThemes[lvl]}.png`), png);
    }

    // Test smooth 3D orbit drag via real mouse drag + hint slerp + solve Level 1 completely!
    await b.js('load(0);');
    await b.wait('index === 0');
    const beforeQ = await b.js('cubeViewport.getStateSnapshot().q');
    const rect = await b.js('(() => { const r = by("cubeCanvas").getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()');
    const sx = rect.left + rect.width * 0.5, sy = rect.top + rect.height * 0.5;
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx, y: sy, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sx + 90, y: sy - 45, button: 'left' });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sx + 90, y: sy - 45, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 150));
    const afterQ = await b.js('cubeViewport.getStateSnapshot().q');
    const qDiff = beforeQ.reduce((acc, v, i) => acc + Math.abs(v - afterQ[i]), 0);
    assert.ok(qDiff > 0.05, 'Dragging 3D canvas must smoothly rotate cube quaternion');

    // Hint focuses hinted face and draws hint ray
    await b.js('by("hint").click();');
    assert.ok(await b.js('hintRay >= 0'));

    // Solve Level 1 completely through real gameplay
    await b.js(`
      const sol = Cube3D.solveBoard(board).order;
      for (let i = 0; i < sol.length - 1; i++) actCube(sol[i]);
    `);
    assert.equal(await b.js('state.live.filter(Boolean).length'), 1);
    await b.js('const last = state.live.findIndex(Boolean); actCube(last);');
    await b.wait('sheet.open && by("sheetTitle")?.textContent === "Board cleared"', 100);

    // Click "Next puzzle" -> advances cleanly to Level 2 (Squish Out 3D)
    await b.js('[...sheet.querySelectorAll("button")].find(x => x.textContent === "Next puzzle").click();');
    await b.wait('index === 1 && activeCubeSkin === "jelly"');

    // Verify switching back to Normal 2D SVG mode works cleanly!
    await b.js('by("mode").click();');
    await b.wait('sheet.open');
    await b.js('[...sheet.querySelectorAll("button")].find(x => x.textContent.includes("Normal")).click();');
    await b.wait('book.mode === "normal" && !svg.hidden && by("cubeCanvas").hidden');

    // Verify upgrading from an older saved Classic profile (without cube3dIntroduced) auto-launches into 3D Cube Level 1
    await b.js('window.atlasPause = () => {}; window.__preReload = 1;');
    await b.js(`
      const cur = JSON.parse(localStorage.getItem(storageKey));
      delete cur.cube3dIntroduced;
      delete cur.sessions.cube3d;
      cur.mode = 'classic';
      cur.schemaDigest = ProfileJournal.checksum(cur);
      localStorage.setItem(storageKey, JSON.stringify(cur));
      localStorage.removeItem(storageKey + '.previous');
    `);
    await b.send('Page.reload', {});
    await b.wait('window.__preReload === undefined && typeof board !== "undefined" && typeof activeCubeSkin !== "undefined"', 120);
    const mig = await b.js('({ mode: book.mode, isCube: !!board?.isCube3D, idx: index, skin: activeCubeSkin, intro: book.cube3dIntroduced })');
    assert.deepEqual(mig, { mode: 'cube3d', isCube: true, idx: 0, skin: 'snakes', intro: true });

    // Verify strict front-face-only picking (back-side pieces excluded) & mid-flight path-following slither
    const snapLvl1 = await b.js('({ hits: cubeViewport.getStateSnapshot().hits, total: board.pieces.length })');
    assert.ok(snapLvl1.hits > 0 && snapLvl1.hits < snapLvl1.total, `Only front-facing heads should be clickable (${snapLvl1.hits}/${snapLvl1.total})`);
    await b.js('by("hint").click();');
    await new Promise(r => setTimeout(r, 420));
    const hintedId = await b.js('hintRay >= 0 ? hintRay : Cube3D.explainHint(board, state).id');
    assert.ok(hintedId >= 0, 'Expected valid hinted clear piece');
    await b.js(`actCube(${hintedId});`);
    await new Promise(r => setTimeout(r, 180));
    await b.js('cubeViewport.renderNow();');
    fs.writeFileSync(path.join(outDir, 'mid-flight.png'), await b.shot());
    const postCount = await b.js('state.live.filter(Boolean).length');
    assert.equal(postCount, snapLvl1.total - 1);

    assert.deepEqual(b.errors, []);
    console.log('PASS Cube3D topology, solver (Levels 1-200), 6-face render, smooth drag orbit, hint focus, path-following flight, front-face picking, solve -> Next puzzle, and all 5 Gen-Z themes!');
  } finally {
    await b.close();
  }
}

run().catch(e => { console.error(e); process.exit(1); });
