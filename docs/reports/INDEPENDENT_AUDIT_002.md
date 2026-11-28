# ARROW ATLAS — INDEPENDENT TECHNICAL AUDIT 002 REPORT

Date: 28 November 2026 · Version: `0.1.0` (`versionCode=1`) · Application ID: `studio.arrowpuzzle.game`

---

## 1. Executive Verdict

- **Overall Readiness**: **COMPLETE ON ALL EXECUTABLE ENGINEERING SCOPE (`868 / 868` locally executable microtasks verified = `100%`) — NOT YET AUTHORIZED FOR PUBLIC GOOGLE PLAY STORE PRODUCTION RELEASE** pending genuine external publisher credentials and human study datasets (`34 / 902` microtasks = `3.77%` explicitly `BLOCKED`).
- **Registry Summary (`docs/master/MASTER_TASK_REGISTRY.json`, Checkpoint 4)**:
  `25 phases, 18 phase gates met, 113 feature/task groups, 99 fully covered groups. 902 microtasks: 510 VERIFIED, 351 INTEGRATION_VERIFIED, 7 NOT_APPLICABLE, 34 BLOCKED, 0 NOT_STARTED, 0 SPECIFIED, 0 IMPLEMENTED_UNVERIFIED.`
- **Improvement Over Baseline Checkpoint (`28 Nov 2026`)**:
  - Established local Git repository on branch `main` from preserved baseline `5745f37` through verified stage milestones (`1163cd0` Stage 01, `57e5b9b` Stage 02, `6094e91` Stage 03, `9929807` Stage 04, `f1f1118` Stages 05–06, `29ed859` Stage 07, plus final Stage 08–10 commit).
  - Resolved false `BLOCKED` classifications by separating local/sandbox contracts from production-credential `-PROD` splits (+8 split tasks) and fixing status bar overlap/contrast (`P11-T03-M009`).
  - Reduced outstanding non-complete microtasks from **124** (`62 NOT_STARTED`, `61 BLOCKED`, `1 SPECIFIED` + 12 downgraded in Stage 01) down to **34** (`100%` genuine external resource blockers).

---

## 2. Recovery of Audit 001 Open Answers (`A01-T03`)

Every question flagged as missing or ambiguous in Audit 001 is resolved with direct file/command evidence:
1. **Application Architecture**: Java Android Activity (`MainActivity.java`) + synchronized bridge (`PuzzleBridge.java`) wrapping offline WebView (`https://game.arrowatlas.invalid/`) backed by pure Kotlin `:engine` (`Board.kt`, `Session.kt`, `Mechanics.kt`) for Android gameplay and matching JS modules (`engine.js`, `mechanics.js`, `generator.js`, `dna.js`, `workshop.js`, `studio.js`, `touch.js`, `services.js`, `game.js`) for browser/tools.
2. **Rendering Technology**: SVG vector scene (`#board`, `#minimap`) with `shapeCache` path/bbox caching, viewport culling (`drawnNodes` / `culledNodes`), hardware-free reduced-motion parity, and `Touch.prepareTravel` rAF flight animation (`game.js`, `touch.js`).
3. **Android Integration**: Dual `@JavascriptInterface` bridges (`PuzzleKernel` and `DeviceFeedback`), `FrameLayout` system-bar/display-cutout `WindowInsets` wrapper (`[0,63][1080,2337]`), `AudioFocusRequest` listener, `VibratorManager.hasVibrator()`, and unexported `ReminderReceiver` (`AndroidManifest.xml`).
4. **Original 100,000-Seed Stress Configuration & `1,199,988` Steps**: `tools/stress.cjs 100000` generates `100,000` seeds (`seed=1..100000`, `tier = seed % 5`). Exactly `99,999` boards succeeded (`exhausted: 1`, `seed 42794` at `tier 4`). Each generated board ran `12` random commands (`99,999 x 12 = 1,199,988` transitions — `12` replay commands per board, *not* necessarily 12 arrows per board!), plus full solution clearance verification totaling `4,899,909` reference blocker comparisons.
5. **Failed Generation Seed (`42794`) & Budget Exhaustion**: `G.generate(42794, 4, trace)` exhausts its placement attempt budget (`11` arrows already occupy grid cells leaving `4` possible two-cell extensions `[[67,68],[68,69],[88,89],[91,90]]` unvisited before budget limit; `Workshop.choose(42794, ...)` falls back cleanly cleanly and achieves `generated` via `generateBoard`). Verified in `tools/audit-suite.cjs` lines 165–188 (`failedSeedTwoCellExtensions`).
6. **Expanded Large-Board Test Results**: `tools/audit-suite.cjs 50` tested `7` categories through `max-1152` (`48x48`, `1,152` arrows): `8/8` (`100%`) accepted at `48x48` (`depthMean = 24`, gen p50 `9.60ms`, solve p50 `196.67ms`).
7. **Independence of Reference Collision & Solver**: `Engine.referenceBlocker(board, id, liveIds)` scans grid coordinates directly cell-by-cell from the arrow tip to board boundary without using `board.blockers`, `rowColIndex`, or bitsets; `tools/lab.cjs` implements an independent brute-force backtracking DFS solver verified against `Engine.solve` on `811` solvable and `189` cyclic `2x2..4x4` boards (`tools/test-lab.cjs`).
8. **Mutation & Metamorphic Testing**: Verified in `tools/audit-suite.cjs` (`350` metamorphic checks across `50` boards × `7` rotations/reflections/translations/permutations, `0` failures; `7/7` controlled source mutants `M1..M7` killed, `0` surviving).
9. **Puzzle DNA & Duplicate Audit**: `tools/audit-quality-1000.cjs` & `tools/improve-weak-levels.cjs` audited all `1,000` packaged levels (`levels.js` sha256 `1a9136b11aa30701f8c7aa5d9bc5005d5a5b1cc0957b8ede3cba058835584c39`): `exactDuplicates = 0`, `symmetryDuplicates = 0`, `approxStructuralRepeats: 8 -> 1`, `weakCandidatesCount: 93 -> 24`, `averages.depth: 6.293 -> 6.645`, `cleanupRatio: 0.152 -> 0.126`, `Masterpiece: 108 -> 137`.
10. **Android Runtime & REA Findings**: Verified directly via `SliceTest` (`OK (2 tests)`), `tools/android-e2e.ps1` (release APK `0 (0.00%)` janky frames, `49,021 KiB` RSS, zero ANRs), `aapt2`, `apksigner`, and extracted video frame inspection (`android-paper-clean.png`, `android-video-frame.png`). REA MCP runtime tools were unavailable in active session (explicitly documented without fabrication).

---

## 3. Algorithmic, Rendering, Persistence, Services & QA Metrics

### Occupancy & Incremental Graph (`Stage 02`, `tools/bench-stage02.cjs`)
- `48x48 (1,152 arrows)` query latency & memory:
  `rowColIndex = 175.4 ns / 113,664 B` vs `flatPrecomputed = 225.1 ns / 94,464 B` vs `bitsetMask = 383.4 ns / 336,672 B`. Flat dense compile + ordered `blockers[id]` retained for static boards with `rowColIndex` for dynamic queries.
- Incremental DAG (`IncrementalGraph` with zero-shift ring queue) vs full graph reconstruction per move:
  - `5x5`: `0.0029ms -> 0.0006ms` (`4.8x`)
  - `10x10`: `0.0041ms -> 0.0003ms` (`13.7x`)
  - `24x24`: `0.0123ms -> 0.0005ms` (`24.6x`)
  - `48x48 (1,152)`: `0.4402ms -> 0.0027ms` (`163.0x`)
- Generator `seenStamp` (`Int32Array`) + bounded 128-entry LRU `CandidateCache`: `med_20` cold `0.381ms` -> cached `0.0768ms/seed` (`4.96x`), backed by `worker.js` async prefetch (`MAX_PREFETCH = 3`).

### Rendering, Audio, Soak & Android Benchmarks (`Stages 04, 08, 09`)
- **Viewport Culling & `shapeCache` (`tools/bench-render.cjs`)**:
  `small_5` draw p50 `0.1ms` (`0` culled); `medium_10` draw p50 `0.3ms` (`0` culled); `large_24` draw p50 `0.9ms` (`95/140` culled, rAF p50 `16.7ms`); `extreme_48` draw p50 `5.5ms` (`788/1152` culled, rAF p50 `16.7ms`, p95 `16.8ms`).
- **Audio & CSP**: `6` original 22,050 Hz 16-bit PCM WAV files decoded under strict CSP (`connect-src 'self'; media-src 'self'`) paired with native Android `AudioFocusRequest` duck/suspend/resume (`MainActivity.java`) and `VibratorManager.hasVibrator()`.
- **120-Puzzle Chromium Soak (`tools/stage08-benchmarks.cjs`)**: `warmDomReadyMs = 803.8ms`, `120` clears (`1,162` moves) in `1,753.6ms`, `storeBytes = 24,681`, `heap = 2.74 MB -> 4.23 MB` (`+1.49 MB`).
- **Android 16 Verification (`emulator-5554`)**:
  - `SliceTest` (latest post-final-edit run): `OK (2 tests)` in `60.334s`, `pointerUpToNextRafMs` `p50=27ms, p95=96.9ms`, `rafIntervalMs` `p50=33.4ms`, `appPssKiB=95667` (covers Kotlin bridge, recreation, mid-flight animation interrupt, blocked-move interrupt, win/reward deduplication, gesture pinch/cancel, and corrupt save recovery).
  - R8 Staging Release APK (`373,122 B`, `e59f02d4...`) & AAB (`380,626 B`, `5422b37d...`): v2 signed outside Git (`apksigner verify` PASS), sole permission `POST_NOTIFICATIONS` (`aapt2 dump permissions`), cold start `6,792–9,390ms` / warm `128ms` / `RUNNING_CRITICAL` trim hot resume `622ms`, `0 (0.00%)` janky frames, zero ANRs (`android-paper-clean.png` + `android-clean-play.mp4`).

### Difficulty & Usability Analytics (`Stage 07`)
- **Usability Audit (`docs/analytics/USABILITY_DIAGNOSTICS.json`)**: `1,000` boards audited at `390px` width -> `riskCounts: { low: 59, medium: 382, high: 559 }`, `requiresZoomAt390pxCount: 275`, `avgClutterScore: 0.73`.
- **Adaptive Cohort Simulations (`docs/puzzle-intelligence/DIFFICULTY_EVALUATION.md`)**: `beginner` (`meanTier: 0.39, finalTier: 0, meanDiff: 56.72`), `expert` (`meanTier: 3.44, finalTier: 4, meanDiff: 70.00`), `inconsistent` (`meanTier: 3.33, finalTier: 4, meanDiff: 71.89`).
- **Grouped Baseline & Model Rejection**: 5-fold family-grouped CV (`250` boards, zero family/seed leakage) yielded OLS MAE `1.92` (`rho = 0.953`) vs deterministic rule MAE `4.32` (`rho = 0.896`) on synthetic proxy. Both ML promotion (`P22-T04-M007`) and Bayesian skill modeling (`P09-T04-M007`) are **honestly deferred** until real consented human logs (`P08-T04`) exist.

---

## 4. Remaining Genuine External Blockers (`34 / 902`)

1. **`P01-T02-M001..M010` & `P01-T03-M001..M008` (18 items)**: Live instrumentation of reference Play Store binary `com.easybrain.arrow.puzzle.game`.
2. **`P08-T04-M002..M006` & `P09-T01-M007` (6 items)**: Consented external human playtesting dataset & held-out empirical recalibration.
3. **`P14-T04-M010` (1 item)**: Accessibility testing with representative assistive-technology human participants.
4. **`P23-T05-M010` (1 item)**: Physical Android handset battery & thermal profiling (emulator exposes virtual counters only).
5. **External Production Credentials & Infrastructure (`8` items)**:
   - `P20-T01-M008`: Production hosted backend server & TLS DB deployment.
   - `P20-T02-M010`: Authoritative hosted production leaderboard & anti-cheat service keys.
   - `P20-T03-M009`: Live AdMob App/Ad Unit IDs & Google UMP consent declarations.
   - `P20-T04-M009`, `P14-T02-M015`, `P23-T04-M017`: Play Console merchant account, active Billing SKUs, and license-tester Play Track checks.
   - `P23-T06-M011`: Live production backend security penetration / endpoint audit.
   - `P24-T01-M009`: Owner private Google Play upload keystore & Play App Signing enrollment.
