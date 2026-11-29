# P05-EXACT - "Atlas packing": an exact-cover player puzzle built from rules-1 arrows

Agent: P05-EXACT (R002 wave 1). Files created: `research\r002\puzzles\exact_cover.cjs`,
`research\r002\puzzles\results_exact_cover.json`, this report. No production file was changed.
Scope note: A04M studies Dancing Links as a level *generator*; this report is only about a new
*player-facing* puzzle whose pieces are Arrow Atlas arrows.

## Question

Can exact cover give Arrow Atlas a second puzzle verb that re-uses its arrows and its rules-1 engine?
Candidate "Atlas packing": the player receives a tray of arrow pieces (fixed self-avoiding paths with a
head) and must drop them onto a region so that (1) every region cell is covered exactly once and (2) the
finished board is a solvable rules-1 level (then it can be cleared in the normal game loop). Variant B adds
"the gold arrow must be the last one to escape". The question is whether (a) a sound and complete solver
exists, (b) a deterministic generator can promise one solution, and (c) the arrow rule adds real
constraint (if almost every tiling were solvable the arrows would be decoration on a plain polyomino puzzle).

## Rules-1 facts used (read from production)

- `app\src\main\assets\engine.js:6` `function ray(n,path)`: ray starts at the head and walks in the head
  direction (`path[len-2] -> path[len-1]`) until it leaves the n x n grid (`while (inGrid(n,x,y))`).
- `engine.js:30-31` blockers are *all* arrows owning any ray cell:
  `const ids = [...new Set(ray(n,p).map(c=>grid[c]).filter(v=>v>=0))]; if (ids.includes(id)) throw Error('Arrow faces its own path');`
- `engine.js:149` an attempt removes the arrow iff no live blocker: `blocker=board.blockers[id].find(b=>s.live[b]) ?? -1;`
- `engine.js:38-46` `solve` is Kahn's algorithm; `const solved = queue.length===counts.length;`
- `engine.js:17` rejects `paths.length>n*n/2` (never triggered here: every piece has >= 2 cells).

Therefore a rules-1 board is solvable iff its blocker digraph (edge u -> v when v owns a cell on ray(u))
is acyclic: if acyclic, removing a sink each turn is always legal; if a cycle exists no arrow of the cycle
can ever be the first of the cycle to leave.

## Method

### Formal rules
- Board: n x n grid (engine bound 2 <= n <= 48). Region R is a subset of cells; other cells are holes
  that stay empty forever (they never block, rays pass over them).
- Shape: word w over {R,D,L,U} of length l-1 (l >= 2 cells), no immediate reversal, self-avoiding; the
  cells run tail -> head and the head points along the last letter. Library sizes enumerated by the script:
  l=2: 4 shapes, l=3: 12, l=4: 36, l=5: 100; rotation classes: l=2: 1, l=3: 3, l=4: 9.
- Instance: (n, R, multiset P of shapes). Placement of a shape = translation (default rule) or
  translation + quarter turn (variant "rotation"), with every cell in R and the head ray not hitting its
  own body (engine.js:31).
- Goal A (solvable pack): choose one placement per piece with pairwise disjoint cells whose union is R,
  such that `Engine.solve(Engine.compile(n, paths)).solved` is true.
- Goal B (key arrow last): Goal A plus a designated gold piece g that is forced to be the last removal in
  every legal order. Lemma: g is forced last iff every other piece is reachable from g in the blocker DAG.
  (If X is not reachable from g, then desc(g) is closed under "blocked by", so desc(g) can be cleared,
  then g, then X; conversely reachable X must precede g.)

### State space and transitions (player model)
State = partial placement: set of (piece copy, placement) with disjoint cells; |states| is bounded by the
number of partial packings (exponential in |P|). Transitions: `place(i, p)` if copy i is in the tray and
all cells of p are free region cells; `remove(i)` returns it to the tray. Terminal: tray empty (then the
cells cover R by the area identity sum|piece| = |R|); win iff the blocker graph is acyclic (and, variant B,
gold reaches all). A failed full board can show the offending cycle with the existing "blocked" visuals.

### Invariants used by the solver
- I1 disjointness (owner array; DLX cell columns).
- I2 monotonicity: for placed sets S subset T, the blocker graph of S is the induced subgraph of the graph
  of T, because u -> v depends only on u's ray and v's cells (rays never stop early, engine.js:12-13, and
  every owner on the ray is a blocker, engine.js:30). Hence a cycle in a partial placement survives in every
  completion and pruning it never loses a solution. (Empirically re-checked: leaf-only checking returns
  identical solution sets, see F1-F3.)
- I3 area: sum of piece sizes = |R| (checked before search).
- I4 symmetry: identical copies must take strictly increasing placement indices, so each solution (as a set
  of placed paths) is produced exactly once.

### Solver contract (`solvePacking(region, shapes, opts)`)
Algorithm X with Dancing Links (Knuth 2000): one primary column per piece copy (Knuth's "ghost square")
plus one per region cell; rows are (copy, placement); MRV column choice (fewest rows, first in order on
ties). When a row is chosen: I4 check, then `place()` adds the new piece's out-edges (owners of its ray
cells) and in-edges (placed pieces whose ray covers its cells), and runs a bitmask DFS from its successors;
reaching itself = new cycle -> undo and skip (any new cycle must pass through the new vertex). Options:
`rotation`, `acyclic:false` (plain tiling count), `incremental:false` (leaf-only check, ablation), `cap`,
`nodeLimit`, `givens` (pre-placed pieces), `keyLast` (gold shape). Returns `{count (<= cap), nodes,
firstNodes, attempts, cyclePrunes, orderPrunes, aborted, solutions?}`. Deterministic (no RNG). Exact count
if `!aborted && count < cap`.
Complexity: exact cover is NP-complete (Karp 1972, exact cover is one of the 21 problems; polyomino packing
is NP-complete per Demaine & Demaine 2007), so worst case is exponential. Per search node: cover/uncover
O(sum of touched row lengths), I4 check O(multiplicity), edge update O(|ray| + k|piece|), cycle test O(k)
word steps over k <= 30 bitmask vertices (O(k^2) bit operations worst case). Memory O(rows x l).

### Oracles (independent of the DLX code)
- Oracle A: enumerate every oriented path partition of R by "lowest uncovered cell, try every placement of
  every library shape that covers it" recursion (no DLX, no symmetry rule, no incremental graph), and judge
  each partition with production `Engine.compile` + `Engine.solve`; group by shape multiset (and by rotation
  class multiset, and record forced-last arrows with `board.blockers`).
- Oracle B: per instance, cartesian brute force over piece placements in a fixed piece order with only an
  overlap test (identical pieces in increasing index order), judged by `Engine.compile` + `Engine.solve`.
- Compared per instance: DLX solution set == A set (exact string sets of sorted placed paths); DLX plain
  tiling count == A tiling count; DLX leaf-only set == A; B set and B tilings == A; rotation DLX set == A
  rotation-key set; key-last DLX set == A forced-last set (gold = first shape with multiplicity 1).

### Generator (deterministic)
Seed -> `splitmix32` (copied from `r002_02_proof_audit.cjs:26`). (1) Region = n x n, optionally minus
`holes` random cells. (2) Random acyclic tiling: MRV backtracking over library placements, candidate order
by Efraimidis-Spirakis weighted keys (weights by length {2:1, 3:3, 4:3, 5:2}), incremental cycle pruning,
budget 200k nodes. (3) Pieces = shapes of that tiling (the intended solution). (4) Count solutions with
DLX (cap 1000). (5) Rejection sampling: up to 50 tilings per seed, accept the first with exactly 1
solution (cap 2 for attempts after the first). (6) Fallback that always reaches uniqueness: greedy givens
(pre-place the intended piece that minimises the remaining count, repeat until 1). The script reports both
levers on the FIRST random instance of every seed (unfiltered population).

RESULTS_PLACEHOLDER
