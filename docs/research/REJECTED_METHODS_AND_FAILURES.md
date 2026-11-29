# ARROW ATLAS — REJECTED METHODS, FAILURES & HONEST BLOCKERS

Documenting rejected hypotheses, negative benchmarks, discovered failures, and external blockers prevents repeating dead-end engineering and keeps complexity disciplined.

---

## 1. Rejected Mathematical & Algorithmic Methods (8 Explicit Rejections)

| ID | Candidate Method | Discipline | Experiment | Quantitative Failure / Reason for Rejection |
|---|---|---|---|---|
| `REJ-01` | **Runtime Hasse Transitive Reduction for `IncrementalGraph`** | Graph / Order Theory (`LIT-05`) | `EXP-01B` | Although `25.14%` of catalog edges (`35%` on `20x20`) are transitively redundant, computing transitive reduction costs `0.1092 ms` while playing the entire `90`-arrow game on raw `IncrementalGraph` costs only `0.01224 ms` (and reduced play was `0.02116 ms` -> `breakEven = ∞`). Furthermore, visual collision feedback still requires nearest-blocker ordering. Accepted for offline DNA metrics only; **rejected** for runtime `IncrementalGraph`. |
| `REJ-02` | **Iterative-Deepening A* (`IDA*`, Korf 1985)** | Heuristic Search (`LIT-07`) | `EXP-03B` | Without a transposition table, `rules=2` commutative rotation/reversal cycles cause massive exponential re-expansion. `IDA*` exhausted its `60,000`-node budget (`108–139 ms`) on `Synth-2`, `Synth-4`, and `Synth-5` — including a `384`-state deadlock that Binary-Heap Graph A* proved deadlocked in `10.0 ms`! **Rejected** in favor of Binary-Heap Admissible Graph A*. |
| `REJ-03` | **General Backtracking CSP / Exact Cover for Runtime Generation** | Constraint Satisfaction (`LIT-20`, `LIT-21`) | `EXP-05` | Even restricted to length-2 straight arrows, CSP took `1.656 ms` at `12x12` vs `0.969 ms` for reverse construction; allowing general bent arrows up to length `6` on `24x24` expands candidate domains to $O(n^2 3^{L-1})$ ($\sim 10^5$ per variable), destroying mobile latency budgets. **Rejected** for runtime board generation. |
| `REJ-04` | **Replacing `Generator.random` LCG in generator v2** | Number Theory / PRNG (`LIT-23`, `LIT-24`) | `EXP-04`, follow-up `A04I` | The LCG's raw state has a period-2 LSB, but `rand(max)` maps the high state fraction and does not directly consume that bit. The original single-seed `chi1D = 25.31` was not reproduced as an output defect across 100 seeds (`KS p = 0.218`). Replacing the PRNG would alter stream-mode boards and require parity re-baselining; daily/catalog boards use stored paths, not PRNG seeds. **No replacement is justified or scheduled**; a future algorithm needs a separate runtime version and measured benefit. |
| `REJ-05` | **Flash–Hogan Rest-to-Rest Minimum-Jerk ($10u^3-15u^4+6u^5$) for Escape Flight** | Kinematics (`LIT-28`) | `EXP-06A` | Rest-to-rest boundary conditions enforce $v(1)=0$, which is unsuitable when an escaping arrow must retain nonzero exit speed. **Rejected** for this endpoint contract. Its analytic normalized jerk energy (`720`) is not directly comparable to the exit quartic (`48`) because the endpoint conditions differ. |
| `REJ-06` | **Explicit & Symplectic Euler / RK4 Stepping for Spring Recoil** | Numerical Integration (`LIT-29`) | `EXP-06B` | Under a realistic mobile `15 FPS` frame stall ($\Delta t = 66.7\text{ ms}$), Explicit Euler accumulated `74.08 px` error, Symplectic Euler exploded to `6,224.22 px` error, and RK4 still drifted `4.50 px` — whereas the exact closed-form analytical damped harmonic oscillator has **`0.0000 px`** error at all frame rates. **Rejected**. |
| `REJ-07` | **Glicko-2 & Hysteresis PID for Adaptive Difficulty** | Control Theory / Psychometrics (`LIT-40`) | `EXP-09` | Glicko-2's shrinking rating deviation made it too sluggish on `improving` (`finalTier = 2` vs `4`) and prevented moderation on `playstyle_shift` (`finalTier = 4` vs `2`). Anti-Windup PID over-punished `inconsistent` players down to `meanTier = 0.20, finalTier = 0`. NIS-Kalman matched EMA (`evaluateSkillStep`) while adding covariance state. By parsimony, Glicko-2 and PID are **rejected**, and NIS-Kalman is **not adopted** over simpler verified EMA. |
| `REJ-08` | **Immediate Production Rollout of Bayesian Dual-Gaussian Touch (`p = 0.78`)** | HCI (`LIT-34`, `LIT-35`) | `EXP-08`, `EXP-11C` | While `p = 0.78` cut synthetic wrong-arrow rate by `28–33%`, it increased ambiguity rejections by `+0.68%..+1.93%` and lowered intended hits (`97.38% -> 96.92%` at `390w`). Because optimal threshold $p$ depends on real human finger $\sigma_a$ and vertical touch bias (not zero-mean Box-Muller simulation), immediate rollout is **deferred/rejected** until consented human touch telemetry is collected. |

---

## 2. Production Defects Uncovered During Research & Testing

1. **FIXED (`BUG-R1`) — `AtlasServices.mergeEntitlements` CRDT Commutativity & Stale-Overwrite Bug (`services.js`)**:
   - Discovered by formal CRDT join-semilattice testing (`EXP-10`/`EXP-11A`): failed **`574 / 1,000`** value-level commutativity checks and caused **`352`** silent stale-record overwrites when local `updatedAt > remote.updatedAt`. Fixed via strict LWW-Register CRDT (`0 / 1,000` failures).
2. **FIXED (`BUG-R2`) — `rules=2` A* Inadmissible `popCount(live)` Heuristic + $O(N^2)$ Unsorted Queue (`mechanics.js`, `Mechanics.kt`)**:
   - Proved `h_old(s) = popCount(live) = 6 > h*(s) = 4` on linked-group puzzle `pLinked` (`EXP-03A`), violating A* optimality guarantees, while `mechanics.js` scanned `open[]` linearly. Fixed in both JS and Kotlin (`h_adm = liveGroups + noImmediateEscape`, binary min-heap, `15.7x` faster than BFS on `Synth-4`).
3. **FIXED (`BUG-R3`) — Missing `id="progressTrack"` DOM Element Causing Runtime `TypeError` (`index.html`)**:
   - Discovered during `browser-test.cjs`: commit `c7cf9c8` wired `Celebration.burst(by('progressTrack'), step)` in `game.js:211`, but `index.html:26` had `<div class="progress">` without `id="progressTrack"`, throwing an uncaught `TypeError` on every 25%/50%/75% board clear. Fixed in `index.html`; `browser-test.cjs` now passes cleanly with zero console/runtime errors.
4. **DOCUMENTED PRE-EXISTING (`BLK-PREEXIST-S5`) — `tools/test-stage05-persistence.cjs:81`**:
   - Introduced by prior commit `c7cf9c8` (`journal.js` anti-rollback `saveGeneration` comparison): test injects a fresh `s5v3` save with `saveGeneration = undefined (0)` without clearing `.previous` (`saveGeneration = 2`), so `ProfileJournal.recover` legitimately prefers the higher-generation slot. Preserved anti-rollback safety rather than weakening `journal.js`.

---

## 3. External & Environmental Blockers

- **`BLK-ANDROID-HW`**: Physical Samsung Galaxy A54 (`RZCW41A3NVZ`) went offline before APK installation (`adb.exe: device 'RZCW41A3NVZ' not found`), and offline Gradle cache lacked `androidx.lifecycle:lifecycle-common:2.3.1` for `:app:mergeDebugAndroidTestJavaResource`. The production `:app:packageDebug` APK (`1,289,635` bytes) compiled cleanly; live device `dumpsys gfxinfo` & `SliceTest` re-run await device re-connection.
- **`BLK-HUMAN-TEST`**: Zero real human participants (`P08-T04`, `P09-T01-M007`, `P14-T04-M010`).
- **`BLK-PROD-CREDS`**: Production Google Play Console keystore, Play Billing SKUs, AdMob/UMP IDs, and hosted backend remain external (`P20`, `P24-T01-M009`).
