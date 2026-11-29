# P05-SCHED — "Parallel escape" scheduling puzzle on the shipped rules-1 boards

Agent: `P05-SCHED` · Date: 2026-11-28 · Status: research prototype only, **no production file changed**.
Files created: `research\r002\puzzles\scheduling.cjs`, `research\r002\puzzles\results_scheduling.json`, this report.

## Question
Can Arrow Atlas get a new puzzle family on the **existing 1,000 rules-1 boards** (no new visuals) by changing the turn rule?
Candidate rule: each turn the player removes **up to k arrows that are free at the start of the turn**; goal = clear the board in the
fewest turns ("par"). We need: (1) the theory (what is computable, what is hard), (2) verified algorithms, (3) what par looks like on the
shipped levels, (4) whether hints / turn-count checking are cheap enough for a phone, and the risks.

## Method
**Model.** For a board, `B = Engine.compile(n, paths)` (`app\src\main\assets\engine.js:16-37`). Arrow `v` can escape iff every arrow in
`B.blockers[v]` (the live arrows on its ray, `engine.js:29-33`) is gone. Precedence `u ≺ v` iff `u` is in the transitive closure of
`blockers` (a DAG for every shipped level; the proof audit already showed `E.solve(...).solved` for all 1,000). A turn removes a set
`S_t`, `1 ≤ |S_t| ≤ k`, of arrows whose predecessors were all removed in **earlier** turns (an arrow freed in turn t can only go in turn t+1).
Minimum number of turns = optimal makespan of **P | prec, p_j = 1 | C_max** with k machines (job = arrow, time unit = turn).

**Facts used / proved here** (A = arrows, h = height = longest chain, `level(v)` = longest chain starting at v, `depth(v)` = longest chain ending at v):
- k = 1: par = A (trivial).
- k ≥ width (in particular "unbounded k"): par = h. Proof: any chain needs one turn per element (≥ h); the ASAP layering
  (remove every free arrow each turn) finishes in exactly h turns because layer t = {v : depth(v) = t}. This is Mirsky's dual-Dilworth
  statement (min antichain partition = longest chain) in scheduling form; the proof above does not depend on reading Mirsky.
- k = 2: Coffman–Graham (CG) list schedule is optimal (Coffman & Graham 1972). Implemented on the **cover (Hasse) relation**;
  labels: repeatedly label (1, 2, …) the unlabelled job whose successors are all labelled and whose decreasing successor-label sequence
  is lexicographically smallest (ties: lowest index; a high-index tie-break variant is also tested); then list-schedule by label, highest first.
- In-forests (≤ 1 immediate successor) for any k: Hu's highest-level-first is optimal (Hu 1961). Out-forests: reverse time
  (the reversed poset is an in-forest; a reversed optimal schedule is optimal). Implemented as `huSchedule`.
- k part of the input: NP-complete (Ullman 1975). **Fixed k = 3: complexity open** — Levey & Rothvoss (abstract, read): "It is one of the
  remaining four open problems from the book of Garey and Johnson whether or not this problem is NP-hard for m=3."
- CG for m ≥ 3 is only a (2 − 2/m)-approximation (Lam & Sethi 1977, abstract read).
- HLF = list scheduling by `level` (ties lowest index). Not optimal in general (counterexamples below).

**Lemma 1 (busy turns).** Some optimal schedule removes exactly min(k, #free) arrows every turn. Proof: if turn t has a spare slot and a
free arrow j scheduled at t' > t, move j to t: its predecessors are before t, its successors after t' > t; the makespan does not grow and Σ
start times strictly drops, so the process terminates. *Checked:* busy-only DP = all-batch-sizes DP on every poset with n ≤ 6.

**Lemma 2 (dominance).** If a, b are both free and desc(a) ⊆ desc(b) (ties broken by index), some optimal schedule never takes a in a
turn without b. Proof: swap a and b's turns; b is free now; desc(a) ⊆ desc(b) all lie after b's old turn. Swaps preserve batch sizes;
termination by a linear extension of the dominance order. Used only inside the exact branch-and-bound (B&B).

**Lemma 3 (lower bound).** For every c ≥ 0: par_k ≥ c + ⌈|{v : level(v) > c}| / k⌉ (those jobs must finish ≥ c turns before the end), and
symmetrically with depth inside the remaining set. LB = max over c of both. c = 0 gives ⌈A/k⌉; c = h−1 gives ≥ h.

**Exact solvers.** (i) `exactDP`: top-down memo over order ideals (downsets as bitmasks), busy or all sizes; (ii) `exactDPFast23`:
independent bottom-up loop over all 2^n masks (downsets only) for k = 2, 3; (iii) `exactBB`: iterative deepening from LB, busy batches,
Lemma 2 pruning, fail-memo (downset → largest budget proved infeasible), deterministic node cap 300,000 (time cap 30 s as a safety net).
Every schedule is validated by `checkSchedule`; on shipped boards every schedule (CG, CG-raw, HLF-3, CG-3, Hu, B&B) is additionally
replayed with the production **coordinate oracle** `Engine.referenceBlocker` (`engine.js:81-90`), independent of `blockers`.

**Experiments.** A: **all naturally labelled posets with n ≤ 7** (each new element's predecessor set enumerated as a downset of the
previous ones; every poset appears at least once, with several labelings ⇒ several CG/HLF tie-break situations). Counts matched OEIS
A006455 (1, 1, 2, 7, 40, 357, 4824, 96428). B: seeded random DAGs n = 9..14, p ∈ {0.15, 0.3, 0.5} (2,160 DAGs, both DPs + B&B).
B2: 10,000 seeded random DAGs n = 8..12, p ∈ [0.08, 0.38] (fast DP only). C: the 1,000 shipped levels (all rules 1, 4..26 arrows):
CG/HLF/CG-3/Hu, LB, B&B, 200 seeded **random busy-play** rollouts per k (uniform random batch of min(k, #free) free arrows per turn),
and a mid-game check: along one random k = 2 game per level, CG on the remaining up-set vs exact B&B at every intermediate state.
Complexities: CG as implemented O(A²·d log d) per call (A ≤ 26); HLF O(A²); LB O(A + E); B&B exponential worst case.

## Commands run
| # | Command | Exit | Runtime |
|---|---|---|---|
| 1 | PowerShell `Invoke-RestMethod https://api.crossref.org/works/<doi>` for 5 DOIs (+ abstracts) and a Crossref bibliographic query (Levey–Rothvoss) | 0 | ~20 s |
| 2 | `web_fetch https://oeis.org/A006455/list` | ok | — |
| 3 | `node research\r002\puzzles\scheduling.cjs --parts C --levels 40 --rollouts 50` (smoke) | 0 | 6.4 s |
| 4 | `node -e "...S.partA(7)..."` (first exhaustive run; **ran outside the slot by mistake, ~118 s wall** — disclosed) | 0 | 118 s |
| 5 | `node .work\swarm\slot.cjs cpu --tag P05-SCHED --timeout 40 -- node research\r002\puzzles\scheduling.cjs` (maxn 8 attempt) | stopped by me | machine at 100 % CPU (`1e8 loop ms 2516`, 8 logical CPUs, LoadPercentage 100); n = 8 (2,800,472 posets) infeasible before hard stop |
| 6 | quick seeded HLF-3 search (stdin script, 15 s) | 0 | 15 s |
| 7 | **Final:** `node .work\swarm\slot.cjs cpu --tag P05-SCHED --timeout 50 -- node research\r002\puzzles\scheduling.cjs` | **0** | 127.4 s in slot (757 s queue); log `.work\swarm\logs\cpu-P05-SCHED-2026-11-28T13-20-17-878Z.log` |

Reproduce: `node research\r002\puzzles\scheduling.cjs` (defaults: `--maxn 7 --capnodes 300000 --rollouts 200 --b2 10000`, seeds
0x5ced01/02/03 in `params`). Deterministic except timing fields (`*Ms`).

## Key output (quoted from run 7)
```
A n=6 posets=4824 (OEIS A006455 4824) dpImplMismatch=0 cg2Mismatch=0 hlf2Subopt=48 hlf3Subopt=0 cg3Subopt=0 hu2/3Mismatch=0/0 bb2/3Mismatch=0/0 busyNeAll=0 unboundedNeHeight=0 t=1.1s
A n=7 posets=96428 (OEIS A006455 96428) dpImplMismatch=0 cg2Mismatch=0 hlf2Subopt=96 hlf3Subopt=0 cg3Subopt=0 hu2/3Mismatch=0/0 bb2/3Mismatch=0/0 busyNeAll=0 unboundedNeHeight=0 t=68.0s
B {"dags":2160,"dpImplMismatch":0,"cg2Mismatch":0,"cg2RawMismatch":0,"hlf2Subopt":3,"hlf3Subopt":0,"cg3Subopt":0,"bb2Mismatch":0,"bb3Mismatch":0,"bb3Searched":4,"bbUnproven":0,"bbAbortTime":0,"forests":191,"huMismatch":0} t=5.6s
B2 {"seed":6089987,"count":10000,"nRange":[8,12],"pRange":[0.08,0.38],"cg2Mismatch":0,"hlf2Subopt":7,"hlf3Subopt":5,"cg3Subopt":2,"bothSubopt3":0,"examples":3,"ms":23092}
C {"levels":1000,"heightNeProductionDepth":0,"invalidOracle":0,"cg2NeBB":0,"cg2RawNeCG":0,"bb2Unproven":0,"bb3Unproven":0,"hlf2Subopt":0,"hlf3Subopt":0,"cg3Subopt":0,"inForest":246,"outForest":0,"huMismatch":0,"midgameStates":9480,"midgameCgNeExact":0,"midgameUnproven":0,"cgMsTotal":1354.1,"cgMsMax":241.705,"bb3MsMax":0,"bb3NodesMax":0,"bb3Searched":0,"bbAbortTime":0,"ms":29769,"cgMsMean":1.3541}
C design {"par2NeCeilHalf":446,"par2NeHeight":778,"par2AboveBothTrivial":322,"par2EqHeight":222,"par2EqCeilHalf":554,"par3Known":1000,"par3NeCeilThird":825,"par3NeHeight":275,"par3AboveBothTrivial":163,"par3EqPar2":223,"par2EqHeightAlready":222,"rand2HitBelow50":764,"rand2HitBelow20":606,"rand2HitEq1":26,"rand3HitBelow50":726,"rand3HitEq1":87,"interesting2":847,"trivial2":26}
C gap2 {"0":678,"1":292,"2":30} gap3 {"0":837,"1":149,"2":13,"3":1} rand2Hit bins {"1":26,"0-0.1":518,"0.1-0.2":88,"0.2-0.5":158,"0.5-0.8":144,"0.8-1":66}
```
Post-processing of the JSON (`node -e` over `results_scheduling.json`, exit 0):
```
lb2<par2 0 lb3<par3 0 ub3!=par3 0
par2==A (k=2 no gain) 0 par3==par2 223 par3==height 725 par2==height 222
mean rand2Hit 0.252 median 0.08 mean rand3Hit 0.294
mean A 16.93 mean height 7.33 mean par2 9.31 mean par3 7.69 mean width 6.92
mean rand2Mean - par2 1.178 max rand2Worst-par2 6
byTier {"0":{"levels":28,"interesting2":9,"rand2HitMean":0.627},"1":{"levels":18,"interesting2":7,"rand2HitMean":0.599},"2":{"levels":154,"interesting2":122,"rand2HitMean":0.361},"3":{"levels":220,"interesting2":166,"rand2HitMean":0.329},"4":{"levels":580,"interesting2":543,"rand2HitMean":0.165}}
```

## Results table
| Check | Scope | Result |
|---|---|---|
| Enumeration correct | n ≤ 7, all naturally labelled posets | counts = OEIS A006455 (1..96,428) |
| CG optimal for k = 2 (both tie-breaks) | all 101,659 posets n ≤ 7; 2,160 + 10,000 random DAGs | **0 mismatches** |
| CG on raw (non-reduced) `blockers` edges, k = 2 | 2,160 random DAGs; 1,000 shipped levels | 0 mismatches (empirical only; theorem is for the Hasse relation) |
| Hu optimal on in/out-forests, k = 2, 3 | n ≤ 7: 5,913 in- + 4,758 out-forests; 191 random; 246 shipped in-forests | 0 mismatches |
| Unbounded k = height | n ≤ 7 (ASAP), n ≤ 6 (DP with k = n) | 0 mismatches |
| Busy lemma (Lemma 1) | n ≤ 6 (5,231 posets), k = 2, 3 | 0 differences |
| B&B (Lemmas 2, 3) = DP | n ≤ 6 unbounded search; n = 7 Part-C code path; 2,160 random | 0 mismatches, LB never above optimum |
| Two DP implementations agree | n ≤ 6 exhaustive; 2,160 random | 0 mismatches |
| HLF suboptimal, k = 2 | n ≤ 7 / random / shipped | 48 (n=6) + 96 (n=7) labelled posets; 3/2,160; 7/10,000; **0/1,000 shipped** |
| HLF suboptimal, k = 3 | n ≤ 7 / random / shipped | **0** for n ≤ 7; 0/2,160; **5/10,000** (n = 11, 12; opt 4, HLF 5); **0/1,000 shipped** |
| CG suboptimal, k = 3 | same | 0 for n ≤ 7; 2/10,000; 0 shipped; never both CG-3 and HLF-3 wrong in sample |
| Shipped: par certified | 1,000 levels | LB = UB for **all** levels, k = 2 and k = 3 ⇒ exact par with **zero search nodes** |
| Shipped: schedules legal | coordinate oracle replay | `invalidOracle: 0`; height = production `solve().depth` on 1,000/1,000 |
| Mid-game hint (k = 2) | 9,480 intermediate states | CG(remaining) = exact every time |

Shipped-level par profile (1,000 levels, A = 4..26, mean A 16.93, mean h 7.33):
| | k = 1 | k = 2 | k = 3 | unbounded |
|---|---|---|---|---|
| mean par | 16.93 (= A) | 9.31 | 7.69 | 7.33 (= h) |
| par ≠ ⌈A/k⌉ | — | 446 | 825 | — |
| par ≠ h | — | 778 | 275 | 0 |
| par > max(⌈A/k⌉, h) ("trivial bounds not tight") | — | **322** (gap 1: 292, gap 2: 30) | 163 (gap 1: 149, 2: 13, 3: 1) | — |
| random busy play hits par < 50 % / < 20 % of 200 games | — | **764 / 606** | 726 / — | — |
| random busy play always hits par | — | 26 | 87 | — |

Interesting par challenges (k = 2): 847 levels satisfy "par above both trivial bounds OR random play hits par < 50 %"; the strongest
are tier-4 boards with 26 arrows, e.g. `atlas-0966` (A 26, h 11, par2 13, random hit 0/200, worst random 18 turns), `atlas-0970`
(par2 14 > ⌈26/2⌉ = 13), `atlas-0977` (h 14, par2 15). Tier mean random-hit falls 0.627 (tier 0) → 0.165 (tier 4), so the existing
curriculum already orders the par difficulty. Full per-level rows (`par2`, `par3`, `lb*`, `rand*Hit`, `forest`, …) are in the JSON.

## Failures / negative results
- **Exhaustive bound is n ≤ 7, not 8.** The n = 8 run (2,800,472 posets) was stopped: the shared machine was at 100 % CPU. Claims
  "for all posets" hold only for n ≤ 7; n = 8..14 evidence is a seeded **sample**.
- **HLF k = 3 counterexamples are rare**: none among all 101,659 posets with n ≤ 7, 0 of 2,160 random (n 9..14), 5 of 10,000 (n 8..12).
  Smallest recorded: n = 11 (`partB2.examples[0]`, opt 4 vs HLF 5). The smallest possible n (8..11) is **not determined**.
- **HLF is optimal on all 1,000 shipped levels for k = 2 and k = 3** (index tie-break only). Design consequence: a learnable greedy rule
  ("always clear the free arrows with the longest chain behind them") reaches par everywhere on the current catalogue → depth risk.
- Random-play hit rate is a weak proxy for human difficulty (it is not a player model); no human data was collected.
- `cgMsMax` 241.7 ms is a single outlier measured under 100 % shared CPU (mean 1.354 ms); phone timing was **not measured**.
- Earlier smoke counts (40 levels) are superseded by run 7.

## Player-facing design
- **Turn UI**: select up to k free arrows (only those free at turn start are selectable; arrows freed this turn get a "next turn"
  marker), then "Go". Turn counter vs par shown as stars (par = 3 stars, par+1 = 2 …).
- **Hint = next optimal batch** (k = 2): first batch of CG on the remaining arrows. Proven optimal from **any** state (CG is optimal on every
  poset and the remaining arrows form an up-set whose Hasse diagram is the restriction); confirmed on 9,480 mid-game states.
  For k = 3: first batch of the certified schedule; mid-game k = 3 hints were **not** benchmarked (B&B from arbitrary states may search).
- **Verifying a player's turn count**: replay each batch (≤ k arrows, each free at turn start) — O(k·A) per turn with `blockers`, then
  compare with stored par. "Still on par?" after each turn = `turnsUsed + CG(remaining) == par` (k = 2), polynomial, ≈ 1.35 ms mean per
  full-board CG on the loaded desktop (A ≤ 26). Offline par for k = 3 should be **precomputed and stored** with its certificate
  (schedule + LB equality); all 1,000 shipped levels have such a certificate.
- **Complexity on phone**: k = 2 polynomial and tiny (A ≤ 26). k = 3 has no known polynomial algorithm (open problem); runtime
  exact search must be capped and never block the UI; prefer precomputed par + LB check.

**Risks**: (1) rule confusion — an arrow whose ray clears mid-turn is visually free but illegal until next turn; (2) the HLF shortcut
trivialises par on today's catalogue; (3) new content needs a par certifier in the generator (LB = UB held for all 1,000 shipped
boards, but random DAGs needed real search in 4/2,160 cases for k = 3); (4) JS/Kotlin parity for CG + par; (5) the existing single-arrow
hint (`engine.js:104-136`, most-unlocks then height) is a different objective and must not be reused as the par hint.

## Verdict
**PROMISING-PROTOTYPE** for k = 2 (charter mapping: **DEFER** for production — needs a game-design/UX decision; no defect found, no
production change). Evidence: CG = exact on all 101,659 posets n ≤ 7 and 12,160 random DAGs; exact par for k = 2, 3 certified on
1,000/1,000 shipped levels with zero search; par2 is above both trivial bounds on 322 levels and random play misses it on 764.
k = 3 is viable only with precomputed par (theory open; heuristics can fail). Main design risk: HLF reaches par on every shipped level.

## Lifecycle stage reached
**BENCHMARKED** (SOURCE_VERIFIED → ANALYZED → EXPERIMENT_DESIGNED → PROTOTYPED → BENCHMARKED). Not implemented.

## Findings
No production defects found. (Cross-checks: height = `Engine.solve(...).depth` 1,000/1,000; all schedules legal under `Engine.referenceBlocker`.)

## Needs other owner (only if the mode is adopted)
- `app\src\main\assets\engine.js:358-362` (exports): add `parallelPar(board,k)` (CG for k = 2, LB certificate) and `parallelHint(board,live,k)`;
  mirror in `engine\src\main\kotlin\studio\arrowpuzzle\engine\` with JS/Kotlin parity tests.
- Level pipeline (`tools\optimize-layouts.cjs` / `tools\polish-curriculum.cjs` owners): store `par2`/`par3` (+ certificate) per level.
- `game.js` owner: batch-turn UI, "free at turn start" marking, star rating.

## Literature used
| Ref | DOI | Crossref metadata | Status |
|---|---|---|---|
| E. G. Coffman, R. L. Graham, "Optimal scheduling for two-processor systems", *Acta Informatica* 1(3):200-213, 1972 | 10.1007/BF00288685 | verified | bibliographic only (no abstract available); statement independently confirmed on n ≤ 7 exhaustive + samples |
| T. C. Hu, "Parallel Sequencing and Assembly Line Problems", *Operations Research* 9(6):841-848, 1961 | 10.1287/opre.9.6.841 | verified | abstract read (states the m-men earliest-completion problem; the tree restriction itself is bibliographic only) |
| J. D. Ullman, "NP-complete scheduling problems", *JCSS* 10(3):384-393, 1975 | 10.1016/S0022-0000(75)80008-0 | verified | bibliographic only |
| L. Mirsky, "A Dual of Dilworth's Decomposition Theorem", *Amer. Math. Monthly* 78(8):876-877, 1971 | 10.2307/2316481 | verified | bibliographic only (the unbounded-k result is proved directly above) |
| S. Lam, R. Sethi, "Worst Case Analysis of Two Scheduling Algorithms", *SIAM J. Comput.* 6(3):518-536, 1977 | 10.1137/0206037 | verified | abstract read (CG ratio 2 − 2/m; optimal for m = 2) |
| E. Levey, T. Rothvoss, "A (1+epsilon)-Approximation for Makespan Scheduling with Precedence Constraints Using LP Hierarchies", *SIAM J. Comput.* 50(3), 2021 (STOC'16: 10.1145/2897518.2897532) | 10.1137/16m1105049 | verified | abstract read (m = 3 NP-hardness open) |
| OEIS A006455 (naturally labelled posets) | — | oeis.org/A006455/list fetched | read (used to validate the enumerator) |
