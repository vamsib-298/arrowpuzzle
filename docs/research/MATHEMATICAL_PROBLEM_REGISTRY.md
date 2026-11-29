# ARROW ATLAS — MATHEMATICAL PROBLEM REGISTRY

Maps classic theoretical computer science and combinatorial problems directly onto Arrow Atlas's puzzle mechanics, clarifying exact complexity boundaries and guiding original mathematically-grounded puzzle families without adding unrelated mechanic bloat.

---

## 1. Complexity & Structural Problem Map

| Problem | Classical Source | Complexity Class | Exact Arrow Atlas Mapping | Engineering Implication |
|---|---|---|---|---|
| **Topological Sorting / DAG Acyclicity** | Kahn (1962, `LIT-01`) | $\mathbf{P}$ — $O(A+E)$ | Exact decision and witness problem for Classic `rules=1` solvability | Guarantees sub-millisecond certification even at `48x48` (`1,152` arrows) |
| **Strongly Connected Components** | Tarjan (1972, `LIT-02`) | $\mathbf{P}$ — $O(A+E)$ | Minimal deadlock-cycle diagnosis in Studio/Editor (`rules=1`) | Pinpoints exact mutually-blocking arrow cluster when an editor board fails |
| **Poset Width / Minimum Chain Cover** | Dilworth (1950, `LIT-03`), Hopcroft-Karp (1973, `LIT-04`) | $\mathbf{P}$ — $O(A^{2.5})$ | Maximum parallel freedom ($w(P)$) of a `rules=1` board | Adopted in `PuzzleDNA.extract` (`poset.width`); separates wide breather boards from narrow bottleneck chains |
| **Transitive Reduction (Hasse Diagram)** | Aho-Garey-Ullman (1972, `LIT-05`) | $\mathbf{P}$ — $O(A \cdot E)$ | Minimal direct-causality skeleton of a `rules=1` board | `25.14%` of catalog edges are transitively redundant; useful for DNA metrics, rejected for runtime graph |
| **Counting Linear Extensions `#LE`** | Brightwell & Winkler (1991, `LIT-08`) | **$\#\mathbf{P}$-complete** | Exact count of distinct valid clearing orders of a `rules=1` board | Exact bitmask DP feasible only up to $A \le 16$ (`EXP-01`: `150` boards spanned $10^{0.30}$ to $10^{5.85}$); never run exact `#LE` in production for large $A$ |
| **Sliding-Block / Nondeterministic Constraint Logic (NCL)** | Hearn & Demaine (2005, `LIT-09`) | **$\mathbf{PSPACE}$-complete** (bounded-turn variants $\mathbf{NP}$-hard) | Stateful `rules=2` puzzles with `rotating`, `reversible`, `links`, `locks`, `gates`, `portals` | Explains why `rules=2` requires bounded state-space search (`limit = 50,000..100,000`, $A \le 18$) and cannot be solved by `rules=1` DAG sorting |
| **Exact Cover / Polyomino Packing** | Karp (1972, `LIT-17`), Knuth DLX (2000, `LIT-21`) | **$\mathbf{NP}$-complete** | Tightly tiling an arbitrary silhouette mask with disjoint acyclic arrows | Motivates why exact-cover/CSP search is rejected for runtime generation (`EXP-05`) in favor of reverse construction + serpentine Hamiltonian fallback (`>40%` density) |
| **Boolean Satisfiability (SAT / DPLL)** | Cook (1971, `LIT-16`), Davis-Logemann-Loveland (1962, `LIT-18`) | **$\mathbf{NP}$-complete** | Encoding `rules=2` fixed-horizon $k$-step solvability or lock/gate implication satisfiability | Useful for future offline puzzle synthesis (`k <= 20` bounded model checking), unnecessary for runtime play |
| **Minimum-Cost Heuristic Graph Search** | Hart-Nilsson-Raphael (1968, `LIT-06`), Dijkstra (1959, `LIT-15`) | Exponential worst-case; optimal with admissible $h$ | `rules=2` shortest-action witness solver (`solveAStar`) | Fixed admissibility bug on linked groups + upgraded JS to Binary Min-Heap (`15.7x` over BFS) |
| **Dominators & Articulation Bottlenecks** | Lengauer & Tarjan (1979, `LIT-13`) | $\mathbf{P}$ — $O(E \alpha(E, V))$ | Identifying single-arrow "keystone" bottlenecks whose removal is required before an entire sub-poset can unlock | Foundation for `Gateway` / `Bottleneck` puzzle family design and educational hint explanations |
| **Network Flow / Min-Cut** | Ford & Fulkerson (1956, `LIT-14`) | $\mathbf{P}$ | Max bipartite matching reduction for Dilworth width & capacity bounds in silhouette masks | Directly powers `poset.width` via Hopcroft-Karp augmenting paths |
| **Pólya / Burnside Orbit Enumeration** | Pólya (1937, `LIT-22`) | Group action ($|D_4| = 8$) | Exact deduplication of rotated/reflected boards in the 1,000-level archive | Ensures zero symmetrical duplicates across `LEVELS` |

---

## 2. Static Removal-Only (`rules=1`) vs Stateful (`rules=2`) Boundary

| Property | Static `rules=1` | Stateful `rules=2` |
|---|---|---|
| Underlying mathematical object | Finite Poset / Antimatroid $(V, \prec)$ | Finite Directed State-Transition Graph $(S, \Sigma, \delta)$ |
| Reachable dead ends on solvable boards | **Provably 0** (`THM-01`) | **Possible** (`THM-02`, verified on `Clockwork Vault`) |
| Solvability certification cost | $O(A+E)$ polynomial (`< 1 ms`) | Bounded state-space search (`BFS` / Admissible `A*`, $A \le 18$) |
| Shortest clearing sequence length | Always exactly $A$ moves | Variable ($< A$ with `links`, $> A$ with `rotating`/`reversible`) |
| Hint optimality | Immediate unlock + Critical-Path Height tie-break (`O(A+E)`) | Bounded shortest-path search to `live == 0` |

---

## 3. Original Mathematically-Inspired Puzzle Families (No Mechanic Bloat)

All proposed families run on the **existing certified `rules=1` and `rules=2` kernels** — zero unrelated gimmicks:

1. **Narrow-Width Spine (`rules=1`, Dilworth $w(P) \le 3$, height $h(P) \ge 0.55 A$)**: Posets with minimal antichain width and high critical-path fraction (`> 75%`), forcing disciplined sequential deduction with almost zero trivial singletons.
2. **Hasse-Pure Diamond Lattice (`rules=1`, `redundantEdges == 0`, multi-parent joins)**: Every blocking edge is a true Hasse cover edge with diamond join/meet structure ($a \prec b, a \prec c, b \prec d, c \prec d$), rewarding lookahead planning.
3. **Keystone Bottleneck (`rules=1`, low cut-vertex width)**: Two dense clusters separated by a single dominator arrow (`maxUnlock >= 3`), creating a dramatic mid-board breakthrough moment.
4. **Reversible Parity Lock (`rules=2`, `reversible` + `locks` + `links`)**: Minimal 5–8 arrow boards where flipping orientation resolves a cycle that would deadlock under `rules=1`, verified dead-end-free via `analyzeSolvability`.
