# P05-MOD — "Clockwork" modular-rotation arrow puzzles (Z_4 linear algebra)

Agent: P05-MOD · Date: 2026-11-28 · Files created (only): `research\r002\puzzles\modular_rotation.cjs`,
`research\r002\puzzles\results_modular_rotation.json`, `research\r002\agents\P05-MOD.md`.
Production code was only read. Nothing in the app imports this prototype.

## Question
Can Arrow Atlas get a new arrow-based puzzle family that extends the existing rules-2 **rotating** arrows
(`mechanics.js:93-96`, one arrow turns +90°) into a coupled, Lights-Out-style puzzle over Z_4, with
(a) an exact classical solver that copes with the zero divisor 2 in Z_4, (b) exact solvability, solution-count and par
(minimum presses), (c) a deterministic generator that is solvable by construction, and (d) a credible fit with
the current rotating-arrow visuals and `mechanics.js` state model?

## Method
### Formal rules (prototype)
- Board: r×c grid; K arrows, each on one cell; arrow i has orientation `o_i ∈ Z_m`. For m = 4:
  0 right, 1 down, 2 left, 3 up; +1 = 90° clockwise on screen. This is exactly production's convention:
  `mechanics.js:70` `for (let i = 0; i < (s.turns[id] || 0); i++) [dx, dy] = [-dy, dx];` (y grows downward).
- Fixed neighbourhood `N(j)` (depends only on the layout, never on orientations), `j ∈ N(j)`. Three rules:
  `plus` (j and its 4 orthogonal neighbour arrows), `segment` (j and the contiguous run of arrows in its row and column, stopping at an empty cell),
  `cross` (j and every arrow in its row or column).
- Move "press j": `o_i ← o_i + 1 (mod m)` for every `i ∈ N(j)`.
- Goal: `o = t` (explicit target pattern, e.g. a ghost "exit notch" per arrow).
  Variant studied: "every arrow points at *a* clear exit" (`o_i ∈ C_i`, C_i = directions whose ray leaves the grid without crossing another arrow cell).

### Algebra
- Press matrix `A ∈ {0,1}^{K×K}`, `A[i][j] = [i ∈ N(j)]`. Presses commute and pressing j m times is the identity, so the
  final state depends only on `x ∈ Z_m^K` (press counts mod m): goal ⇔ `A x ≡ t − o (mod m)`.
- State space `Z_m^K` (`m^K` states); reachable set from o is `o + Im(A)`, of size `m^K / |ker A|`.
- Minimum presses (par) = `min Σ x_i` over `x ∈ x0 + ker A`, each `x_i` taken in `0..m−1` (a shortest press sequence never presses an arrow ≥ m times).
- **Solver 1 (direct Z_{p^k} Smith form, `snfLocal`, script L94-126):** Z_4 is a local chain ring, so the entry of
  minimum 2-adic valuation divides every other entry. Pivot on it, scale it to `p^v` by a unit, clear its row and column.
  Result `P A Q = D = diag(p^{v_0},…,p^{v_{r−1}},0,…) (mod m)` with P, Q invertible mod m. Let `g_t = gcd(d_t, m)` (`g_t = m` for zero pivots).
  Then `A x ≡ b` ⇔ `D y ≡ c := P b` with `x = Q y`, which splits into K scalar congruences `g_t y_t ≡ c_t`:
  solvable ⇔ `g_t | c_t` for all t; #solutions = `∏ g_t`; `ker A = {Q y : y_t ∈ (m/g_t)Z_m}`.
  Cost O(K³) ring operations for the factorisation, O(K²) per query, O(|ker|·K) for exact par.
- **Invariants:** for each `g_t > 1`, the linear form `φ_t = (m/g_t)·P_t` satisfies `φ_t A ≡ 0`, so `φ_t·o (mod m)` never changes under any press.
  A puzzle is solvable ⇔ `φ_t·(t − o) ≡ 0` for all t (this follows line-by-line from the scalar congruences above).
  For m = 4, invariant factors are 1, 2 or 4; a factor 2 gives an invariant with values in {0,2} that has no GF(2)/GF(3) analogue.
- **Solver 2 (integer Smith normal form, BigInt, `snfInteger`, L167-206):** `U A V = D` over Z with divisibility chain, verified exactly
  (`U A V == D`, diagonal, `d_t | d_{t+1}`) for every matrix; then solve `d_t y_t ≡ (U b)_t (mod m)`.
- **Z_3 variant:** same code with m = 3 (field GF(3)).
- **Oracles:** BFS over the game graph from 0 with one press per edge (`bfs`, L245) and brute force over all `m^K` press vectors
  (`bruteForce`, L264) giving solution counts and `min Σ x_i` per target. By translation invariance one BFS from 0 gives distances for every (o, t) pair.
- **Generator (`generateLevel`, L444):** `splitmix32(seed)` from `research\r002\r002_02_proof_audit.cjs`; random layout (density, K range,
  influence graph connected), target t (`exit` mode: a random clear direction where one exists, else a random notch), hidden press vector `x*`
  with `s` distinct pressed arrows (counts 1..m−1), start `o = t − A x* (mod m)`; rejects already-solved starts. The witness is replayed press-by-press
  (throws if it does not reach t) and solver 1 must report solvable (throws otherwise). Par/Lee-par exact by kernel enumeration (limit 65,536).
- **Difficulty proxies:** par, Lee-par (if a counter-rotate gesture existed: cost `min(x, m−x)`), #solutions, support of a min solution,
  "needs an arrow pressed m−1 times", mean |N(j)|, initially-correct arrows, and a greedy hill-climber (press the arrow that most increases #correct arrows; stop when no strict improvement).
- **Production compatibility probe (`mechanicsProbe`, L403):** real `Mechanics.compile` on a 5×5 rules-2 board with rotating arrow 0 (4 base directions)
  and a probe arrow in each of 4 directions; for turns 0..3 compare `puzzle.blockerFor(s, 0)` with my Z_4 ray model; then check 4 `rotate` steps return turns to 0.

## Commands run
| # | Command | Exit | Runtime |
|---|---|---|---|
| 1 | `node research\r002\puzzles\modular_rotation.cjs --maxCells 5` (debug, before the `levelsSha256` field/rename were added) | 0 | 13.8 s |
| 2 | `node research\r002\puzzles\modular_rotation.cjs --maxCells 3` (debug; generator digests) | 0 | totalMs 11328 |
| 3 | `node .work\swarm\slot.cjs cpu --tag P05-MOD --timeout 40 -- node research\r002\puzzles\modular_rotation.cjs --maxCells 9 --lit` (final; writes the JSON) | 0 | slot "seconds=355.7" (exhaustive ms 339556) |
| 4 | Crossref lookups (`api.crossref.org/works/<doi>` and `query.bibliographic`) via inline node | 0 (second probe; first exploratory probe exited 1 on an empty JSON body after printing its results) | < 10 s |

Reproduce: command 3 (or without `--lit` for offline). Node v26.13.0.

## Key output (quoted from run 3)
```
mechanics probe {"checks":64,"failures":0,"cycleFailures":0,"fail":[],"centre":12}
plus/Z4 layouts 1857 targets 4801392 reachable 3192004 invertible 965 mismatches {"reachableCount":0,"bfsVsBrute":0,"bruteCountVsKernel":0,"localSolvable":0,"localMinPress":0,"localWitness":0,"integerSolvable":0,"integerWitness":0,"invariantFactorsLocalVsInteger":0,"invariantPredicate":0} naiveMod2 {"falsePositives":383172,"falseNegatives":0,"layoutsAffected":806} exit {"layoutsWithEmptyExitSet":16,"layoutsChecked":1841,"feasibleFromZero":1841,"mismatches":0,"maxLinearSubproblems":1152}
segment/Z4 layouts 1857 targets 4801392 reachable 1010524 invertible 607 mismatches {...all 0...} naiveMod2 {"falsePositives":362188,"falseNegatives":0,"layoutsAffected":1233} exit {"layoutsWithEmptyExitSet":16,"layoutsChecked":1841,"feasibleFromZero":1841,"mismatches":0,"maxLinearSubproblems":1152}
cross/Z4 layouts 1857 targets 4801392 reachable 666996 invertible 445 mismatches {...all 0...} naiveMod2 {"falsePositives":274468,"falseNegatives":0,"layoutsAffected":1393} exit {"layoutsWithEmptyExitSet":16,"layoutsChecked":1841,"feasibleFromZero":1839,"mismatches":0,"maxLinearSubproblems":1152}
Z4 invertible iff Z2 invertible {"plus":{"layouts":1857,"disagreements":0},"segment":{"layouts":1857,"disagreements":0},"cross":{"layouts":1857,"disagreements":0}} exhaustive ms 339556
gen G1 levels 100 det true arrows {"min":11,"median":17,"max":20} par {"min":4,"median":9,"p90":13,"max":16,"mean":9.4} greedySolved 0 triple 80 sol {"1":43,"2":25,"4":21,"8":8,"16":2,"32":1} sha 509e862991943bd0  ms 1399
gen GS levels 100 det true arrows {"min":5,"median":7,"max":8} par {"min":2,"median":6,"p90":10,"max":13,"mean":6.25} greedySolved 1 triple 64 sol {"1":28,"2":3,"4":45,"8":2,"16":12,"32":1,"64":9} sha 1375aaf34aa13b4f bfs {"checked":100,"parMismatch":0,"leeParMismatch":0} ms 1955
[slot] cpu released by P05-MOD; exit=0; seconds=355.7
```
(`{...all 0...}` abbreviates the identical all-zero mismatch object printed for those lines; the Z2/Z3 lines for all three rules also print all-zero mismatch objects.)

## Results
### Exhaustive verification (bound stated exactly)
Bound: every non-empty arrow-cell subset of every r×c grid with r ≤ c, r·c ≤ 9 (1×1…1×9, 2×2, 2×3, 2×4, 3×3) = **1,857 layouts per rule**
(K ≤ 9 arrows), 3 rules × m ∈ {2,3,4}, and **every** right-hand side `b ∈ Z_m^K` (per rule: 56,564 targets for Z2, 681,543 for Z3, 4,801,392 for Z4;
16,618,497 (layout, target) pairs in total). Symmetric duplicates are included (not deduplicated). Nothing beyond K = 9 was verified exhaustively.

| Check (all rules, all m) | Mismatches |
|---|---|
| reachable-set size = m^K/∏g_t (local and integer SNF) vs BFS | 0 |
| BFS shortest press sequence = brute-force min Σx_i (commutativity / counts mod m) | 0 |
| brute-force #solutions = ∏g_t for every reachable b | 0 |
| local Z_{p^k} SNF solvable predicate / witness / exact par vs BFS | 0 / 0 / 0 |
| integer SNF solvable predicate / witness | 0 / 0 |
| invariant multiset {gcd(d_t,m)} local vs integer SNF | 0 |
| invariant-form predicate (φ_t·b ≡ 0 ∀t) vs BFS reachability | 0 |
| "point at any clear exit" goal: BFS min vs min over ∏|C_i| SNF subproblems | 0 |

| Rule / ring | invertible layouts (unique solution, every start solvable) | kernel-size histogram | max par over all reachable targets |
|---|---|---|---|
| plus / Z2 | 965 / 1857 | 1:965, 2:743, 4:144, 8:5 | 9 |
| plus / Z3 | 1025 / 1857 | 1:1025, 3:698, 9:129, 27:5 | 18 |
| plus / Z4 | 965 / 1857 | 1:965, 2:86, 4:657, 8:17, 16:127, 64:5 | 27 |
| segment / Z4 | 607 / 1857 | 1:607, 2:4, 4:615, 16:337 … 65536:1 | 24 |
| cross / Z4 | 445 / 1857 | 1:445, 4:472, 16:300 … 65536:1 | 24 |

- Layouts whose Z_4 Smith form has an invariant factor exactly 2 (a genuinely non-field phenomenon): plus 103, segment 21, cross 28.
- Z_4-invertible ⇔ Z_2-invertible: 0 disagreements over 3 × 1,857 layouts (expected: Z_4 is local with maximal ideal (2)).
- **Naive "solve mod 2" is wrong for Z_4:** declaring b solvable because `b mod 2 ∈ Im(A mod 2)` gives 383,172 / 362,188 / 274,468
  false positives (plus/segment/cross) in 806 / 1,233 / 1,393 layouts; 0 false negatives. A field-only solver cannot be reused unchanged.
- Exit-goal variant: 16 layouts per rule have an arrow with **no** clear exit (fully enclosed cell); among the other 1,841, starting from all-right,
  1,841 / 1,841 / 1,839 are feasible; up to 1,152 linear subproblems per layout (∏|C_i|), i.e. the disjunctive goal is exponential in K.

Full boards (every cell an arrow), kernel size by ring (selected; full table in JSON `fullBoards`):

| Board | Z2 | Z3 | Z4 (invariant factors >1) |
|---|---|---|---|
| plus 4×4 | 16 | 9 | 64 ([2,2,4,4]) |
| plus 5×5 | 4 | 27 | 16 ([4,4]) |
| plus 9×9 | 256 | 9 | 4096 ([2,2,2,2,4,4,4,4]) |
| plus 6×6, 7×7, 10×10 | 1 | 1 | 1 |
| segment 5×5 | 256 | 3 | 65536 |
| segment 9×9 | 65536 | 1 | 4294967296 |

The plus/Z2 5×5 nullity 2 and 4×4 nullity 4 are consistent with commonly quoted Lights Out values (not checked against a source I read).
The 4×4 Z4 factors [2,2,4,4] show the Z_4 kernel is not simply "Z_2 kernel squared".

### Generator (100 levels per config, seeds `0x5eed0000 + i·7919 + code`)
| Cfg | Board / rule / m | K (min/med/max) | par min/med/p90/max | mean Lee-par | #solutions hist | greedy solves | needs an (m−1)-press | par < witness |
|---|---|---|---|---|---|---|---|---|
| G1 | 5×5 plus Z4 | 11/17/20 | 4/9/13/16 | 6.3 | 1:43, 2:25, 4:21, 8:8, 16:2, 32:1 | 0 | 80 | 1 |
| G2 | 5×5 segment Z4 | 12/17/20 | 3/8/12/15 | 5.84 | 1:9 … 2048:1 | 1 | 73 | 10 |
| G3 | 6×6 cross Z4 | 12/18/24 | 4/13/16/19 | 8.25 | 1:38, 2:8, 4:41, 8:4, 16:9 | 0 | 89 | 3 |
| G4 | 5×5 plus Z3 | 12/17/20 | 3/7/10/11 | 4.61 | 1:73, 3:27 | 2 | 92 | 0 |
| GS | 3×4 segment Z4 | 5/7/8 | 2/6/10/13 | 4.27 | 1:28 … 64:9 | 1 | 64 | 20 |

- All 500 levels solvable by construction (witness replay + solver check, both would throw). Par exact for 500/500.
- GS (K ≤ 8): BFS-verified par and Lee-par: `{"checked":100,"parMismatch":0,"leeParMismatch":0}`.
- Determinism: regenerating the first 5 levels per config in-process is identical, and the level-list SHA-256 prefixes are identical across
  two separate processes (runs 2 and 3; run 1 predates the digest field but printed identical generator statistics): G1 509e862991943bd0, G2 3cd6620d68b6c772, G3 ac0d3f827fac7b42, G4 a92ae7c44e196023, GS 1375aaf34aa13b4f.
- Production probe: 64/64 `blockerFor` checks match the Z_4 orientation model; 0 cycle failures (4 rotates = identity).

## Failures / negative results
1. **Greedy hill-climbing almost never works** (0–2 of 100 per config). Every press changes several arrows (mean |N(j)| = 3.35 in the first G1 level), so improving
   one arrow usually breaks others. The puzzle needs global (algebraic or chase-style) reasoning; the cognitive load risk is real.
2. **(m−1)-press dependence:** 64–92% of minimum solutions press some arrow 3 times (= "turn back once"). Partly caused by the generator's uniform
   1..m−1 witness counts; a counter-rotate gesture would cut mean par from 9.4 to Lee-par 6.3 (G1).
3. **Huge kernels under segment/cross rules** (e.g. full 9×9 segment: 4^16 solutions) make exact par by enumeration infeasible; par is only exact
   when |ker| ≤ 65,536 (all 500 generated levels were). No polynomial min-press algorithm is claimed.
4. **"Point at any exit" is not linear:** it is a union of ∏|C_i| affine problems, and fully enclosed arrows have no exit at all (16 layouts/rule in the bound).
5. **Z_3 has no natural visual** on a square grid (3 orientations vs 4 exits); kept only as a comparison ring.
6. Debug-only: my first exploratory Crossref script crashed (exit 1) on an empty JSON response after printing results; the final `--lit` run fetched all 7 DOIs with HTTP 200.

## Fit with Arrow Atlas / mechanics.js
- State already fits: rules-2 states carry `turns` per arrow in Z_4 (`mechanics.js:60` `const initial = { live: (1 << count) - 1, turns: Array(count).fill(0), … }`;
  `mechanics.js:95` `turns[id] = (turns[id] + 1) % 4;`), and the probe shows identical orientation semantics.
- What is missing is a **coupled** rotate: today `step` rotates only `id` (`mechanics.js:93-96`). A new stateful family is needed
  (e.g. `spec.gears: [[j, [i…]]]` or a separate `rules: 3` "clockwork" module). `compile` rejects anything but rules 2 (`mechanics.js:6`).
- Production search cannot carry it: `solve`/`solveAStar` stop at 18 arrows (`mechanics.js:125`, `:153`) and would explore up to 4^K turn states
  (4^18 ≈ 6.9·10^10). The O(K³) Smith-form solver here handles K = 100 boards (full 10×10 computed); hints are trivial (press any j with x_j ≠ 0 in a min solution).
- Visuals: the ↻ badge exists (`game.js:688`), but `arrowVisualPts` draws the rotation as a 0.25-unit bent tip extension on a multi-cell path
  (`game.js:563-572`, `const ext = [h[0] + dx * 0.25, h[1] + dy * 0.25];` at L569); at turns = 2 that tip points back along the shaft. Clockwork arrows
  would need a single-cell "needle" renderer (rotate by turns·90°), ghost target notches, and an N(j) highlight on long-press preview.
- Mixing with escape (arrows leaving) makes press order matter again and breaks linearity; keep the alignment phase pure.

## Verdict
**PROMISING-PROTOTYPE** (not ACCEPT for production yet). Evidence: 0 mismatches between two independent Smith-form solvers, BFS and brute force over
16.6 M (layout, target) pairs within the stated bound; generator solvable by construction, deterministic across processes, BFS-verified on 100 small levels;
production orientation semantics matched 64/64. Blockers to production: new rule family + renderer + Kotlin mirror, difficulty tuning (greedy 0–2%, 3-press reliance),
and preferring invertible (unique-solution) `plus` layouts to keep par exact and explanations simple.

## Lifecycle stage reached
PROTOTYPED → BENCHMARKED (research prototype only; not IMPLEMENTED).

## Findings
No production defects found. (No failing tests written; no production file changed.)

## Needs other owner
- None required. If adopted: a new module (e.g. `app\src\main\assets\clockwork.js`) + renderer branch in `game.js` near L559-573 (`arrowVisualPts`)
  + Kotlin mirror next to `Mechanics.kt` — owner to be decided by the coordinator.

## Literature used (all DOIs re-fetched from Crossref in run 3, HTTP 200)
| Work | DOI | Use | Status |
|---|---|---|---|
| H. J. S. Smith (1861), "On systems of linear indeterminate equations and congruences", Phil. Trans. R. Soc. Lond., 293-326 | 10.1098/rstl.1861.0016 | Smith normal form | bibliographic only |
| R. Kannan, A. Bachem (1979), "Polynomial Algorithms for Computing the Smith and Hermite Normal Forms of an Integer Matrix", SIAM J. Comput. 8, 499-507 | 10.1137/0208040 | integer SNF complexity | bibliographic only |
| J. A. Howell (1986), "Spans in the module (Z_m)^s", Linear and Multilinear Algebra 19, 67-77 | 10.1080/03081088608817705 | echelon forms over Z_m with zero divisors | bibliographic only |
| R. Munter, T. Peters (2021), "LIGHTS OUT! on graph products over the ring of integers modulo k", Electron. J. Linear Algebra 37, 416-424 | 10.13001/ela.2021.5601 | Lights Out generalised from Z_2 to Z_k | abstract read (Crossref abstract) |
| M. Anderson, T. Feil (1998), "Turning Lights Out with Linear Algebra", Mathematics Magazine 71, 300-303 | 10.1080/0025570x.1998.11996658 | Lights Out as linear algebra | bibliographic only |
| K. Sutner (1990), "The σ-Game and Cellular Automata", Amer. Math. Monthly 97, 24-34 | 10.1080/00029890.1990.11995540 (also registered as 10.2307/2323999) | neighbourhood-toggling games | bibliographic only |
| E. Berlekamp, R. McEliece, H. van Tilborg (1978), "On the inherent intractability of certain coding problems", IEEE Trans. IT 24, 384-386 | 10.1109/tit.1978.1055873 | min-weight coset hardness over GF(2) (analogy only; not proven here for Z_4 press counts) | bibliographic only |
