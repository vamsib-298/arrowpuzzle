# Privacy Policy — Arrow Atlas (`v0.1.0`)

Effective Date: 2026-11-28

Arrow Atlas is designed as a privacy-respecting, offline-first puzzle game.

## 1. Data Stored on Your Device
In `v0.1.0`, all game state is stored strictly locally on your device inside WebView app storage (`localStorage` keys `arrow-atlas-1` and `arrow-atlas-1.previous`) and Android `SharedPreferences` (`atlas_notif` when daily reminders are enabled):
- Puzzle progress, active board session state, XP ledger, and achievements.
- Display, audio, accessibility, and adaptive difficulty preferences.
- Optional opt-in local reminder schedule (`hour` and `minute`, default disabled).
- Optional anonymized device-local playtest JSON exported manually by the user (only when `"Local mastery stats"` analytics toggle is enabled and explicitly triggered by the user).

## 2. Network Permissions & External Services
- In `v0.1.0`, the Android manifest (`app/src/main/AndroidManifest.xml`) requests **NO `INTERNET` permission** (`setBlockNetworkLoads(true)` is enforced in `MainActivity.java`) and performs **zero background uploads**.
- Local Shop/Supporter, Ad Consent, and Cloud Sync screens currently operate exclusively as local sandbox interfaces until production Play Console / AdMob / hosted backend credentials are configured by the publisher, at which point this policy MUST be updated before production release.

## 3. Notifications Permission
- `POST_NOTIFICATIONS` is requested strictly when the user manually enables the optional `"Daily reminder (19:00)"` toggle in Settings. Refusing permission leaves core gameplay and local reminders non-intrusively off.

## 4. Data Deletion
- Players can reset local mastery/analytics metrics inside `Settings & Accessibility -> Reset local mastery & analytics`, or uninstall/clear app data via Android System Settings (`allowBackup="false"`).
