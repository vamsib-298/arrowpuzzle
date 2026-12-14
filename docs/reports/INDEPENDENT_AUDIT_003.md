# Independent audit 003 · 14 December 2026

> See [the simplified release recheck](MINIMAL_ANDROID.md) for the latest package hashes and player-facing changes. The results below describe the earlier build.

**READY_FOR_INTERNAL_TESTING** for offline evaluation. This pass reviewed the existing product at 123449a and committed the interface and sandbox changes at 675ca42. The working tree already contained 1.0.10 versioning and revised launcher artwork. Both were used in the packages and remain outside the source commit. Do not expect a clean checkout of that commit alone to reproduce the package hashes.

## Scope and evidence

1. The [902-row reconciliation](QUALITY_RECHECK.md) counts 460 verified and 324 integration-verified. Seven exclusions remain separate. 111 rows have other statuses. Status labels describe the stored registry. The recheck did not independently replay every row. See [the earlier gate and evidence analysis](AUDIT003_EVIDENCE_RECONCILIATION.md).
2. [Mobile usability](MOBILE_USABILITY_REPORT.md) and the [new viewport sample](QUALITY_RECHECK.md) separate synthetic selection risk from device observations. High-density levels still require zoom. No paired physical before/after test was collected.
3. [Product quality](PRODUCT_QUALITY_REPORT.md) covers actual mobile layouts and current controls. Generator stress produced 10,000 certified boards. Previously stored similarity results remain historical.
4. Adaptive Endless ran in Chrome. Long-horizon player calibration and the registered cohort failure remain open.
5. [Cross-engine parity](CROSS_ENGINE_PARITY_REPORT.md) covers 4,080 paired commands. No divergence was reported within that sample.
6. The table below separates engine and UI coverage. See [systems evidence](SYSTEMS_RECHECK.md).
7. The progress track now exposes the percentage, quarter boundaries and unclipped particles. The victory sheet has a 100% medal and centered actions. Replaced inconsistent system glyphs in the top bar and toolbar with inline vector icons. Scoped delayed Cube completion to the finished session.
8. Browser checksum recovery, anti-rollback and legacy migration checks passed. Process death during storage writes remains open.
9. A supported previous catalog must retain progress across a revision or explicitly invalidate incompatible move history without double credit. This gate remains open.
10. No phone soak or comparable frame and thermal benchmark ran. Host timings include high memory contention.
11. See [generator and touch results](QUALITY_RECHECK.md) and [Gradle seed tests](ANDROID_RECHECK.md). Only the Gradle seed suite reached 100,000 in this pass.
12. [Images and video](../testing/evidence/audit003/celebrations/) include a Cube start, early game, victory, intermediate, advanced, Expert, Adventure and Studio. These are Chromium captures unless labeled Android.
13. The Android package declares POST_NOTIFICATIONS. WebView access restrictions and remaining checks are described in [systems evidence](SYSTEMS_RECHECK.md).
14. The debug gate now denies missing native capability declarations. Test service source still ships. Keep commercial integrations disabled.
15. Player validation needs consented sessions. Record first clear time, wrong selections, intentional zoom, fatigue, motion preference and abandonment by device and level, including participants using accessibility settings.
16. [Build commands, versions, signatures and hashes](ANDROID_RECHECK.md) and [release gates](RELEASE_READINESS.md) document the candidate.

## Coverage by mechanic and mode

| Feature | Evidence from this pass |
|---|---|
| Classic | Paired commands, Chromium pointer play, blocked exit, undo, pause, reload and win |
| Cube | Generator and solver levels 1–20, five themes, orbit, picking and four milestone events |
| Locks | Advanced engine suite |
| Links | Engine and linked removal through Chrome |
| Rotation | Advanced engine and Adventure chapter completion |
| Reversal | Advanced engine and Adventure chapter completion |
| Portals | Engine deadlock case and navigation to chapter |
| Gates | Advanced engine |
| Mask | Engine geometry and silhouette selection |
| Zen, Daily and Endless | Standard Chrome navigation and gameplay checks |
| Adventure | Eleven chapter probe and selected Chrome chapters |
| Flow | JS unlimited lives check |
| Expert | Generated 24 × 24, minimap and zoom |
| Time Attack and Mastermind | Extended Chromium smoke checks |
| Art and custom | Silhouette selection, editor rejection and playable board |
| Studio | Editor, graph, generation and replay tabs |

## Reproduction

| Command | Observed result |
|---|---|
| node tools/browser-test.cjs | Exit 0, one browser scenario across three viewport widths |
| node tools/browser-test.cjs --milestones | Exit 0, Classic, linked and Cube checks plus four audio renders |
| node tools/browser-test.cjs --film | Exit 0, one MP4 |
| node tools/browser-extended-test.cjs | Exit 0, one extended scenario. Capture destination then moved to the current audit directory |
| node --test tools/test-v6-fixes.cjs | Exit 0, one pass after correcting the Classic startup fixture |
| node --test tools/test-stage06.cjs | Exit 0, two passed, zero skipped, local contracts only |
| node --test tools/test-sandbox-gate.cjs | Exit 0, seven passed |
| Gradle engine and seed tests | Exit 0, ten passed, zero skipped |
| Gradle APK, Android test APK and release bundle | Exit 0, all 69 packaged asset checks passed |

The broader combined runs did not establish a clean aggregate exit. The V6 case initially timed out against Cube. The sequential systems log stalled after persistence. Counts above refer to independent runs. A passing sandbox simulation does not resolve the pending-state anomalies reported by the economy fuzz run.
