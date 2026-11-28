# Difficulty Evaluation & Adaptive Director Simulation (`P09-T04`, `P22-T04`)

## 1. Multi-Tier Adaptive Simulation (`P09-T04-M001..M005`)
- **Beginner cohort**: meanTier = `0.39`, finalTier = `0`, meanDifficulty = `56.72`, maxJump = `27`, maxConsecutiveFamily = `1`
- **Expert cohort**: meanTier = `3.44`, finalTier = `4`, meanDifficulty = `70`, maxJump = `33`, maxConsecutiveFamily = `1`
- **Inconsistent cohort**: meanTier = `3.33`, finalTier = `4`, meanDifficulty = `71.89`, maxJump = `46`, maxConsecutiveFamily = `1`
- **Full 1,000-level Catalog Jumps**: median = `10`, p95 = `39`, max = `48`, maxConsecutiveFamily = `8`.

## 2. Grouped Baseline Comparison (`P22-T04-M001..M007`)
- Evaluated across `250` boards using `5`-fold **family-grouped** cross-validation (zero family/seed leakage between train and held-out folds).
- **Important Methodological Constraint**: Targets are synthetic proxy values, **not real human playtesting telemetry**.
- **OLS Linear Baseline (held-out folds)**: MAE = `1.92`, Spearman rho = `0.953`
- **Deterministic Runtime Formula (`PuzzleDNA.difficultyScore`)**: MAE = `4.32`, Spearman rho = `0.896`
- **Runtime Promotion Decision (`P22-T04-M007`)**: **NOT PROMOTED**. Because live human data (`P08-T04`) is genuinely unavailable, promoting an OLS/ML model trained only on synthetic targets would overfit our own generator heuristics without empirical validity. The transparent deterministic rule remains active at runtime.

## 3. Bayesian Skill Modeling Investigation (`P09-T04-M007`)
- **Decision**: Bayesian Item Response Theory / Elo skill posteriors (`theta_player` vs `beta_board`) are **NOT justified for runtime activation in v0.1.0**.
- **Reason**: Fitting empirical Bayesian priors without consented human playtesting outcomes (`P08-T04` blocked) requires hallucinating discrimination and guessing priors (`a_i, c_i`). The existing bounding-tier heuristic in `game.js` (`state.lives === 3 ? +1 : state.lives === 1 ? -1 : 0`) is simple, inspectable, deterministic, and sufficient until empirical playtest distributions exist.
