# Stage 09 Software Composition, Permissions, & Release Security Audit (`v0.1.0`)

## 1. Gradle Dependency / SCA Inventory
Executed command:
`.\gradlew.bat :app:dependencies --configuration releaseRuntimeClasspath --offline`

Observed runtime classpath for `:app` release binary:
- `\--- project :engine` (pure Kotlin deterministic rules/solver kernel + Kotlin standard library only).
- **Zero third-party analytics, crash-reporting, ad mediation, or network SDKs** are bundled in the APK or AAB (`setBlockNetworkLoads(true)` active in `MainActivity.java`).

## 2. Merged Release APK Permissions (`aapt2`)
Executed command:
`aapt2.exe dump permissions app\build\outputs\apk\release\app-release.apk`

Output:
```text
package: studio.arrowpuzzle.game
uses-permission: name='android.permission.POST_NOTIFICATIONS'
```
- `android.permission.INTERNET`: **Absent**.
- `POST_NOTIFICATIONS` is requested strictly on explicit user opt-in (`Settings -> Daily reminder (19:00)`); declining permission leaves reminders off without impacting gameplay.

## 3. Component & WebView Security Surface (`MainActivity.java`, `AndroidManifest.xml`, `index.html`)
- `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`.
- `MainActivity` is the sole exported component (`MAIN`/`LAUNCHER`); `ReminderReceiver` is `android:exported="false"`.
- WebView blocks external navigation (`shouldOverrideUrlLoading` returns `true`) and serves bundled assets exclusively via strict allowlist `https://game.arrowatlas.invalid/[a-z0-9_-]+\.(html|css|js|json|svg|wav)`.
- Tight Content Security Policy in `app/src/main/assets/index.html`:
  `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.

## 4. Signing & R8 Minification Separation
- `app/build.gradle` configures R8 minification (`minifyEnabled true`), resource shrinking (`shrinkResources true`), `@JavascriptInterface` keep rules (`app/proguard-rules.pro`), and external environment/Gradle-property release signing (`ATLAS_KEYSTORE`, never stored in Git; `*.jks`/`*.keystore`/`secrets/` excluded in `.gitignore`).
- Staging test certificate verified via `apksigner verify --verbose`: `Verified using v2 scheme (APK Signature Scheme v2): true` (SHA-256 `a9343905201be2237748f8ad73fdf8df0c65a76e0814d7994eccfcda823d8ef8`).
- Owner production Google Play upload keystore remains explicitly tracked as external blocker `P24-T01-M009`.

## 5. REA & Static Binary Tooling Note
- Interactive REA MCP tools (`mcp__rea__binary_session`) were not attached in the active Audit 002 tool environment; therefore no synthetic REA decompiler findings are claimed. Static APK validation used Android SDK `aapt2`, `apksigner`, Gradle `:app:dependencies`, R8 shrinking output (`1,297,703` B debug APK -> `373,122` B shrunk R8 release APK), and live Android 16 emulator instrumentation.
