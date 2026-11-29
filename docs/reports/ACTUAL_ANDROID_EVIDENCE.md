# Actual Android Runtime Evidence (C006-15)

- **Date:** 2026-11-29
- **Application ID:** `com.arrowpuzzlee.app` (`versionName = 1.0.0`, `versionCode = 1`, debug build)
- **Built APK:** `app/build/outputs/apk/debug/app-debug.apk`
  - **Size:** `1,661,910` bytes (`1.58 MiB`)
  - **SHA-256:** `0c69f099edd7ff403ad9514dfd71a4e772f105fb4c4c7beff62c1edaf19f2142`
- **Target environment executed in this run:** Android Emulator `emulator-5554` (`sdk_gphone64_x86_64`, Android `16` / API `36`, `1080×2400`, `420 dpi`).
- **Honest hardware boundary:** Zero physical Android handsets were connected during this V6 run (`adb devices -l` showed only `emulator-5554`). Earlier physical Samsung Galaxy A54 (`SM_A546E`) instrumentation evidence from V5 is preserved separately in [`ANDROID_RUNTIME_EVIDENCE.md`](./ANDROID_RUNTIME_EVIDENCE.md) and is **not** counted as physical verification of this V6 APK. Battery and thermal measurements require physical hardware (`BLOCKED`).

## 1. Executed Build & Runtime Commands

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
.\gradlew.bat :engine:test :app:assembleDebug --offline --console=plain
adb -s emulator-5554 install -r app\build\outputs\apk\debug\app-debug.apk
adb -s emulator-5554 shell am force-stop com.arrowpuzzlee.app
adb -s emulator-5554 shell am start -W -n com.arrowpuzzlee.app/.MainActivity
adb -s emulator-5554 shell dumpsys meminfo com.arrowpuzzlee.app
adb -s emulator-5554 shell dumpsys gfxinfo com.arrowpuzzlee.app
```

## 2. Measured Results on `emulator-5554` (Android 16 / API 36)

| Check | Measured Output | Raw Evidence File & SHA-256 |
|---|---|---|
| **Gradle `:engine:test` & `:app:assembleDebug`** | `BUILD SUCCESSFUL in 12s` (`9/9` JVM Kotlin unit + cross-engine parity tests passed) | `app-debug.apk` (`0c69f099...19f2142`) |
| **APK Installation (`adb install -r`)** | `Performing Streamed Install` -> `Success` | Console output verified |
| **Memory Footprint (`dumpsys meminfo`)** | Baseline merged APK: `TOTAL PSS = 106,774 KB` (`104.3 MiB`), `TOTAL RSS = 221,012 KB`; Post-V6-fix APK: **`TOTAL PSS = 97,323 KB` (`95.0 MiB`)**, `TOTAL RSS = 217,480 KB` | [`emulator-meminfo.txt`](../testing/evidence/v6/emulator-meminfo.txt) (`ad2b9844...a450cf`) |
| **Crash / Exception Log (`logcat -d -s AndroidRuntime:E`)** | **`0` Java/Kotlin crashes or uncaught exceptions** (only routine Chromium WebView component-updater notice `aw_component_update_service.cc`) | [`emulator-logcat-errors.txt`](../testing/evidence/v6/emulator-logcat-errors.txt) (`16c70322...34e695`) |
| **Force-Stop & Relaunch** | App cleanly terminated via `am force-stop com.arrowpuzzlee.app` and relaunched without crash | [`emulator-relaunch.txt`](../testing/evidence/v6/emulator-relaunch.txt) (`58959978...a7b8b7`) |
| **Cold-Start & Frame Timing Note (Emulator Software Rendering)** | On the software-rendered x86_64 emulator, `am start -W` reported `WaitTime: 15,982–19,535 ms` (`Status: timeout` waiting for first-frame report under software GPU) and `gfxinfo` reported `6` frames at `4950 ms` p50. These reflect host emulator software rendering, **not** physical-handset GPU frame pacing. | [`emulator-cold-start.txt`](../testing/evidence/v6/emulator-cold-start.txt), [`emulator-gfxinfo.txt`](../testing/evidence/v6/emulator-gfxinfo.txt) |
| **Byte-Exact Emulator Screenshots (`1080×2400`)** | 4 verified PNGs pulled via `adb pull`: initial board (`6c507471...`), after taps (`6c507471...`), after force-stop (`1140f09a...`), post-V6-fix (`759982d2...`) | [`docs/testing/evidence/v6/`](../testing/evidence/v6/) |

## 3. Skein (`robmat/arrows_game@ab05eb29`) Android Runtime Comparison Status

- **Not executed:** Building/running Skein's APK locally was blocked by Gradle `9.9.3` wrapper download timeout (`networkTimeout=10000`) in `.work/ref/arrows_game`. No side-by-side Android runtime FPS/battery claim is fabricated.
