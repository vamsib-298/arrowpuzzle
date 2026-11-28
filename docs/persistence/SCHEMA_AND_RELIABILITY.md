# Arrow Atlas Persistence Schema & Offline Reliability Specification

- **Primary Storage Engine**: WebView/Chromium origin `localStorage` (`arrow-atlas-1`) paired with an atomic previous-commit mirror slot (`arrow-atlas-1.previous`).
- **Architectural Decision (A05-T01)**: No secondary SQLite/Room database was introduced because atomic dual-slot JSON persistence with schema migration, checksum verification, and idempotent reward ledgers satisfies zero-loss offline recovery without dual-source desynchronization risks.

## Root Record Schema (`version = 2`)
```json
{
  "version": 2,
  "rulesetVersion": 2,
  "generatorVersion": 2,
  "mode": "classic",
  "sessions": {
    "classic": {
      "index": 0,
      "boardSig": "r1:5:[[12,7],...]",
      "attempts": [0, 2],
      "cam": { "z": 1.0, "x": 0.0, "y": 0.0 },
      "paused": false,
      "timeLeft": 90
    }
  },
  "wins": { "classic/0": true },
  "ledger": {
    "win:classic/0": { "ts": 1764297000000, "xp": 15, "mode": "classic", "index": 0 }
  },
  "entitlements": {
    "adFree": false,
    "owned": {},
    "pendingTxns": {},
    "restoredAt": 0
  },
  "reminders": { "enabled": false, "hour": 19, "minute": 0, "tzOffset": 0 },
  "achievements": {},
  "xp": 15,
  "silhouettes": {},
  "dailyDates": [],
  "tutorialDone": false,
  "mastery": { "solved": 1, "mistakes": 0, "ambiguities": 0, "hintsUsed": 0, "bentSolved": 0, "deepSolved": 0 },
  "prefs": {
    "theme": "light",
    "thick": false,
    "assist": true,
    "quiet": true,
    "ambient": false,
    "haptic": false,
    "reduced": false,
    "fontScale": "normal",
    "personalize": true,
    "analytics": true
  },
  "schemaDigest": "fnv1a-..."
}
```

## Atomicity, Integrity & Migration Guarantees
1. **Atomic Dual-Slot Commit (`persist()`)**: Before writing updated `book` JSON to `arrow-atlas-1`, `lastGood` is written to `arrow-atlas-1.previous`.
2. **Integrity Validation & Corrupt Recovery**: On startup, malformed JSON, unsupported `version`, or invalid nested structures trigger fallback read from `arrow-atlas-1.previous` + non-destructive warning banner (`"We recovered this puzzle after a damaged save."`).
3. **Entitlement & Reward Idempotency**: `grantReward(txnId, xp)` and `Services.applyPurchase()` key strictly by `txnId`, ignoring duplicates and preserving `entitlements` across `v1 -> v2 -> future` migrations and refunds/revocations.
4. **Upgrade Compatibility**: `migrateBook(data)` accepts `version: 1`, `2`, or `3` (backward/forward tolerance for optional fields), preserving `wins`, `ledger`, `entitlements`, `sessions`, and clamping `prefs` to valid enum domains.
