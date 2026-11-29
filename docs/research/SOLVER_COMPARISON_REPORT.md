# Solver & Gameplay Correctness Comparison Report (C006-04)

- **Raw output:** [`research/v6/results_gen_solver_prog.json`](../../research/v6/results_gen_solver_prog.json)
- **Harness:** `node research\v6\bench_generator_solver.cjs` (with strict equivalence assertions verified on every board and every arrow before timing).

## 1. Exact Correctness & Semantics Audit

| Rule / Edge Case | Skein (`robmat/arrows_game@ab05eb29`) | Arrow Atlas (`main@43e5bc3`) | Risk / Verdict |
|---|---|---|---|
| **Own-body obstruction** | **Divergent:** `SolvabilityChecker.hasCleanLoS` skips `grid[x][y] == sId` (line 41), whereas tap-time `LineOfSight.isObstructed` counts own-body cells as blocking (`LineOfSight.kt:10-13` explicitly warns hints could point to a life-losing snake if any board ever puts a body on its own ray). | **Unified:** `Board.kt:46` (`require(occupant != id)`) and `engine.js:33` (`if (ids.includes(id)) throw Error`) forbid self-facing rays at compile time for generated, packaged, and custom/imported boards. | **ARROW_ATLAS_BETTER** |
| **Duplicate IDs / Cell Overlap** | `GameLevel` accepts arbitrary `List<Snake>` without compile-time uniqueness or overlap validation; `createGrid` silently overwrites overlapping cells. | `Board.kt` / `engine.js` enforce disjoint cells, orthogonal unit segments, bounds `2..48`, and path length `>= 2` at compile time. | **ARROW_ATLAS_BETTER** |
| **Cyclic Dependencies (Deadlock)** | `SolvabilityChecker.isResolvable` returns `false` without locating the cycle. | Kahn sort detects cycles in $O(A+E)$; Tarjan SCC (`Board.kt`, `engine.js`) isolates exact mutually-blocking cycle members for Studio/Editor diagnostics. | **ARROW_ATLAS_BETTER** |
| **Concurrent Removal & Animation Occupancy** | `GameEngine.kt:232` passes `removalAnimator.removalProgress.keys` as `ignoreIds` to `LineOfSight`, so in-flight snakes do not block subsequent taps. However, `level.snakes` is only updated *after* animation completes (`onSnakeRemoved`), coupling persistence & win state to coroutine timing. | `Session.kt` / `engine.js` commits removal synchronously *before* `startFlight` starts; `flights` is strictly visual, and crossing ghosts are evicted visually without ever altering state or collision outcomes. | **ARROW_ATLAS_BETTER** |
| **Independent Oracle & Exhaustive Verification** | 6 `:domain` test files; no dedicated `SolvabilityCheckerTest.kt` at `main`. | Independent coordinate-only `referenceBlocker` oracle + `verifyOrder`, 100,000-seed Kotlin/JS parity, 1,000,000 transition invariants, 350 metamorphic tests, 7/7 mutation kills, and 3,067/3,067 campaign witness replays. | **ARROW_ATLAS_BETTER** |

## 2. Solver & Obstruction Query Benchmark (Equivalence Asserted)

Every board passed exact result equality across `refIterativeOccupancySolve === Engine.solve`, `queryRowColBlockers === static blockers[]`, and `refLineOfSightBuildAndQuery === blockedCount` before timing:

| Board (`N`, Arrows) | Iterative Occupancy Solve (`SolvabilityChecker` model) | Arrow Atlas `Engine.compile + Engine.solve` | Arrow Atlas Kahn `Engine.solve` | Kahn Speedup vs Iter-Occ | `IncrementalGraph` Full Game Play | `LineOfSight` Rebuild + All Queries | Arrow Atlas `queryRowColBlockers` All Queries |
|---|---:|---:|---:|---:|---:|---:|---:|
| `6×6` (8) | `17.28 µs` | `56.95 µs` | **`1.77 µs`** | **`9.75x`** | `14.19 µs` | `6.80 µs` | **`4.83 µs`** |
| `12×12` (22) | `22.99 µs` | `124.25 µs` | **`4.08 µs`** | **`5.64x`** | `11.75 µs` | `7.28 µs` | `7.45 µs` |
| `24×24` (90) | `187.38 µs` | `434.86 µs` | **`16.45 µs`** | **`11.39x`** | `23.66 µs` | `51.18 µs` | **`19.45 µs`** (`2.63x`) |
| `48×48` (300) | `2,270.86 µs` | **`1,182.28 µs`** (`1.92x`) | **`66.84 µs`** | **`33.98x`** | **`104.08 µs`** | `289.75 µs` | **`117.07 µs`** (`2.48x`) |

## 3. Conclusion

- For small one-shot checks (`6×6`, `12×12`), constructing the full static graph (`compile + solve`) costs more than a raw occupancy walk (`57–124 µs` vs `17–23 µs`), which is still `< 0.13 ms`.
- Once compiled (or at large sizes `48×48`), Arrow Atlas's $O(A+E)$ Kahn solver is **`33.98x` faster**, even `compile + solve` beats iterative scanning (`1.92x`), and `IncrementalGraph` plays all 300 moves in `104 µs` total (`0.35 µs/move`).
- **Decision:** Keep Arrow Atlas's unified compile/DAG/RowCol/IncrementalGraph engine; no Fenwick or Segment Tree complexity is warranted at $N \le 48$.
