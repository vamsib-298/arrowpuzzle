# Android build artifacts · 27 November 2026

| Artifact | Configuration | Bytes | SHA-256 |
|---|---|---|---|
| `app/build/outputs/apk/debug/app-debug.apk` | Debug-signed (APK Signature Scheme v2 verified), installed & exercised on Android 16 emulator (`emulator-5554`) | `1,122,127` | `55a7b625e8e40581f329366c0a7a0e7699afd5bf7d5a4defb966b5ae930eb6b4` |
| `app/build/outputs/bundle/release/app-release.aab` | Unsigned distribution candidate (verified against 11 bundled asset SHA-256s) | `846,181` | `7a377765d4dbef18f366bf1d82c4fc3f16ce4736fcdd975c74f93b26e4c7d7bf` |

Arrow Atlas retains application ID `studio.arrowpuzzle.game`, `versionCode 1` (`versionName 0.1.0`), `minSdkVersion 26` and `targetSdkVersion 36` (`compileSdkVersion 36`). Build with `gradlew.bat :app:assembleDebug :app:bundleRelease --offline`. All 11 files in `app/src/main/assets/` match byte-for-byte inside both `app-debug.apk` and `app-release.aab` ([packaging-v2.json](../testing/evidence/audit001/packaging-v2.json)).

For historical pre-Audit-001 physical device testing on vivo `V2321` (Android 15, offline at audit close), see [slice-device.log](../testing/evidence/slice-device.log). For Audit 001 Android 16 verification (`SliceTest`, cold launch, signature, permissions, badging), see [emulator-instrumentation.log](../testing/evidence/audit001/emulator-instrumentation.log), [emulator-cold-launch.log](../testing/evidence/audit001/emulator-cold-launch.log), [signature-v2.log](../testing/evidence/audit001/signature-v2.log), [apk-permissions.txt](../testing/evidence/audit001/apk-permissions.txt), and [apk-badging.txt](../testing/evidence/audit001/apk-badging.txt). Production Play Console release requires a private release keystore (`P24-T01-M005`), release-signed APK/AAB smoke testing, store Store graphic/Policy compliance, and resolution of `P20` online/monetization requirements (see [Production qualification backlog](BACKLOG.md)).
