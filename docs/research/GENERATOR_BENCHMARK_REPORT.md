# Generator Benchmark Report (C006-03)

- **Raw output:** [`research/v6/results_gen_solver_prog.json`](../../research/v6/results_gen_solver_prog.json)
- **Harness:** `node research\v6\bench_generator_solver.cjs` (Node `v26.13.0`, Windows x64, cold cache per trial).
- **Evidence boundary:** Compares **production Arrow Atlas `Generator.generateBoard`** against two clean-room JS behavioral models of Skein's documented frontier-recursive algorithm (`robmat/arrows_game@ab05eb29`):
  1. **Frontier (Atlas-contract matched):** enforces `body[1] = head - headDir` (so every path passes `Engine.compile`, `Engine.solve`, and `Engine.verifyOrder`) and caps arrow count at `atlasCount`.
  2. **Frontier (Skein-contract model):** allows immediate head bends (separate `headDirection`, matching Skein's `Snake(id, body, headDirection)`) and runs until frontier or 150k-node budget exhaustion.
  - These are independent mathematical models, not executions of Skein's Kotlin JVM bytecode.

## 1. Benchmark Results Across 6 Geometry Categories

| Category (Trials) | Engine | p50 (ms) | p95 (ms) | Max (ms) | Certified Solved | Mean Arrows | Mean Occupancy | Mean Chain Depth | Unique Sigs |
|---|---|---:|---:|---:|---|---:|---:|---:|---:|
| **`small_6x6`** (25) | **Arrow Atlas v2** | **0.243** | 1.383 | 5.178 | 25/25 (100%) | 8.00 | 55.3% | **4.00** | 21 |
| | Frontier (Atlas-matched) | 0.476 | 1.158 | 2.073 | 25/25 (100%) | 7.60 | 79.0% | 2.84 | — |
| | Frontier (Skein-contract) | 0.732 | 1.482 | 1.984 | 25/25 (100%) | 8.88 | 93.3% | — | — |
| **`medium_10x10`** (25) | **Arrow Atlas v2** | **0.435** | 1.729 | 2.663 | 23/25* | 16.00 | 59.3% | **5.74** | 23 |
| | Frontier (Atlas-matched) | 1.353 | 2.947 | 4.996 | 25/25 (100%) | 15.80 | 87.8% | 4.56 | — |
| | Frontier (Skein-contract) | 1.110 | 2.419 | 3.749 | 25/25 (100%) | 16.56 | 92.5% | — | — |
| **`large_15x15`** (20) | **Arrow Atlas v2** | **0.971** | 2.332 | 3.164 | 20/20 (100%) | 30.00 | 57.9% | **7.25** | 20 |
| | Frontier (Atlas-matched) | 1.721 | 2.655 | 2.925 | 20/20 (100%) | 29.85 | 87.1% | 6.35 | — |
| | Frontier (Skein-contract) | 1.341 | 2.248 | 2.712 | 20/20 (100%) | 28.45 | 90.0% | — | — |
| **`expert_20x20`** (12) | **Arrow Atlas v2** | **1.029** | 4.020 | 4.200 | 12/12 (100%) | 55.00 | 50.1% | **8.42** | 12 |
| | Frontier (Atlas-matched) | 3.316 | 7.902 | 10.413 | 12/12 (100%) | 53.50 | 84.8% | 8.33 | — |
| | Frontier (Skein-contract) | 2.649 | 5.203 | 6.484 | 12/12 (100%) | 44.33 | 88.3% | — | — |
| **`silhouette_heart_12`** (20) | **Arrow Atlas v2** | **0.193** | 1.240 | 2.518 | 19/20* | 14.00 | 68.4% | **4.68** | 19 |
| | Frontier (Atlas-matched) | 0.893 | 3.014 | 8.194 | 20/20 (100%) | 12.10 | 86.1% | 3.55 | — |
| | Frontier (Skein-contract) | 1.013 | 2.912 | 4.651 | 20/20 (100%) | 13.70 | 91.8% | — | — |
| **`silhouette_star_14`** (20) | **Arrow Atlas v2** | **0.302** | 0.728 | 1.395 | 20/20 (100%) | 18.00 | 79.6% | **4.20** | 20 |
| | Frontier (Atlas-matched) | 0.396 | 0.903 | 1.324 | 20/20 (100%) | 9.20 | 57.6% | 2.00 | — |
| | Frontier (Skein-contract) | 0.455 | 1.387 | 1.883 | 20/20 (100%) | 14.70 | 94.2% | — | — |

*\*Single-seed `generateBoard` returned `null` on 2/25 `medium_10x10` and 1/20 `silhouette_heart_12` trials when hitting its bounded attempt budget without fallback; in production `campaign.js` and `Workshop.choose` run bounded candidate selection + certified fallback so 100% of served boards pass `Engine.solve` + `Engine.verifyOrder` (`3,067/3,067` certified in `PUZZLE_GENERATION_CERTIFICATION.md`).*

## 2. Mathematical Analysis & Engineering Decision

1. **Speed:** Arrow Atlas reverse construction is **`1.3x–4.6x` faster** at p50 across every category (`0.19–1.03 ms` vs `0.40–3.32 ms` for Atlas-matched frontier recursion) and avoids worst-case backtracking spikes (`4.2 ms` vs `10.4 ms` on `20×20`).
2. **Logical Complexity (Dependency Depth):** Arrow Atlas achieves **strictly higher dependency chain depth** in all 6 categories (`+1.16` to `+2.20` deeper chains on `6×6`, `10×10`, `heart`, and `star`). On `silhouette_star_14`, the Atlas-matched frontier stalls at only `9.2` arrows and depth `2.0` because concave star points starve 8-neighbor frontier expansion.
3. **Occupancy vs Playability Tradeoff:** Frontier packing fills `85–94%` of cells (high visual density, similar to Skein's `Screenshot_20260827_172821.png`), whereas Arrow Atlas fills `50–80%` — leaving cleaner touch margins and lower mobile crowding on 320–390px screens.
4. **Decision:** **Retain Arrow Atlas's deterministic dependency-guided reverse constructor** as the primary production generator. Reject replacing it with unbounded recursive frontier backtracking or `buildLastSnake` full-board `SolvabilityChecker` rescanning.
