# Arrow Puzzle • streamlined release candidate

14 December 2026 · com.arrowpuzzlee.app · version 1.0.10 (11) · READY_FOR_INTERNAL_TESTING

The app version and launcher artwork were already in the workspace. These builds include those edits. Confirm version code availability in Play Console before upload.

## Player flow

Choose **3D Cube**, **Classic** or **Normal**. Normal renders the campaign with black arrows on white. The 90-second option is available in each mode. Timed and untimed sessions have separate saves. Levels provides direct entry, pages of twelve and a six-by-six editor. Play validates the final draft too. There is one local custom puzzle slot. Creating and playing a new puzzle replaces that slot. Retired modes are omitted from player navigation. Their progress records are preserved.

The Cube keeps its first 20 levels. Level 21 uses 5×5 faces and level 61 uses 6×6. Occupancy targets increase to 54 pieces. Placement constraints can reduce that count. Older saved Cube layouts are checked against the legacy generator before replay. Classic and Normal continue procedurally after the 1,000 packaged levels.

Flight progress starts on the first frame. The path sampler drops the previous collinear tip, and crossing flights no longer retire each other. Cube turns follow the bevel and each flight reuses its WebGL buffers. The new score has softer peaks, longer decays and a short cancellation fade. See [audio measurements](PRODUCT_QUALITY_REPORT.md).

## Tests

- node tools/browser-test.cjs --minimal passed mode count, black ink, paging, timer pause and expiry, level 1001, custom board creation and resume, Cube progression and legacy layout restoration.
- node tools/browser-test.cjs --milestones passed four motifs and Cube plus Classic thresholds. The [preview](../testing/evidence/audit003/celebrations/milestones.mp4) uses Chrome frames with offline chimes. It cannot measure device smoothness.
- node tools/test-campaign-browser.cjs passed warm worker, fallback, pinned revision, exact decimal, cancelled worker and stale navigation cases.
- node tools/test-cube3d.cjs verified levels 1 through 200 and five rendered styles. Standard and extended Chromium runs also passed during UI development. Legacy tests call retired engines directly. Those tests do not establish player access to retired modes.
- node --test tools/test-campaign.cjs tools/test-engine.cjs tools/test-touch.cjs tools/test-mechanics.cjs tools/test-mechanics-exhaustive.cjs tools/test-incremental-graph.cjs tools/test-generator-identity.cjs tools/test-sandbox-gate.cjs passed 20 tests with zero skips.
- Gradle offline :engine:test :engine:seedTest :app:assembleRelease :app:bundleRelease :app:assembleDebugAndroidTest succeeded. Gradle reused engine results on the final build.

## Package checks

| Output under app/build/outputs | SHA-256 |
|---|---|
| apk/release/app-release.apk | a0ca4686162524873430756ccefc7136c20136c30852e74a0c4f73b736108ddd |
| bundle/release/app-release.aab | 8f05447220baa17f82f5a4ef4d76e87fe9cf4a6fd4d05a2e1c7c6465f7a8dc86 |

All 23 expected assets matched in both archives, including the release-only services.js override that excludes test adapters. The only declared permission is POST_NOTIFICATIONS. APK v2 signature passed. Bundle jarsigner returned 0 with chain, self-signing, timestamp, attribute and manifest ordering warnings. Check the expected upload certificate and Play acceptance. The purchase experiments are excluded from supported gameplay. Do not activate those integrations based on simulator results.

No phone was found in USB or wireless ADB discovery. Physical speaker, haptic feedback, touch and performance checks, human accessibility testing, Play Console validation and final Data safety declarations remain open. No Play submission was made.

## Android release smoke test

The signed release installed on an isolated small_phone API 36 emulator at 720 × 1280. A real ADB input tap removed one Cube piece and the counter changed from 10 to 9. The [mode selector](../testing/evidence/audit003/celebrations/android-menu.png) opened and Normal accepted four input taps. The [victory screen](../testing/evidence/audit003/celebrations/android-victory.png) showed all four arrows cleared. The emulator used software graphics and no audio.

Cold activity launch reported 22,722 ms, and the first capture still showed a blank surface. Later captures showed the game. Android displayed "Process system" and "System UI" responsiveness warnings. The test continued after Wait. This is a functional smoke test only. Investigate startup, frame pacing and the system warnings on physical hardware before promoting the release.
