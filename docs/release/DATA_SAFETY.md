# Google Play Data Safety & Manifest Permission Audit (`v0.1.0`)

## 1. Declared Android Permissions (`app/src/main/AndroidManifest.xml`)
- `android.permission.POST_NOTIFICATIONS` — Optional runtime permission requested **only on opt-in** when the player toggles `Daily reminder (19:00)` in Settings (`MainActivity.scheduleDailyReminder`).
- `android.permission.INTERNET` — **NOT DECLARED** (`WebSettings.setBlockNetworkLoads(true)` enforced; zero external traffic).
- `android.permission.ACCESS_NETWORK_STATE`, location, camera, contacts, microphone, storage — **NOT DECLARED**.

## 2. Manifest Security Posture
- `android:allowBackup="false"`
- `android:usesCleartextTraffic="false"`
- `MainActivity`: `exported="true"` (`MAIN`/`LAUNCHER` only)
- `ReminderReceiver`: **`exported="false"`**
- `shouldOverrideUrlLoading`: returns `true` (blocks external navigation)
- `shouldInterceptRequest`: strict host/scheme allowlist (`https://game.arrowatlas.invalid/[a-z0-9_-]+.(html|css|js|json|svg|wav)`)
- CSP in `index.html`: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`

## 3. Google Play Data Safety Form Answers (`v0.1.0` Offline Build)
- **Does your app collect or share any of the required user data types?**: **No** (for `v0.1.0` offline release — zero telemetry SDKs, zero network transmission, local device storage only).
- **Important Gate Before Production Monetization / Cloud Release (`P20-PROD` splits)**:
  - If the publisher enables hosted cloud sync, competitive leaderboards, AdMob (`UMP` SDK), or Google Play Billing before public Play release, the publisher MUST declare Google Account / User IDs, Purchase History, App Interactions, Device/Advertising IDs, and crash/diagnostic data accurately in Play Console Data Safety, declare Advertising ID usage, and publish the hosted Privacy Policy URL.
