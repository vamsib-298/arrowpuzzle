# Android build recheck, 14 December 2026

> See [the simplified release recheck](MINIMAL_ANDROID.md) for the latest package hashes and player-facing changes. The results below describe the earlier build.

The working tree targets `com.arrowpuzzlee.app` version 1.0.10 (11), minSdk 26, compileSdk and targetSdk 36. The release variant uses R8 minification, resource shrinking and the project's existing local signing configuration. The app declares a reminder receiver with export disabled, requests notification permission and includes Google Play Review KTX 2.0.2. Older audit claims of zero permissions do not apply to this revision.

ADB initially listed two x86_64 emulators, 5554 and 5584, and no physical phone. The prior audit's read-only small_phone instance on 5584 was closed. Emulator 5554 reported API 36 and completed boot. Activity and window service queries did not return a usable foreground state, even after a retry. The installation guard exited 2 before changing the emulator. Release launch, screenshot, sandbox visibility on device and instrumentation remain unverified for this build.

`aapt dump badging` confirmed the release version and launcher and showed no debuggable flag. MainActivity reads FLAG_DEBUGGABLE to expose isDebugBuild and configure WebView debugging. In game.js, allowSandbox requires the native debug flag when the bridge exists, otherwise it requires a loopback hostname. Sandbox purchase controls and ad consent are conditional on that check. This is a static check.

## Reproduction

Run in PowerShell from the repository root with the existing Gradle cache, JDK 21 and Android SDK.

```powershell
.\gradlew.bat --offline :engine:test :engine:seedTest --rerun-tasks --console=plain
.\gradlew.bat --offline --max-workers=2 :app:assembleDebug :app:assembleRelease :app:bundleRelease :app:assembleDebugAndroidTest --console=plain
```

The local build logs are `.work/android-engine.log` and `.work/android-packages.log`. Test counts come from Gradle XML reports in `engine/build/test-results`. Test sources are in `engine/src/test/kotlin/studio/arrowpuzzle/engine`. The seed suite requires 100,000 seeds.

## Results

Both commands exited 0. Gradle 8.14.8 ran all five engine tasks in 10m04s. All 10 tests passed with no failures, errors or skips.

| Suite | Passed | Time (s) |
| --- | ---: | ---: |
| EngineTest | 8 | 2.455 |
| CrossEngineParityTest | 1 | 6.538 |
| SeedParityTest | 1 | 88.775 |

Packaging took 5m23s for 107 tasks, with 32 executed and 75 up to date. Release vital lint passed. Gradle reported deprecated features and Java 21 warned about Java 8 source and target compatibility.

| Output under `app/build/outputs/` | Bytes | SHA-256 |
| --- | ---: | --- |
| `apk/debug/app-debug.apk` | 3,531,660 | `cda68a217ec9607f8291cf4c1c4b1a11fc07b13cd7bb2be295b55621ae29e88d` |
| `apk/release/app-release.apk` | 1,195,158 | `b9ea73b99d76be74b62c47cba16cc3c70f3e547162819cbf465d2b8f37f2a6ae` |
| `bundle/release/app-release.aab` | 1,244,116 | `6fd78bf2132506e91d908c3e49955193b462a98b2e72f926c5273796ac3f0209` |

Python zipfile compared all 23 files from `app/src/main/assets` byte for byte against each archive's `assets/` or `base/assets/` tree. All 69 comparisons passed. Android Build Tools 36.0.0 `aapt dump permissions` reported only POST_NOTIFICATIONS on each APK. `apksigner verify --verbose` verified APK v2 signatures with one signer each, exit 0.

`jarsigner -verify` returned 0 and verified the bundle, with warnings about the self-signed certificate and trust chain, missing timestamp, POSIX attributes and differences in manifest handling between JarFile and JarInputStream. The local receipt in `.work/android-verification.json` records results and a truncated warning excerpt. Confirm the upload certificate and bundle acceptance through Play Console before distribution. No upload or device installation was performed by these checks.

A subsequent ADB inventory again listed small_phone on 5584. The boot property was empty and Android reported a missing window service. The host had roughly 892 MiB of available RAM at that check. No additional emulator was launched. Repeat the signed launch, confirm the release settings hide developer controls and save a screenshot on a healthy device before promoting the candidate.
