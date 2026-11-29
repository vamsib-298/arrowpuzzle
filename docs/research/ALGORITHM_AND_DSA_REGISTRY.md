# ARROW ATLAS — ALGORITHM & DATA STRUCTURES (DSA) REGISTRY

Every core algorithm and data structure in Arrow Atlas — existing, newly adopted, and evaluated/rejected — documented with formal contracts, complexity, numerical stability, edge cases, and measured benchmarks.

---

## 1. Core Engine & Graph Algorithms

| ID | Problem Solved | Implementation | I/O Contract | Time / Space Complexity | Numerical Stability & Edge Cases | Benchmark / Status |
|---|---|---|---|---|---|---|
| `DSA-01` | Static ray collision & blocker graph compile | `Board.kt` / `engine.js:compile` | In: `n in 2..48`, disjoint 4-adj `paths` (`len >= 2`); Out: immutable `blockers[]`, `dependents[]` | $O(n^2 + C + A \cdot n)$ time, $O(n^2 + C + E)$ space | Integer-only; rejects out-of-bounds, overlaps, non-adjacent segments, and self-facing rays immediately | `0.185 ms` (`10x10`), `1.06 ms` (`24x24`), `18.9 ms` (`48x48`); `ADOPTED (RETAINED)` |
| `DSA-02` | Dynamic blocker lookup without full grid scan | `Board.kt:SpatialOccupancyIndex` / `engine.js:buildRowColIndex` | In: sorted per-row/col `(pos, id)` lists + ray; Out: nearest live blocker ID or `-1` | Build $O(C \log n)$, Query $O(\log k + \text{dead})$ | Exact parity with `referenceBlocker` oracle (`4.9M` comparisons); handles empty rows/cols cleanly | `508 ns` vs `845 ns` flat vs `646 ns` bitset on `48x48`; `ADOPTED (RETAINED)` |
| `DSA-03` | Static `rules=1` solvability & longest chain depth | `Board.kt:solution`/`longestChainDepth` / `engine.js:solve` | In: compiled board; Out: topological `order[]`, `solved`, `depth` | $O(A + E)$ time & space (Kahn 1962) | Exact integer arithmetic; `order.size < A` is a cycle/deadlock certificate | `0.065 ms` (`3-8`), `0.33 ms` (`21-40`); `ADOPTED (RETAINED)` |
| `DSA-04` | Cycle / deadlock localization | `Board.kt:stronglyConnectedComponents` / `engine.js:scc` | In: compiled board; Out: Tarjan SCC partition | $O(A + E)$ time & space (Tarjan 1972) | Recursion depth bounded by $A \le 1152$; non-trivial SCC ($|C| > 1$) isolates deadlock kernel | Verified in `test-engine.cjs` & `test-lab.cjs`; `ADOPTED (RETAINED)` |
| `DSA-05` | Incremental live-move DAG maintenance | `Board.kt:IncrementalGraph` / `engine.js:createIncrementalGraph` | In: `rules=1` board + `remove`/`undo`/`restore`; Out: `legalCount`, remaining topological solve | `remove`/`undo`: $O(\deg^+(v))$ amortized, zero heap allocations (typed ring buffer) | Explicitly guards against `rules=2` (`throw Error`); exact `restore` from arbitrary live mask | `0.0008 ms/op` (`10x10`), `0.0087 ms/op` (`48x48`, `198x` vs naive); `ADOPTED (RETAINED)` |
| `DSA-06` | Educational Hint Selection (`rules=1`) | **`Board.kt:explainHint` / `engine.js:explainHint` (UPGRADED)** | In: board + live state; Out: `{ id, unlocks, reason }` | $O(A + E)$ time & space (reverse topological DP for remaining chain height) | Handles won/lost/paused states (`id = -1`); exact deterministic tie-break: `(immediateUnlocks desc, remainingChainHeight desc, id asc)` | `8.79 µs/call`; eliminated `789 -> 0` wasted leaf hints (`-100%`), `-20.9%` mid-game depth (`EXP-02`); **`ADOPTED & VERIFIED`** |
| `DSA-07` | Exact Poset Width, Hasse Cover Edges & CPM Slack | **`dna.js:extract` (`poset`) (NEW)** | In: solvable `rules=1` board ($A \le 128$); Out: `{ width, height, hasseCoverEdges, redundantEdges, criticalNodes, criticalFraction, meanSlack }` | Transitive closure $O(A \cdot E)$ via `BigInt` bitsets + Hopcroft-Karp $O(A^{2.5})$ + CPM $O(A+E)$ | Guarded to $A \le 128$ (null above to prevent worst-case slowdown on 1,152-arrow extreme boards); uses `BigInt` to avoid 32-bit shift overflow | `120 ms` across all `1,000` certified levels (`0.12 ms/board`, `EXP-01`); **`ADOPTED & VERIFIED`** |
| `DSA-08` | Runtime Hasse Transitive Reduction for `IncrementalGraph` | `research/experiments/exp01_posets_and_hints.cjs` | In: compiled board; Out: Hasse-reduced `unlocks` | $O(A \cdot E)$ preprocessing | Preserves reachability only (cannot replace ordered nearest-blocker array for visual collision feedback) | `0.109 ms` reduce > `0.012 ms` full play (`breakEven = ∞`); **`REJECTED`** |

---

## 2. Stateful `rules=2` Search & Constraint Algorithms

| ID | Problem Solved | Implementation | I/O Contract | Time / Space Complexity | Numerical Stability & Edge Cases | Benchmark / Status |
|---|---|---|---|---|---|---|
| `DSA-09` | Optimal shortest-action solver (`rules=2`) | **`mechanics.js:solveAStar` / `Mechanics.kt:solveAStar` (UPGRADED)** | In: `MechanicsPuzzle`, `limit`; Out: `{ status, actions, visited }` with witness replay | $O(B \log B)$ queue ops with Binary Min-Heap (`PriorityQueue` in Kotlin), bounded by `limit` states | Admissible & consistent `h = liveGroups + noImmediateEscape`; symmetry-skips non-rep linked escapes; detects portal cycles (`-2`) | `Synth-4`: `32.9 ms` (`4,128` states) vs BFS `517.3 ms` (`49,045` states, **`15.7x`**) & old A* `52.4 ms` (**`1.59x`**); fixes linked-group admissibility bug (`EXP-03`); **`ADOPTED & VERIFIED`** |
| `DSA-10` | Memory-bounded optimal search (`rules=2`) | `research/experiments/exp03_rules2_search.cjs` (`solveIDAStar`) | In: `MechanicsPuzzle`, `nodeBudget`; Out: shortest actions or `budget` | Exponential re-expansion without transposition table; $O(d)$ stack | Fails catastrophically on commutative rotation/reversal transposition cycles | Hit `60,000`-node budget on `Synth-2/4/5` where A* finished in `4.9–32.9 ms`; **`REJECTED`** |
| `DSA-11` | Reachable dead-end classification (`rules=2`) | `mechanics.js` / `Mechanics.kt:analyzeSolvability` | In: `MechanicsPuzzle`, `stateLimit`; Out: `{ hasSolution, allReachableSolvable, deadEndCount, recoverableViaUndoOrRestart }` | $O(|S| + |T|)$ forward BFS + reverse reachability from `live == 0` | Bounded by `stateLimit`; explicitly separates solvable from all-reachable-solvable | Verified on all 11 Adventure chapters (`Clockwork Vault`: `36` states, `1` dead end); `ADOPTED (RETAINED)` |
| `DSA-12` | Puzzle packing via CSP + Forward Checking | `research/experiments/exp04_prng_and_csp.cjs` (`solveCSPPack`) | In: `n, target, seed, nodeLimit`; Out: acyclic arrow packing | Worst-case exponential in candidate placements | Straight length-2 arrows pack easily (`1.66 ms` at `12x12`), but general bent-arrow domains explode ($O(n^2 3^{L-1})$) | Slower than reverse construction (`0.97 ms`) and non-scalable for bent/expert boards; **`REJECTED`** |

---

## 3. Spatial Touch, Rendering, Generation & Sync Data Structures

| ID | Problem Solved | Implementation | Complexity | Key Findings / Status |
|---|---|---|---|---|
| `DSA-13` | Spatial bucket touch hit-testing + arrowhead triangle | `touch.js:buildIndex` / `pickIndexed` | Build $O(C)$, Query $O(k_{\text{local}})$ | `99.04%` intended hit, `0.06%` wrong arrow at `390w` (`27,032` taps); `ADOPTED (RETAINED)` |
| `DSA-14` | Arc-length polyline window sampling | `touch.js:prepareTravel` | Build $O(P)$, Sample $O(\log P + w)$ | Binary search on prefix arc-lengths; `61/61` bend checks pass; `ADOPTED (RETAINED)` |
| `DSA-15` | Bounded LRU candidate cache + zero-Set stamp generator | `generator.js:generateBoard` | $O(1)$ LRU map hit/evict, $O(\text{budget} \cdot L)$ cold | `4.96x` warm speedup, bounded `128` entries / `16,384` cells; `ADOPTED (RETAINED)` |
| `DSA-16` | LWW-Register CRDT entitlement merge | **`services.js:mergeEntitlements` (UPGRADED)** | $O(S \log S)$ over SKUs $S$ | Fixed `574/1000` commutativity & `352` stale-overwrite bugs -> `0/1000` failures (`EXP-11A`); **`ADOPTED & VERIFIED`** |
