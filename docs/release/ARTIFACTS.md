# Android & Storefront Build Artifacts (`com.arrowpuzzlee.app`, `v1.0.0`)

| Artifact | Configuration | Bytes | SHA-256 |
|---|---|---|---|
| `app/build/outputs/bundle/release/app-release.aab` | Signed, R8-minified release Android App Bundle (`com.arrowpuzzlee.app`, `versionCode 1`, `versionName 1.0.0`) | `726,525` | `7606A3C48D5953AE5E4D039D7E01AF295F477009CA4CDF316044D63BF17E5C17` |
| `app/build/outputs/apk/release/app-release.apk` | Signed, R8-minified, resource-shrunk release APK (`v2` signed) | `717,248` | `5390CAFD4F6ED540BCF207E7B9099E406D0899B8FFBF84842211978FA35D5FB2` |
| `docs/release/store-icon.png` | Play Store App Icon (`512 × 512`, 32-bit RGBA PNG) | `325,960` | Verified visually & format checked |
| `docs/release/feature-graphic.png` | Play Store Feature Graphic (`1024 × 500`, 24-bit RGB PNG) | `453,615` | Verified visually & format checked |
| `docs/release/screenshots/01..05.png` | 5 High-CTR ASO Phone Screenshots (`1080 × 1920`, 24-bit RGB PNG) | ~550–600 KB each | Rendered from live WebView gameplay |

## Release Keystore Details (Git-Ignored)
- **Keystore Path**: `keystore/arrowpuzzlee-upload.jks` (`PKCS12`, git-ignored via `*.jks`)
- **Signing Properties**: `keystore.properties` (git-ignored)
- **Key Alias**: `arrowpuzzlee_upload`
- **Key Algorithm**: `2048-bit RSA` (`SHA384withRSA` / `SHA256withRSA`, validity `10,000` days)
- **Target / Min SDK**: `targetSdkVersion 36`, `minSdkVersion 26`, `compileSdk 36`
