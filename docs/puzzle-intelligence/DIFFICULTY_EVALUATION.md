# Difficulty Evaluation & Adaptive Director Simulation (`P09-T04`, `P22-T04`, `A003-04`)

## 1. Multi-Cohort Adaptive Simulation (`P09-T04-M001..M005`)
- **Beginner cohort**: meanTier = `0.05`, finalTier = `0`, meanDifficulty = `49.45`, recoveryTriggers = `13`, maxJump = `23`, maxConsecutiveFamily = `3`
- **Expert cohort**: meanTier = `3.55`, finalTier = `4`, meanDifficulty = `70.1`, recoveryTriggers = `0`, maxJump = `33`, maxConsecutiveFamily = `1`
- **Inconsistent cohort**: meanTier = `2`, finalTier = `1`, meanDifficulty = `62.05`, recoveryTriggers = `10`, maxJump = `48`, maxConsecutiveFamily = `2`
- **Improving cohort**: meanTier = `1.3`, finalTier = `4`, meanDifficulty = `58.85`, tiers = `[1,0,0,0,0,0,0,0,0,0,0,0,1,2,3,3,4,4,4,4]`
- **Playstyle-Shift cohort**: meanTier = `3.15`, finalTier = `2`, meanDifficulty = `70.1`, tiers = `[1,2,3,3,3,3,4,4,4,4,4,4,3,3,3,3,3,3,3,3]`
- **Full 1,000-level Catalog Jumps (`1000` checked)**: median = `5`, p95 = `25`, max = `42`, maxConsecutiveFamily = `13`.

## 2. Grouped Baseline Comparison (`P22-T04-M001..M007`)
- Evaluated across `250` boards using `5`-fold **family-grouped** cross-validation (zero family/seed leakage between train and held-out folds).
- **Important Methodological Constraint**: Targets are synthetic proxy values, **not real human playtesting telemetry**.
- **OLS Linear Baseline (held-out folds)**: MAE = `1.89`, Spearman rho = `0.952`
- **Deterministic Runtime Formula (`PuzzleDNA.difficultyScore`)**: MAE = `3.59`, Spearman rho = `0.893`
- **Runtime Promotion Decision (`P22-T04-M007`)**: **NOT PROMOTED**. Because live human data (`P08-T04`) is genuinely unavailable, promoting an OLS/ML model trained only on synthetic targets would overfit our own generator heuristics without empirical validity. The transparent deterministic rule remains active at runtime.
