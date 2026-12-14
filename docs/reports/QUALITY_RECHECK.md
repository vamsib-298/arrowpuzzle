# Arrow Atlas quality recheck

Source baseline `123449a`, 14 December 2026. Scope covers the packaged 2D catalog and host-side algorithms. Cube mode, device insets, rendering speed, physical finger input and human difficulty calibration need separate checks.

## Registry

I flattened the phases, tasks and microtasks in [the registry](../master/MASTER_TASK_REGISTRY.json), counted 902 unique IDs across 902 rows and checked that every evidence reference has a catalog key. The checkpoint still identifies itself as the Audit 003 baseline. Keys alone cannot prove the linked tests passed.

| Recorded status | Rows |
|---|---:|
| VERIFIED | 460 |
| INTEGRATION_VERIFIED | 324 |
| IN_PROGRESS | 46 |
| BLOCKED | 34 |
| IMPLEMENTED_UNVERIFIED | 26 |
| NOT_APPLICABLE | 7 |
| NOT_STARTED | 3 |
| TEST_FAILED | 2 |

The stored classifications yield 784 verified or integration-verified, 83 of 113 groups and 13 of 25 phases marked verified. The older 868 included seven exclusions and preceded [the baseline downgrades](AUDIT003_EVIDENCE_RECONCILIATION.md). V5 and V6 have separate task lists. P09-T04-M003 needs updated cohort evidence and P19-T04-M002 needs content-revision migration evidence before changing those two recorded failure statuses. Generator identity alone cannot certify all migrations.

## Reproduced checks

* `node tools/audit-usability.cjs .work/quality-viewport.json` exited 0. Across 1,000 boards at 390 CSS pixels the legacy estimates were 100 low, 650 medium, 250 high, 250 needing zoom and mean clutter 0.65. Audit 002 had 559 high and 275 needing zoom on the same legacy scale. The separate device model estimated 356 low, 644 medium, zero high and 40 needing zoom. Both models classified the first 100 low with zero needing zoom. Keep the two scales separate when assessing improvements.
* `node tools/stress.cjs 10000` exited 0. Seeds 1 through 10,000 generated 10,000 certified solutions, zero exhaustions, 490,000 blocker comparisons and 120,000 paired Classic command replays. This range excludes historical seed 42794. Concurrent host load makes this unsuitable for latency comparisons.
* In `node --test tools/test-touch.cjs tools/test-engine.cjs tools/test-generator-identity.cjs tools/test-stage02.cjs tools/test-stage03.cjs tools/test-v6-fixes.cjs tools/test-incremental-graph.cjs`, the six non-browser files passed including three generator identity cases, 100,000 synthetic touch cases, indexed arrowhead selection, undo graph restoration, worker contracts and Expert generation through 24×24. The V6 browser case failed during the sandbox run and the combined process stalled. Do not count this as a clean suite.

The isolated `node --test tools/test-v6-fixes.cjs` run reproduced exit 1 while waiting for four SVG arrows. New profiles start in 3D Cube. After the test fixture explicitly selected Classic, the standalone Chromium run exited 0 with one pass, zero failures and zero skips. The original assertions cover hints, haptics, sandbox visibility, victory navigation and duplicate XP. The combined sandbox run was interrupted after the stall.

## Historical evidence and limits

The [stored touch sample](../testing/evidence/audit003/product-heat.log) at 390 CSS pixels used 27,032 simulated taps across 200 boards. It recorded 99.04% intended hits, 0.06% wrong arrows and 0.90% ambiguous rejections. The [existing catalog report](../level-generation/WEAK_LEVEL_REGISTER.json) lists zero exact or symmetry duplicates, one approximate structural repeat and 217 adjacent same-family pairs. These historical analyses need fresh device and player comparisons before drawing conclusions about fatigue, pacing or actual mistaps.
