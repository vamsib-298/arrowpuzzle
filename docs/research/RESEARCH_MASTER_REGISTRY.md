# ARROW ATLAS — RESEARCH MASTER REGISTRY

- **Date**: 28 November 2026
- **Repository**: `vamsib-298/arrowpuzzle` (Arrow Atlas `v0.1.0`, baseline commit `c7cf9c8`)
- **Non-Negotiable Constraint**: Zero AI models, LLMs, neural networks, ML inference, AI APIs, cloud intelligence, or model-training dependencies in gameplay. 100% deterministic classical algorithms, mathematical statistics, constraint solving, numerical mathematics, and offline-first execution.
- **Lifecycle States**: `DISCOVERED -> SOURCE_VERIFIED -> ANALYZED -> EXPERIMENT_DESIGNED -> PROTOTYPED -> BENCHMARKED -> ACCEPTED | REJECTED -> IMPLEMENTED -> INTEGRATION_VERIFIED -> RUNTIME_VERIFIED`

---

## 1. Master Coverage Across All 30 Disciplines

| # | Discipline | Primary Topic IDs | Lifecycle Status | Adopted / Rejected / Deferred | Reconciled Existing Tasks |
|---|---|---|---|---|---|
| 1 | Data structures & algorithms | `RES-01`, `RES-02`, `RES-03` | `INTEGRATION_VERIFIED` | Adopted Binary Min-Heap A* & Critical-Path Hint; Retained Flat+RowCol Occupancy & Ring-Buffer DAG | `P04-T02`, `P05-T01`, `P05-T04`, `P17-T10` |
| 2 | Graph theory & network mathematics | `RES-01`, `RES-04`, `RES-05` | `INTEGRATION_VERIFIED` | Adopted Hopcroft-Karp Dilworth Width, Hasse Cover Edges & CPM Slack in `dna.js`; Rejected runtime Hasse reduction | `P05-T01`, `P07-T01`, `P16-T02` |
| 3 | Discrete mathematics | `RES-01`, `RES-06` | `INTEGRATION_VERIFIED` | Proved `rules=1` Antimatroid/Greedoid Confluence & Monotonicity | `P04-T01`, `P05-T02` |
| 4 | Combinatorics & order theory | `RES-01`, `RES-04`, `RES-07` | `INTEGRATION_VERIFIED` | Adopted Poset Width/Height/Hasse/Slack; Benchmarked Exact Linear Extension DP (`#P-complete` boundary) | `P07-T01`, `P08-T01` |
| 5 | Computational geometry | `RES-08`, `RES-09` | `INTEGRATION_VERIFIED` | Verified signed-area arrowhead triangle, spatial buckets & exact closed-form Bézier corner arc deficit | `P10-T02`, `P12-T02` |
| 6 | Linear algebra | `RES-10`, `RES-11` | `INTEGRATION_VERIFIED` | Applied linear RGB -> CIE XYZ -> Machado CVD $3\times 3$ matrices & OKLab cube-root transforms | `P14-T04`, `P23-T07` |
| 7 | Calculus & differential equations | `RES-12`, `RES-13` | `INTEGRATION_VERIFIED` | Adopted the boundary-matched $C^2$ exit quartic ($2u^3-u^4$; normalized analytic jerk energy `48`) and analytical damped spring-damper recoil; withdrew the grid-dependent `-92.4%` claim | `P12-T01`, `P12-T02` |
| 8 | Mathematical logic & Boolean algebra | `RES-03`, `RES-14` | `INTEGRATION_VERIFIED` | Proved bitmask state-space invariants, lock/gate implication guards & DPLL/SAT mapping | `P05-T03`, `P17-T10` |
| 9 | Number theory & modular arithmetic | `RES-15` | `BENCHMARKED` | Retained the current LCG; the reported raw-state LSB alternation is not directly exposed by `rand(max)`, and follow-up testing found no demonstrated output-quality gain for replacement. SplitMix32 is not scheduled or adopted; a future version requires an explicit runtime implementation and measured benefit. | `P06-T01`, `P23-T02` |
| 10 | Group theory & symmetry | `RES-16` | `ANALYZED` | Formalized $D_4$ dihedral group (order 8) poset isomorphism & Burnside orbit counting for catalog deduplication | `P06-T03`, `P16-T02` |
| 11 | Mathematical theorems & identities | `RES-01..RES-16` | `INTEGRATION_VERIFIED` | 12 formal theorems catalogued & cross-verified (Dilworth, König, Kahn, Tarjan, Hart-Nilsson-Raphael, Edelman-Jamison, Shapiro CRDT) | `P24-T04-M003` |
| 12 | Famous mathematical & computational problems | `RES-04`, `RES-07`, `RES-17` | `BENCHMARKED` | Mapped Linear Extension Counting (`#P-complete`), Sliding-Block NCL (`PSPACE-complete`), Exact Cover (`NP-complete`), Bipartite Matching (`P`) | `P05-T02`, `P17-T10` |
| 13 | Computational complexity | `RES-02`, `RES-03`, `RES-17` | `INTEGRATION_VERIFIED` | Separated `rules=1` ($O(A+E)$ polynomial antimatroid) from `rules=2` (exponential/PSPACE state-space search) | `P05-T01`, `P17-T10` |
| 14 | Constraint satisfaction | `RES-17` | `REJECTED` | Benchmarked Haralick-Elliott Forward-Checking CSP vs Reverse Construction; Rejected general bent-arrow CSP for runtime | `P06-T04` |
| 15 | Search & optimization | `RES-02`, `RES-18` | `INTEGRATION_VERIFIED` | Adopted Binary-Heap Admissible A* (`15.7x` vs BFS, `1.59x` vs unsorted A*); Rejected tree-search `IDA*` due to transposition blowup | `P17-T10`, `P06-T04` |
| 16 | Procedural puzzle generation | `RES-04`, `RES-15`, `RES-17` | `INTEGRATION_VERIFIED` | Certified dependency-guided reverse construction + bounded mutation + MAP-Elites + exact poset width/Hasse profiling | `P06-T04`, `P16-T02` |
| 17 | Mathematical physics | `RES-12`, `RES-13` | `INTEGRATION_VERIFIED` | Adopted analytical underdamped spring-damper recoil ($\zeta=0.55, \omega_n=34$) & $C^2$ escape kinematics | `P12-T01`, `P12-T03` |
| 18 | Numerical integration & simulation | `RES-13`, `RES-09` | `BENCHMARKED` | Rejected Explicit & Symplectic Euler (`74 px` / `6,224 px` blowup at 15 FPS) & RK4; Verified 8-pt Gauss-Legendre quadrature (`2.2e-7`) | `P12-T02` |
| 19 | Computer graphics & procedural art | `RES-09`, `RES-10`, `RES-19` | `INTEGRATION_VERIFIED` | Verified SVG vector culling (`0.2–0.3 ms` p50 drawBoard), rounded quadratic Bézier corners, & procedural glyph/silhouette masks | `P11-T02`, `P17-T09` |
| 20 | Color science & visual perception | `RES-10` | `INTEGRATION_VERIFIED` | Adopted OKLCH/Machado-2009 CVD-hardened palettes across all 6 themes (`WCAG >= 4.75:1`, `CVD dE00 >= 16.03`) | `P14-T04`, `P23-T07` |
| 21 | Human-computer interaction | `RES-08`, `RES-20` | `BENCHMARKED` | Benchmarked Bi-Zhai Bayesian Dual-Gaussian Touch vs Linear Margin (`13,416` taps/viewport); Deferred pending human touch calibration | `P10-T02`, `P10-T05` |
| 22 | Game feel, animation, sound & haptics | `RES-12`, `RES-13`, `RES-21` | `INTEGRATION_VERIFIED` | Adopted $C^2$ escape + analytical spring recoil + fixed missing `progressTrack` DOM anchor for 25/50/75% celebration bursts | `P12-T01`, `P13-T01` |
| 23 | Probability & statistical science | `RES-15`, `RES-20`, `RES-22` | `BENCHMARKED` | Applied $\chi^2$ 1D/2D tests, Box-Muller Gaussian touch noise, grouped 5-fold CV, and Spearman rank validation | `P08-T04`, `P22-T04` |
| 24 | Control theory & difficulty adjustment | `RES-22` | `BENCHMARKED` | Benchmarked Current EMA vs NIS-Kalman vs Glicko-2 vs Anti-Windup PID; Retained simpler verified EMA, Rejected Glicko-2 & PID | `P09-T03`, `P09-T04` |
| 25 | Game economics & operations research | `RES-23`, `RES-24` | `INTEGRATION_VERIFIED` | 365-day Markov simulation across 4 archetypes; Identified unbounded XP inflation (needs prestige/sink tiers); Verified non-coercive play | `P20-T03`, `P20-T04` |
| 26 | Reward systems & transaction integrity | `RES-24` | `INTEGRATION_VERIFIED` | Fixed real CRDT commutativity & stale-overwrite bug in `AtlasServices.mergeEntitlements` (`574/1000` fails -> `0/1000` fails) | `P19-T04`, `P20-T04` |
| 27 | Accessibility & usability | `RES-10`, `RES-20`, `RES-25` | `INTEGRATION_VERIFIED` | Raised CVD discriminability from `3.79`/`4.80` (`pastel`/`nature`) to `38.76`/`37.24` $\Delta E_{00}$; Kept dashed outlines + keyboard nav | `P14-T04`, `P23-T07` |
| 28 | Performance engineering | `RES-02`, `RES-19` | `INTEGRATION_VERIFIED` | Verified `15.7x` A* speedup on `Synth-4`, `0.2 ms` p50 `drawBoard`, `16.7 ms` p50 60 FPS RAF, `110.7 MiB` peak RSS | `P23-T05` |
| 29 | Formal verification | `RES-02`, `RES-06`, `RES-24` | `INTEGRATION_VERIFIED` | Proved A* admissibility, `rules=1` confluence, CRDT join-semilattice laws; Verified `1,000,000` transitions + `7/7` mutation kills | `P23-T02`, `P24-T04` |
| 30 | Software reliability & production engineering | `RES-24`, `RES-26` | `INTEGRATION_VERIFIED` | Fixed `index.html` `progressTrack` null-dereference bug; Built fresh Debug APK (`1,289,635 B`); Recorded external device/human blockers honestly | `P23-T06`, `P24-T01` |

---

## 2. Deliverable Index

**V5-03 follow-up to P06, P16 and P19:** The [Classic continuation](./INFINITE_PROGRESSION_ARCHITECTURE.md) preserves the packaged corpus, separates decimal puzzle identity from finite seeds, and reuses the existing v2 generator and independent geometric witness replay. See the [V5 registry entries](../master/MASTER_TASK_REGISTRY.json) for scoped status; earlier measurements in this document are historical, not evidence for the current APK.

1. [`RESEARCH_MASTER_REGISTRY.md`](./RESEARCH_MASTER_REGISTRY.md) (this file)
2. [`VERIFIED_LITERATURE_REGISTRY.md`](./VERIFIED_LITERATURE_REGISTRY.md) — 38 Crossref/arXiv-verified primary references with backward/forward citation counts
3. [`MATHEMATICAL_THEOREM_REGISTRY.md`](./MATHEMATICAL_THEOREM_REGISTRY.md) — Formal proofs, counterexamples, and invariant mappings
4. [`ALGORITHM_AND_DSA_REGISTRY.md`](./ALGORITHM_AND_DSA_REGISTRY.md) — Contracts, complexity, stability, edge cases, and benchmark tables
5. [`MATHEMATICAL_PROBLEM_REGISTRY.md`](./MATHEMATICAL_PROBLEM_REGISTRY.md) — Complexity-class boundaries and mathematically inspired puzzle families
6. [`PHYSICS_AND_NUMERICAL_METHODS_REGISTRY.md`](./PHYSICS_AND_NUMERICAL_METHODS_REGISTRY.md) — Kinematics, analytical ODEs, integrators, and quadrature
7. [`GRAPHICS_RESEARCH_REGISTRY.md`](./GRAPHICS_RESEARCH_REGISTRY.md) — OKLCH/CIEDE2000 color science, CVD simulation, vector rendering, and culling
8. [`PLAYER_EXPERIENCE_RESEARCH_REGISTRY.md`](./PLAYER_EXPERIENCE_RESEARCH_REGISTRY.md) — Touch acquisition, visual crowding, cognitive load, adaptive control, human-study boundaries
9. [`ECONOMY_RESEARCH_REGISTRY.md`](./ECONOMY_RESEARCH_REGISTRY.md) — Markov economy simulation, fairness invariants, and CRDT transaction integrity
10. [`EXPERIMENT_RESULTS.md`](./EXPERIMENT_RESULTS.md) — Exact reproducible commands and JSON outputs for `EXP-01` through `EXP-11`
11. [`REJECTED_METHODS_AND_FAILURES.md`](./REJECTED_METHODS_AND_FAILURES.md) — Honest record of all 8 rejected methods and 2 discovered defects/blockers
12. [`PRODUCTION_ADOPTION_MATRIX.md`](./PRODUCTION_ADOPTION_MATRIX.md) — Traceability from research topic -> experiment -> code -> tests -> verification status
13. [`CONTINUOUS_IMPROVEMENT_ROADMAP.md`](./CONTINUOUS_IMPROVEMENT_ROADMAP.md) — Dependency-ordered roadmap including external human/device/production gates

---

## 3. External Blockers Recorded Honestly

- **`BLK-ANDROID-HW`**: Physical Samsung Galaxy A54 (`RZCW41A3NVZ`) disconnected during deployment after initial `adb devices -l` probe; fresh `app-debug.apk` (`1,289,635` bytes) compiled cleanly, while on-device `dumpsys gfxinfo` / `SliceTest` awaits re-attachment or online Gradle cache for `androidx.lifecycle:lifecycle-common:2.3.1` in `androidTest`.
- **`BLK-HUMAN-TEST`**: Zero consented human playtest or assistive-technology participants in this sandbox (`P08-T04`, `P09-T01-M007`, `P14-T04-M010`). No human-emotion or calibrated-difficulty claims are made from synthetic simulations.
- **`BLK-PREEXIST-S5`**: Pre-existing test fixture mismatch in [`tools/test-stage05-persistence.cjs`](../../tools/test-stage05-persistence.cjs) line 81 introduced by commit `c7cf9c8`: the synthetic `s5v3` save omits `saveGeneration` while leaving `.previous` (`saveGeneration: 2`) in `localStorage`, so `ProfileJournal.recover`'s anti-rollback guard legitimately prefers the higher-generation slot.
