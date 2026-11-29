# ARROW ATLAS — PLAYER EXPERIENCE, HCI & ADAPTIVE CONTROL RESEARCH REGISTRY

**Epistemic Honesty Principle**: Mathematical models, cognitive-load heuristics, and synthetic player cohorts are engineering tools — **not validated human emotions**. Arrow Atlas currently has **zero consented human playtest participants** (`P08-T04`, `P09-T01-M007`, `P14-T04-M010` remain `BLOCKED`). No claim of validated human enjoyment, frustration, or real-world difficulty calibration is made until consented human testing is executed.

---

## 1. Touch-Target Acquisition & Input Ambiguity (`LIT-32..LIT-35`, `EXP-08`, `EXP-11C`)

- **Foundational Models**:
  - **Fitts's Law (1954, `LIT-32`)**: Movement time $MT = a + b \log_2(1 + D/W)$.
  - **Perceived Input Point Offset (Holz & Baudisch 2010, `LIT-33`)**: Finger geometry introduces systematic contact bias and occlusion on small targets.
  - **FFitts Law & Bayesian Touch (Bi, Li & Zhai 2013, `LIT-34`, `LIT-35`)**: Finger variance has an irreducible absolute floor $\sigma_a$ ($\sigma^2 = \sigma_s^2 + \sigma_a^2$); optimal statistical target arbitration computes posterior $P(A_i \mid x) \propto \exp(-d_i^2 / 2\sigma^2)$.
- **Current Production Implementation (`touch.js` + `game.js`)**:
  - Spatial bucket index `Touch.buildIndex` + filled arrowhead triangle distance `triangleDistance` (`headBias = 0.84`) + viewport-scaled CSS tolerance (`assist: 12.5..18 px`, `standard: 8.5..11 px`, ambiguity margin `3..4.8 px`) + live `pointerdown` `.preview` highlight + `380 ms` long-press inspection + `120 ms` post-pan settle guard + `7 px` drag-cancel.
  - Measured on `tools/audit-touch-heatmap.cjs` (`27,032` noisy taps on `200` stratified boards at `390w`): **`99.04%` intended hit**, **`0.06%` wrong arrow**, `0.90%` safe ambiguity prompt.
- **Laboratory Comparison (`EXP-08` & `EXP-11C`, `13,416` Gaussian taps $\sigma = 6.5\text{ CSS px}$ per viewport)**:

| Method | `390w` Intended | `390w` Wrong Arrow | `390w` Ambiguous | `320w` Intended | `320w` Wrong Arrow | Decision |
|---|---:|---:|---:|---:|---:|---|
| Current `Touch.pickIndexed` (linear margin) | `97.38%` | `0.67%` | `1.15%` | `94.20%` | `1.62%` | **`RETAINED`** |
| Bayesian Posterior (`p >= 0.70`) | `97.42%` | `0.62%` (`-7.5%`) | `1.16%` | n/a | n/a | `DEFERRED` (needs empirical human $\sigma$) |
| Bayesian Posterior (`p >= 0.78`) | `96.92%` | `0.45%` (`-32.8%`) | `1.83%` | `92.73%` | `1.17%` (`-27.8%`) | `DEFERRED` (trades `+0.7%..+1.9%` extra zoom prompts) |

- **Why Deferred**: Because Bayesian posterior thresholds depend critically on true human finger variance $\sigma_a$ and vertical touch offset (which differ from zero-mean isotropic Gaussian simulation), replacing the proven linear picker without consented human touch telemetry would risk over-tuning to a synthetic noise model.

---

## 2. Visual Crowding, Cognitive Load & Educational Hints (`LIT-36`, `LIT-37`, `LIT-38`, `EXP-02`)

- **Visual Crowding (Whitney & Levi 2011, `LIT-36`)**: Target recognition degrades when flanker spacing falls below critical eccentricity-proportional spacing. Arrow Atlas tracks device-rendered `renderedCellCssPx`, `renderedGapCssPx`, `tightAdjRatio`, and `headCrowdingRatio` across 6 viewports (`320w..768w`, `0` genuinely unusable cramped boards at `390w`).
- **Cognitive Load (Sweller 1988, `LIT-37`) & Shannon Direction Entropy (`LIT-38`)**:
  - `PuzzleDNA.extract` now quantifies both intrinsic relational load (**Dilworth poset width** $w(P)$, **poset height** $h(P)$, **Hasse cover edges**, **CPM critical fraction**) and visual search load (normalized directional Shannon entropy + bend complexity).
- **Educational Hint Upgrade (`EXP-02` — ADOPTED in `Board.kt` & `engine.js`)**:
  - Previously, when no legal arrow had immediate 1-step unlocks, `explainHint` fell back to lowest arrow ID — recommending irrelevant isolated singletons **789 times** across 1,000 levels while locked chains remained!
  - Adding exact $O(A+E)$ **Critical-Path Remaining Chain Height** tie-breaking reduced wasted leaf hints from **`789 -> 0` (`-100%`)** and lowered mid-game remaining chain depth by **`-20.9%`** (`4.860 -> 3.844`) at just `8.79 µs/call`.

---

## 3. Control Theory & Adaptive Difficulty Pacing (`LIT-39..LIT-41`, `EXP-09`)

Benchmarked 4 classical controllers across 5 synthetic player cohorts (`30` steps each):

| Cohort | Current EMA (`evaluateSkillStep`) | NIS-Gated 1D Kalman (`LIT-39`) | Glicko-2 (`LIT-40`) | Anti-Windup PID |
|---|---|---|---|---|
| `beginner` | mean `0.00`, final `0`, osc `0` | mean `0.00`, final `0`, osc `0` | mean `0.00`, final `0`, osc `0` | mean `0.00`, final `0`, osc `0` |
| `expert` | mean `3.80`, final `4`, osc `0` | mean `3.90`, final `4`, osc `0` | mean `3.80`, final `4`, osc `0` | mean `3.70`, final `4`, osc `0` |
| `inconsistent` | mean `2.03`, final `3`, osc `14` | mean `2.03`, final `3`, osc `14` | mean `1.20`, final `2`, osc `14` | **mean `0.20`, final `0` (over-punishes!)** |
| `improving` | mean `1.77`, final `4`, osc `1` | mean `1.80`, final `4`, osc `1` | **mean `0.53`, final `2` (too sluggish!)** | mean `1.33`, final `4`, osc `1` |
| `playstyle_shift` | mean `3.07`, final `2`, osc `1` | mean `2.93`, final `2`, osc `1` | **mean `3.80`, final `4` (fails to moderate!)** | mean `3.20`, final `1`, osc `1` |

- **Decision**: **REJECTED** Glicko-2 and PID; **RETAINED** `PuzzleDNA.evaluateSkillStep` (simpler confidence-weighted EMA with hysteresis deadband, virtually identical to NIS-Kalman without extra covariance state `P`).

---

## 4. Accessibility & Consented Human Testing Protocol

- **Verified Automated Accessibility**: All 6 themes pass WCAG 2.1 AA (`>= 4.75:1`) and Machado-2009 CVD $\Delta E_{00} \ge 16.03$; semantic SVG `role="button"` arrows with row/col/direction ARIA labels; keyboard `[`/`]`/Enter/Space/`H`/`U`; `normal`/`large`/`xlarge` font scales; `prefers-reduced-motion` support; thick strokes + dashed non-color outlines.
- **Required Human Study Before Experience Claims (`P08-T04`, `P14-T04-M010`)**: Minimum `N >= 30` consented adult participants stratified across novices, experienced puzzle players, and TalkBack/CVD users; export anonymized `arrow-atlas-playtest-v1` telemetry from Studio Replay tab; fit empirical touch $\sigma_a$ and Spearman correlation between predicted `PuzzleDNA.difficultyScore` / `poset.width` and human completion time & error rate.
