# INDEPENDENT ENGINEERING AUDIT 001 — ARROW ATLAS (`studio.arrowpuzzle.game`)

- **Audit Date**: 27 November 2026, with corrective verification on 28 November
- **Application**: Arrow Atlas · `studio.arrowpuzzle.game` · `versionName "0.1.0"` (`versionCode 1`)
- **Build Toolchain**: Gradle `8.14.8`, Android Gradle Plugin `8.11.1`, Kotlin `2.2.20`, JDK `21`, Android SDK `36` (`minSdkVersion 26`, `targetSdkVersion 36`, `compileSdkVersion 36`), Node `24.12` / Python `3.14`
- **VCS State**: Local workspace directory without `.git` repository (`git status` exits `128`)

---

## 1. Actual application architecture

Arrow Atlas runs a hybrid pure-Kotlin + offline single-origin WebView architecture on Android, sharing its deterministic core specification and content/simulation tools with desktop Chromium/Node:

- **Android Host (`:app`)**:
  - [`app/src/main/java/studio/arrowpuzzle/game/MainActivity.java`](../../app/src/main/java/studio/arrowpuzzle/game/MainActivity.java): Single exported `MAIN`/`LAUNCHER` Activity hosting a full-screen edge-to-edge `WebView` with `setAllowFileAccess(false)`, `setAllowContentAccess(false)`, `setBlockNetworkLoads(true)`, navigation lock (`shouldOverrideUrlLoading` returns `true`), and a strict single-origin HTTPS interceptor (`https://game.arrowatlas.invalid/<flat-asset>` matching `/[a-z0-9_-]+\.(html|css|js|json|svg)`). Exposes `DeviceFeedback` (`tap()`, `haptic(kind)` supporting `light`, `error`, `breakthrough`, `won` with API 30+ constants and legacy fallbacks) and `PuzzleBridge` (`window.PuzzleKernel`). Applies safe insets padding via `WindowInsets` (`systemBars | displayCutout`).
  - [`app/src/main/java/studio/arrowpuzzle/game/PuzzleBridge.java`](../../app/src/main/java/studio/arrowpuzzle/game/PuzzleBridge.java): Synchronized `@JavascriptInterface` binding between the WebView JS UI and the Kotlin `:engine` module. Enforces `MAX_PAYLOAD_BYTES = 262144` payload bounds and catches JSON/rule exceptions cleanly. Methods: `validate(json)`, `analyze(json)`, `start(json, lives)`, `move(cmdJson)`, `hint()`, `explainHint()`, `state()`, `startAdvanced(json, lives)`, `moveAdvanced(cmdJson)`, `hintAdvanced()`.
  - [`app/src/main/AndroidManifest.xml`](../../app/src/main/AndroidManifest.xml): Zero Android `<uses-permission>` entries; declares single `MainActivity` with `exported="true"` and launcher intent filter.
- **Pure Kotlin Rules Kernel (`:engine`)**:
  - [`engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt): Immutable Classic (`rules=1`) grid/arrow compiler (`Board`, `compiled()`), `paths()`, `blockersOf()`, `dependentsOf()`, `referenceBlocker()` (independent active-cell ray scan), Kahn topological `solve()`, `verifySolution()`, `longestChainDepth()`, `connectedComponents()`, Tarjan `stronglyConnectedComponents()`, `HintExplanation` + `explainHint()`, and `checkInvariants()`.
  - [`engine/src/main/kotlin/studio/arrowpuzzle/engine/Session.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Session.kt): Pure state reducer (`Session`, `dispatch`, `won`, `lost`, `checkTransitionInvariants()`) guaranteeing monotonic removal and strictly increasing `serial`.
  - [`engine/src/main/kotlin/studio/arrowpuzzle/engine/Mechanics.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Mechanics.kt): Full `rules=2` extended mechanics kernel (`locks`, `links`, `rotating`, `reversible`, `portals`, `gates`, silhouette `mask`, `solveBfs`, `solveAStar`, `analyzeSolvability`, `MechanicsSession`).
- **WebView UI, Game Engine, Generator, Studio & Intelligence (`app/src/main/assets/`)**:
  - `engine.js` & `mechanics.js`: JS rule engines mirroring Kotlin `rules=1` (`Board`/`Session`) and `rules=2` (`Mechanics`, used by browser & Node content/lab/audit pipelines; Android runtime uses `PuzzleKernel` via `PuzzleBridge`).
  - `generator.js`, `dna.js`, `workshop.js`, `levels.js`: v1 + dependency-guided v2 procedural board synthesis, 10 silhouette templates (`rectangle, diamond, steps, heart, star, house, arrow, leaf, crown, butterfly`), 12-metric Puzzle DNA extractor, 10 structural family classifiers, MAP-Elites quality scorer, bounded mutations (`mutate()`), and 1,000 certified zero-duplicate Classic puzzles.
  - `touch.js`: Segment-distance hit disambiguation (`pick`, returning `-1` empty or `-2` ambiguous), `prepareTravel`/`samplePath` binary-search arc-length travel, and `roundedPolyline` quadratic Bezier bend rounding.
  - `studio.js`, `game.js`, `index.html`, `style.css`: SVG canvas renderer with cached `<path class="dot-grid">`, concurrent multi-arrow flight animation with visual ray collision prevention, collision recoil, breakthrough visual/audio chime, explainable hint ray guide, Web Audio synthesis, 6 visual themes, font scaling + high contrast, skippable Tutorial, Modes (`Classic`, `Zen`, `Daily`, `Endless`, `Silhouette`, `Adventure Ch 1-6`, `Time Attack`, `Mastermind`), `Achievements`, `Studio & Editor` (`Visual Editor`, `Solver Graph`, `Gen Lab`, `Replay Debugger`), privacy opt-outs (`personalize`, `analytics`), atomic idempotent XP ledger (`book.ledger`), and dual-slot `v1 -> v2` save migration (`arrow-atlas-1` + `arrow-atlas-1-bak`).

---

## 2. Explanation of the 12-command replay pattern

In the baseline stress script ([`tools/stress.cjs`](../../tools/stress.cjs) lines 22–29), `100,000` seeds produced `99,999` generated boards, and after verifying the solver solution for each board, the loop executed:

```js
for (let j = 0; j < 12; j++) {
  const type = ['attempt', 'attempt', 'attempt', 'undo', 'pause', 'resume', 'restart'][rnd(7)];
  const cmd = { seq: a.serial + 1, type, id: rnd(b.arrows.length) };
  ...
  transitions++;
}
```

- **Why `transitions` equaled `1,199,988`**: Literally `99,999 generated boards * 12 hardcoded loop iterations = 1,199,988`.
- **Why 12 arrows were not tested by `stress.cjs`**: `generate(seed, seed % 5)` selects target arrow counts from `tier = 0..4` mapping to `[5, 7, 9, 11, 13]` (`n = 6..10`), so zero stress boards had `12` arrows; the number `12` came strictly from `for (let j = 0; j < 12; j++)`.
- **Gaps identified**: `stress.cjs` never exercised simultaneous animation cancellation, Android lifecycle backgrounding during animation, WebView DOM recovery, `rules=2` transitions (`rotate`, `reverse`, portals, gates), or extreme-size boards (`3..1152` arrows). We addressed this with [`tools/audit-suite.cjs`](../../tools/audit-suite.cjs) (`1,000,000` transition invariant sweep), `Mechanics.kt`/`test-mechanics.cjs`, and [`app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java`](../../app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java).

---

## 3. Failed seed and root cause

- **Reproduced failing seed**: `seed = 42794` (`tier = 4`, `n = 10`, target `13` arrows), logged verbatim in [`docs/testing/evidence/audit001/seed.log`](../testing/evidence/audit001/seed.log):
  - `{"seed":42794,"tier":4,"n":10,"target":13,"placed":12,"paths":[[82,81,80,70,60,50,51],[14,15,16,6],[58,59,49,39],[78,77,87,97,96,95],[40,41,31,21,22,23,13],[12,11,10,0],[18,17,7],[29,19],[83,84,74,64,65,66],[98,99],[8,9],[94,93,92]]}`
- **Root cause**: Reverse-construction `Generator.generate(42794, 4, trace)` stops after `attemptLimit = 360` placement attempts (`placed = 12`, `50/100` cells occupied). Enumeration of the recorded partial geometry found four legal two-cell extensions: [67,68], [68,69], [88,89], and [91,90]. Each extended board passed full solution replay. The bounded sampler missed these placements. The current selector tries v2 first. For this seed it returns a generated board. A separate test forces rejection by both candidate generators and replays the packaged fallback through the production selector.

---

## 4. Original versus expanded test configurations

| Configuration Axis | Original Baseline | Audit 001 Expanded Coverage |
|---|---|---|
| Kotlin Unit & Parity (`:engine`) | `EngineTest` (`3` tests) + `SeedParityTest` (`1` test) | `EngineTest` (`5` tests incl. `mechanicsRulesV2ContractsAndSolvers`, `adversarialLargeBoardAndInvariants` + all `1,000` packaged witnesses) & `SeedParityTest` (`1` test) |
| Node Unit Suites | `3` files (`test-engine`, `test-lab`, `test-touch`) | `4` files (+ `test-mechanics.cjs` covering locks, links, rotations, reversible, portals, gates, masks, BFS/A*) |
| Generator Scale | `tier % 5` (`5..13` arrows, `n=6..10` only) | `7` size brackets (`3-8`, `9-20`, `21-40`, `41-80`, `81-150`, `151-300`, `max-1152`) across `3x3..48x48` grids |
| Adversarial & Invariants | None beyond 12-step stress loop | Long chain (`depth=9`), fan-out (`47` unlocks), `1,152`-arrow max density, `2,304`-cell single arrow, `14` invalid geometries, `1,000,000` transition invariants |
| Metamorphic & Mutation | None | `350` symmetry checks (`50` boards x `7` non-identity D4 transforms); `7/7` intentional engine/ledger/touch mutants tested & killed |
| Browser E2E | `browser-test.cjs` (Classic/Zen/Daily/Endless/save recovery) | `browser-test.cjs` + `browser-extended-test.cjs` (`rules=2` Adventure, 4-tab Studio, Achievements, Tutorial, Time Attack, Mastermind, Accessibility, `v1->v2` save migration) |
| Android Instrumentation | Historical vivo `V2321` (`slice-device.log`, pre-edits) | Post-edit `emulator-5554` (Android 16, API 36) `SliceTest`: Classic + `rules=2` Kotlin bridge, `MotionEvent` pinch/cancel, `recreate()`, lifecycle backgrounding, corrupt-save recovery, `19`-arrow playback (`V2321` disconnected offline prior to re-run) |
| REA Security / Static | `engine.js` only (`1` file, `1,390` AST nodes) | All `8` non-data JS modules (`nodes=70, edges=74`) + `audit-release-exposure` on `app-debug.apk` (`no_exposure_observed_in_assessed_checks: true`) |

---

## 5. Generation results by board-size category

Executed via `node tools/audit-suite.cjs 50` ([`docs/testing/evidence/audit001/audit-suite.json`](../testing/evidence/audit001/audit-suite.json)):

| Category | Attempts | Accepted | Exhausted | Accept Rate | Reject Reasons | Gen p50 (ms) | Gen max (ms) | Certification p50 (ms) | Certification max (ms) | Mean Depth |
|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| 3-8 | 50 | 37 | 13 | 0.74 | {'budget_exhausted': 10, 'capacity': 3} | 0.1963 | 9.0783 | 0.0276 | 1.1096 | 2.19 |
| 9-20 | 50 | 30 | 20 | 0.6 | {'budget_exhausted': 19, 'capacity': 1} | 0.2424 | 2.6113 | 0.0647 | 0.1708 | 3.73 |
| 21-40 | 50 | 39 | 11 | 0.78 | {'budget_exhausted': 8, 'capacity': 3} | 0.4856 | 3.351 | 0.1533 | 2.3775 | 5.87 |
| 41-80 | 50 | 34 | 16 | 0.68 | {'budget_exhausted': 13, 'capacity': 3} | 0.9446 | 5.0196 | 0.41 | 1.811 | 6.91 |
| 81-150 | 50 | 30 | 20 | 0.6 | {'budget_exhausted': 17, 'capacity': 3} | 2.6895 | 9.3996 | 1.666 | 7.6034 | 9.07 |
| 151-300 | 50 | 17 | 33 | 0.34 | {'budget_exhausted': 26, 'capacity': 7} | 9.0991 | 25.885 | 6.8468 | 14.0327 | 13.76 |
| max-1152 | 8 | 8 | 0 | 1 | {} | 4.3667 | 11.439 | 117.4195 | 315.1028 | 24 |

The 28 November rerun samples counts across the full interval including both endpoints. Previously the 151�300 bracket stopped at 200. Certification time includes topological solve and two coordinate-based witness replays. Timings are host-specific.

*Note*: `v1` legacy `stress.cjs 100000` ([`stress-v2.json`](../testing/evidence/audit001/stress-v2.json)) retained `99,999 / 100,000` acceptance (`generationMs` `p50=0.0413ms, p95=0.1186ms, p99=0.2336ms, max=14.9842ms`; `certificationMs` `p50=0.0311ms, p95=0.0828ms, p99=0.1799ms, max=21.4989ms`).

---

## 6. Algorithm defects discovered

1. **Shallow curriculum / cleanup-heavy v1 catalog (`levels.js` BEFORE Audit 001)**: `catalog-before-dna.json` proved `812 / 1,000` packaged levels had DAG depth `2..3`, `400` were `Breather`, `avgCleanupRatio` was `0.485`, `avgSingletons` was `4.274`, and `difficultyByHundred` stayed flat (`35.75..42.23`).
2. **Thread-safety & payload bounds missing in `PuzzleBridge.java`**: Methods exposed to Chromium's background JS bridge thread lacked `synchronized` locking and input size guards (`256 KiB` bound added).
3. **`MainActivity` asset allowlist excluded non-HTML/JS/CSS/JSON extensions & nullable cleanup**: Asset regex blocked `.svg`; `onBackPressed`/`onDestroy` lacked null guards.
4. **Weak `tools/lab.cjs` simulation separation & superficial metrics**: `expert` mirrored `solver` instead of running 2-step lookahead; `metrics()` lacked full Puzzle DNA / breakthrough / cleanup structure.
5. **Save preference restore bug (`game.js`)**: Restoring saved prefs failed to map `data.prefs[name]`, and Adventure Ch 1 shared a mutable/frozen array reference before cloning.
6. **UI DOM & CSS bugs (`game.js` / `style.css`)**: `.mech-bar[hidden]` was overridden by flex display; list updates used destructive `innerHTML +=` instead of safe DOM append.
7. **Instrumentation touch coordinate & UI-thread timing bug (`SliceTest.java`)**: Adding `web.getPaddingTop()` (`63px` on Android 16) shifted `clientY` by `+24 CSS px` (`600` instead of `576`) missing arrow targets (`> 10px` hit tolerance), and dispatching `DOWN`/`UP` across separate `onActivity()` calls exceeded JS's `550ms` long-press threshold (`Arrow 7... Tap to try its exit.`).

---

## 7. Algorithm defects corrected

- **v2 Dependency-Guided Generator & Silhouette Support (`generator.js`, `workshop.js`, `dna.js`, `tools/content.cjs`)**: Implemented pigeonhole length capping, blocker-targeted placement, serpentine/perimeter-domino extreme-density packing (`1,152` arrows, `2,304`-cell single arrow), `10` silhouette masks, `mutate()` local perturbation, and regenerated all `1,000` certified levels preserving Level `0` while pushing DAG depth up to `2..14`, cutting `avgCleanupRatio` from `0.485 -> 0.152`, and producing a climbing difficulty curve (`58.48 -> 76.02`).
- **Complete `rules=2` Kernel (`Mechanics.kt` + `mechanics.js`)**: Implemented `locks`, `links`, `rotating`, `reversible`, `portals`, `gates`, silhouette `mask`, bounded BFS/A*, solvability state classification (`solvable`, `cyclic`, `unsolvable`, `budget`), and `MechanicsSession`, wired end-to-end into Android via `PuzzleBridge.startAdvanced/moveAdvanced/hintAdvanced`.
- **Android Host Hardening (`PuzzleBridge.java`, `MainActivity.java`, `Board.kt`, `Session.kt`)**: Added `synchronized` guards, `262144`-byte payload limit, `/[a-z0-9_-]+\.(html|css|js|json|svg)` asset allowlist, `DeviceFeedback.haptic(kind)`, `Board.paths/blockersOf/dependentsOf/connectedComponents/stronglyConnectedComponents/explainHint/checkInvariants`, and `Session.checkTransitionInvariants()`.
- **Simulation, Touch, Rendering & Instrumentation Fixes (`tools/lab.cjs`, `touch.js`, `game.js`, `style.css`, `SliceTest.java`)**: Added 2-step lookahead `expert` agent, `roundedPolyline` Bezier bends, `.mech-bar[hidden]{display:none}`, DOM node appends, pref restore fix, clone fix, and WebView UI-looper `postDelayed(..., 16)` + unpadded viewport coordinates in `SliceTest.java`.

---

## 8. Mathematical invariant results

All mathematical invariants verified (`0` violations):

- **Static & Graph Invariants (`Board.kt`, `engine.js`, `audit-suite.json`)**:
  - `checkInvariants()`: single-occupancy cell bijection (`occupied` size == sum of path lengths), contiguous orthogonal step check (`|dx| + |dy| == 1`), valid exit ray, absence of self-blocking tails, active-cell ray agreement with `referenceBlocker()` across `4,899,909` live blocker checks in `stress.cjs 100000`.
  - Adversarial bounds: `longDependencyChainDepth = 9`, `broadFanoutUnlocks = 47`, `maxDensityArrows = 1152` (`48x48`), `maxLengthArrowCells = 2304`, `invalidCasesRejected = 14`.
  - Independent brute-force oracle (`tools/test-lab.cjs`): `1,000 / 1,000` small boards agreed identically (`811` solvable, `189` cyclic/unsolvable).
- **Dynamic Session Invariants (`Session.kt`, `engine.js`, `audit-suite.json`)**:
  - `1,000,000` randomized command transitions (`attempt`, `undo`, `pause`, `resume`, `restart`) verified monotonic removal (`previously removed` stays `false` except across explicit `undo`/`restart`), `lives` bounded `[0..livesMax]`, `serial` strictly non-decreasing, deterministic state-replay equality, and idempotent reward ledger (`grantReward(txnId, xp)` blocks duplicates).
  - Kotlin `EngineTest.replayEveryPackagedWitnessAndHint`: replayed all `1,000` packaged Classic witnesses and hints to `won` with `0` invariant errors.

---

The rerun issued 1,000,000 commands against one seeded Classic board. It checked occupancy and blocker agreement after all 444,241 applied commands. The remaining 555,759 were ignored and preserved the prior state. The adversarial fixtures also include an exact 24-arrow chain.

## 9. Mutation testing results

Executed via `node tools/audit-suite.cjs 50` ([`audit-suite.json`](../testing/evidence/audit001/audit-suite.json)): **`7 / 7` mutants killed, `0` surviving**:

1. `M1_collision_backwards_ray` — KILLED
2. `M2_collision_skip_adjacent_cell` — KILLED
3. `M3_reversed_dependency_edge` — KILLED
4. `M4_duplicate_reward_ledger` — KILLED
5. `M5_skip_serial_replay_guard` — KILLED
6. `M6_touch_drop_ambiguity_guard` — KILLED
7. `M7_accept_attempt_after_loss` — KILLED

The original harness incremented a counter for every passing demonstration. The 28 November rerun executes each unchanged assertion on the original source and on an isolated modified copy. The reward check extracts the production grant function. The first pass detected six defects. The life-count assertion missed the terminal-state mutation because clamping independently held lives at zero. Adding an assertion that the post-loss command is ignored detected the seventh defect. Compile errors and unexpected harness exceptions fail the run. A surviving mutation sets a nonzero exit code.

---

## 10. Metamorphic testing results

Executed via `node tools/audit-suite.cjs 50` ([`audit-suite.json`](../testing/evidence/audit001/audit-suite.json)):

- **`350 / 350` checks passed (`50` distinct boards × `7` non-identity D4 dihedral transforms — 90°/180°/270° rotations + reflections)** verifying preservation of solvability boolean, exact topological DAG depth, exact blocker-edge count, valid solution transformability, and identical canonical geometry fingerprint (`PuzzleDNA` / `workshop.js`).

---

## 11. Puzzle DNA distribution

Measured across the full `1,000`-puzzle packaged Classic curriculum before and after Audit 001 regeneration ([`catalog-before-dna.json`](../testing/evidence/audit001/catalog-before-dna.json) vs [`catalog-after-dna.json`](../testing/evidence/audit001/catalog-after-dna.json)):

| Metric / Family | Before (`rules=1`, v1) | After (`rules=1`, v2) | Delta |
|---|---:|---:|---:|
| Total Certified Levels | `1,000` | `1,000` | `0` |
| `Gateway` | `229` | `417` | `+188` |
| `Breather` | `400` | `162` | `-238` |
| `Masterpiece` | `0` | `108` | `+108` |
| `Knot` | `0` | `76` | `+76` |
| `Cascade` | `27` | `69` | `+42` |
| `Island` | `190` | `53` | `-137` |
| `Maze` | `2` | `52` | `+50` |
| `Spiral` | `29` | `38` | `+9` |
| `Symphony` | `59` | `23` | `-36` |
| `Mixed` | `64` | `2` | `-62` |
| DAG Depth Range | `2..6` (`812` ≤ depth 3) | `2..14` (`100` ≤ depth 3) | Deep multi-layer chains |
| Average Cleanup Ratio | `0.485` | `0.152` | `-68.7%` cleanup tail |
| Average Singletons | `4.274` | `1.767` | `-58.7%` trivial exits |
| MAP-Elites Coverage (150-board compare) | `21` cells (`avgQuality=0.469`) | `34` cells (`avgQuality=0.784`) | `+13` cells (`+67.2%` quality) |

---

## 12. Structural and visual duplicate findings

- Canonical dihedral normalization (`canonical` across all 8 transforms in D4 with min-row/col translation normalization + SHA/hash indexing via `boardHash` and stable `id`) ran over the `1,000`-level catalog regeneration (`6,649` procedural seeds evaluated, `425` rejected, `745` quality skips):
  - **`0` structural/visual duplicates** across all `1,000` packaged levels ([`content-v2.json`](../testing/evidence/audit001/content-v2.json), SHA-256 `e27819462f9aae5b0667c294233e1cb4272a6db4fb203bc588faa0684ad9fc8a`).
- Level `0` (`[[12,7],[10,11],[16,21,22],[4,3]]`) was intentionally preserved as the onboarding board, with `id` and `boardHash` fields added.

---

## 13. Difficulty progression analysis

- **Packaged Catalog 100-Level Window Progression (`difficultyByHundred`, uncalibrated structural composite score from `dna.js`)**:
  - **Before (v1)**: `[35.75, 40.88, 40.24, 39.82, 42.13, 41.87, 42.22, 42.23, 41.27, 41.80]` — stagnant plateau after Puzzle `100`.
  - **After (v2)**: `[58.48, 65.46, 67.76, 67.85, 69.97, 70.08, 72.41, 73.37, 74.47, 76.02]` — monotonic curriculum ramp from board size `5`–`10` up to `16x16` (`12..16` grids span 425 levels in late hundreds) and DAG depths `2..14`.
- **Virtual Player Simulation (`node tools/lab.cjs compare 1000`, [`sim-v2.json`](../testing/evidence/audit001/sim-v2.json))**:
  - Sample `1,000` procedurally generated boards (`exhausted=0`): `solver` (`1000/1000` won, `effort=9000, errors=0`), `edge` (`1000/1000`, `effort=11426`), `scanner` (`1000/1000`, `effort=12028`), `expert` 2-step lookahead (`1000/1000`, `effort=30000`), `assisted` (`1000/1000`, `hints=9000`), `imprecise` (`998/1000`, `lost=2`, `errors=169`), `impatient` (`953/1000`, `lost=47`, `errors=370`), `random` (`613/1000`, `lost=387`, `errors=1584`).
- **Limitation**: Structural/simulated difficulty only — empirical human solve-time & abandon calibration remains `BLOCKED` pending consented playtest data (`P08-T04-M002..M006`, `P09-T01-M007`).

---

## 14. Generator quality improvements

Comparing `150`-board matched sample (`audit-suite.json`) and `200`-seed comparison (`catalog-before-dna.json`):
- `150`-board `audit-suite.json`:
  - Average DAG depth: **`2.68 -> 6.513`** (`+143%`)
  - Average cleanup ratio: **`0.562 -> 0.117`** (`-79.2%`)
  - Composite quality score (`scoreQuality`): **`0.469 -> 0.784`** (`+67.2%`)
  - MAP-Elites cell coverage: **`21 -> 34`** (`+61.9%`)
- `200`-seed `generatorComparison200Seeds`:
  - `v1` (`200/200`): `avgDepth=2.675, avgCleanupRatio=0.559`
  - `v2Cascade` (`197/200`): `avgDepth=5.589, avgCleanupRatio=0.184`

---

## 15. Actual Android runtime test results

- **Audit 001 Android 16 Emulator (`emulator-5554`, AVD `Medium_Phone_API_36.1`, `1080x2400`, `dpr=2.625`, Android 16 API 36)**:
  - **Command**: `adb -s emulator-5554 shell am instrument -w studio.arrowpuzzle.game.test/androidx.test.runner.AndroidJUnitRunner` ([`emulator-instrumentation.log`](../testing/evidence/audit001/emulator-instrumentation.log))
  - **Result**: **`OK (1 test)` in `48.016s`** (`SliceTest.packagedAppUsesKotlinAndRecoversFromRecreation`)
  - **Verified end-to-end on real Android WebView + Kotlin**:
    1. `kernel === window.PuzzleKernel` (`move`, `startAdvanced` active in Kotlin `:engine`).
    2. Classic blocked move (`lives: 3 -> 2`), undo, hint (`mark === 0`), arrow removal, `scenario.recreate()`, state restoration (`state.live[0] === false`), clear (`"Board cleared"`), zero duplicate XP on replay.
    3. `MechanicsPuzzle` `rules=2` rotating arrow (`Adventure Ch 4-1`, board index `6`) solved through Kotlin `moveAdvanced` / `hintAdvanced` to `"Board cleared"`.
    4. Real Android `MotionEvent` multi-touch pinch zoom (`cam.z > 1.0`) and `ACTION_CANCEL` with zero state mutation.
    5. Activity backgrounding/foregrounding (`Lifecycle.State.CREATED -> RESUMED`) triggering pause state (`state.paused === true`).
    6. Primary `localStorage` (`arrow-atlas-1`) corruption recovery from backup (`book.wins['classic/0'] === true && msg.includes('recovered')`).
    7. Real `MotionEvent` `ACTION_DOWN -> ACTION_UP` (`InputDevice.SOURCE_TOUCHSCREEN`, `TOOL_TYPE_FINGER`) playback on dense 19-arrow board `481` (`samples: 19`, `pointerUpToNextRafMs` `p50=73.3ms, p95=149.2ms`, `appPssKiB=119825`, `WebSettings.getBlockNetworkLoads() === true`).
    8. Cold launch ([`emulator-cold-launch.log`](../testing/evidence/audit001/emulator-cold-launch.log)): `LaunchState: COLD, Status: ok, TotalTime: 3423ms, WaitTime: 3459ms`.
    9. Logcat error scan ([`emulator-logcat-errors.log`](../testing/evidence/audit001/emulator-logcat-errors.log)): `0` crashes, `0` Chromium JS exceptions, `0` `studio.arrowpuzzle.game` errors.
  - **Limitation / Caveat**: On `emulator-5554`, `rafIntervalMs.samples` returned `0` because OS accessibility/reduced-motion (`matchMedia('(prefers-reduced-motion: reduce)').matches`) bypasses the multi-frame glide loop in `game.js`. Also, physical device `vivo V2321` (Android 15 API 35) disconnected Wi-Fi ADB prior to final instrumentation re-run and could not be re-tested against Audit 001 edits; historical pre-Audit-001 physical device run on `V2321` is preserved separately in [`docs/testing/evidence/slice-device.log`](../testing/evidence/slice-device.log) (`325` rAF frames, `rafIntervalMs p50=16.7ms, p95=16.8ms, over20ms=1`, `pointerUpToNextRafMs p50=26.1ms, p95=44.2ms`, `appPssKiB=252749`).

---

## 16. Screenshots and recording locations

All visual assets verified directly:

- Android 16 emulator live render (Puzzle 481, rounded Bezier bends): [`docs/testing/evidence/audit001/emulator-app2.png`](../testing/evidence/audit001/emulator-app2.png) *(note: top-left system status bar clock/icons use light ink over the `#f6f4eb` background while app content renders below safe inset)*
- Chromium Classic gameplay screenshot (generated by `browser-test.cjs`): [`.work/gameplay.png`](../../.work/gameplay.png)
- Chromium Adventure `rules=2` (`Ch 4-1 · Quarter Turn`, rotating/linked indicators): [`docs/testing/evidence/audit001/chromium-adventure.png`](../testing/evidence/audit001/chromium-adventure.png)
- Chromium Studio & Editor (`Visual Editor` 6x6 cell builder, 4 tabs): [`docs/testing/evidence/audit001/chromium-studio.png`](../testing/evidence/audit001/chromium-studio.png)
- Historical baseline render: [`docs/rendering/Chromium-390x800.png`](../rendering/Chromium-390x800.png)

[Chromium tutorial recording](../testing/evidence/audit001/chromium-playback.mp4) shows four arrows leaving and the completion panel. The [Android diagnostic recording](../testing/evidence/audit001/runtime.mp4) captured an emulator System UI ANR dialog during launch. Gameplay motion is obscured in that recording.

---

## 17. Performance measurements

**28 November emulator rerun.** The current packaged APK passed instrumentation on emulator-5580 in 226.024 s. During 19 taps, median pointer-up to next animation callback was 267.6 ms and p95 was 1,037.7 ms. Among 79 animation callback intervals the median was 133.34 ms, p95 was 783.3 ms and 74 exceeded 20 ms. App-process PSS was 80,517 KiB. This run used software rendering, screen recording overlapped startup and the recording showed an Android System UI ANR. Cold launch timed out. This environment cannot establish representative phone performance. [Runner log](../testing/evidence/audit001/review-android.log)


| Domain | Metric | Measured Result | Source Evidence |
|---|---|---:|---|
| Android 16 Emulator | Cold Start (`MainActivity`) | `TotalTime: 3423ms` (`WaitTime: 3459ms`) | `emulator-cold-launch.log` |
| Android 16 Emulator | `pointerUpToNextRafMs` (`19` samples) | `p50: 73.3ms`, `p95: 149.2ms`, `max: 149.2ms` | `emulator-instrumentation.log` |
| Android 16 Emulator | Process Memory (`Debug.getTotalPss`) | `119,825 KiB` (~117.0 MiB) | `emulator-instrumentation.log` |
| Historical Android 15 (`V2321`, pre-edits) | `rafIntervalMs` (`325` frames) / Input Latency (`13` samples) / PSS | `rAF p50: 16.7ms, p95: 16.8ms, over20ms: 1`; `input p50: 26.1ms`; `252,749 KiB` | `slice-device.log` |
| Host Generator (`100,000` seeds, v1) | Generation / Certification Time | `gen p50: 0.0413ms, p95: 0.1186ms, p99: 0.2336ms, max: 14.9842ms`; `cert p50: 0.0311ms, max: 21.4989ms` | `stress-v2.json` |
| Host Matrix (`max-1152` `48x48` boards) | Generation / Solver Time / Peak RSS | `gen p50: 7.1808ms (max 17.97ms)`; `solver p50: 180.25ms (max 314.78ms)`; `peakRssKiB: 94,604` | `audit-suite.json` |

*Warm startup (`M002`), long-session leak curves (`M008`), storage quota growth (`M009`), and thermal/battery curves (`M010`) remain `NOT_STARTED`.*

---

## 18. Complete feature status matrix

Reconciled summary from [`docs/master/MASTER_TASK_REGISTRY.json`](../master/MASTER_TASK_REGISTRY.json) and [`docs/master/FEATURE_MATRIX.md`](../master/FEATURE_MATRIX.md):

- **Phases**: `25` total — `5 VERIFIED` (`P00`, `P02`, `P03`, `P07`, `P15`), `19 IN_PROGRESS`, `1 BLOCKED` (`P20`).
- **Feature/Task Groups**: `113` total — `76` fully covered (`VERIFIED`), `31` partial (`IN_PROGRESS`), `6` `BLOCKED` (`P01-T02`, `P01-T03`, `P20-T01`, `P20-T02`, `P20-T03`, `P20-T04`).
- **Microtasks (`893` total)**: `442 VERIFIED`, `320 INTEGRATION_VERIFIED`, `7 NOT_APPLICABLE`, `1 SPECIFIED`, `62 NOT_STARTED`, `61 BLOCKED` (`769 / 893` = `86.1%` completed/scoped N/A; `762 / 886` = `86.0%` of non-N/A microtasks).

*(Full 113-row table maintained in [`docs/master/FEATURE_MATRIX.md`](../master/FEATURE_MATRIX.md).)*

---

## 19. Missing features implemented

Features implemented and E2E/unit-verified during Audit 001:

1. **Full `rules=2` Mechanics Engine (Kotlin + JS + UI)**: Locks, links, rotating arrows (`CCW/CW`), reversible arrows (`R`), portals (`P1`, `P2`), toggle gates, silhouette cell masks, bounded BFS/A* solvers, and Kotlin `PuzzleBridge` methods (`startAdvanced`, `moveAdvanced`, `hintAdvanced`).
2. **Adventure Mode Chapters 1–6**: Guided playable chapters teaching Classic mechanics, Locks, Links, Rotating arrows, Portals/Gates, and Silhouettes.
3. **Additional Playable Modes**: `Time Attack` (timed clear target) and `Mastermind` (1-life tight precision), plus `9` playable Silhouette shapes (`diamond, steps, heart, star, house, arrow, leaf, crown, butterfly`).
4. **Puzzle DNA & Content Pipeline Upgrade**: All `12` Puzzle DNA metrics, `10` archetypes (`Breather, Gateway, Cascade, Spiral, Island, Knot, Maze, Symphony, Masterpiece, Mixed`), pacing/quality scoring, `mutate()`, and regenerated zero-duplicate `1,000`-level curriculum.
5. **Interactive Tutorial & Explainable Hints**: Skippable guided onboarding banner/controls on fresh profiles plus `explainHint()` reporting blocking relationships & suggested opening exit with visual hint ray guide.
6. **Puzzle Studio & Editor (4 Tabs)**: In-app `Visual Editor` (tap cells to author & validate custom puzzles), `Solver Graph` (SCC & DAG depth inspector), `Gen Lab` (seed + DNA tester), and `Replay Debugger`.
7. **UI/Motion/Haptics Polish**: Quadratic Bezier rounded arrow corners (`roundedPolyline`), cached `<path class="dot-grid">`, concurrent `flights` with ray collision prevention, collision recoil, breakthrough glow/chime, `DeviceFeedback.haptic(kind)` (`light`, `error`, `breakthrough`, `won`), Achievements (`★`) screen, Font Scaling (`Standard/Large/Extra large`), High Contrast mode, Privacy toggles (`personalize`, `analytics`), idempotent `book.ledger`, and `v1 -> v2` save schema migration.

---

## 20. Features still incomplete

- **`P20` Online & Monetization (`32` microtasks, `BLOCKED`)**: Backend API/cloud sync, global leaderboards, friend challenges/tournaments, AdMob mediation/consent/rewarded ads, and Google Play Billing/IAP entitlements.
- **`P01` Reference Runtime (`18` microtasks, `BLOCKED`) & DEX analysis**: Direct execution of `com.easybrain.arrow.puzzle.game` and DEX decompilation.
- **`P08` / `P09` / `P14` Human Validation (`8` microtasks `BLOCKED`, `1` `SPECIFIED`)**: Empirical difficulty calibration from real human players (`PLAYTEST.md`) and representative disability accessibility panel testing.
- **Unimplemented Local Enhancements (`63` microtasks `NOT_STARTED`)**: Row/column indexed occupancy structure (`P04-T02-M006`), incremental solver graph updates & queue optimizations (`P05-T01-M006/7`, `P05-T04`), constraint-solving/background generator (`P06-T04-M007`, `P16-T04-M002`), large-board overview minimap (`P10-T04-M008`), WebView object pooling & low-end device matrix (`P11-T04`), backgrounding mid-animation state continuity (`P12-T03-M007`), regional clear effects (`P12-T04-M006`), licensed WAV/OGG/ambient audio files (`P13-T02-M001/M007`), `VibratorManager` capability detection (`P13-T04-M005`), Expert mode / custom text puzzles (`P17-T11-M002/M006`), notifications (`P18-T03-M001`), Room/SQLite DB schema (`P19-T01-M001`), process death/lock/interruption/low-mem/upgrade OS tests (`P19-T03-M002,4..7`), ML models (`P22-T04`), warm startup/leak/storage/battery benchmarks (`P23-T05`), animation video capture (`P23-T07-M009`), release keystore signing + Play Store feature graphic, store copy, privacy policy, Data Safety, and Play policy verification (`P24-T01/P24-T02`).

---

## 21. REA evidence

Executed using local **REA `6.10.1`** (`analyze-javascript-application` and `audit-release-exposure`) via `.work/rea-setup-cache` (Antigravity MCP config contains no REA registration, and JADX/Ghidra/IDA/Hopper/Kuna are not installed on this host):

- **Full JS Source Scan ([`docs/testing/evidence/audit001/rea-v2-all.json`](../testing/evidence/audit001/rea-v2-all.json))**:
  - `provider`: `rea-javascript-application` (`v1`) across all `8` non-data source modules (`engine.js`, `mechanics.js`, `generator.js`, `dna.js`, `workshop.js`, `studio.js`, `touch.js`, `game.js`; `index.html` & `levels.js` excluded via `source_paths`).
  - Result: `nodes = 70`, `edges = 74`, `integrity_contradictions = 0`, `summary.browser_windows = 0`, `summary.ipc.operations = 0`, `summary.native_addon_bindings = 0` (confirming pure browser/WebView DOM modules with no Node/Electron privilege bindings).
- **Debug APK Release Exposure Audit ([`docs/testing/evidence/audit001/rea-v2-apk.json`](../testing/evidence/audit001/rea-v2-apk.json))**:
  - `target`: `app-debug.apk` (`sha256: 55a7b625e8e40581f329366c0a7a0e7699afd5bf7d5a4defb966b5ae930eb6b4`).
  - `summary`: `no_exposure_observed_in_assessed_checks: true` (`exposed: 0, high: 0, medium: 0, low: 0, unknown: 12, not_assessed: 3`).
  - **Honest Limitations reported by REA**: `android.manifest: not_assessed`, `native.hardening: not_assessed`, `macho.hardened_runtime: not_assessed`, `27` ZIP entries exceeded text/source-map allowances (`unknown`), and `3014` non-central-directory bytes exist before offset `841856` (APK v2 Signing Block). REA did **not** analyze Java/Kotlin DEX bytecode because JADX/Ghidra are absent.

---

## 22. Security findings

1. **Positive Controls Verified**:
   - **Zero Permissions**: `aapt2 dump permissions` confirms [`apk-permissions.txt`](../testing/evidence/audit001/apk-permissions.txt) declares no Android permissions (`CAMERA`, `INTERNET`, `STORAGE`, etc.).
   - **Network & Navigation Lock**: `MainActivity.java` enforces `setBlockNetworkLoads(true)` (asserted at runtime in `SliceTest`), `setAllowFileAccess(false)`, `setAllowContentAccess(false)`, single HTTPS dummy host (`https://game.arrowatlas.invalid/`), flat regex `/[a-z0-9_-]+\.(html|css|js|json|svg)` blocking path traversal, and `shouldOverrideUrlLoading -> true`.
   - **Bridge Hardening**: `PuzzleBridge.java` uses `synchronized` methods, enforces `MAX_PAYLOAD_BYTES = 262144` against DoS payloads, and returns structured error JSON rather than throwing unhandled native exceptions into WebView.
   - **Local Integrity & Privacy**: Dual-slot `localStorage` backup recovery (`arrow-atlas-1` + `-bak`), atomic reward deduplication (`book.ledger`), `personalize`/`analytics` user opt-out toggles, zero third-party ad/analytics/billing SDKs, no embedded secrets reported by the assessed checks.
2. **Remaining Security Gaps**:
   - `app-debug.apk` carries `application-debuggable` (`apk-badging.txt`, expected for debug build; release `.aab` lacks a release signing keystore).
   - A 28 November OSV query returned no matching advisories for the complete external releaseRuntimeClasspath (kotlin-stdlib 2.2.20 and annotations 13.0). Build plugins, the system WebView and future disclosures are outside that result. [OSV receipt](../testing/evidence/audit001/osv-runtime.json). No build-toolchain SCA scan was run (`P23-T06-M001` partially unverified at transitive dependency level), and `P20-T03/T04` server-side receipt/replay verification is `BLOCKED`.

---

## 23. Build and packaging results

- **`app/build/outputs/apk/debug/app-debug.apk`**: `1,122,127` bytes · SHA-256 `55a7b625e8e40581f329366c0a7a0e7699afd5bf7d5a4defb966b5ae930eb6b4` · APK Signature Scheme v2 **verified** (`Verified using v2 scheme (APK Signature Scheme v2): true`, `Number of signers: 1` in [`signature-v2.log`](../testing/evidence/audit001/signature-v2.log)).
- **`app/build/outputs/bundle/release/app-release.aab`**: `846,181` bytes · SHA-256 `7a377765d4dbef18f366bf1d82c4fc3f16ce4736fcdd975c74f93b26e4c7d7bf` · **unsigned distribution candidate**.
- **Asset Parity ([`packaging-v2.json`](../testing/evidence/audit001/packaging-v2.json))**: All `11` source files in `app/src/main/assets/` (`dna.js`, `engine.js`, `game.js`, `generator.js`, `index.html`, `levels.js`, `mechanics.js`, `studio.js`, `style.css`, `touch.js`, `workshop.js`) match byte-for-byte SHA-256 inside both `app-debug.apk` and `app-release.aab`.
- **Badging ([`apk-badging.txt`](../testing/evidence/audit001/apk-badging.txt))**: `studio.arrowpuzzle.game`, `versionCode='1'`, `versionName='0.1.0'`, `minSdkVersion:'26'`, `targetSdkVersion:'36'`, `compileSdkVersion:'36'`.

---

## 24. Exact test commands and exit codes

All commands executed against final code (`SliceTest.java` updated for Android 16 instrumentation; zero source/asset edits afterwards):

| Check | Exact Command | Result / Exit Code |
|---|---|---|
| Kotlin Unit & Witnesses | `.\gradlew.bat :engine:test :engine:seedTest --offline --rerun-tasks` | Exit `0` · `EngineTest`: `5/5` pass (`2.375s`); `SeedParityTest`: `1/1` pass (`11.766s`) |
| Node Unit + Coverage | `node --test --experimental-test-coverage tools/test-engine.cjs tools/test-lab.cjs tools/test-mechanics.cjs tools/test-touch.cjs` | Exit `0` · `4/4` suites pass (`1326.8ms`, `0` skipped; `engine.js` line `95.54%`, branch `95.17%`) |
| Chromium Primary E2E | `node tools/browser-test.cjs` | Exit `0` · `PASS` |
| Chromium Extended E2E | `node tools/browser-extended-test.cjs` | Exit `0` · `PASS` |
| Android 16 Instrumentation | `& $adb -s emulator-5554 shell am instrument -w studio.arrowpuzzle.game.test/androidx.test.runner.AndroidJUnitRunner` | Exit `0` · `OK (1 test)` in `48.016s` (`appPssKiB=119825`) |
| Content Pipeline | `node tools/content.cjs` | Exit `0` · `1,000` certified levels (`sha256 e2781946...`, `0` duplicates) |
| 100k Stress Harness | `node tools/stress.cjs 100000` | Exit `0` · `99,999` generated, `1,199,988` steps, `4,899,909` blocker checks |
| Audit Matrix + Mutation/Meta | `node tools/audit-suite.cjs 50` | Exit `0` · `7` categories, `1,000,000` transitions, `350` metamorphic, `7/7` mutants killed |
| Virtual Player Compare | `node tools/lab.cjs compare 1000` | Exit `0` · `8` player policies over `1,000` boards (`exhausted=0`) |
| App Build & AAB | `.\gradlew.bat :app:assembleDebug :app:bundleRelease --offline` | Exit `0` · Verified SHA-256 matches `packaging-v2.json` |
| Signature Check | `apksigner verify --verbose app/build/outputs/apk/debug/app-debug.apk` | Exit `0` · APK Signature Scheme v2 `true` |
| Registry Reconciler | `python tools/reconcile_audit001.py` | Exit `0` · `893` microtasks reconciled |

---

## 25. Files created and modified

- **Modified Kotlin & Android Native**: `engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt`, `Session.kt`, `engine/src/test/kotlin/studio/arrowpuzzle/engine/EngineTest.kt`, `app/src/main/java/studio/arrowpuzzle/game/MainActivity.java`, `PuzzleBridge.java`, `app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java`
- **Created Kotlin & Web Assets**: `engine/src/main/kotlin/studio/arrowpuzzle/engine/Mechanics.kt`, `app/src/main/assets/mechanics.js`, `dna.js`, `studio.js`
- **Modified Web Assets & Catalog**: `app/src/main/assets/engine.js`, `generator.js`, `workshop.js`, `levels.js`, `touch.js`, `game.js`, `index.html`, `style.css`
- **Created & Updated Tooling / Tests**: `tools/mechanics.cjs`, `tools/test-mechanics.cjs`, `tools/audit-suite.cjs`, `tools/browser-extended-test.cjs`, `tools/reconcile_audit001.py`, `tools/content.cjs`, `tools/lab.cjs`
- **Updated Docs & Evidence**: `README.md`, `docs/release/ARTIFACTS.md`, `docs/master/MASTER_TASK_REGISTRY.json`, `docs/master/FEATURE_MATRIX.md`, `docs/master/PROGRESS_TRACKER.md`, `docs/master/REQUIREMENTS_TRACEABILITY.md`, `docs/reports/REMAINING_WORK.md`, `docs/reports/FINAL_ENGINEERING_REPORT.md`, `docs/reports/FINAL_AUDIT_PACKET.md`, `docs/reports/INDEPENDENT_AUDIT_001.md`, plus `docs/testing/evidence/TEST-*.xml` and `docs/testing/evidence/audit001/*`

---

The 28 November recheck also updated `tools/audit-suite.cjs`, `tools/reconcile_audit001.py`, the generated master registry and status tables, and the audit reports. Additional raw evidence covers the corrected matrix, REA MCP response, OSV runtime query, Android runner and two recordings. These corrections affect the audit harness and records only. Both artifact hashes and all 11 packaged asset comparisons were rechecked.

## 26. Unresolved risks

1. **Physical Hardware Disconnect**: `vivo V2321` (Android 15 API 35) disconnected Wi-Fi ADB before final Audit 001 instrumentation ran; physical GPU 60Hz `rafIntervalMs`, real speaker Web Audio output, and physical vibrator tactile feel on the Audit 001 build were only partially observed (Android 16 emulator ran reduced-motion `rafIntervalMs.samples=0`).
2. **Difficulty & Fun Uncalibrated**: `1,000`-level progression curve (`58.48 -> 76.02`) relies on structural graph metrics + synthetic policies rather than human completion rates or funnel drop-off.
3. **`localStorage` Endurance & Eviction**: `app-debug.apk` stores save/backup/mastery JSON inside WebView `localStorage` rather than native Room/SQLite or Android `BackupAgent`; clearing app data or long-term ledger growth could trigger capacity issues (`P19-T01-M001`).
4. **System Status Bar Contrast on Light Theme**: In `emulator-app2.png`, light system status icons contrast poorly against the `#f6f4eb` background under edge-to-edge API 36 (aesthetic legibility defect in `MainActivity` WindowInsetsController).
5. **Large-Board Rendering & Animation Interrupts**: Mid-animation OS backgrounding (`P12-T03-M007`), screen locking, low-memory kill, and DOM overhead on dense `48x48` boards in mobile WebView lack field stress testing.

---

## 27. External blockers

1. **`P20` Backend, Leaderboards, Ads & Play Billing (`32` microtasks + `P23-T04-M016`, `P23-T06-M009`, `P14-T02-M013`)**: No live backend server, AdMob publisher/ad-unit IDs, or Google Play Console license/billing sandbox accounts exist in the workspace.
2. **Reference App Runtime (`P01-T02/T03`: `18` microtasks)**: Live APK / Play Store execution of `com.easybrain.arrow.puzzle.game` is unavailable offline without proprietary installation.
3. **DEX analysis**: Codex successfully called the REA MCP server on 28 November. DEX provider qualification remains open. [Session receipt](../testing/evidence/audit001/rea-mcp.json)
4. **Consented Human Panels (`P08-T04-M002..M006`, `P09-T01-M007`, `P14-T04-M010`)**: Zero external playtest participants or assistive-technology TalkBack/switch-access panelists have tested the build.
5. **Production Keystore (`P24-T01-M005`)**: No release upload keystore / Play App Signing credentials exist locally.

---

## 28. Remaining tasks and microtasks

Total incomplete or scoped non-verified microtasks: **`124` (`61 BLOCKED`, `62 NOT_STARTED`, `1 SPECIFIED`)** tracked exhaustively in [`docs/reports/REMAINING_WORK.md`](REMAINING_WORK.md):

- **Engineering / Code Ready to Tackle Next (`NOT_STARTED`)**: Status-bar light-appearance fix (`WindowInsetsControllerCompat.setAppearanceLightStatusBars(true)`), `VibratorManager` capability check (`P13-T04-M005`), Room/SQLite persistence (`P19-T01-M001`), row/column occupancy index & incremental DAG updates (`P04-T02-M006/8`, `P05-T01-M006/7`, `P05-T04`), backgrounding during animation (`P12-T03-M007`), OS process-death/screen-lock/interruption instrumentation tests (`P19-T03-M002,4..7`), warm-start & memory-leak soak tests (`P23-T05-M002,8..12`), licensed audio assets (`P13-T02-M001/7`), and Play Store feature graphic, copy, privacy policy, Data Safety, and release signing verification (`P24-T01/P24-T02`).
- **Blocked Until External Dependencies Arrive (`61 BLOCKED` + `1 SPECIFIED`)**: `P20`, reference APK observation, human calibration/accessibility testing, and release signing keystore.

---

## 29. Final release-readiness verdict

**VERDICT: NOT READY FOR GOOGLE PLAY STORE PRODUCTION RELEASE — APPROVED FOR CONTROLLED INTERNAL / CLOSED BETA TESTING.**

Current corpus and rule tests passed. The latest emulator run passed functional instrumentation and showed severe callback delays. Earlier failed runs are retained as separate evidence. For personal developer accounts created after 13 November 2023, Google also requires 12 continuously opted-in closed testers for 14 days before applying for production access. Account eligibility was not supplied. [Play Console requirements](https://support.google.com/googleplay/android-developer/answer/14151465). Shipping to Play Store production remains blocked until `P20` decisions (offline-only release scope vs billing/ads), production keystore signing (`app-release.aab`), physical device audio/frame re-verification, status bar theme contrast polishing, Play Store Data Safety/policy artifacts, and real-player difficulty/accessibility calibration are completed.
