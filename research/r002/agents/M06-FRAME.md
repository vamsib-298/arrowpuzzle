# M06-FRAME — R002-06b: frame-rate, stall, interruption and reduced-motion determinism

> **Evidence type: desktop headless Microsoft Edge (Chromium, CDP) running the real `app/src/main/assets/*.js`, with an
> injected virtual clock. This is NOT Android WebView runtime evidence.** Nothing here was measured on a Galaxy A54 or any phone;
> "120 Hz" means a simulated vsync period of 8.333 ms.

## Question
Arrow Atlas plays a 360 ms escape animation for each removed arrow. Does the *game result* depend on how that animation is
driven? On a real phone the frame rate varies (30/60/90/120 Hz; the A54 runs at 120 Hz), frames jitter and drop, the main
thread stalls (GC, layout), the app is backgrounded mid-animation, players tap or undo while ghosts are still flying, and
some players turn on reduced motion. For the same taps, the final board, lives, move history, saved profile (wins, XP,
mastery, ledger) and number of win callbacks must not change. R002-06 already checked the curve maths
(`research/r002/r002_06_motion.cjs`); that work is not repeated here. This task checks runtime determinism only.

## Method
**Timing model in the code (read from `game.js`; nothing changed):**
- Flight animation (`startFlight`, game.js L878-920) is **time-based, not frame-count-based**, and has **no dt clamp**:
  `const start = performance.now();` (L894), then each frame `const frac = Math.min(1, (now - f.start) / 360);` (L900),
  `const ease = frac * frac * frac * (2 - frac);` (L903), and `f.ghost.setAttribute('d', shape(f.travel(f.distance * ease)))` (L904).
  The flight ends at the first rAF whose timestamp is at least `start + 360`. There is **no lower clamp**, so a rAF
  timestamp earlier than `start` gives a negative `frac`.
- **Game state is committed before any animation starts.** `act()` (L922-999) calls `command()`, which calls `dispatchGame`,
  then `save()` and `render()`. Only after that does it run
  `if (r.event === 'removed' && !book.prefs.reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches) startFlight(...) else terminal();` (L993-998).
- A win is written to the profile **at tap time**: `save()` (L279-323) sets `book.wins[...]`, runs
  `grantReward('win:'+winKey)` (idempotent) and `mastery.solved++` on the first win. `celebrateQuarter(4)` fires
  `haptic('won')` at tap time (L213). The "Board cleared" modal (`terminal()`, L1034, guarded by `terminalSerial === state.serial`)
  opens only after the last flight ends with motion on, and immediately with reduced motion.
- `undo()` (L1021) calls `stopMotion()` and then `command('undo')`. `engine.js` L144 allows undo whenever
  `!s.paused && s.history.length`, **including when the game is already won**. `render()` L750 sets
  `by('undo').disabled = !state.history.length` (also not won-aware).
- Pointer input (L1603-1675) reads **`performance.now()` at handler time**, not `e.timeStamp`:
  - gesture start: L1607.
  - tap-vs-mark threshold of 550 ms: L1671.
  - 300 ms duplicate-tap debounce: L1672-1673.
  - long-press `setTimeout(...,380)` sets `longPressTriggered`.
- Other timing-related paths:
  - Visibility (L1541-1551): `atlasPause` runs `stopMotion`, `save` and `pause()`. `pause()` calls `terminal()` if the game is already won.
  - Region pulse: `setTimeout(...,0)` at L982.
  - Confetti finale only `if (pendingFinale && motionAllowed() && !document.hidden)` (L1049).

**Harness (`research/r002/r002_06b_frames.cjs`):**
- An `initScript`, run before any page script, replaces `performance.now`, `Date.now` (EPOCH 2026-11-28T12:00Z plus virtual ms),
  `requestAnimationFrame`/`cancelAnimationFrame`, `setTimeout`/`setInterval`/`clear*` (an ordered queue keyed by due time, then id),
  and the getters `Document.prototype.hidden`/`visibilityState`. It also seeds `Math.random` (mulberry32 20261128) and
  stubs `DeviceFeedback.haptic` to log events.
- The vsync grid is `anchor + k*period`, with anchor 200.25 ms so integer-millisecond input never ties with a frame.
- Jitter is `period*(1 + j*(2u-1))` with a seeded PRNG, plus a frame-drop probability. "Lag" passes the rAF callback
  `vsync - lag`, i.e. a frame timestamp earlier than handler time, as Chromium does with rAF-aligned input.
- Board: level index 22 (n=8, 9 arrows). The greedy solve order `6,3,1,8,0,7,4,5,2` and the blocked arrow `0` are computed in
  Node from `levels.js` and `engine.js`.
- Every tap is a **real CDP `Input.dispatchMouseEvent`** press/release (50 ms hold) at a point that `resolveTouch` maps to the
  target arrow. Undo and Resume are real clicks at the button's centre. Hidden and shown are simulated by flipping `hidden` and
  dispatching `visibilitychange`; rAF is paused while hidden.
- Stall model: from `at` to `at+ms` nothing runs. Input queued during the stall is delivered at the end. The default order is
  input-first (Chromium prioritises input). The alternatives are `timers-first` (overdue timers run first) and `frame-first`
  (one rAF runs first).
- Logged by wrapping globals: `act`, `command`, `terminal`, `panel`, `startFlight`, `stopMotion`, `celebrateQuarter`, `sound`,
  `save`, plus `Touch.prepareTravel`, which records every flight's per-frame travel distance and its final geometry (rounded to 1e-6).
- Each scenario gets a fresh navigation with `localStorage` cleared. The snapshot covers:
  - game state and `cmdLog`;
  - the book (wins, XP, ledger keys, mastery, achievements, session);
  - **normalised storage**, which drops only `schemaDigest`, `saveGeneration`, ledger/achievement `ts` and prefs;
  - the UI text and the SVG DOM attributes.
- Comparisons against the hz60 baseline:
  - game key: status, live, lives, history, wins, xp, ledger keys, mastery, achievements, attempts, highestQuarter;
  - normalised storage;
  - `cmdLog` without pause/resume;
  - event order;
  - final and mid DOM;
  - exactly-once win callbacks: "Board cleared" panel, `haptic('won')`, `celebrateQuarter(4)`, and the `win:` ledger key;
  - final ghost geometry per arrow.
- Main tap timeline (ms):
  - blocked arrow at 1000;
  - o0 at 1400, then o1 at 1520 during o0's flight;
  - **undo at 1640 while two ghosts are flying**;
  - o1 again at 1940, then o2-o4 every 250 ms (overlapping flights);
  - snapshot "mid" at 3290;
  - o5-o8 every 250 ms, with o8 (the winning tap) at 4140;
  - end at 6700.
- Probes:
  - **P1**: tap o0-o7, tap o8 (release R=4650), then undo at R+d.
  - **P2**: two deliberate taps on the blocked arrow 350 ms apart.
  - **P3**: a quick tap (80 ms hold) on a free arrow, without and with a stall.
- Cost is O(scenarios × virtual-ms). 44 scenarios took 202.7 s of wall time.

Assumptions and limits:
- CSS animations run on real time; only DOM attributes are compared, not computed style.
- Timers keep running while hidden (real Chromium throttles them; `atlasPause` stops the game timer anyway).
- Input is `pointerType: mouse`, not touch.
- `e.timeStamp` is real time, not virtual time, so the proposed `e.timeStamp` fix cannot be exercised by this harness as is.

## Commands run
All commands were run from `C:\Users\91961\Gopi\arrowpuzzle`:
1. `node --check research\r002\r002_06b_frames.cjs` → exit 0.
2. Browser run 1/3 (smoke, 9 scenarios, no JSON written): `$env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"; $env:FRAMES_ONLY="hz60,hz120-stall500,hz60-hidden-mid,hz60-hidden-win,hz60-reduced-media,sweep-hz90-d362,sweep-hz60-d362,double-tap-stall600,quick-tap-stall500-timers-first"; node .work\swarm\slot.cjs browser --tag M06-FRAME --timeout 20 -- node research\r002\r002_06b_frames.cjs`
   → `[slot] browser released by M06-FRAME; exit=0; seconds=95.3`, harnessErrors=0. Its results matched run 2 for the same scenarios.
3. Browser run 2/3 (full, 44 scenarios, writes JSON): the same command with `FRAMES_ONLY` removed
   → `[slot] browser released by M06-FRAME; exit=0; seconds=213.5`. Log: `.work\swarm\logs\browser-M06-FRAME-2026-11-28T13-11-30-515Z.log`.
4. A read-only Node one-off that prints fields from `results_r002_06b_frames.json`, quoted below → exit 0.
5. A read-only Node one-off that checks every scenario for harness, page and callback errors → exit 0, output `scenarios 44 withErrors []`.

Run 3 was not used. To reproduce, run command 3.

## Key output (run 2, quoted exactly)
```
R002-06b frames: level 22 n=8 arrows=9 order=6,3,1,8,0,7,4,5,2 blocked=0 scenarios=44 harnessErrors=0 wall=202713ms
MAIN name | status live lives xp | win(panel,haptic,q4,ledger) | acts✓ game= store= cmd= seq= dom= mid= | flights done maxLatTs minFirstFrac minD mono | frames dropped | errs
hz30 | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 376.917 0.028 0.023 Y | 74 0 | 0+0
hz60 | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 360.25 0.001 0 Y | 146 0 | 0+0 | reload: Board cleared bookUnchanged=true
hz90 | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 365.806 0.013 0.002 Y | 218 0 | 0+0
hz120 | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 360.25 0.001 0 Y | 291 0 | 0+0
hz60-jitter | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 371.756 0.006 0 Y | 133 38 | 0+0
hz120-jitter | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 367.483 0.002 0 Y | 268 88 | 0+0
hz60-lag5 | won 0 2 40 | 1,1,1,1 | Y Y Y Y Y Y Y | 10 4 371.917 -0.013 -0.002 Y | 148 0 | 0+0
hz120-stall500 | won 0 2 40 | 1,1,1,1 | Y Y Y Y - Y - | 10 4 360.25 0.001 0 Y | 270 0 | 0+0
hz120-stall2000 | won 0 2 40 | 1,1,1,1 | Y Y Y Y - Y - | 10 3 365.25 0.001 0 Y | 133 0 | 0+0
hz60-hidden-mid | won 0 2 40 | 1,1,1,1 | Y Y Y Y - Y - | 10 4 360.25 0.001 0 Y | 140 0 | 0+0
hz60-hidden-win | won 0 2 40 | 1,1,1,1 | Y Y Y Y - Y - | 10 3 360.25 0.001 0 Y | 130 0 | 0+0
hz60-reduced-pref | won 0 2 40 | 1,1,1,1 | Y Y Y Y - - - | 0 0 0 null null Y | 0 0 | 0+0
hz60-reduced-media | won 0 2 40 | 1,1,1,1 | Y Y Y Y - - - | 0 0 0 null null Y | 0 0 | 0+0
hz30-reduced-media-stall500 | won 0 2 40 | 1,1,1,1 | Y Y Y Y - - - | 0 0 0 null null Y | 0 0 | 0+0
reduced runs agree: dom=true seq=true; flight geometry: arrows=9 identical=true
sweep-hz30-d375 | null | undone playing 1 8 | 1 40 1 | null 0 undo | true
sweep-hz30-d395 | 383.583 | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
sweep-hz60-d362 | null | undone playing 1 8 | 1 40 1 | null 0 undo | true
sweep-hz60-d375 | 366.917 | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
sweep-hz90-d362 | 361.361 | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
sweep-hz120-d362 | null | undone playing 1 8 | 1 40 1 | null 0 undo | true
sweep-hz120-d375 | 366.917 | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
sweep-reduced-media-hz60-d100 | null | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
sweep-hz120-stall500-input-first | null | undone playing 1 8 | 1 40 1 | null 0 undo | true
sweep-hz120-stall500-frame-first | 600 | undo-blocked won 0 9 | 1 40 1 | Board cleared 1 sheet | false
P2 double-tap-normal: lives=1 acts=2 pointerdowns=2
P2 double-tap-stall600: lives=2 acts=1 pointerdowns=2
P3 quick-tap-normal: acts=1 live=8 hapticLight=0 message="Arrow 7 escaped."
P3 quick-tap-stall500-input-first: acts=1 live=8 hapticLight=0 message="Arrow 7 escaped."
P3 quick-tap-stall500-timers-first: acts=0 live=9 hapticLight=1 message="Arrow 7, right, row 1, column 8. Tap to try its exit."
P3 quick-tap-stall2000: acts=0 live=9 hapticLight=0 message="Arrow 7, right, row 1, column 8. Tap to try its exit."
```
The block above is an excerpt; the full output is in the slot log and the JSON. From the follow-up one-off (command 4):
```
hz60-hidden-win ... panels [[4290,"Board cleared"]] ... ledgerTs {"win:classic/22":4190,"ach:first_clear":4190}
undone ui {"sheetOpen":false,"sheetTitle":null,"remaining":"1 of 9 arrows left",...,"message":"Last attempt undone.",...} ledger ["ach:first_clear","win:classic/22"] mastery {"solved":1,...}
hidden-win ev [[4190,"command",["attempt",2,"removed"]],[4290,"visibility","hide"],[4290,"stopMotion",1],[4290,"stopMotion",0],[4290,"command",["pause",null,"ignored"]],[4290,"terminal","won"],[4290,"panel","Board cleared"],[5290,"visibility","show"]]
lag first calls [[1450.25,1445.25,-0.0023492149833280345],[1466.9166666666667,1461.9166666666667,0.036241190511400075]] start 1450
```

## Results table
| Check (14 main scenarios: 30/60/90/120 Hz, jitter+drops ×2, lag 5 ms, stall 0.5 s/2 s, hidden mid-flight, hidden during win flight, reduced pref, reduced media, reduced+stall) | Result |
|---|---|
| Final game key, normalised saved profile, `cmdLog` (excluding pause/resume) equal to hz60 | **14/14 equal** |
| Act sequence equals the planned taps (10 acts, including re-tap after undo) | 14/14 |
| Win callbacks: "Board cleared" panel / `haptic('won')` / `celebrateQuarter(4)` / `win:` ledger entry | **exactly 1 each in 14/14** |
| Event order equal to baseline (plain-motion runs: 30/60/90/120 Hz, both jitter runs, lag5) | 7/7 equal |
| Final SVG DOM equal to baseline (all motion runs) / mid-game DOM (plain-motion runs) | 11/11 / 7/7 |
| Reduced-motion runs agree with each other (DOM and event order) | yes; they differ from motion runs only by the region-pulse rect (`pulses` 0 vs 1) |
| Final ghost geometry per arrow across every run that completed that flight | 9 arrows, 1 geometry each |
| Ghost progress monotonic per flight | yes, all runs |
| Reload after win (hz60): panel shown again, wins/XP/ledger/mastery unchanged | yes (`bookUnchanged=true`) |
| Page errors / callback errors | 0 / 0 in all 44 scenarios |
| Win flight completion latency after release (P1 sweep; grid phase as built) | 30 Hz 383.583, 60 Hz 366.917, 90 Hz 361.361, 120 Hz 366.917 ms |
| **P1 undo after the winning tap** | Outcome depends on frame rate. At d=362 the undo goes through at 30/60/120 Hz but is blocked at 90 Hz; at d=375 it goes through only at 30 Hz. With reduced motion it is always blocked (d=100, 450). After a 500 ms stall the result depends on scheduling order (input-first: undone; frame-first: blocked) |
| **P2 two deliberate taps 350 ms apart on a blocked arrow** | normal: 2 attempts, lives 1; after a 600 ms stall: second tap dropped, lives 2 |
| **P3 quick tap (80 ms)** | normal and 500 ms stall input-first: removed. 500 ms stall timers-first and 2 s stall: the tap becomes a "mark" (long-press path) and nothing is removed |

## Failures / negative results
- **Core determinism held.** Frame rate, jitter, dropped frames, lagging rAF timestamps, 0.5 s and 2 s stalls, hiding mid-flight,
  undo and taps during escape animations, and reduced motion (pref or media) did not change the final state, the saved profile
  or the win-callback count. The design that makes this true is that state and save happen before animation (L989-997).
- **F1 (P1) is real and frame-rate dependent.** If undo lands while the winning ghost is still flying (before the first frame
  at or after `start+360`), the undo succeeds. The board is then "playing" with 1 arrow left, but the profile already records the win:
  `wins` contains `classic/22`, XP is 40, `mastery.solved` is 1, and `haptic('won')` has fired. The "Board cleared" panel never
  appears (`panels 0`). If the same undo lands one frame later, the modal blocks it.
  - Window length = 360 ms + time to the next frame. On this grid that is 361-384 ms depending on Hz; on a real device it also
    depends on frame phase and jank.
  - With reduced motion the window is 0, because the modal opens immediately.
  - Re-winning after such an undo was **not tested**. By code reading, `grantReward` is idempotent and `firstWin` is false, so
    there would be no double XP; `highestQuarter` is not reset by undo, so no second `celebrateQuarter(4)` would fire.
- **F2 (P2/P3) is real under stalls.** The debounce and the tap/long-press classification use time at handling, so a ≥0.3-0.55 s
  main-thread stall merges or re-classifies taps the player made at distinct times.
- **Info: the first frame can be slightly behind start.** With a rAF timestamp earlier than handler time (lag 5 ms), the first frame
  uses `frac=-0.013` and travel `-0.0023` px, i.e. a tiny backward extrapolation. It is invisible and harmless.
- **Info: backgrounding during the winning flight skips the confetti.** `hz60-hidden-win` opens "Board cleared" while hidden
  (at 4290, through `pause()` → `terminal()`), so the confetti finale is skipped (L1049 `!document.hidden`). The panel is still shown
  exactly once. This is a UI-only difference.
- **Only 4 of 10 flights complete in the main run, by design.** A new escape whose cells overlap an in-flight ghost removes it (L882-887),
  and undo stops all flights. This is identical across runs.
- **Not covered:**
  - Android WebView or a real A54;
  - touch `pointerType` and multi-touch;
  - the keyboard `u` path;
  - timeattack / daily / endless modes;
  - real Chromium timer throttling while hidden;
  - verification of the proposed fixes, because patched `game.js` is not ours to serve.

## Verdict
- **ACCEPT, with evidence, for the core claim.** For identical taps, game state, saved profile, event order, final DOM and win
  callbacks (exactly once) are independent of frame rate (30-120 Hz), jitter/drops, stalls, hiding and reduced motion: 14/14 scenarios equal.
- **REJECT the stronger claim that gameplay is fully timing-independent.** F1 (undo after win depends on whether a frame has completed
  the winning flight) and F2 (tap debounce and classification depend on stall length and order) need `game.js` changes by its owner.

## Lifecycle stage reached
BENCHMARKED on desktop headless Edge with a virtual clock. Not RUNTIME_VERIFIED on Android.

## Findings
| ID | Sev | File:line | Problem (input -> wrong outcome) | Status | Test |
|---|---|---|---|---|---|
| F1 | P2 | app/src/main/assets/game.js:1021 (`undo`), :750 (undo enabled), engine.js:144 (undo allowed when won) | Winning tap, then Undo within ~361-384 ms (motion on; exact window depends on Hz/phase/jank) -> board back to `playing` with 1 arrow, but profile keeps `wins[classic/22]`, XP 40, `mastery.solved` 1, `haptic('won')` already fired, and "Board cleared" never shows. One frame later the same input is blocked by the modal. With reduced motion it is never possible. | Open (fix proposed) | `sweep-hz*-d*`, `sweep-hz120-stall500-*` in r002_06b_frames.cjs |
| F2 | P3 | game.js:1607, :1671-1673 (and the 380 ms long-press timer) | A main-thread stall of ≥~0.3 s: (a) two deliberate taps 350 ms apart -> second dropped (lives 2 instead of 1); (b) an 80 ms tap -> treated as long-press "mark" after a 2 s stall, or after 0.5 s if timers run before queued input. | Open (fix proposed, not verified) | `double-tap-*`, `quick-tap-*` |
| F3 | P3 (info) | game.js:900 | rAF timestamp earlier than `start` -> `frac` < 0 -> backward extrapolation of about 0.002 px on the first frame | Open (optional) | `hz60-lag5` |

## Needs other owner
Owner: `app/src/main/assets/game.js`. None of these changes have been verified by me.

1. **F1.** Make undo unavailable once the board is won. This matches reduced-motion behaviour, where the modal always blocks it.
   ```diff
   @@ game.js:1021
   -function undo() { stopMotion(); lastTap = null; command('undo'); ...
   +function undo() { if (Engine.status(state) === 'won') return; stopMotion(); lastTap = null; command('undo'); ...
   @@ game.js:750
   -  by('undo').disabled = !state.history.length;
   +  by('undo').disabled = !state.history.length || Engine.status(state) === 'won';
   ```
   - The "Out of lives" panel's "Undo last attempt" (status `lost`) is unaffected.
   - Leave `engine.js:144` alone, because there is Kotlin parity.
   - Re-test: in the P1 sweep every row should become `undo-blocked`, and `profileWon&boardPlaying` should be `false`.
2. **F2.** Use event time rather than handling time for tap timing. `e.timeStamp` shares `performance.now()`'s time origin in Chromium.
   ```diff
   @@ game.js:1607
   -    gesture = { origin: p, last: p, moved: false, start: performance.now() };
   +    gesture = { origin: p, last: p, moved: false, start: e.timeStamp };
   @@ game.js:1671-1673
   -  } else if (hit >= 0 && !longPressTriggered && performance.now() - g.start < 550) {
   -    const now = performance.now(), pt = { x: e.clientX, y: e.clientY };
   +  } else if (hit >= 0 && (!longPressTriggered || e.timeStamp - g.start < 380) && e.timeStamp - g.start < 550) {
   +    const now = e.timeStamp, pt = { x: e.clientX, y: e.clientY };
   ```
   - The `< 380` clause undoes a long-press that the timer fired late, after a stall.
   - To test it, the harness would need to map CDP `timestamp` to the virtual clock.
3. **F3 (optional).** Change game.js:900 to `const frac = Math.min(1, Math.max(0, (now - f.start) / 360));`.

## Literature used
- None fetched for this task. The evidence is code reading plus my own runs.
- The curve maths is taken from R002-06 (`research/r002/r002_06_motion.cjs`), as instructed, and was not re-derived.
- The statements "Chromium prioritises input over timers" and "`e.timeStamp` shares the time origin of `performance.now()`" are
  background knowledge and were **not source-verified in this task**. Because of that, both stall orders were tested rather than assuming one.
