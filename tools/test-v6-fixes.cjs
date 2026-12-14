'use strict';
/**
 * C006-14 / V5-05 / V5-06 / Audit 003 Regression Suite
 * Verifies:
 *  1. Zero unsolicited legal-arrow highlighting (.breakthrough) on moves or after Undo
 *  2. Idempotent Hint counting per board state serial (2nd click explains without double-counting)
 *  3. Back/Done after Victory never strands the player without Next puzzle and never duplicates XP
 *  4. Long-press respects book.prefs.haptic toggle
 *  5. Non-debug release builds hide sandbox mock purchase/ad-consent/cloud controls in Settings
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { launch } = require('../research/lib/cdp.cjs');

describe('V6 surgical gameplay, hint, haptic & release-isolation fixes', () => {
  it('enforces explicit-only hints, idempotent hint count, victory back recovery, haptic guard, and release sandbox hiding', async () => {
    const b = await launch({ width: 390, height: 800, scale: 1, mobile: true });
    try {
      // The default Cube campaign has no SVG arrows. Exercise Classic explicitly.
      await b.wait('typeof load === "function" && typeof book !== "undefined"');
      await b.js('close(); book.mode = "classic"; load(0);');
      await b.wait('document.querySelectorAll("#board [role=button]").length === 4');

      // 1. Removing arrow 0 without clicking Hint must NOT highlight any arrow with .breakthrough
      await b.js('book.prefs.reduced = true; act(0);');
      const afterMove = await b.js('({ bt: svg.querySelectorAll(".breakthrough").length, hintsUsed: book.mastery.hintsUsed })');
      assert.equal(afterMove.bt, 0, 'Expected zero unsolicited .breakthrough highlights after normal move');
      assert.equal(afterMove.hintsUsed, 0);

      // Undo must also leave zero .breakthrough highlights
      await b.js('by("undo").click();');
      const afterUndo = await b.js('svg.querySelectorAll(".breakthrough").length');
      assert.equal(afterUndo, 0, 'Expected zero .breakthrough highlights after Undo');

      // 2. Clicking Hint twice on the same board state serial must count only once while showing explanation on 2nd tap
      await b.js('by("hint").click();');
      const h1 = await b.js('({ used: book.mastery.hintsUsed, bh: boardHints, msg: by("message").textContent, ray: !!svg.querySelector(".ray-guide") })');
      assert.equal(h1.used, 1);
      assert.equal(h1.bh, 1);
      assert.equal(h1.ray, true);
      await b.js('by("hint").click();');
      const h2 = await b.js('({ used: book.mastery.hintsUsed, bh: boardHints, msg: by("message").textContent })');
      assert.equal(h2.used, 1, 'Repeated Hint on same board state must not double-count hintsUsed');
      assert.equal(h2.bh, 1, 'Repeated Hint on same board state must not double-count boardHints');
      assert.notEqual(h2.msg, h1.msg, '2nd Hint tap should still show expanded explanation');

      // After making a move, a new Hint counts as 2
      await b.js('act(0); by("hint").click();');
      assert.equal(await b.js('book.mastery.hintsUsed'), 2);
      await b.js('by("undo").click();');

      // 3. Long-press haptic must respect book.prefs.haptic (via real CDP mousePressed/mouseReleased)
      const [hx, hy] = await b.js(`(() => {
        window.__hapticCalls = [];
        window.DeviceFeedback = {
          haptic: k => window.__hapticCalls.push(k),
          hasVibrator: () => true,
          isDebugBuild: () => false
        };
        book.prefs.haptic = false;
        const p = svg.createSVGPoint();
        [p.x, p.y] = point(board.arrows[0].at(-1));
        const t = p.matrixTransform(svg.getScreenCTM());
        return [t.x, t.y];
      })()`);
      await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hx, y: hy, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 450));
      await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hx, y: hy, button: 'left', clickCount: 1 });
      assert.deepEqual(await b.js('window.__hapticCalls'), [], 'Long-press must not trigger haptics when book.prefs.haptic is false');

      await b.js('book.prefs.haptic = true;');
      await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hx, y: hy, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 450));
      await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hx, y: hy, button: 'left', clickCount: 1 });
      assert.deepEqual(await b.js('window.__hapticCalls'), ['light'], 'Long-press should trigger light haptic when enabled');
      await b.js('book.prefs.haptic = false;');

      // 4. Release-build isolation: isDebugBuild() === false must hide sandbox shop/ad-consent/cloud buttons in Settings
      await b.js('by("settings").click();');
      const relSettings = await b.js('sheet.textContent');
      assert.equal(relSettings.includes('Shop & Sandbox Purchases'), false, 'Release build must hide Shop & Sandbox Purchases');
      assert.equal(relSettings.includes('Ad consent (sandbox)'), false, 'Release build must hide Ad consent (sandbox)');
      assert.equal(relSettings.includes('Cloud & Leaderboard Status'), false, 'Release build must hide nonfunctional Cloud & Leaderboard Status');
      await b.js('[...sheet.querySelectorAll("button")].find(x => x.textContent === "Done").click();');

      // In debug build (isDebugBuild() === true), sandbox controls remain accessible for QA
      await b.js('window.DeviceFeedback.isDebugBuild = () => true; by("settings").click();');
      const dbgSettings = await b.js('sheet.textContent');
      assert.equal(dbgSettings.includes('Shop & Sandbox Purchases'), true, 'Debug build should retain sandbox QA screen');
      await b.js('[...sheet.querySelectorAll("button")].find(x => x.textContent === "Done").click();');

      // 5. Clearing Puzzle 1 + Back/Settings must never strand player without Next puzzle and never duplicate XP
      await b.js('for (const id of LEVELS[0].solution) act(id);');
      await b.wait('sheet.open && by("sheetTitle")?.textContent === "Board cleared"');
      const xpWon = await b.js('book.xp');
      await b.js('window.atlasBack();');
      const afterBack = await b.js('({ open: sheet.open, title: by("sheetTitle")?.textContent, hasNext: [...sheet.querySelectorAll("button")].some(x => x.textContent === "Next puzzle"), xp: book.xp })');
      assert.equal(afterBack.open, true, 'Victory sheet must remain reachable after Back so player is never stranded');
      assert.equal(afterBack.hasNext, true, 'Next puzzle action must remain visible');
      assert.equal(afterBack.xp, xpWon, 'XP must not duplicate when victory sheet re-displays');

      assert.deepEqual(b.errors, []);
    } finally {
      await b.close();
    }
  });
});
