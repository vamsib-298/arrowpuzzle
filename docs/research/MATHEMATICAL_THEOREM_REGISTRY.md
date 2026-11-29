# ARROW ATLAS — MATHEMATICAL THEOREM REGISTRY

Every theorem below is formally stated with exact hypotheses, proof sketch, verification evidence, and concrete Arrow Atlas mapping.

---

## THM-01 — Antimatroid Confluence & Zero-Dead-End Theorem for `rules=1`
- **Statement**: Let $G = (V, E)$ be the static blocker directed graph of a compiled `rules=1` board ($u \to v$ iff arrow $u$ occupies a cell on arrow $v$'s exit ray). Then:
  1. The board is solvable if and only if $G$ is acyclic (a finite poset $P = (V, \prec)$).
  2. The set of all legal removal prefixes $\mathcal{L}(P)$ is an **antimatroid** (specifically, the set of order ideals / poset shelling sequences of $P$, Edelman & Jamison 1985, `LIT-11`; Korte & Lovász 1984, `LIT-10`).
  3. **Zero Reachable Dead Ends**: For every solvable `rules=1` board and every reachable live subset $S \subseteq V$, the induced subposet $P|_S$ is solvable; no legal removal can ever render a solvable `rules=1` board unsolvable.
  4. **Confluence**: Any two legal removal sequences clearing the same subset $X \subseteq V$ produce identical live states and identical blocker relations on $V \setminus X$.
- **Proof**: Removing any minimal element $x$ of a finite DAG $G$ yields an induced subgraph $G[V \setminus \{x\}]$ which remains acyclic; every finite nonempty DAG has a vertex of in-degree $0$ (Kahn 1962, `LIT-01`). Because static rays are fixed and removal only deletes cells, blocker sets shrink monotonically: $B(v, S \setminus \{x\}) = B(v, S) \setminus \{x\} \subseteq B(v, S)$.
- **Repository verification**: Enforced dynamically in [`Session.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Session.kt) (`checkTransitionInvariants` monotonicity check) and across `1,000,000` transitions in [`tools/audit-suite.cjs`](../../tools/audit-suite.cjs).

## THM-02 — Non-Confluence & Reachable Dead-End Theorem for `rules=2`
- **Statement**: Adding `rotating`, `reversible`, `links`, `locks`, `portals`, or `gates` (`rules=2`) breaks antimatroid monotonicity and induces reachable dead ends even on solvable instances.
- **Proof by Witness**: Verified on `Ch 6-1 · Clockwork Vault` in [`tools/test-mechanics-exhaustive.cjs`](../../tools/test-mechanics-exhaustive.cjs) (`clockworkExploredStates = 36`, `deadEndBranchesCaught = 1`) and `Portal Loop` (`deadlock` proven by full state-space exhaustion).
- **Consequence**: `rules=1` uses $O(A+E)$ topological / incremental DAG tracking; `rules=2` is strictly isolated in [`Mechanics.kt`](../../engine/src/main/kotlin/studio/arrowpuzzle/engine/Mechanics.kt) and [`mechanics.js`](../../app/src/main/assets/mechanics.js) with bounded state-space search (`BFS` / admissible `A*`) and explicit `analyzeSolvability` dead-end detection.

## THM-03 — Inadmissibility of `popCount(live)` & Admissibility/Consistency of Group-Readiness Heuristic (`rules=2`)
- **Statement**:
  1. **Disproof of Legacy Heuristic**: In `rules=2` with linked groups (`links`), $h_{\text{old}}(s) = |\{i : i \in \text{live}(s)\}|$ violates admissibility ($h_{\text{old}}(s) > h^*(s)$).
     - *Counterexample (`EXP-03`)*: `pLinked` has 6 arrows with linked group `[0,1,2,3]` and rotating `[0,4]`. Optimal BFS path length is $h^*(s_0) = 4$, whereas $h_{\text{old}}(s_0) = 6 > 4$.
  2. **Admissibility & Consistency of Adopted Heuristic**: Let $\mathcal{G}(s)$ be the set of live linked-group equivalence classes in state $s$, and let $r(s) = 0$ if $\exists G \in \mathcal{G}(s)$ whose escape action is currently legal, else $1$ (for $\mathcal{G}(s) \neq \emptyset$, and $0$ if $\mathcal{G}(s) = \emptyset$). Define:
     $$h_{\text{adm}}(s) = |\mathcal{G}(s)| + r(s)$$
     Then $h_{\text{adm}}(s) \le h^*(s)$ (admissible) and $h_{\text{adm}}(s) \le 1 + h_{\text{adm}}(s')$ for every valid 1-step transition $s \to s'$ (consistent).
- **Proof**:
  - *Admissibility*: Every escape action removes exactly one equivalence class $G \in \mathcal{G}(s)$ (groups are disjoint). Thus any solution needs at least $|\mathcal{G}(s)|$ escape actions. If $r(s) = 1$, no escape action is legal in $s$, so the first action of any optimal path must be `rotate` or `reverse`, which leaves $|\mathcal{G}|$ unchanged; the remaining suffix still needs $\ge |\mathcal{G}(s)|$ escapes, giving $h^*(s) \ge |\mathcal{G}(s)| + 1 = h_{\text{adm}}(s)$.
  - *Consistency*:
    - Case 1 (`escape` of $G$): $|\mathcal{G}(s')| = |\mathcal{G}(s)| - 1$, $r(s) = 0$, $r(s') \in \{0, 1\}$, so $h_{\text{adm}}(s) - h_{\text{adm}}(s') = 1 - r(s') \le 1$.
    - Case 2 (`rotate` / `reverse`): $|\mathcal{G}(s')| = |\mathcal{G}(s)|$, $r(s) - r(s') \le 1 - 0 = 1$, so $h_{\text{adm}}(s) - h_{\text{adm}}(s') \le 1$.
  - By Hart, Nilsson & Raphael (1968, `LIT-06`), consistent $h_{\text{adm}}$ guarantees optimal minimum-action solutions on first goal pop.
- **Verification**: Implemented identically in `mechanics.js` and `Mechanics.kt`; verified in `test-research-adoptions.cjs` and `EngineTest.admissibleAStarMatchesBfsOnLinkedGroups`.

## THM-04 — Dilworth–König Poset Width Identity
- **Statement**: For any finite poset $P = (V, \prec)$, the maximum size of an antichain $w(P)$ (maximum simultaneously clearable arrows in any order ideal) equals the minimum number of chains partitioning $P$ (Dilworth 1950, `LIT-03`), and equals $|V| - \nu(B_P)$ where $\nu(B_P)$ is the maximum matching size in the split bipartite graph $B_P = (V^+, V^-, \{(u^+, v^-) : u \prec v\})$ (computable in $O(|V|^{2.5})$ via Hopcroft-Karp 1973, `LIT-04`).
- **Verification**: Implemented in `PuzzleDNA.extract` (`dna.js`); verified across all 1,000 levels (`EXP-01`, `120 ms` total) and exact unit fixture in `test-research-adoptions.cjs`.

## THM-05 — Uniqueness of Hasse Transitive Reduction in Finite DAGs
- **Statement**: Every finite acyclic digraph $G = (V, E)$ has a unique minimum-edge subgraph $G^- = (V, E^-)$ with identical transitive closure (Aho, Garey & Ullman 1972, `LIT-05`), where $(u, v) \in E^-$ iff no $w$ exists with $(u, w) \in E$ and $w \to^+ v$.
- **Application**: Exact structural coupling metric (`hasseCoverEdges`, `redundantEdges`); `25.14%` of edges in the 1,000-level catalog are transitively redundant (`EXP-01`).

## THM-06 — Exact Closed-Form Arc Length of Symmetric Orthogonal Quadratic Bézier Corners
- **Statement**: For a 90° corner of cut radius $r > 0$ with control points $P_0 = (-r, 0), P_1 = (0, 0), P_2 = (0, r)$, the exact Bézier arc length is:
  $$L(r) = \int_0^1 2r\sqrt{(1-t)^2 + t^2}\,dt = r\left(1 + \frac{\ln(1 + \sqrt{2})}{\sqrt{2}}\right) \approx 1.62322524\,r$$
- **Proof**: Substitute $u = 2t - 1 \in [-1, 1]$ so $dt = \frac{1}{2}du$ and $\sqrt{(1-t)^2+t^2} = \frac{1}{\sqrt{2}}\sqrt{u^2+1}$. Using $\int \sqrt{u^2+1}\,du = \frac{1}{2}(u\sqrt{u^2+1} + \operatorname{arsinh} u)$, evaluating $[-1, 1]$ yields $\frac{r}{\sqrt{2}}(\sqrt{2} + \ln(1+\sqrt{2}))$.
- **Numerical Verification (`EXP-06C`)**: For $r = 7.5$, closed form $= 12.174189$ vs 8-point Gauss-Legendre quadrature $= 12.174190$ (agreement $2.2 \times 10^{-7}$); exact length deficit per bend is $2r - L(r) = 2.8258$ SVG units ($5.05\%$ on a 2-cell arrow).

## THM-07 — Minimum-Jerk Boundary Optimality vs $C^2$ Accelerating Exit Quartic
- **Statement**: The Flash–Hogan (1985, `LIT-28`) quintic $s_5(u) = 10u^3 - 15u^4 + 6u^5$ uniquely minimizes $\int_0^1 (s'''(u))^2 du$ under rest-to-rest conditions $s(0)=s'(0)=s''(0)=s'(1)=s''(1)=0, s(1)=1$. For an off-screen exit with $s(0)=s'(0)=s''(0)=0$, $s(1)=1$, $s'(1)=2$, and $s''(1)=0$, the minimum-jerk quintic boundary solution reduces to $s_4(u)=2u^3-u^4$. Its normalized analytic jerk energy is $\int_0^1 (12-24u)^2du=48$.
- **Correction**: The earlier `92.4%` reduction against quadratic $u^2$ (`625.00 -> 47.73`, `EXP-06A`) is grid-dependent and must not be used as a continuous $L^2$ comparison. The quadratic's acceleration jumps at launch and exit when joined to rest and constant-speed motion; its distributional jerk has no finite $L^2$ energy. The old finite-difference estimate changes from `27.5%` at `N=100` to `92.4%` at `N=1000` and `99.2%` at `N=10000`. The curve remains adopted for its stated endpoint conditions, not for that percentage.

## THM-08 — Exact Closed-Form Solution & Unconditional Stability of Damped Harmonic Oscillator
- **Statement**: For $\ddot{x} + 2\zeta\omega_n \dot{x} + \omega_n^2 x = 0$ with $x(0) = 0, \dot{x}(0) = v_0$ and $0 < \zeta < 1$, the unique exact solution is:
  $$x(t) = \frac{v_0}{\omega_d} e^{-\zeta \omega_n t}\sin(\omega_d t), \qquad \omega_d = \omega_n\sqrt{1-\zeta^2}$$
  Unlike Explicit/Symplectic Euler (which requires $\omega_n \Delta t < 2$ and diverged by `74 px` / `6,224 px` at 15 FPS in `EXP-06B`), the analytical solution has **zero discretization error** for arbitrary $\Delta t > 0$.

## THM-09 — Join-Semilattice CRDT Laws for Entitlement Synchronization
- **Statement**: A state-based merge operator $\sqcup$ guarantees strong eventual consistency across offline/online replicas iff $(S, \sqcup)$ is a join-semilattice: commutative ($a \sqcup b = b \sqcup a$), associative, and idempotent (Shapiro et al. 2011, `LIT-42`).
- **Verification**: Legacy `mergeEntitlements` failed `574/1000` commutativity checks (`EXP-11A`). The adopted LWW-Register merge with total-order tie-breaker `(updatedAt, stateRank, txnId)` passed `1000/1000` trials (`0` failures) and is regression-tested in `tools/test-research-adoptions.cjs`.

## THM-10 — Dihedral Group $D_4$ Poset Isomorphism & Burnside Orbit Bound
- **Statement**: Every element $g \in D_4$ (4 rotations $\times$ 2 reflections, $|D_4| = 8$) acts orthogonally on the grid $\mathbb{Z}_n^2$, preserving adjacency, collinearity, ray ordering, blockers, and the dependency poset up to isomorphism. By Burnside's Lemma / Pólya Enumeration (`LIT-22`), canonicalizing under $D_4$ + translation reduces equivalent puzzle orbits by up to $8\times$.
- **Repository mapping**: [`tools/content.cjs`](../../tools/content.cjs) `canonical(b)` enforces zero $D_4$-equivalent duplicates across all 1,000 certified levels.

## THM-11 — Marsaglia Hyperplane & Low-Bit Period Theorem for 32-Bit LCGs
- **Statement**: Any LCG $X_{k+1} = (a X_k + c) \bmod 2^{32}$ with odd $c$ has LSB period $2$ ($X_{k+1} \equiv X_k + 1 \pmod 2$), and consecutive $d$-tuples fall on at most $(d! \cdot 2^{32})^{1/d}$ parallel hyperplanes (Marsaglia 1968, `LIT-23`).
- **Empirical interpretation (`EXP-04`, follow-up `A04I`)**: The raw LCG state alternates its least-significant bit, as the theorem predicts. `Generator.random` maps the full state fraction `(state / 2^32) * max`, so it does not directly consume that raw bit. The original single-seed `chiSquare1D = 25.31` was not reproduced as an output defect across 100 seeds (`KS p = 0.218`). The raw-state theorem does not establish a practical defect in the mapped output; no replacement is adopted.

## THM-12 — Non-Coercive Economy Fairness Invariant
- **Statement**: Let $B(\text{seed}, \text{mode})$ be the board generation function and $T(s, c)$ the transition reducer. Because neither $B$ nor $T$ accepts ad-consent, ad-impression, or purchase-entitlement state as inputs, $P(\text{clear} \mid \text{ad-declined}) \equiv P(\text{clear} \mid \text{ad-accepted})$ holds identically by structural non-interference.
