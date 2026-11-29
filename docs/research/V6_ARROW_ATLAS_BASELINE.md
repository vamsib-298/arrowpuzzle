# V6 comparison baseline — Arrow Atlas

**Purpose:** freeze the Arrow Atlas side of the V6 comparison before changing production code. This is a working-tree baseline, not a clean release build. The reference-project clone/source inspection is in progress; no conclusion about which game is better follows from these local measurements.

## Revision and measurement environment

- Date: 2026-11-28.
- Git parent: `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`.
- Branch: `main`.
- Working tree was already dirty before V6 work began: 97 paths appeared in `git status --short`, including V5 production changes, research documents, and earlier test/evidence outputs. Do not treat that set as changes from this V6 investigation.
- Runtime used for Node measurements: Node `v26.13.0`, Windows x64.
- Android toolchain identified in `README.md`: Gradle 8.14.8, AGP 8.11.1, Kotlin 2.2.20, JDK 21, Android SDK 36. No fresh APK was built for this baseline.

### Frozen Arrow Atlas source hashes

SHA-256 of source bytes at the time of this baseline:

| File | SHA-256 |
|---|---|
| [`engine.js`](../../app/src/main/assets/engine.js) | `8bb6fc608630c507dd018d0fecd8683f8e9b8111294081efabe5c780d38ff75c` |
| [`generator.js`](../../app/src/main/assets/generator.js) | `18b8aab988a362fe02efb91a7cfcffbac992c43f84926aff487918932f21628c` |
| [`touch.js`](../../app/src/main/assets/touch.js) | `13da16c2083e3332ef0b1e652e761f52db57e24d8e0b8da43e6403e4dedebcaf` |
| [`campaign.js`](../../app/src/main/assets/campaign.js) | `744792235ab08d211efb30fcdc72d8c37b69eb590a16be2f368994eb43581e00` |
| [`game.js`](../../app/src/main/assets/game.js) | `108376aaa758232ba9759d55d0e63c5560b44a585c0ca133a081a94f4c4177e6` |
| [`workshop.js`](../../app/src/main/assets/workshop.js) | `9c4b4e6e11b87d3c85405008dd688e8f80e2995871c0639c308afb6c8cf4993e` |

## Arrow Atlas implementation baseline

| Area | Observed implementation | Contract and boundary |
|---|---|---|
| Android architecture | One Java [`MainActivity`](../../app/src/main/java/studio/arrowpuzzle/game/MainActivity.java) hosts a local WebView; the Kotlin [`:engine` module](../../engine/src/main/kotlin/studio/arrowpuzzle/engine) serves gameplay state and geometry through the `PuzzleKernel` JavaScript bridge. Rendering/UI is [HTML/CSS](../../app/src/main/assets/index.html) and SVG. | WebView network loads are blocked; only app-local asset names matching an allow-list are served. Android and browser evidence must remain distinct. |
| Static board model | Kotlin [`Board`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt) / JavaScript [`Engine.compile`](../../app/src/main/assets/engine.js) validate a grid up to 48×48, non-overlapping orthogonal arrow paths, derive blocker/dependent lists, and reject an arrow facing its own body. | For removal-only rules, solving is Kahn topological removal. Runtime blockers, a geometric coordinate oracle, and solution replay are separate checks. |
| Dynamic board updates | Kotlin [`SpatialOccupancyIndex` and `IncrementalGraph`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt), and the matching JavaScript row/column and incremental structures, support nearest-blocker and removal/undo workloads. | Correctness is checked against reference blockers in unit/property tests. The alternative representation microbenchmarks are not user-experience evidence. |
| Generation | The [version-2 generator](../../app/src/main/assets/generator.js) uses 32-bit LCG-derived choices, graph-guided reverse construction, bounded attempt counts, fixed geometry bounds and bounded caching; [`Workshop`](../../app/src/main/assets/workshop.js) provides certified fallbacks. | Seed is not a unique puzzle ID. Generator failure is possible; exact generation success rate varies with the chosen workload. Campaign identities and snapshots are described in [V5-03](./INFINITE_PROGRESSION_ARCHITECTURE.md). |
| Input | [`Touch.pickIndexed`](../../app/src/main/assets/touch.js) ranks geometric polyline/arrowhead distance from spatial buckets and can return an ambiguity result. Game code evaluates legality only after an arrow is selected. | Synthetic heatmaps are not human finger measurements. Rejection, correct selection and wrong selection must be reported separately. |
| Progress and recovery | The [journal](../../app/src/main/assets/journal.js) uses two localStorage slots, checksums, save generations, an exact active-board snapshot and replayable attempts. Kotlin [`Session`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Session.kt) holds immutable data-class states. | Browser localStorage is not a Room/SQLite transaction. Do not infer native transactional durability or cross-install migration. A previous-slot failure cannot be hidden behind a successful in-memory state. |
| Motion and graphics | [SVG elements](../../app/src/main/assets/index.html), the [JavaScript game loop](../../app/src/main/assets/game.js) requestAnimationFrame driver, elapsed-time quartic escape progress and analytical spring recoil; reduced-motion support is present. | Frame measurements on desktop do not establish device frame time, battery or thermal behavior. Motion does not alter logical collision state. |
| Economy | [Local reward ledger](../../app/src/main/assets/game.js) and [test/sandbox services](../../app/src/main/assets/services.js); production billing/ad credentials/providers have not been established by this baseline. | XP is not a coin wallet. Purchases, refunds, and subscriptions are not certified as live store transactions. |

These are source observations, not comparative rankings. The reference project must be frozen and its corresponding contracts inspected before populating C006 comparisons.

## Baseline verification

### Kotlin JVM engine

Command:

```powershell
.\gradlew.bat :engine:test --offline --console=plain
```

Exit code `0`; output: `BUILD SUCCESSFUL in 11s`. The test XML reports `CrossEngineParityTest`: 1 test, 0 failures, 0 errors, 0 skipped; `EngineTest`: 8 tests, 0 failures, 0 errors, 0 skipped. The console also reports that most compile/test tasks were up-to-date.

### Node, geometry, generator, touch and campaign regression gate

Command:

```powershell
node --test tools\test-engine.cjs tools\test-mechanics.cjs tools\test-research-adoptions.cjs tools\test-stage02.cjs tools\test-campaign.cjs tools\test-generator-identity.cjs tools\test-touch.cjs
```

Exit code `0`: **18 tests passed, 0 failed, 0 skipped**. This includes 100,000 synthetic touch cases, campaign identity/cancellation checks, static engine contracts, advanced rules, and research-adoption regressions. It is not a reference-app comparison.

### Arrow Atlas Stage 02 benchmark

Command:

```powershell
node tools\bench-stage02.cjs baseline
```

Exit code `0`. Single local run, not a controlled cross-application benchmark:

| Workload | Board | Compile per board | Precomputed blocker query | Graph op |
|---|---:|---:|---:|---:|
| Small | 5×5, 6 arrows | 0.0416 ms | 513.7 ns | 0.0249 ms/op |
| Medium | 10×10, 24 arrows | 0.2894 ms | 179.1 ns | 0.0297 ms/op |
| Large | 24×24, 140 arrows | 1.482 ms | 402.2 ns | 0.0544 ms/op |
| Extreme | 48×48, 1,152 arrows | 31.842 ms | 644.5 ns | 1.215 ms/op |

Generator workloads were 32/40 successful at 10×10/20 arrows (1.038 ms/seed), 20/25 at 20×20/100 arrows (9.381 ms/seed), and 8/8 at 48×48/1,152 domino arrows (23.401 ms/seed). Repeated medium cached requests were 32/40 successful at 0.1568 ms/seed. The script does not report p50/p95/p99 for these generator samples, allocations, APK memory, or device cost. Do not compare these numbers to a reference build unless board data, outcomes, device/VM and measurement boundaries match.

### Current campaign regression evidence

The existing V5 campaign harnesses are part of the current-tree baseline, not a result about the competitor:

- `node tools\measure-campaign.cjs --check` — exit `0`; **3,067/3,067** sampled stored/generated/fallback witnesses independently replayed and **2,067/2,067** generated positions reproduced from a cold cache. The sample includes a certified packaged fallback that duplicates catalog board 998.
- `node tools\test-campaign-browser.cjs --write-evidence` — six browser scenarios and worker geometry parity passed; evidence is [campaign-browser.json](../testing/evidence/v5/campaign-browser.json). This harness writes its evidence file, so use the check-only/default mode for a non-destructive rerun.
- The [physical Galaxy A54 report](../reports/ANDROID_RUNTIME_EVIDENCE.md) is a test-suffixed debug build from the V5 campaign task. It is not a new V6 build or a comparative competitor run.

## V6 comparison status

No Arrow Atlas production source has been edited for V6. The primary reference is GPL-3.0; analysis will remain isolated from production code. The exact upstream commit, complete module/file/dependency/test inventory, historical-to-current source differences, and evidence-backed comparisons are pending the isolated clone/source audit.

The following comparisons remain **INSUFFICIENT_EVIDENCE** until both implementations have comparable evidence: generation p50/p95/p99 and failure rates, solver correctness and timing, touch errors, camera responsiveness, render/input latency, lifecycle and storage failure behavior, ad callback/consent behavior, device memory/CPU/thermal behavior, human challenge/comfort, and comparative player preference.

## Reproduction

Run the three commands above from the repository root in PowerShell. Capture a new source hash manifest before any later V6 production change; do not overwrite prior audit evidence files to rerun an experiment.
