# Kotlin and Android verification

Run from the root with JDK 21, Android SDK platform 36 and Node 24. Set ANDROID_HOME to the local SDK. Gradle 8.14.8, AGP 8.11.1 and Kotlin 2.2.20 were used. Physical-device evidence came from a V2321 running API 35. This working directory has no Git history. The APK and catalog hashes identify the tested deliverables.

| Check | Reproduce | Coverage |
|---|---|---|
| Rules and saved solutions | `gradlew.bat :engine:test` | Invalid geometry, nearest obstacle, cycles, stale sequence, Zen, loss, pause, undo, restart, hints and replay of all 1,000 packaged witnesses |
| Kotlin seed parity | `gradlew.bat :engine:seedTest` | Stream 100,000 seed results from the production JS generator, independently solve each accepted board in Kotlin, compare the complete order and replay all escapes |
| JS properties | `node tools/stress.cjs 100000` | 99,999 boards accepted, one construction attempt exhausted, 4,899,909 blocker comparisons and 1,199,988 replayed random transitions. [Result](evidence/slice-seeds.json) |
| Input and search | `node tools/test-engine.cjs`, `node tools/test-touch.cjs`, `node tools/test-lab.cjs`, `node tools/test-mechanics.cjs` | 100,000 touch cases, small-board solver comparison and positive/negative experimental mechanics fixtures. [Result](evidence/slice-rules.log) |
| Browser interaction | `node tools/browser-test.cjs` | Actual pointer events, repeated taps, loss, undo, pinch, cancellation, pause across reload, adaptive Endless, workshop import, themes and corrupt-save recovery. [Result](evidence/slice-browser.log) |
| Android integration | `gradlew.bat :app:connectedDebugAndroidTest` | Actual activity and WebView, native rule bridge, blocked attempt, undo, hint, recreation, completion idempotency and dense-board MotionEvents. The Android host blocks network loading. |

The offline Gradle connected-test launcher lacked a cached host protobuf dependency. An equivalent direct runner uses the built instrumentation APK. Keep the test display awake. The test preserves the local profile and restores it after the run.

```powershell
.\gradlew.bat :engine:test :engine:seedTest :app:assembleDebug :app:assembleDebugAndroidTest :app:bundleRelease
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w studio.arrowpuzzle.game.test/androidx.test.runner.AndroidJUnitRunner
```

Check for the runner's OK result. ADB's process exit code alone can also be zero on a test failure. An intermediate rerun timed out in ActivityScenario when the phone stopped the activity during recreation. [Device measurements and evidence](../benchmarks/SLICE.md)
