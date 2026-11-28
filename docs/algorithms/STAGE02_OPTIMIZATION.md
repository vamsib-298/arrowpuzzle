# Stage 02 — Algorithm Optimization & Benchmark Report

- **Date**: 28 November 2026
- **Source**: [`engine.js`](../../app/src/main/assets/engine.js), [`Board.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt), [`generator.js`](../../app/src/main/assets/generator.js), [`worker.js`](../../app/src/main/assets/worker.js), [`workshop.js`](../../app/src/main/assets/workshop.js)
- **Benchmark Harness**: [`tools/bench-stage02.cjs`](../../tools/bench-stage02.cjs) ([before](../../docs/testing/evidence/audit002/bench-stage02-before.json), [after](../../docs/testing/evidence/audit002/bench-stage02-after.json))

## A02-T01 — Spatial Occupancy Comparison (`P04-T02-M006`, `P04-T02-M008`)
- **Limits & Self-Ray Semantics**: Grid `n in 2..48` (`<= 2304` cells), arrow count `in 1..floor(n^2/2)`, self-ray intersection throws immediately at compile time.
- **Measured CPU & Memory Comparison (`bench-stage02-after.json`)**:
  - `small (5x5, 6)`: `flatPrecomputed = 340.4ns / 262B`, `rowColIndex = 467.4ns / 992B`, `bitsetMask = 134.8ns / 78B`
  - `medium (10x10, 24)`: `rowColIndex = 121.3ns / 3,376B`, `flatPrecomputed = 291.9ns / 1,084B`, `bitsetMask = 239.4ns / 600B`
  - `large (24x24, 140)`: `flatPrecomputed = 106.3ns / 6,368B`, `rowColIndex = 148.2ns / 16,944B`, `bitsetMask = 710.8ns / 11,304B`
  - `extreme (48x48, 1152)`: **`rowColIndex = 175.4ns / 113,664B`** vs `flatPrecomputed = 225.1ns / 94,464B` vs `bitsetMask = 383.4ns / 336,672B` (`~3x` RAM bloat and `2.2x` slower multi-word scanning on `48x48`).
- **Decision**: Retain `Int16Array`/`IntArray` grid compile -> ordered compact `blockers[id]` for immutable runtime sessions (lowest memory `94KB` at `48x48`, zero ray allocation) paired with `buildRowColIndex` (`SpatialOccupancyIndex`) for dynamic editor/large-board queries (`O(log k)` lower bound + exact match against `referenceBlocker`).

## A02-T02 — Ring-Buffer Incremental DAG (`P05-T01-M006,M007`, `P05-T04-M001..M005`)
- **Edge Orientation**: Directed edges `blocker -> dependent` (`unlocks[b]` / `dependents[b]`). Pre-allocated typed `pending`, `live`, `scratchPending`, and circular `queue` (`Int32Array` / `IntArray`) avoid per-move allocations and O(A) array shifts.
- **`rules=2` Guard**: Explicit exception on `board.rules === 2` because rotations, flips, portals, and gates alter ray dependencies dynamically.
- **Speedup (`naiveMsPerOp` vs `incMsPerOp`)**:
  - `small`: `0.0029ms -> 0.0006ms` (`4.8x`)
  - `medium`: `0.0041ms -> 0.0003ms` (`13.7x`)
  - `large`: `0.0123ms -> 0.0005ms` (`24.6x`)
  - `extreme (48x48, 1152)`: **`0.4402ms -> 0.0027ms` (`163.0x` speedup)**

## A02-T03 — Generator Optimization & LRU Caching (`P06-T04-M007`, `P06-T06-M003,M005,M008`)
- Eliminated per-attempt `new Set(cells)` allocations via reusable `seenStamp` (`Int32Array`) + shared `rayBuf`, added conditional forward-checking neighbor freedom scoring (`count >= 30`), strategy comparator `compareStrategies()`, and bounded LRU `CandidateCache` (`maxEntries=128`, `MAX_CACHE_CELLS=16384`, versioned keys).
- Cold `med_20` = `0.381ms/seed` (`32/40`); warm LRU cache hit = **`0.0768ms/seed`** (**`4.96x` speedup**, zero cache corruption, LRU eviction tested across 135 distinct keys).

## A02-T04 — Background Worker Generation (`P16-T04-M002`)
- Added [`app/src/main/assets/worker.js`](../../app/src/main/assets/worker.js) & `Workshop.background` (`requestAsync`, `cancelAsync`, bounded 3-entry prefetch queue, timeout enforcement, stale `requestId` suppression, offline certified fallback).
