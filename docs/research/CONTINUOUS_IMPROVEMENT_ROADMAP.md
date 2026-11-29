# ARROW ATLAS — CONTINUOUS IMPROVEMENT ROADMAP

Dependency-ordered, measurable roadmap reconciling newly verified research opportunities with remaining items in [`docs/master/MASTER_TASK_REGISTRY.json`](../master/MASTER_TASK_REGISTRY.json) and [`docs/reports/REMAINING_WORK.md`](../reports/REMAINING_WORK.md).

**Generator identity invariant:** `generatorVersion` identifies the runtime generation algorithm; `contentRevision` identifies edits to the shipped level corpus. The current generator and all shipped levels use generator version 2. A future version 3 must be explicitly implemented and selected by the runtime; metadata alone must never claim that version.

**V5-03:** [Classic continuation](./INFINITE_PROGRESSION_ARCHITECTURE.md) uses a separate version for the selection recipe. Keep active geometry and zero-based win keys stable if that recipe changes. For V5-04/10, validate structural variation against actual play before increasing the capped geometry; for V5-13, measure journal growth over sustained real saves.

---

## Phase R1 — Immediate Local Hardware & Test Hygiene (Zero External Credentials Required)

1. **`RD-01` — Physical Android Runtime Verification (`BLK-ANDROID-HW`, depends on USB reconnect)**:
   - Install newly built `app-debug.apk` (`1,289,635` bytes) on Samsung Galaxy A54 (`SM_A546E`) and run `tools/android-e2e.ps1` + `SliceTest` (after one online Gradle sync for `androidx.lifecycle:lifecycle-common:2.3.1` in `androidTest`).
   - Record real `am start -W` cold-start latency, `dumpsys gfxinfo` p50/p95/p99 frame percentiles during $C^2$ quartic multi-flights & analytical spring recoil, `dumpsys meminfo` PSS/RSS, and capture live screenshots across all 6 CVD-hardened themes (`P23-T07-M001..M005`).
   - Transitions `ADOPT-01..07` from `INTEGRATION_VERIFIED` -> `RUNTIME_VERIFIED`.
2. **`RD-02` — Fix Pre-Existing `test-stage05-persistence.cjs:81` Fixture (`BLK-PREEXIST-S5`)**:
   - Clear `arrow-atlas-1.previous` before injecting the synthetic v3 migration fixture (`s5v3`), preserving `ProfileJournal.recover`'s monotonic `saveGeneration` anti-rollback protection while restoring `18 / 18` green Node tests.
3. **`RD-03` — Release Build-Flavor Sandbox Isolation & WebView Guard (`P14-T02-M013`, `P20-T04-M002`, `P23-T06-M003`)**:
   - Add explicit `WebView.setWebContentsDebuggingEnabled(isDebugBuild())` in `MainActivity.java` and hide sandbox mock buy/refund buttons in release builds via a native `DeviceFeedback.isDebugBuild()` bridge flag.

---

## Phase R2 — Algorithmic & Content Evolution (Classical Deterministic Math Only)

4. **`RD-04` — Poset-Width-Guided Curriculum Polishing (`P16-T02`, depends on `ADOPT-04`)**:
   - Use newly integrated `PuzzleDNA.extract(b).poset` (`width`, `hasseCoverEdges`, `criticalFraction`, `meanSlack`) inside `tools/content.cjs` / `Workshop.choose` to synthesize the 4 mathematically-grounded puzzle families defined in `MATHEMATICAL_PROBLEM_REGISTRY.md` (*Narrow-Width Spine*, *Hasse-Pure Diamond Lattice*, *Keystone Bottleneck*, *Reversible Parity Lock*) without adding new mechanic complexity.
5. **`RD-05` — `D4` Group-Equivariant Layout Orientation in `Workshop.optimizeLayout` (`THM-10`)**:
   - Complete the dihedral-group $D_4$ orientation selector in `workshop.js` to pick the poset-isomorphic orientation minimizing right-thumb corner occlusion and maximizing tip clearance on 320–390px viewports.
6. **`RD-06` — Re-evaluate PRNG only if a measured need emerges (`EXP-04`, follow-up `A04I`, `LIT-24`)**:
   - Do not schedule a SplitMix32 rollout from the single-seed low-bit/chi-square result. The current v2 LCG remains in production; any future algorithm must be separately implemented, explicitly selected by runtime version, and justified by reproducible output-quality or product evidence. Preserve the current generator's seed behavior unless that gate is met.
7. **`RD-07` — Non-Coercive Cosmetic Economy Progression (`EXP-10B`, `ECON-01`)**:
   - Add convex Cartographer Mastery Ranks ($XP(L) = 100 L^{1.5}$) and purely cosmetic board dot/frame styles unlocked via earned XP/tokens — addressing unbounded XP inflation (`17.8k–69.4k` XP/year) with zero pay-to-win or energy gates.

---

## Phase R3 — Consented Human Calibration & Production Release Gates (External Blockers)

8. **`RD-08` — Consented Human Playtest & Assistive-Tech Study (`P08-T04`, `P09-T01-M007`, `P14-T04-M010`)**:
   - Recruit `N >= 30` consented participants (including TalkBack & CVD users) using the built-in anonymized `arrow-atlas-playtest-v1` Studio export.
   - Calibrate empirical finger landing variance $\sigma_a$ and vertical touch offset to re-evaluate **Bayesian Dual-Gaussian Touch Arbitration (`EXP-08`/`EXP-11C`)** against real human tap data.
   - Validate Spearman correlation of `PuzzleDNA.difficultyScore` and `poset.width` against real human solve times and mistake rates before considering any recalibrated deterministic weights.
9. **`RD-09` — Production Storefront & Compliance Deployment (`P20`, `P24-T01-M009`)**:
   - Wire owner private Play upload keystore, live Play Billing SKUs, AdMob + UMP consent SDK, and hosted receipt/leaderboard verification behind the already CRDT-verified `AtlasServices` boundary.
