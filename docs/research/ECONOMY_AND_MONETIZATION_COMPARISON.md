# Economy, Persistence & Monetization Comparison (C006-11 & C006-12)

## 1. Persistence Architecture Comparison (C006-11)

| Capability | Skein (`robmat/arrows_game@ab05eb29`) | Arrow Atlas (`main@43e5bc3`) |
|---|---|---|
| **Storage Engine** | Android Room SQLite v2 (`AppDatabase.kt`) with 4 normalized tables (`user_preferences`, `game_boards`, `snakes`, `snake_body_points`) + `DataStoreMigration` | Dual-slot atomic WebView `localStorage` (`arrow-atlas-1` + `.previous`) managed by `ProfileJournal` (`journal.js`) |
| **Transactional Integrity** | SQLite `@Transaction` in `GameStateDao.saveGameLevel` (`delete + insert`) | Dual-slot mirror commit + FNV-1a `schemaDigest` checksum + monotonic `saveGeneration` anti-rollback guard |
| **Active-Board Pinning** | Stores `INITIAL` and `CURRENT` board rows in SQLite | Stores full `r1:<n>:<paths>` or `r2s:<spec>` snapshot + `campaignId` + replay `attempts[]`, surviving catalog/generator revisions without losing progress |
| **Corrupt Save Recovery** | `try/catch` in `LevelManager.loadLevel` regenerates a fresh level (discards current board on corruption) | Validates JSON & FNV-1a checksum; falls back cleanly to `.previous` mirror and displays a non-destructive recovery notice |
| **Cross-Device Sync / Conflict Resolution** | None implemented | Formally verified LWW-Register CRDT (`AtlasServices.mergeEntitlements`, `mergeProfiles`) with `0/1,000` commutativity/associativity failures |
| **Evaluation: Should Arrow Atlas add Room?** | **Not required now.** Room protects against rare Android WebView cache clears, but adds dual-source synchronization complexity (`WebView` vs `SQLite`). Arrow Atlas's `ProfileJournal` already survives activity recreation and force-stop cleanly (`emulator-5554` verified) and works identically in browser & Android. Revisit only if field telemetry shows WebView storage eviction. |

## 2. Monetization & Economy Comparison (C006-12)

| Capability | Skein (`ab05eb29`) | Arrow Atlas (`43e5bc3` + V6 release guard) |
|---|---|---|
| **Banner Ads** | Persistent adaptive `BannerAdView` under every screen (updated in rel 1.13 `c9be8ac9`) | **Zero banner ads** (board remains distraction-free) |
| **Interstitial Ads** | Every 3 completed games (`GAMES_BETWEEN_INTERSTITIALS = 3`); smart just-in-time preload (`PreloadInterstitialIfDue`) + 55-min staleness eviction (`InterstitialAdManager`) | Adapter enforces `level_complete`-only boundary, `180 s` cooldown, `4/hour` max, instant suppression when `adFree` or `consent === 'denied'` (no live AdMob SDK yet — `BLOCKED` on credentials) |
| **Rewarded Ads & Hints** | Hints gated behind rewarded ad unless ad-free (falls back to free hint if ad fails to load — fair offline grace!). Game-over offers "+1 life" via rewarded ad. | Hints are free & explicit-request only; ordinary retry is always free. No forced ad views. |
| **Ad-Free Unlock** | Watch 30 rewarded ads (`REQUIRED_AD_COUNT_FOR_AD_FREE = 30`); no Play Billing IAPs implemented in source | Local sandbox purchase state machine (`remove_ads`, `theme_bundle`, `founder_pass`) with CRDT refund/revocation invariants. **V6 fix:** hide sandbox mock shop/ad-consent controls automatically in non-debug release builds via `DeviceFeedback.isDebugBuild()` so zero mock purchases ship in production! |
| **Consent SDK** | Live Google UMP 4.0 (`ConsentManager.kt`) + EEA debug flag + Privacy Options button in Settings | Adapter consent state (`unknown`/`personalized`/`non_personalized`/`denied`); live UMP SDK remains cleanly isolated behind `AtlasServices` until Play/AdMob onboarding |
| **Fairness Invariant** | Generator & progression have zero dependency on ad count or `isAdFree` | Generator, `campaign.js`, solver, and hints accept zero inputs from credits, purchases, or ad state (`THM-12`) |

## 3. Recommended Production Monetization Pattern Adopted from Comparison

- **Adopt conceptually (zero code copied):** Skein's 55-minute interstitial staleness window and just-in-time preloading (only request an interstitial when the next win is eligible, protecting show-rate and battery/network offline) when Arrow Atlas wires live AdMob credentials in a future release.
- **Keep Arrow Atlas's superiority:** Zero banner ads, free ordinary retry, explicit-only hints, idempotent `txnId` reward accounting, and zero mock purchase controls in release builds.
