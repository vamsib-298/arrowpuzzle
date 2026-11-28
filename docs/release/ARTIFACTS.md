# Android & Storefront Build Artifacts · 28 November 2026 (`Audit 002`)

| Artifact | Configuration | Bytes | SHA-256 |
|---|---|---|---|
| `app/build/outputs/apk/debug/app-debug.apk` | Debug APK (v2 signed), tested via `SliceTest` (`OK (2 tests)`) on `emulator-5554` | `1,297,703` | `f1680d1d691cb0ce9acbacd4f4face32ea66c1d78c9eed8a82db6f451e32fb77` |
| `app/build/outputs/apk/release/app-release.apk` | R8-minified, resource-shrunk release APK (staging v2 key outside Git) | `373,122` | `e59f02d4b198437a027048dd99ae7eedb84a9d026aacc213958e4d071e8b16e0` |
| `app/build/outputs/bundle/release/app-release.aab` | R8-minified release Android App Bundle (staging key outside Git) | `380,626` | `5422b37dbe3891e6ce984245e0e7e58ea5bb2e8f288616d28936f5f4ac12b495` |
| `docs/release/feature-graphic.png` | Original Google Play Feature Graphic (`1024x500`, vector-rendered) | Rendered PNG | Verified visually |
| `docs/release/store-icon.png` | Original Store App Icon (`512x512`, vector-rendered) | Rendered PNG | Verified visually |

Arrow Atlas retains application ID `studio.arrowpuzzle.game`, `versionCode 1`, `versionName 0.1.0`, `minSdkVersion 26`, and `targetSdkVersion 36`.

- Staging signing key `.work/staging-test.jks` stays outside version control (`.gitignore`). Production Google Play release requires owner private Play upload key & Play App Signing (`P24-T01-M009`) plus external `P20-*-M008..M010` backend/billing/AdMob production credentials (see [REMAINING_WORK.md](../reports/REMAINING_WORK.md) and [BACKLOG.md](BACKLOG.md)).
- Clean Android runtime captures: [android-paper-clean.png](../testing/evidence/audit002/android-paper-clean.png), [android-clean-play.mp4](../testing/evidence/audit002/android-clean-play.mp4), [android-video-frame.png](../testing/evidence/audit002/android-video-frame.png), and [android-e2e-summary.json](../testing/evidence/audit002/android-e2e-summary.json).
