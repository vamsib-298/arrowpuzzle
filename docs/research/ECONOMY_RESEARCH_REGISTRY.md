# ARROW ATLAS — ECONOMY, OPERATIONS RESEARCH & TRANSACTION INTEGRITY REGISTRY

Covers resource sources/sinks, 365-day Markov economy modeling, ethical non-coercive monetization invariants, purchase restoration, and formal CRDT transaction integrity.

---

## 1. Ethical & Non-Coercive Economy Invariants (Hard Rules)

1. **Zero Outcome Manipulation (`THM-12`)**: Board generation (`generator.js`, `levels.js`), collision detection (`Board.kt`, `engine.js`), and solver hints (`explainHint`) accept **zero inputs** from ad consent, ad fill, purchase state, or XP balance. Players who decline all ads and spend `$0` play the exact same 1,000 certified boards and infinite modes with identical rules.
2. **Unlimited Free Core Accessibility**: Hints and Undo are never paywalled or gated behind forced ad views. Zen and Flow modes offer unlimited lives completely free.
3. **Strict Ad Frequency Capping (`services.js:createAdAdapter`)**: Interstitials are strictly confined to `level_complete` boundaries only (never mid-puzzle), bounded by `cooldownMs = 180,000` (3 minutes) and `maxPerHour = 4`, suppressed immediately when `consent === 'denied'` or `adFree === true`, and gracefully no-op offline (`offlineSafe: true`).

---

## 2. Formal Transaction Integrity & CRDT Verification (`LIT-42`, `EXP-10`, `EXP-11A`)

### Real Production Defect Discovered & Fixed (`BUG-R1`)
- **Defect in Previous `AtlasServices.mergeEntitlements`**:
  - Used `{ ...(a?.owned || {}), ...(b?.owned || {}) }` followed by `if ((rb.updatedAt || 0) > (ra.updatedAt || 0)) owned[sku] = { ...rb }`.
  - Because `b` was spread second, when local replica `a` held a **newer** state (`a.updatedAt > b.updatedAt`, e.g., a newer refund or purchase), the `if` branch did not fire and the **older** remote record `b` silently overwrote `a`!
  - **Empirical Failure Rate (`EXP-11A`)**: **`574 / 1,000` value-level commutativity failures** and **`352` stale-data overwrites**!
- **Mathematical Fix Adopted (`app/src/main/assets/services.js`)**:
  - Implemented a strict **Last-Writer-Wins Register (LWW-Register) CvRDT** join-semilattice per SKU with deterministic total-order tie-breaking `(updatedAt desc, stateRank[revoked > refunded > owned] desc, txnId lex desc)` and canonical sorted keys.
  - **Post-Fix Verification (`EXP-11A` & `tools/test-research-adoptions.cjs`)**: **`0 / 1,000`** commutativity failures, **`0 / 1,000`** associativity failures, **`0 / 1,000`** idempotency failures, **`0`** stale overwrites.
- **Additional Invariants Verified**:
  - **Idempotent Reward Ledger (`grantReward`)**: Every XP grant requires a unique `txnId` (`win:...`, `daily:...`, `shape:...`, `ach:...`); duplicate claims are rejected (`false`).
  - **Authoritative XP Re-derivation (`mergeProfiles`)**: `base.xp` is always recomputed as the exact sum of positive integer ledger entries (preventing double-counting during multi-device sync).
  - **Purchase State Machine (`createPurchaseStateMachine`)**: Handles `available -> pending -> owned -> refunded | revoked` transitions, ignores duplicate `txnId` commits (`duplicate_ignored`), cancels pending transactions cleanly, and recomputes `adFree` strictly from active `owned` records (`remove_ads` or `founder_pass`).

---

## 3. 365-Day Discrete-Time Economy Simulation (`EXP-10B`)

Simulated 4 player archetypes over 365 calendar days using `AtlasServices.createPurchaseStateMachine` and `AtlasServices.createAdAdapter` (`cooldownMs = 180s`, `maxPerHour = 4`, `110s` mean board time):

| Player Archetype | Sessions / Week | Boards / Session | 365-Day Wins | Final XP | Interstitials Shown (Year) | Interstitials / Active Session | Non-Coercive Play Preserved |
|---|---:|---:|---:|---:|---:|---:|---|
| `free_no_ads_casual` | `4` | `3` | `627` | `17,765` | `0` | `0.00` | **Yes** |
| `free_ad_supported_regular` | `6` | `5` | `1,565` | `35,995` | `939` | `3.00` | **Yes** |
| `converted_adfree_day14` | `6` | `6` | `1,878` | `40,690` | `33` (days 1–13 only) | `0.11` | **Yes** (`adFree = true` from day 14) |
| `hardcore_daily_free` | `7` | `10` | `3,650` | `69,350` | `0` | `0.00` | **Yes** |

### Structural Economic Finding & Recommendation
- **Finding (`ECON-01` — Unbounded XP Accumulation / Missing Non-Paywall Sinks)**: Across all 4 archetypes, XP grows monotonically without bound (`17,765` to `69,350` XP/year) because XP has 4 sources (`win`, `daily`, `shape`, `achievement`) and **0 sinks**.
- **Recommended Non-Coercive Design (Operations Research / Little's Law `LIT-44`)**:
  - Introduce **purely cosmetic mastery tiers / Atlas Cartographer Ranks** using convex quadratic/logarithmic XP thresholds ($XP(L) = 100 L^{1.5}$, so `17,765 XP` $\approx$ Rank `31` and `69,350 XP` $\approx$ Rank `78`) and optional cosmetic board-frame/dot-pattern unlocks spendable via earned Mastery Tokens — giving long-term players meaningful progression **without** ever creating energy gates, hint scarcity, or pay-to-win sinks.
- **Commercial Sustainability Boundaries (External Blockers)**:
  - Live Google Play Billing SKUs (`P20-T04-M009`), Google AdMob + UMP consent SDK (`P20-T03-M009`), and hosted receipt verification backend (`P20-T01-M008`, `P23-T06-M011`) remain cleanly isolated behind `AtlasServices` adapters pending merchant credentials.
