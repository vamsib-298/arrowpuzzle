# G07-PERF: SVG board rendering performance and reusable graphics/motion primitives (R002-07)

Agent: G07-PERF. Date: 2026-11-28 (run 18:19-18:26 IST). Production files were not modified.
Own files: `research\r002\r002_07_render_perf.cjs`, `research\r002\results_r002_07_render_perf.json`, this report.

**This is desktop evidence only.** It was measured in headless Microsoft Edge 158 (Chromium) with mobile emulation and CPU
throttling. The Android agents measure Android WebView frame timing. CPU throttling is only a crude proxy for a mid-range phone.

## Question

Does the SVG board (game.js `drawBoard`/`render`/`startFlight`) cost enough per tap, per escape animation or at cold start
to justify a change? If it does:
- Which cost is largest?
- Does one of at most 2 cheap alternatives measurably reduce it?
- Do the data justify shared primitives (an analytic tween helper, a path-geometry helper)?

For Arrow Atlas this matters because the escape animation and the response to a tap are the core feel of the game.

## Method

Code read (read-only, working-tree line numbers; the working tree has other agents' uncommitted edits on top of HEAD `c7cf9c8`):
- **game.js `drawBoard` L639-715.** On every call it removes every `g[role=button]` and `.ray-guide`. It then recreates one `<g>`
  per live arrow (a `path`, an optional `text` badge, and `keydown` + `click` listeners). `render()` (L717) calls it from
  every `act()` (L922-998).
- **Cached parts.** `ensureStaticGrid` caches the dot grid. `getArrowGeom` caches path strings in `shapeCache`.
- **`startFlight` (~L878-920).** It appends one ghost path. Each rAF frame sets `d = shape(travel(dist * ease(u)))`,
  where `u` = elapsed/360 ms and `ease = 2u^3 - u^4`. The tween is already analytic in elapsed time.
- **`getTouchIndex` (L1568).** It rebuilds `Touch.buildIndex` after every removal.
- **`save()`.** It calls `persist()` and writes localStorage on every tap.
- **style.css paint effects:**
  - `drop-shadow` filters on `.ink.preview`, `.ink.signal` and `.ink.breakthrough` only (L81-83);
  - keyframes `recoil-nudge` 0.22 s and `region-glow` 0.55 s (L91-94);
  - the progress `width` transition (L31).
  - There are no gradients and no blur outside these filters.
  - Themes change only CSS custom properties (colours).

Benchmark (`r002_07_render_perf.cjs`):
- **Browser.** `research\lib\cdp.cjs launch({width:412,height:915,scale:2.625,mobile:true})`, which is headless Edge with
  `--disable-gpu` (software raster).
- **CPU throttling.** `Emulation.setCPUThrottlingRate` 1x, 4x and 6x. It slows the renderer main thread only.
- **Levels (deterministic, from levels.js):**
  - LARGE = index 989 (n 15, 26 arrows, 131 cells). It has the most arrows; ties are broken by n, then cells, then index.
  - TYPICAL = index 520 (n 12, 18 arrows, 65 cells). Its arrows and n equal the median arrows (18) and median n (12),
    and it is the nearest such level to index 500.
- **Taps.** Real input via CDP `Input.dispatchMouseEvent`, aimed 4 units back from the arrow head. The order is
  `Engine.solve(board).order`, preceded by 1 null tap (control, above the board) and 1 blocked tap. Every hit was
  checked against the command log (`hitOk`).
- **Per-tap metrics:**
  - **Function costs.** In-page wrappers time the global functions `act`, `render`, `drawBoard`, `save`, `persist`,
    `startFlight`, `resolveTouch`, `getTouchIndex`, `shape` and the pointer handlers. Times are inclusive.
  - **Windows.** `Performance.getMetrics` deltas cover a *tap window* (before press → after release) and an
    *anim window* (release → settle). `otherInclPaint` = Task − Script − Layout − RecalcStyle. It includes paint
    recording, commit, GC and instrumentation; there is no paint-only metric.
  - **Frames.** rAF timestamps are recorded from the first frame after the tap until the ghost is gone. `d0` is the
    first frame delta after the tap.
  - **Long tasks.** The `longtask` and `long-animation-frame` (LoAF) observers.
  - **Counts.** DOM, SVG, listener and region-pulse counts.
- **Cold start.** `Page.reload` under throttle. Measures the first rAF frame with `#board g[role=button]`, the second frame
  after it, navigation/paint timings, and long tasks with LoAF script attribution. 3 reps × 2 levels × 3 rates.
- **Themes.** 6 themes at 4x on L989.
- **Prototypes (A/B, 6x, L989, 2 rounds × 4 variants).** They are injected into the page only:
  - **A `reuse`.** Keyed node reuse in `drawBoard`. Each arrow keeps its `<g>`/`path`/`text` and only its
    attributes/classes are updated. Listeners are installed once. Recoil restarts keyed on the `recoilDelta` array identity.
  - **B `nofilter`.** `filter:none` on preview/signal/breakthrough. This is the upper bound of any filter-replacement saving.
  - **`filterStress`.** A synthetic `drop-shadow` on every arrow. It shows whether filters cost anything measurable.
- **Equivalence of A.** A DOM snapshot of every arrow `<g>` (`id|aria-label|tabindex|class|d|stroke-width|text|recoil`)
  is FNV-hashed after every tap, baseline vs reuse, with the same tap order.
- **Prior-evidence check.** The custom-board path used by `tools\bench-render.cjs` was replicated in-page for the
  medium_10 configuration. `tools\bench-render.cjs` was **not** run.
- **Cost.** O(taps × frames). The whole run took 376 s of script time.

## Commands run

| Command | Exit | Runtime |
|---|---|---|
| `node --check research\r002\r002_07_render_perf.cjs` | 0 | <1 s |
| `$env:G07_CHECK=1; node research\r002\r002_07_render_perf.cjs` (compiles page code only, no browser) | 0 | <1 s |
| `$env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"; node .work\swarm\slot.cjs browser --tag G07-PERF --timeout 25 -- node research\r002\r002_07_render_perf.cjs` | 0 | 419.5 s (slot), 376 s script |
| `node -` one-off JSON readers over `results_r002_07_render_perf.json` (no browser) | 0 | <1 s |

1 browser run was used (max 3). Log: `.work\swarm\logs\browser-G07-PERF-2026-11-28T12-49-07-148Z.log`.
JSON: `complete: true`, `errors: []`, `skipped: []`, `pageErrors: []`, 0 missed hits in all 20 scenarios.
The user agent reported was `... HeadlessChrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0`.

## Key output (quoted exactly from the log)

```
[G07] cold start done 43s
[G07] helpers installed; missing=
[G07] matrix-L520-x1: taps=19 miss=0 actP50=2 drawP50=1 tapSLS_P50=4.64 frameP50/P95/max=16.7/16.8/16.8 >25ms=0/393 LT=0
[G07] matrix-L989-x1: taps=27 miss=0 actP50=1.8 drawP50=1.1 tapSLS_P50=4.98 frameP50/P95/max=16.7/16.7/16.8 >25ms=0/567 LT=0
[G07] matrix-L520-x4: taps=19 miss=0 actP50=15.1 drawP50=6.9 tapSLS_P50=32.18 frameP50/P95/max=16.7/33.3/100 >25ms=27/386 LT=3
[G07] matrix-L989-x4: taps=27 miss=0 actP50=11.2 drawP50=7.3 tapSLS_P50=28.96 frameP50/P95/max=16.7/33.3/66.7 >25ms=34/564 LT=5
[G07] matrix-L520-x6: taps=19 miss=0 actP50=15.7 drawP50=7.3 tapSLS_P50=42.4 frameP50/P95/max=16.7/50.1/150 >25ms=56/331 LT=8
[G07] matrix-L989-x6: taps=27 miss=0 actP50=28.3 drawP50=15.2 tapSLS_P50=63.5 frameP50/P95/max=16.7/50.1/200 >25ms=92/482 LT=21
[G07] theme-light-x4: taps=27 miss=0 actP50=13.7 drawP50=8.2 tapSLS_P50=32.14 frameP50/P95/max=16.7/33.2/66.7 >25ms=29/571 LT=3
[G07] theme-night-x4: taps=27 miss=0 actP50=12.8 drawP50=8.1 tapSLS_P50=30 frameP50/P95/max=16.7/16.8/83.4 >25ms=28/572 LT=1
[G07] theme-contrast-x4: taps=27 miss=0 actP50=11.9 drawP50=7.4 tapSLS_P50=30.62 frameP50/P95/max=16.7/33.3/150 >25ms=35/531 LT=10
[G07] theme-neon-x4: taps=27 miss=0 actP50=14.4 drawP50=9.1 tapSLS_P50=33.26 frameP50/P95/max=16.7/33.3/66.7 >25ms=30/569 LT=5
[G07] theme-pastel-x4: taps=27 miss=0 actP50=14 drawP50=7.8 tapSLS_P50=36.44 frameP50/P95/max=16.7/33.3/66.7 >25ms=34/561 LT=6
[G07] theme-nature-x4: taps=27 miss=0 actP50=8.4 drawP50=3.9 tapSLS_P50=21.53 frameP50/P95/max=16.7/33.4/300 >25ms=37/479 LT=11
[G07] ab-baseline-r1-x6: taps=27 miss=0 actP50=27 drawP50=16 tapSLS_P50=62.57 frameP50/P95/max=16.7/66.6/199.9 >25ms=113/445 LT=29
[G07] ab-reuse-r1-x6: taps=27 miss=0 actP50=26.9 drawP50=12.4 tapSLS_P50=66.04 frameP50/P95/max=16.7/50.1/183.3 >25ms=124/436 LT=37
[G07] ab-nofilter-r1-x6: taps=27 miss=0 actP50=29.8 drawP50=16.6 tapSLS_P50=67.36 frameP50/P95/max=16.7/66.6/133.4 >25ms=120/454 LT=29
[G07] ab-filterStress-r1-x6: taps=27 miss=0 actP50=32.2 drawP50=21.5 tapSLS_P50=73.02 frameP50/P95/max=16.7/66.6/216.7 >25ms=127/431 LT=34
[G07] ab-baseline-r2-x6: taps=27 miss=0 actP50=33 drawP50=19.3 tapSLS_P50=79.11 frameP50/P95/max=16.7/83.3/166.8 >25ms=97/432 LT=30
[G07] ab-reuse-r2-x6: taps=27 miss=0 actP50=20.8 drawP50=10.8 tapSLS_P50=53.26 frameP50/P95/max=16.7/66.6/233.3 >25ms=116/448 LT=25
[G07] ab-nofilter-r2-x6: taps=27 miss=0 actP50=27.7 drawP50=18.1 tapSLS_P50=66.15 frameP50/P95/max=16.7/83.3/266.7 >25ms=88/424 LT=21
[G07] ab-filterStress-r2-x6: taps=27 miss=0 actP50=28.9 drawP50=18.6 tapSLS_P50=69.4 frameP50/P95/max=16.7/66.7/200 >25ms=140/392 LT=37
[G07] wrote research\r002\results_r002_07_render_perf.json elapsed 376s errors 0 skipped 0

[slot] exit=0 seconds=419.5
```

`taps` = the blocked tap plus the solve taps (the control tap is stored separately). `LT` = longtask entries (>50 ms).

## Results

### 1. Per tap and per escape (means per tap, ms; from `scenarios[*].summary`)

Column notes:
- *anim task* is the whole main-thread task time from release until the ghost is gone and 300 ms have passed.
- *flight >25 ms* = flight frame deltas over 25 ms / all flight frame deltas.

| Scenario | act | drawBoard | save | resolveTouch | tap-window task | anim task | anim otherInclPaint | layouts/tap | flight >25 ms | long tasks |
|---|---|---|---|---|---|---|---|---|---|---|
| L520 (typical) 1x | 2.07 | 0.99 | 0.39 | 0.66 | 10.75 | 41.14 | 30.42 | 25.7 | 0/393 | 0 |
| L989 (largest) 1x | 2.00 | 1.16 | 0.37 | 0.59 | 12.39 | 40.17 | 30.68 | 25.3 | 0/567 | 0 |
| L520 4x | 14.68 | 8.31 | 2.60 | 3.11 | 99.74 | 207.19 | 158.76 | 25.3 | 27/386 | 3 |
| L989 4x | 12.74 | 7.83 | 2.17 | 3.03 | 81.19 | 194.37 | 152.72 | 25.0 | 34/564 | 5 |
| L520 6x | 15.51 | 8.96 | 2.67 | 2.54 | 76.83 | 197.91 | 150.45 | 22.3 | 56/331 | 8 |
| L989 6x | 33.21 | 22.10 | 4.43 | 6.09 | 141.23 | 293.00 | 226.72 | 21.7 | 92/482 | 21 |

Other per-tap costs:
- At 1x on L989: `getTouchIndex` 0.25, `startFlight` 0.08, `shape` summed over a flight 0.04.
- At 6x on L989: `getTouchIndex` 2.0, `startFlight` 1.31, `shape` per flight 0.28.
- The SVG holds 54 nodes at the start of L989 and 38 at the start of L520.
- DOM nodes at the first board frame are 118 (L989) and 102 (L520).

**Where the frame drops are.** Flight-frame deltas were split by position:

| Scenario | first delta after tap (`d0`) >25 ms | `d0` mean | later deltas (index ≥ 2) >25 ms | flight span excl. `d0` (mean) | frames per escape |
|---|---|---|---|---|---|
| L520 1x | 0/18 | 16.66 | 0/357 | 347.2 ms | 21.8 |
| L989 1x | 0/26 | 16.68 | 0/515 | 346.8 ms | 21.8 |
| L520 4x | 11/18 | 35.2 | 13/350 (3.7%) | 362.0 ms | 21.4 |
| L989 4x | 12/26 | 30.1 | 19/512 (3.7%) | 360.9 ms | 21.7 |
| L520 6x | 11/18 | 46.3 | 41/295 (13.9%) | 367.6 ms | 18.4 |
| L989 6x | 25/26 | 79.5 | 60/430 (14.0%) | 346.2 ms | 18.5 |

What the frame data show:
- Under throttle the visible hitch is concentrated in the **first frame after the tap**. That frame carries the style,
  layout and paint of the freshly rebuilt board plus the first ghost frame.
- The flight keeps its ~360 ms duration at every rate (span excl. `d0` 346-368 ms). It drops frames (21.8 → 18.5 per
  escape) instead of stretching, so the existing time-based tween already behaves as an analytic tween.
- Caveat: the `m1` `Performance.getMetrics` call and the settle `Runtime.evaluate` also land around `d0`. Part of the `d0`
  hitch may therefore be instrumentation. This applies equally to every variant.
- LoAF frames (>50 ms) during taps had render (rAF) phases of 1.7-10.8 ms and style+layout+paint phases of 0.9-14.5 ms
  (scenario means). Their script attribution was mostly unnamed (`":"`, 3-27 per scenario), with `game.js:tick` 1-4 times
  at 6x. Most of each long frame is therefore task work before rendering, not paint.

**Control (null tap, no game work).** The anim-window task was:

| Rate | L520 | L989 |
|---|---|---|
| 1x | 16.0 ms | 12.5 ms |
| 4x | 50.7 ms | 46.4 ms |
| 6x | 10.5 ms | 190.2 ms |

At 6x the control on its own ranged 10-190 ms. Throttled windows are therefore noisy: the throttler suspends the main
thread in slices, and the machine is shared. Only means over many taps are used.

### 2. Cold start (`coldStart[*]`, ms after timeOrigin; 3 reps each)

| Rate | Level | first board frame | 2nd frame − 1st | long tasks (ms) | LoAF `game.js [classic-script]` |
|---|---|---|---|---|---|
| 1x | L520 | 848.0 / 812.5 / 2475.5 | 16.7 each | none | – |
| 1x | L989 | 498.8 / 260.7 / 419.7 | 16.7 each | none | – |
| 4x | L520 | 648.7 / 1392.2 / 2680.5 | 116.7 / 83.3 / 183.3 | [53, 98] / [73] / [181, 62] | 96.2 / 72.1 / 179.7 |
| 4x | L989 | 941.0 / 1460.2 / 1383.2 | 133.3 / 116.6 / 100.0 | [133] / [53, 100] / [104] | 133.1 / 99.3 / 103.4 |
| 6x | L520 | 1340.1 / 1661.0 / 2123.2 | 316.6 / 233.3 / 216.7 | [285] / [57, 66, 212] / [85, 209] | 284.9 / 210.1 / 208.4 (+ levels.js 41.4) |
| 6x | L989 | 1164.9 / 1101.1 / 2744.0 | 183.4 / 233.3 / 233.4 | [190] / [74, 212] / [207] | 189.9 / 211.1 / 205.4 |

(LoAF also attributed 5.8-65.9 ms to `? [user-callback]` in 3 of the 6x reps.)

What the cold-start data show:
- At 1x the board waits between `responseEnd` (19-111 ms) and `domInteractive` (273-2486 ms), with no long task. This is
  script fetch/parse time on a busy shared machine, so the 1x spread (261-2476 ms) is environmental.
- At 4x/6x the main-thread cost is a single long task attributed by LoAF to `game.js` classic-script evaluation:
  72-180 ms at 4x and 189-285 ms at 6x. It delays the second board frame by 83-317 ms.
- The cold start is the largest single main-thread block measured, but it happens once per launch.

### 3. Themes (4x, L989)

Act P50 ranged 8.4-14.4 ms, drawBoard P50 3.9-9.1 ms, and frames >25 ms 28/572 to 37/479 (quoted above). Long tasks were 1-11.

Themes differ only in CSS colour custom properties. The spread falls inside the run-to-run spread of identical
configurations. For example, the two baseline rounds at 6x give drawBoard means of 16.93 and 22.46 ms. **No per-theme cost
was found.**

### 4. Prototypes A/B (6x, L989, 26 taps per round)

| Variant (round) | drawBoard mean | act mean | tap-window task mean | anim task mean | flight >25 ms | `d0` >25 ms | `d0` mean | long tasks |
|---|---|---|---|---|---|---|---|---|
| baseline r1 | 16.93 | 27.42 | 155.65 | 321.45 | 113/445 (25.4%) | 26/26 | 76.9 | 29 |
| reuse (A) r1 | **11.73** | 24.06 | 165.25 | 320.92 | 124/436 (28.4%) | 22/26 | 78.2 | 37 |
| nofilter (B) r1 | 17.96 | 31.34 | 161.86 | 323.09 | 120/454 (26.4%) | 25/26 | 73.1 | 29 |
| filterStress r1 | 23.40 | 34.76 | 168.93 | 316.65 | 127/431 (29.5%) | 24/26 | 82.7 | 34 |
| baseline r2 | 22.46 | 33.87 | 164.48 | 305.84 | 97/432 (22.5%) | 24/26 | 98.1 | 30 |
| reuse (A) r2 | **11.26** | 20.13 | 135.70 | 330.32 | 116/448 (25.9%) | 21/26 | 66.7 | 25 |
| nofilter (B) r2 | 19.29 | 28.97 | 125.36 | 242.84 | 88/424 (20.8%) | 22/26 | 80.8 | 21 |
| filterStress r2 | 21.04 | 30.74 | 165.95 | 323.33 | 140/392 (35.7%) | 26/26 | 94.2 | 37 |

**Prototype A (reuse):**
- `drawBoard` was −31% (r1, −5.2 ms) and −50% (r2, −11.2 ms) per tap at 6x. `act` was −3.4 and −13.7 ms.
- Frame-level metrics did **not** improve in either round:
  - frames >25 ms: 28.4% vs 25.4%, and 25.9% vs 22.5%;
  - anim task was unchanged (~305-330 ms);
  - long tasks: 37 vs 29, and 25 vs 30.
- At 1x the whole `drawBoard` is about 1 ms, so the saving is invisible there.
- Equivalence (`equivalence`):
  - round 1: 27/27 snapshots identical;
  - round 2: 26/27 identical. The only difference is the transient `recoil` class on arrow 0 right after the
    **blocked** tap: baseline `true`, reuse `false`. The geometry and the label were identical.
  - The likely cause is timing: the 0.22 s recoil animation against a 300 ms settle at 6x. This is not proven.
- Known behaviour difference: production re-appends arrow `<g>`s above ghosts and region pulses on every redraw. With
  reuse, ghosts and pulses stay on top.
- Not exercised: the hint ray, viewport culling, and rules-2 badges.

**Prototype B (nofilter):**
- There was no consistent effect: frames >25 ms 26.4% vs 25.4% (r1) and 20.8% vs 22.5% (r2).
- The production filters apply only to the few arrows in preview/signal/breakthrough state at any time.

**filterStress (synthetic):**
- With a drop-shadow on every arrow, frames >25 ms rose in both rounds (29.5% vs 25.4%; 35.7% vs 22.5%).
- So filters are not free. The current *limited* use is not measurable here, but filters should not be extended to all
  arrows without device data.
- Raster here is software on unthrottled threads, so GPU/raster filter cost on Android is not represented.

### 5. Leak / growth checks

- The DOM node count returns to baseline after every level (L989: 119 → 106; L520: 102/103 → 108).
- `JSEventListeners` and the `Nodes` metric go up and down with GC timing. Example: L989 1x listeners went
  206 → 373, max 567. There is no monotonic growth across the 20 scenarios: last values ranged 31-861 in no order.
- **Region pulses accumulate within a board.** On L520 at 1x, the per-tap `.region-pulse` count was
  0 ×14, then 1, 1, 2, 2, 2, and 2 remained at the end. On L989 it was 0 throughout.

## Failures / negative results

- **Filter replacement (B) has no measurable benefit.** It was rejected on data, not assumption.
- **Node reuse (A) does not fix the frame hitch.** It reduces the script cost it targets, but the user-visible `d0` hitch
  and the escape-window task time were unchanged. Most anim-window time is non-script (`otherInclPaint` 150-250 ms per
  escape at 4-6x, against 30 at 1x), which A does not touch.
- **Paint could not be isolated.** `Performance.getMetrics` has no paint metric, and `research\lib\cdp.cjs` drops
  non-console CDP events, so Tracing was not used. LoAF phases were the substitute.
- **Throttled numbers are noisy and bimodal.** Short tasks sometimes run unthrottled. The control windows varied
  10-190 ms at 6x, and identical configurations differed by up to a third (baseline `drawBoard` 16.93 vs 22.46 ms).
  `loadToFrame` (in-page `load(idx)` → rAF) ranged 3-225 ms and is not used for conclusions.
- **The JS engine differs from Android.** The JS Engine runs in this browser; on Android `game.js` calls
  `window.PuzzleKernel` (Kotlin), so command cost differs there.
- **Not all paths were covered.** The hint ray, culling, rules-2 badges, timed mode and zoom/pan were not exercised.
- **The working tree was dirty.** It contained other agents' uncommitted edits to game.js, style.css, engine.js and
  others. Results describe that tree as of 18:19 IST.

## Verdict

**NO-CHANGE-NEEDED** for production rendering on this evidence:
- At 1x, per-tap work is about 2 ms (`act`), with `drawBoard` about 1 ms on the largest level.
- 0/960 flight frames exceeded 25 ms, and there were 0 long tasks.
- At 4x the later escape frames drop only 3.7%.

Per change:
- **A (keyed node reuse): DEFER.** The blocker is that it shows no frame-level gain on desktop. It needs Android WebView
  frame data on a mid-range device. If adopted, the z-order change and the untested hint/culling/rules-2 paths must be
  handled.
- **B (filter replacement): REJECT.** There was no measurable gain, in either direction, for the current limited filter use.
- **Primitives: NO-CHANGE-NEEDED.**
  - `startFlight` is already an analytic, elapsed-time tween; its duration held at every throttle rate.
  - Path geometry is already cached (`shapeCache`; `shape` costs 0.04 ms per flight at 1x).
  - A shared tween or path helper would not address any measured cost.

## Lifecycle stage reached

**BENCHMARKED.** The prototypes were measured in the page only and were not adopted.

## Findings

| ID | Sev | File:line | Problem (input -> wrong outcome) | Status | Test |
|---|---|---|---|---|---|
| G07-F1 | P2 | app\src\main\assets\celebration.js:42; style.css:31, 95-98 | Quarter/finale celebration -> confetti invisible. `burst()` creates `.confetti` / `.confetti.finale` with `<i>` pieces, but no `.confetti` CSS exists in the assets (grep: only celebration.js:42, plus game.js references; `git log -S"confetti" -- style.css` is empty). The pieces inside `#progressTrack.progress` match `.progress i` (style.css:31). The measured first piece had `display:block`, `h 0`, `w 384`, `animationName: none`; the finale had 38 pieces with `w 0`, `h 0`, `display:inline`. The `.sparks` styles (L95-98) are used by no JS/HTML. | OPEN (needs owner) | `results_r002_07_render_perf.json` `scenarios[*].taps[*].confetti` |
| G07-F2 | P3 | app\src\main\assets\game.js:982 | Region cleared -> a `.region-pulse` rect is appended in a `setTimeout` and never removed. `drawBoard` only clears `g[role=button]` and `.ray-guide`. Pulses accumulate until the board changes (L520: 2 left). The append is already skipped under reduced motion (game.js:981). This is minor DOM growth, not a measured cost. | OPEN (minor) | `scenarios[0].taps[*].regionPulses` = 0…0,1,1,2,2,2 |
| G07-F3 | P3 | docs\testing\evidence\audit002\bench-render.json | Prior render evidence is invalid. It reports `drawnNodes: 6` for medium_10 (22 arrows), large_24 (140) and extreme_48 (1152), with drawBoard p50 0.2 ms. My in-page replication of the same custom-board path (seed 909, 10×10, 22 arrows, cascade, `book.mode='custom'`, `load()`) displayed 22 arrows (`_renderStats.drawn: 22`). The file's medium/large/extreme drawBoard numbers therefore do not describe those boards. The cause was not determined; the coordinator notes the file was overwritten by an earlier run. | OPEN (evidence; do not cite) | `priorBenchReplication` = `{generatedArrows:22, displayedArrows:22, renderStats:{drawn:22,culled:0}}` |
| G07-F4 | P3 | app\src\main\assets\game.js:639-715 | Every tap -> `drawBoard` rebuilds every arrow `<g>` and its listeners. It costs 22.1 ms mean at 6x on 26 arrows (1.16 ms at 1x). Keyed reuse cut this by 31-50%, but no frame-level gain was measured. | DEFER (needs Android data) | A/B table above; `equivalence` 53/54 identical |

## Needs other owner

- **Celebration/style owner (G07-F1).**
  - Option 1: add `.confetti` / `.confetti i` / `.confetti.finale` rules to `app\src\main\assets\style.css`. The rules
    should use the `--start`, `--dx`, `--lift`, `--fall`, `--spin` and `--delay` properties set in `celebration.js:48-53`.
  - Option 2: switch `burst()` to the existing `.sparks` styles.
  - Either way, scope `style.css:31` to `.progress > #fill` (or `.progress > i:not(...)`) so the pieces do not inherit
    `height:100%` and `display:block`.
  - Then verify that the pieces have a non-zero size and an animation.
  - This may overlap with the R002-06 motion audit.
- **game.js owner (G07-F2).** At `game.js:982`, remove the pulse on `animationend`, for example by adding
  `{ once: true }` and calling `el.remove()`.
- **Evidence owner (G07-F3).** Mark `docs\testing\evidence\audit002\bench-render.json` as not valid for sizes > small_5,
  or re-generate it after checking why `_renderStats.drawn` stayed 6.
- **Android agents.** Measure the first escape frame after a tap (`d0`) and the escape frame drops on a mid-range device,
  on L989 (26 arrows, n 15). Only device data can decide G07-F4 (keyed reuse in `drawBoard`).

## Literature used

None. No literature claims are made. Metric semantics come from the Chromium DevTools Protocol and Web Performance APIs
as used directly in code (`Emulation.setCPUThrottlingRate`, `Performance.getMetrics`, `longtask`, `long-animation-frame`).
These were not cited as literature.
