# Google Play Policy Compliance & Release Readiness Checklist (`v0.1.0`)

| Policy / Technical Area | Status | Notes / Verification |
|---|---|---|
| Target SDK (`targetSdk 36`, Android 16) | PASS | Meets Android 15/16 edge-to-edge & `POST_NOTIFICATIONS` requirements (`app/build.gradle`). |
| Edge-to-edge WindowInsets & Theme Contrast | PASS | `FrameLayout` systemBar/cutout padding + `APPEARANCE_LIGHT_STATUS_BARS` (`MainActivity.java`). |
| Unnecessary Permissions | PASS | Only `POST_NOTIFICATIONS` declared (opt-in); zero `INTERNET`, location, storage, or PII permissions. |
| Exported Components Audit | PASS | Only launcher `MainActivity` exported; `ReminderReceiver` explicitly `exported="false"`. |
| Content Security Policy & Asset Allowlist | PASS | Tight CSP + exact asset filename regex in `shouldInterceptRequest`. |
| Offline Playability & Graceful Error Handling | PASS | Full 1,000+ levels, Studio, Expert, and Adventure run completely offline; P20 UI explicitly marked local sandbox until keys provided. |
| R8 Minification & Resource Shrinking | PASS | Enabled for `release` with explicit `@JavascriptInterface` keep rules (`app/proguard-rules.pro`). |
| Production Upload Keystore (`P24-T01-M009`) | BLOCKED | Test/staging signing verified cleanly outside Git; owner private Play upload key & Play App Signing enrollment required from publisher. |
| Production AdMob / Play Billing / Server (`P20-PROD`) | BLOCKED | Requires publisher Play Console merchant account, AdMob App ID / UMP setup, and hosted backend TLS deployment. |
