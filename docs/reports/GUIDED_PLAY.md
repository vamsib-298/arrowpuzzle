# Guided progression and rewarded help

Fresh installs start on a two-arrow board in Normal. Tap the highlighted arrow to learn the rule through play. An existing save resumes its own mode and board. The mode menu still offers Normal and 3D Cube and the optional timer. Clear the board to advance. Create opens the custom editor. There is no level selector.

Normal orders the catalog by a structural score for arrow count, board size, chain depth and path length. This estimates difficulty. It is not calibrated against human players. Level 2 introduces blocking. From level 21, straight path segments can become additional arrows, subject to a successful solve and replay. Normal continues procedurally past 1,000. Existing Normal saves take priority over retired Classic sessions. When a Normal session is absent, its Classic counterpart transfers with the corresponding wins and reward records. Timed saves follow the same rule independently. Procedural difficulty increases in five bands and then caps board size at 24×24. Every candidate must pass solution replay. A packaged witness covers generation failure.

Each attempt has two hints and three undos. Repeating a hint for the same state explains the move without a second charge. A restart resets the board and its allowance. The player can always continue or retry without an ad. When supported, a player who runs out of an aid can opt into one video for two more of that aid or one legal automatic removal. Closing or failing the ad without earning the reward gives nothing.

The white Cube introduces five styles in the opening sequence and mixes them from level 6 when style is Auto. Later levels prioritize occupied exit paths and allow longer pieces. The board grows from 3×3 to 8×8 per face. From level 601 the generator compares three solutions for their chain depth, piece count and number of blocked pieces. The seed shuffle now uses Fisher–Yates for consistent output. An old saved geometry is recompiled and checked for adjacency, overlap and solvability before replay. Debug fixtures can still jump to levels for automated coverage.

## Local variants

- The default release APK and bundle exclude the native ads SDK. Ad controls stay hidden. Release keeps its own offline services.js.
- Gradle -PtestRewards=true :app:assembleDebug builds com.arrowpuzzlee.app.testrewards with Google's sample app and rewarded unit. It installs separately and requires internet to fetch ads. A copy is named arrow-reward-test.apk. Use this package for ad testing only.
- For an authorized production integration, configure ATLAS_ADMOB_APP_ID and ATLAS_REWARDED_UNIT_ID in the build environment and use -PliveRewards=true :app:bundleRelease. No publisher IDs were supplied in this workspace. The build rejects absent, malformed and Google sample IDs for the live variant.
- Configure and verify the appropriate privacy messages in AdMob. Verify consent and privacy options, reward, cancellation, loss of network and Android lifecycle behavior with test inventory. Recheck the merged manifest, store disclosures, audience settings and Play acceptance before publishing. No production ad delivery or Play upload was attempted.

See [Google rewarded ads](https://developers.google.com/admob/android/rewarded), [test inventory](https://developers.google.com/admob/android/test-ads) and [consent guidance](https://developers.google.com/admob/android/privacy). Play Store references for optional help and minimalist controls were [Arrow Escape](https://play.google.com/store/apps/details?id=com.yaro.arrowescape) and [Arrows](https://play.google.com/store/apps/details?id=com.ecffri.arrows).

## Evidence

- node --test tools/test-campaign.cjs tools/test-engine.cjs tools/test-touch.cjs tools/test-generator-identity.cjs tools/test-sandbox-gate.cjs passed 18 tests. The previous run predates the two-mode update. The generated sample covered 80 boards per band and all 400 had valid solutions.
- node tools/browser-test.cjs --journey exercises first run, flat transforms, saved help limits, offline behavior, cancellation and duplicate callbacks with a fake ad bridge. Screenshots are in [journey](../testing/evidence/journey). The reward image is a browser fixture.
- node tools/test-cube3d.cjs checked the first 200 solutions and rendered all five styles. node tools/browser-test.cjs --milestones passed on rerun after a timeout during concurrent SDK compilation.
- Host checks and the browser preview do not measure Android frame pacing, WebView behavior, physical speakers or live ad availability. ADB did not list a physical handset.
- The minimal browser suite passed for Normal and 3D Cube, the monochrome board after the guided lesson, timer expiry, custom play and resume, level 1001 and legacy Cube saves. All six campaign browser cases passed.

## Local build 1.0.10 (11)

The release APK passed v2 signature verification. The release bundle passed jarsigner verification with a self-signed certificate, untrusted chain and no timestamp. All three packages matched the expected assets. Android instrumentation compiled. No connected physical device was available for execution.

| Artifact | SHA-256 |
| --- | --- |
| Offline app-release.apk | 4ad92f4d19b13f274715f7cc0602c0383bb1047603746b4fb6cd4627c35c03d0 |
| Offline app-release.aab | b846c2b37581a15d21b85fd4d23815c60bfd0a82fd402b8fd86a1cb9108192da |
| arrow-reward-test.apk | 5618b86b9347eede6651a9300d5a1e8189021a716dd46bcf3fc94b35549a0d22 |

The board has a single frame and an icon for zoom. Each nonfinal removal plays an air sweep. The final move plays a four-note chime with optional confetti. The browser audio and guided-play tests passed. The [preview](../testing/evidence/audit003/celebrations/arrow-exits.mp4) uses Chrome frames with the game audio rendered offline at recorded cue times.

## Two-mode checks

Run node tools/test-two-modes.cjs from the project root. The first 1,000 Normal boards and 1,100 Cube boards were solvable and distinct by exact serialized geometry within each mode. Mean piece count, longest blocker chain and initially blocked pieces are given in that order. These are structural measures. Individual boards can be easier than their predecessors.

| Mode | First 50 | Levels 451–500 | Last 50 tested |
| --- | --- | --- | --- |
| Normal | 7.62 / 3.90 / 4.06 | 19.84 / 8.02 / 12.62 | 26.86 / 10.68 / 17.90 |
| Cube | 25.46 / 3.04 / 9.04 | 60.54 / 5.56 / 41.46 | 77.48 / 6.76 / 58.48 |

Browser checks covered both menu choices, migration of timed and ordinary saves, a reload after one move on Cube level 1051, audio, tutorial, campaign generation and puzzle controls. The debug Android instrumentation APK compiled. ADB reported no device.
