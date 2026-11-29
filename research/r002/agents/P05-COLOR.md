# P05-COLOR — "Ray Paint": an arrow-based graph-colouring puzzle family (R002 wave 1)

Owner files: `research\r002\puzzles\coloring.cjs`, `research\r002\puzzles\results_coloring.json`, this report.
Production code was only read (no production file changed).

## Question

Can graph colouring give Arrow Atlas a new **arrow-based** puzzle family that reuses the real rules-1 blocker
relation, is exactly solvable offline with classical methods, can be generated deterministically, and has real
difficulty spread? Two candidates were checked:

1. **Ray Paint** (colouring): paint every arrow with one of `k` colours so that no arrow's ray passes over an arrow of the
   same colour. This is proper `k`-colouring of the undirected conflict graph.
2. **Colour waves** (antichain layering): give every arrow a wave number; all arrows of a wave fly at once, waves in order.

## Method

### Source of the relation (read, not re-implemented)
`app\src\main\assets\engine.js:29-33` (inside `compile`):
```js
const blockers = arrows.map((p,id) => {
  const ids = [...new Set(ray(n,p).map(c=>grid[c]).filter(v=>v>=0))];
  if (ids.includes(id)) throw Error('Arrow faces its own path');
  return Object.freeze(ids);
});
```
So `blockers[i]` = every arrow with at least one cell on the ray from i's head to the grid edge (not only the first one).
Levels are loaded with `require('..\\r002_02_proof_audit.cjs').LEVELS` (that file loads `levels.js` with `vm.runInNewContext`, lines 22-24).

### Definitions
- Conflict graph `G_B = (V,E)`: `V` = arrows, `{i,j} ∈ E` iff `j ∈ blockers[i]` or `i ∈ blockers[j]`.
- Blocker poset `P`: transitive closure of "j must leave before i" (`j ∈ blockers[i]`); exists for every solvable board.
  Comparability graph `G_C` = undirected closure; `G_B ⊆ G_C`.
- `ω(G)` max clique, `χ(G)` chromatic number, `height(P)` = longest blocker chain = `E.solve(board).depth`.
- Facts used (each also checked numerically below):
  - `ω(G_B) ≤ χ(G_B) ≤ height(P)`. Proof of the upper bound: colour `v` with its layer `ℓ(v)` = longest chain ending at `v`
    (`E.solve` `depth[]`, engine.js:38-48). If `j ∈ blockers[i]` then `ℓ(i) ≥ ℓ(j)+1`, so adjacent arrows differ.
  - Mirsky (1971): minimum number of antichains covering a poset = longest chain. Hence `χ(G_C) = ω(G_C) = height(P)`.

### Formal rules — Ray Paint
- Instance `I = (n, paths, k, clue)` where `(n, paths)` is a valid rules-1 board (`E.compile` succeeds and `E.solve(board).solved`,
  so the same board is still a normal level), `k ≥ χ(G_B)` (par `k = χ`), and `clue: V → {⊥, 0..k-1}` (pre-painted arrows).
- State: paint vector `p ∈ {⊥, 0..k-1}^A` with `p[i] = clue[i]` whenever `clue[i] ≠ ⊥`.
  State-space size `(k+1)^(A − #clues)` (e.g. `A = 26, k = 5, no clues`: `6^26 ≈ 1.7·10^20` paint states).
- Transitions (deterministic, no timer, no randomness): `paint(i,c)` for a non-clue arrow, `erase(i)`, `undo`.
- Derived conflicts: `C(p) = {(i,j) : j ∈ blockers[i], p[i] = p[j] ≠ ⊥}` — drawn as the ray of `i` (existing `.ray-guide`).
- Win: `p` total and `C(p) = ∅`. Stars by `k` (par = `χ`).
- Invariants: (I1) clues never change; (I2) every `p[i] ∈ {⊥,0..k-1}`; (I3) `C(p)` is a pure function of `p` (no hidden state);
  (I4) a won state stays won until `undo`/`erase`; (I5) in a won state each colour class is an independent set of `G_B`
  (no ray inside a class) — but **not** necessarily removable as one simultaneous wave (that needs the poset, see below).
- Modes tested: **Free** (no clues, any proper `χ`-colouring wins) and **Unique** (clues chosen so the labelled completion is unique).

### Formal rules — Colour waves
Assign `w: V → {1..k}`; valid iff `w(j) < w(i)` for all `j ∈ blockers[i]`. Minimum `k = height(P)` (Mirsky). The greedy
"launch every currently free arrow" layering achieves it, so a player always wins by the obvious greedy. This variant is
polynomial (linear in the size of the relation) and has no decision content beyond the existing game.

### Solver contract and complexity (`coloring.cjs`)
- `dsaturExact(g, {timeMs, noClique})` → `{chi, lb, ub0, exact, colouring, nodes, fails, ms}`; pure, deterministic
  (ties: saturation, then degree in the uncoloured subgraph, then lowest index), time-capped (`exact:false` ⇒ `chi` is only
  an upper bound), self-checks the returned colouring with `isProper` and throws otherwise.
  Algorithm: DSATUR greedy upper bound (Brélaz 1979), exact max clique (simple branch and bound) as lower bound; clique
  vertices pre-coloured `0..ω-1` (WLOG by colour permutation); DSATUR-ordered branch and bound over canonical colourings
  (a vertex may open only colour index `used`), pruning colourings with `≥ best` colours; stops when `best = lb`.
  `noClique:true` = plain DSATUR B&B (lower bound 2 if any edge) — used as the "DSATUR backtracks" difficulty proxy.
  Worst case `O(k^A)` nodes, `O(A + deg)` work per node; max clique worst case `O(2^A)`.
- `bruteForce(g)`: enumerates **every** set partition as a restricted growth string (Bell(A) leaves) and checks properness only
  at the leaf. Independent of DSATUR.
- `countColourings(g, k, fixed)`: number of proper labelled `k`-colourings `P(G,k)` by a frontier dynamic programme per
  connected component (vertex order = most already-placed neighbours), `O(A·k^(f+1))` time, `k^f` states (`f` = max frontier),
  state cap 400,000. Optimal colourings up to permutation = `P(G,χ)/χ!` (every `χ`-colouring uses all `χ` colours); the
  script checks divisibility.
- `dsaturDecide(g, k, fixed)`: smallest-remaining-domain backtracking (= max saturation for a fixed palette) with clues.
- `propagate(g, k, fixed)`: synchronous naked-single propagation; `rounds` = length of the forced-deduction chain.

### Generator (deterministic)
`generatePuzzle(seed)`: one `splitmix32(seed)` stream; draws `n ∈ {6,7,8}`, `A ∈ [8,16]`, places random-walk arrows
(length 2..4) whose ray does not hit their own path, requires `E.compile` OK and `E.solve(...).solved`, redraws boards
that have an isolated arrow (an arrow with no conflict has a free colour). Then: exact `χ`, optimal count up to permutation,
plain-DSATUR nodes/fails, clue set (greedy: fix the vertex of one optimal colouring that minimises the labelled completion
count until it is 1, then drop redundant clues in seeded order — locally minimal), naked-single propagation, clued
search effort. Tier: `easy` = propagation solves and `χ = 2`; `medium` = propagation solves and `χ ≥ 3`; `hard` = propagation stalls.

## Commands run

| # | Command | Exit | Runtime |
|---|---|---|---|
| 1 | Crossref lookup (PowerShell `Invoke-RestMethod https://api.crossref.org/works/<doi>` for 6 DOIs) | 0 | ~10 s |
| 2 | `node -e "...dsaturExact + optimalUpToPerm on all LEVELS; generatePuzzle(1..20)..."` (smoke test) | 0 | 12.9 s |
| 3 | `node -e "...part1AllGraphs(6); part1Dominoes(3); generatePuzzle(1..30)..."` (smoke test, run directly) | 0 | 22.2 s |
| 4 | `node -e "...part1Dominoes(4)..."` (timing probe, **run directly, not through the cpu slot** — see Failures) | 0 | 96.2 s |
| 5 | `node .work\swarm\slot.cjs cpu --tag P05-COLOR --timeout 25 -- node research\r002\puzzles\coloring.cjs` | 0 | 170.5 s (waited 206 s for a seat) |
| 6 | `node -e "...read results_coloring.json, print per-level extremes..."` | 0 | <1 s |

Log of run 5: `.work\swarm\logs\cpu-P05-COLOR-2026-11-28T12-42-43-142Z.log`. Reproduce: `node research\r002\puzzles\coloring.cjs`
(env `COLOR_TIME_MS`=2000, `COLOR_GEN`=400 defaults). Node `v26.13.0`. `"totalMs":166123.6`.

## Key output (quoted from run 5 / `results_coloring.json`)

Crossref (run 1):
```
10.2307/2316481 | A Dual of Dilworth's Decomposition Theorem | L. Mirsky | 1971 | The American Mathematical Monthly | vol 78 iss 8 pp 876-877
10.1016/0304-3975(76)90059-1 | Some simplified NP-complete graph problems | M.R. Garey; D.S. Johnson; L. Stockmeyer | 1976 | Theoretical Computer Science | vol 1 iss 3 pp 237-267
10.1145/359094.359101 | New methods to color the vertices of a graph | Daniel Brélaz | 1979 | Communications of the ACM | vol 22 iss 4 pp 251-256
10.1007/978-1-4684-2001-2_9 | Reducibility among Combinatorial Problems | Richard M. Karp | 1972 | Complexity of Computer Computations | vol  iss  pp 85-103
10.2307/1969503 | A Decomposition Theorem for Partially Ordered Sets | R. P. Dilworth | 1950 | The Annals of Mathematics | vol 51 iss 1 pp 161
10.1109/TVCG.2009.113 | A Physiologically-based Model for Simulation of Color Vision Deficiency | G.M. Machado; M.M. Oliveira; L. Fernandes | 2009 | IEEE Transactions on Visualization and Computer Graphics | vol 15 iss 6 pp 1291-1298
```

Part 1 — small instances:
```
"allLabelledGraphsUpTo6":{"graphs":33867,"chiMismatch":0,"pureChiMismatch":0,"countMismatch":0,"countSkipped":0,"greedyAboveChi":0,"cliqueBelowChi":696,"maxChi":6,"perN":{"1":1,"2":2,"3":8,"4":64,"5":1024,"6":32768},"ms":17209.1}
"dominoBoards3x3":{"n":3,"packings":130,"boards":936,"compileErrors":0,"acyclicBoards":934,"chiGreaterThanHeight":0,"uniqueLabelledGraphs":46,"chiHistUniqueGraphs":{"1":4,"2":42},...,"chiMismatch":0,"pureChiMismatch":0,"countMismatch":0,...}
"dominoBoards4x4":{"n":4,"packings":10011,"boards":376672,"compileErrors":0,"acyclicBoards":307556,"chiGreaterThanHeight":0,"uniqueLabelledGraphs":16110,"chiHistUniqueGraphs":{"1":8,"2":15317,"3":785},"graphs":16110,"chiMismatch":0,"pureChiMismatch":0,"countMismatch":0,"countSkipped":0,"greedyAboveChi":0,"cliqueBelowChi":785,"maxChi":3,"ms":101966.6}
"randomGraphs7to10":{"graphs":1500,"chiMismatch":0,"pureChiMismatch":0,"countMismatch":0,"countSkipped":0,"greedyAboveChi":3,"cliqueBelowChi":75,"maxChi":8,"ms":21739.1}
"randomRules1Boards":{"boards":400,"generatorFailures":0,"graphs":400,"chiMismatch":0,"pureChiMismatch":0,"countMismatch":0,"countSkipped":0,"greedyAboveChi":0,"cliqueBelowChi":13,"maxChi":3,"ms":1803.8}
```
Part 2 — 1,000 shipped levels:
```
"levels":1000,"rules1":1000,"exactSolved":1000,"timedOut":0,"chiEqualsClique":986,"chiAboveClique":14,"greedyOptimal":996,
"chiBelowHeight":988,"chiEqualsHeight":12,"chiAboveHeightViolations":0,"comparabilityChiEqualsHeight":1000,"comparabilityChecked":1000,
"comparabilityTimedOut":0,"greedyWavesEqualHeight":1000,"mutualPairs":0,"countComputed":1000,"countSkipped":0,"uniqueOptimal":18,
"bruteForceChecked":100,"bruteForceChiMismatch":0,"bruteForceCountMismatch":0,"maxArrows":26,"maxMs":61,"totalExactMs":123.7,
"chiHist":{"2":57,"3":594,"4":323,"5":26},"cliqueHist":{"2":70,"3":582,"4":322,"5":26},
"chiMinusCliqueHist":{"0":986,"1":14},"heightMinusChiHist":{"0":12,"1":94,"2":137,"3":114,"4":211,"5":237,"6":130,"7":39,"8":19,"9":5,"10":2},
"greedyMinusChiHist":{"0":996,"1":4},"isolatedArrows":{"total":559,"totalArrows":16930,"levelsWithIsolated":347},"edgesPerArrow":1.301,
"pureFailsHist":{"0":57,"1-10":907,"11-100":33,">100":3},"pureFailsMax":466,"pureNodesMax":1418,"log10OptUpToPerm":{"min":0,"median":3.73,"max":11.388}
```
Run 6 extracts:
```
chi>omega 14 atlas-0059(A9,w2,chi3) atlas-0129(A12,w2,chi3) ... atlas-0452(A18,w2,chi3) atlas-0842(A21,w3,chi4)
pureFails>100 atlas-0624:A19,chi4,fails176,nodes561 atlas-0857:A21,chi5,fails288,nodes816 atlas-0930:A24,chi5,fails466,nodes1418
greedy>chi atlas-0547:g4,chi3 atlas-0724:g4,chi3 atlas-0907:g4,chi3 atlas-0999:g4,chi3
chi 2 n 57 medLog10Opt 0.30 medA 9 ... chi 3 n 594 medLog10Opt 3.13 medA 17 ... chi 4 n 323 medLog10Opt 5.99 medA 18 ... chi 5 n 26 medLog10Opt 9.09 medA 21
unique 18 (all chi 2; atlas-0006 ... atlas-0517)
small chi<height example ["atlas-0009",5,4,0,2,2,2,1,4,0,0,0,0,"1",0.01]
bbFails max 2 bbNodes max 30 levels with bbNodes>0 18
```
Part 3 — generator (400 seeds):
```
"determinismRechecked":25,"determinismMatches":25,"statusHist":{"ok":400},"chiHist":{"2":68,"3":320,"4":12},
"tierHist":{"easy":68,"medium":328,"hard":4},"chiExactAll":true,"uniqueOptimalNoClues":24,
"medium":{"count":328,"medianChi":3,"medianLog10Opt":2.408,"medianPureFails":1,"medianClueFraction":0.692,"medianPropRounds":2,"medianClueSearchFails":0}
"spearman":{"chi_vs_log10Opt":0.695,"chi_vs_pureFails":0.919,"log10Opt_vs_clueFraction":0.68,"clueFraction_vs_propRounds":-0.728,"pureFails_vs_clueSearchFails":0.034}
gen pureFails {"0":68,"1":325,"2":6,"5":1}
gen clueSearchFails {"0":397,"1":2,"2":1}
gen clueFrac deciles 0.2,0.467,0.643,0.769,0.846   (10th,25th,50th,75th,90th percentile)
"ms":15968.8
```

## Results table

| Check | Enumerated / sampled | Result |
|---|---|---|
| Exact DSATUR B&B vs brute-force partitions (χ) | **all** 33,867 labelled graphs on 1..6 vertices (exhaustive) | 0 mismatches (both clique-bounded and plain B&B) |
| Frontier-DP optimal-colouring count vs brute force | same 33,867 graphs | 0 mismatches |
| Same, rules-1 boards | **all** 936 directed-domino boards on 3×3 and **all** 376,672 on 4×4 (16,110 distinct labelled conflict graphs) | 0 χ / count mismatches |
| `χ(G_B) ≤ height` | all 934 + 307,556 acyclic domino boards; 1,000 shipped levels | 0 violations |
| Random G(n,p), n 7..10 | 1,500 graphs, seed `0xC010` (sample) | 0 mismatches; DSATUR greedy suboptimal on 3 |
| Random rules-1 boards (5..10 arrows) | 400 boards, seed `0xB0A2` (sample) | 0 mismatches |
| Shipped levels solved exactly (2 s cap) | 1,000 / 1,000 | 1,000 exact, 0 timeouts; 123.7 ms total, max 61 ms per level |
| χ vs clique lower bound | 1,000 levels | χ = ω on 986, χ = ω+1 on 14 |
| χ vs height (waves) | 1,000 levels | χ < height on 988, χ = height on 12; median gap 4 |
| χ(G_C) = ω(G_C) = height (Mirsky oracle) | 1,000 levels | 1,000 / 1,000 |
| Greedy free-arrow waves = height | 1,000 levels | 1,000 / 1,000 |
| χ distribution (shipped) | 1,000 levels | χ=2: 57, 3: 594, 4: 323, 5: 26 |
| Optimal colourings up to permutation | 1,000 levels | median 10^3.73, max 10^11.39, unique on 18 (all χ=2) |
| Search effort with clique bound | 1,000 levels | only 18 levels need any B&B node; max 30 nodes, 2 fails |
| Plain DSATUR B&B effort | 1,000 levels | fails 0 on 57, 1–10 on 907, 11–100 on 33, >100 on 3 (max 466) |
| Generator determinism | 25 seeds regenerated | 25 / 25 identical |
| Generator yield | 400 seeds | 400 ok; χ=2: 68, 3: 320, 4: 12 |
| Unique-clue mode | 400 puzzles | median 64% of arrows must be pre-painted (90th pct 85%); 396/400 solved by naked singles alone |

## Failures / negative results

1. **Colour waves is trivial.** On all 1,000 levels the greedy "launch every free arrow" wave count equals `height`
   (Mirsky layering). The player cannot do better than greedy and greedy is obvious, so the variant has no puzzle content
   beyond the current game. → REJECT that variant.
2. **Shipped conflict graphs are sparse and almost perfect.** `edgesPerArrow` 1.301; `χ = ω` on 98.6% of levels; DSATUR greedy is
   already optimal on 99.6% (996/1000); with the clique bound only 18 levels need any search (≤ 30 nodes). The exact solver
   is cheap, but this also says the puzzle is shallow for a solver. Human difficulty was **not** measured (no player data).
3. **Unique-solution (Sudoku-style) mode is degenerate.** Sparse, tree-like conflict graphs have many colourings (median 10^3.13
   for χ=3 shipped levels), so uniqueness needs a median 64% of arrows pre-painted; only 4/400 generated puzzles need any
   reasoning beyond naked singles, and those need ≤ 2 search fails. Not a good format as designed.
4. **Effort proxy is coarse.** Plain-DSATUR fails is 0 or 1 for 393/400 generated puzzles, so `chi_vs_pureFails = 0.919`
   mostly re-encodes χ; `pureFails_vs_clueSearchFails = 0.034` (no relation). Difficulty spread comes almost only from χ and
   solution count.
5. **Isolated arrows.** 559 of 16,930 shipped arrows (3.3%, in 347 levels) have no conflict at all and would be free paints; the
   generator redraws such boards (median 3 attempts per seed, max 24).
6. **Complexity class not settled.** `k`-colouring is NP-complete for general graphs (Karp 1972 lists chromatic number;
   Garey–Johnson–Stockmeyer 1976 give simplified NP-complete graph problems). I did **not** verify whether every graph (or
   every hard family) is realisable as a rules-1 conflict graph, so NP-hardness for this graph class is **not verified**.
   Practically irrelevant at ≤ 26 arrows (max 61 ms).
7. **Observed structure (enumeration fact, not a theorem):** all 16,110 distinct conflict graphs of directed-domino boards on
   4×4 have `ω ≤ 2` (every one of the 785 graphs with χ = 3 has ω = 2), i.e. odd cycles without triangles occur.
8. **Process deviation:** command 4 (96 s CPU) and command 3 (22 s) were run directly instead of through the `cpu` slot.
   The full run (command 5) went through the slot.

## Fit with existing arrow visuals (read-only inspection)
- Arrows are drawn as one SVG `path` with class `ink` (`game.js:682`: `g.append(svgEl('path', { d: geom.d, class: cls, 'stroke-width': sw }))`),
  stroke `var(--ink)` (`style.css:78`). A paint is a per-arrow stroke override — CSS/class change only.
- A midpoint glyph slot exists (`game.js:691-695`, `.glyph` in `style.css:89`) and is used only for `mark` (`!`) and rules-2
  badges (`game.js:684-690`), so on rules-1 boards it is free for a paint glyph.
- A dashed full-length ray exists (`game.js:646-650`, `.ray-guide` `stroke-dasharray:3 3` in `style.css:90`); it currently draws
  only the hint ray. Conflict display needs one ray per conflicting arrow. The ray runs to the board edge, matching the
  "any arrow on the ray" semantics of `blockers`.
- χ ≤ 5 on all shipped levels, so at most 5 paints (+ eraser) are needed.

## Colour-blind accessibility risk
High if colour carries meaning alone. Requirements for any build: each paint = colour **and** a distinct glyph
(e.g. ● ▲ ■ ◆ ★ in the existing `.glyph` slot) **and** a distinct dash pattern; conflicts shown by the dashed ray plus a
non-colour glyph (not `!`, which already means hint mark). Strokes are thin (`sw` 3.5 or 4.8 px, `game.js:644`), so the
"thick" preference should be forced in this mode. Dependency (not re-done here): the theme CVD work in
`docs\research\GRAPHICS_RESEARCH_REGISTRY.md` §1 (EXP-07/EXP-11B, ΔE00 under Machado et al. 2009 dichromacy matrices) only
verified 2-colour pairs (`ok`/`warn`, `ink`/`accent`) per theme; a 5-paint palette would need a new pairwise CVD ΔE00 check in
all 6 themes. Not verified.

## Verdict
**PROMISING-PROTOTYPE — narrow.** Ray Paint in **Free mode** (par `k = χ`, any proper colouring wins) is sound, uses the real
blocker relation, is exactly solvable offline in ≤ 61 ms per shipped level, generates deterministically (25/25), differs from
the escape order on 98.8% of levels (χ < height), and needs ≤ 5 paints. Evidence also shows it is **shallow** (χ = ω on 98.6%,
greedy optimal on 99.6%), so it fits a casual side mode, not a core difficulty family. **REJECT** the colour-wave variant
(greedy = optimum on 1,000/1,000) and **REJECT** the unique-clue format as designed (median 64% clues).
Charter mapping: no production change proposed → **DEFER** for production (blockers: no player-difficulty data; no CVD-verified
5-paint palette).

## Lifecycle stage reached
BENCHMARKED (prototype + exhaustive small-instance verification + full shipped-level benchmark). Not implemented.

## Findings (defects)
None. No production defect found; production files unchanged. (`mutualPairs` 0 on all 1,000 levels: no 2-cycles in `blockers`.)

## Needs other owner
None required. If the coordinator ever adopts Ray Paint: `game.js` render (~L644-695) for per-arrow paint class + glyph and
multiple conflict rays; `style.css` paint palette per theme; theme owner to extend the CVD ΔE00 audit to 5 paints.

## Literature used
All verified bibliographically through Crossref (command 1); none was read in full here.
- Brélaz, D. (1979). New methods to color the vertices of a graph. *Communications of the ACM* 22(4):251–256. doi:10.1145/359094.359101 — bibliographic only (also `bibliographic_verified` in `results_r002_03_literature.json`). The DSATUR rule implemented here follows the common description (max saturation, tie → max degree in the uncoloured subgraph); exact wording of the paper not checked.
- Karp, R. M. (1972). Reducibility among combinatorial problems. *Complexity of Computer Computations*, 85–103. doi:10.1007/978-1-4684-2001-2_9 — bibliographic only.
- Garey, M. R., Johnson, D. S., Stockmeyer, L. (1976). Some simplified NP-complete graph problems. *Theoretical Computer Science* 1(3):237–267. doi:10.1016/0304-3975(76)90059-1 — bibliographic only.
- Mirsky, L. (1971). A dual of Dilworth's decomposition theorem. *American Mathematical Monthly* 78(8):876–877. doi:10.2307/2316481 — bibliographic only; the statement used is checked numerically (1,000/1,000).
- Dilworth, R. P. (1950). A decomposition theorem for partially ordered sets. *Annals of Mathematics* 51(1):161–. doi:10.2307/1969503 — bibliographic only (context).
- Machado, G. M., Oliveira, M. M., Fernandes, L. (2009). A physiologically-based model for simulation of color vision deficiency. *IEEE TVCG* 15(6):1291–1298. doi:10.1109/TVCG.2009.113 — bibliographic only; cited only as the dependency used by the theme work.
