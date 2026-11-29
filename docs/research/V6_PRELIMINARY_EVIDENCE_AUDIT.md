# V6 preliminary evidence audit

**Status:** experiment-model audit with pinned Skein source inspection complete; comparative runtime claims remain unverified.

## Scope and target identity

The local V6 materials in [`research/v6/`](../../research/v6/) contain three comparative harnesses and two result files. Their comments call some alternatives “Skein”, but this report checks what the code itself implements; a label in a harness is not evidence that the implementation matches the competitor.

The target repository was identified as [robmat/arrows_game](https://github.com/robmat/arrows_game), whose README describes “Skein (Android)”. Historical revision `06bf8e3fe2faf9567131e72fde7966fb8eb0e630` and current inspected revision `ab05eb29fbbf996d442d30626c92e47a8d24a829` are pinned. The current source declares GPL-3.0. The source-only findings are recorded in the [reference repository inventory](./REFERENCE_REPOSITORY_INVENTORY.md); they do not establish runtime performance or player outcomes. Do not substitute similarly named mesh/chat projects.

## What the existing V6 harnesses do and do not establish

| Material | Directly supported by its code/output | Not established |
|---|---|---|
| [`bench_generator_solver.cjs`](../../research/v6/bench_generator_solver.cjs) | Times Arrow Atlas generation and an independently written recursive frontier model on selected board dimensions; compares Arrow Atlas Kahn solving with independent repeated-occupancy scans and line-of-sight queries. | It does not execute Skein source. The frontier model does not target `atlasCount`, and runs until its frontier or recursion budget is exhausted. It is not a competitor generator benchmark. There is also a direction-contract flaw: `buildRecursive` excludes cells along `headDir` but permits perpendicular first steps; `addSnake` stores `headDir` regardless, and blocker tracing later trusts that direction. Such a path need not have an exit direction consistent with its first body segment. The model does not pass its paths through `Engine.compile` or an independent path validator. The hand-written `skeinProgression(L)` is an assumed formula, not an extraction from a source contract. Solver timings have no assertion that both methods return the same result. |
| [`bench_touch_motion.cjs`](../../research/v6/bench_touch_motion.cjs) and [`results_touch_motion.json`](../../research/v6/results_touch_motion.json) | Runs a seeded synthetic tap model on 100 selected catalog levels and three viewport sizes. The model generates taps around arrow endpoints/path midpoints with isotropic Gaussian noise ($\sigma=5.5$ CSS px). It measures the current Arrow Atlas selector and two local head-center models. | It does not execute Skein code or establish Skein hit-selection semantics. `skeinPick` is locally implemented with a 1.3-cell radius and optional legal-arrow preference; those choices are assumptions. All arrows are live in the sampled state, so this is not a played-state study. No human finger data or consent-based test is present. Percentages are synthetic outcomes, not validated player error rates. |
| The motion section of [`bench_touch_motion.cjs`](../../research/v6/bench_touch_motion.cjs) | Numerically samples three formulae and computes finite-difference interior derivatives. Its saved values show normalized `l2JerkEnergy` of `35.82` for $u^3$ and `47.28` for $2u^3-u^4$. | The cubic and quartic have different terminal velocity and acceleration; this is not an endpoint-matched comparison. The reported “Skein cubic” is not source-verified. Its quadratic reports zero interior jerk because endpoint impulses are omitted. Fixed-frame “drift” is a toy schedule, not an observed app animation. |
| [`bench_rendering_svg_vs_canvas.cjs`](../../research/v6/bench_rendering_svg_vs_canvas.cjs) and [`results_rendering_svg_vs_canvas.json`](../../research/v6/results_rendering_svg_vs_canvas.json) | Runs Arrow Atlas SVG drawing and a separately handwritten Canvas 2D routine in a headless Chromium WebView emulation; records JavaScript draw-call timings and DOM counts. | The Canvas renderer is not established as Skein's renderer. Timing a draw call does not measure completed paint, input latency, Android frame pacing, or energy. A single headless-browser run is not physical-device evidence and cannot justify replacing production SVG. |

Keep these results as **prototype/model evidence**, not as claims about Skein. The independent solver and renderer models can still inform experiments after contracts and matched inputs are defined.

## Pinned Skein source snapshot (not runtime evidence)

The inspected `ab05eb29…` revision has 13 included project modules and two included builds. Its source inventory describes greedy solvability checking, occupancy-array line-of-sight queries, Compose Canvas rendering, and Room persistence. The historical revision is a single `:app` project; its line-of-sight query scans snake bodies. `GameGenerator`, `SnakeBuilder`, and `GenerationUtils` were compared across the two commits: the code moved into `:domain` and was reformatted, with no algorithmic generation-rule change identified in the source diff. This is not a runtime-equivalence test; details and source links are in the inventory.

Build/test verification is blocked, not passed: `.\gradlew.bat -p .\.work\reference-skein test --no-daemon` exited `1` before project configuration because downloading Gradle 9.9.3 timed out after 10 seconds. The configured `../release-tools` included build is absent locally. No Skein tests executed; Android SDK availability was not verified. Do not describe the source inspection as a build, instrumentation, or device audit.

## Independent motion derivation and the “92.4%” correction

The production flight uses normalized progress $u=\min(1,(t-t_0)/T)$ and
$s(u)=2u^3-u^4$. Its derivatives are:

$$s'(u)=6u^2-4u^3,\quad s''(u)=12u-12u^2,\quad s'''(u)=12-24u.$$

Therefore $(s(0),s(1))=(0,1)$, $(s'(0),s'(1))=(0,2)$, and
$(s''(0),s''(1))=(0,0)$. For displacement $D$ and duration $T$,
$x(t)=D\,s(t/T)$ has $v=(D/T)s'$, $a=(D/T^2)s''$, and
$j=(D/T^3)s'''$. Its normalized analytic jerk energy is
$$\int_0^1 (s'''(u))^2du=\int_0^1(12-24u)^2du=48.$$

Under these endpoint constraints the corresponding minimum-jerk quintic boundary solution reduces to this quartic. It is suitable when the arrow must start at rest and leave at nonzero constant speed with zero acceleration at the exit.

The old claim that the quartic reduced continuous $L^2$ jerk energy by `92.4%` against $u^2$ is **withdrawn**. When $u^2$ is joined to stationary motion before launch and constant-speed motion after exit, its acceleration jumps at both joins. Its ideal jerk includes impulses and has no finite $L^2$ energy. Its analytic jerk is zero only on the open interval; that is not a fair finite-energy comparison.

The old finite-difference calculation demonstrates the artifact directly:

| Intervals $N$ | Quadratic estimate | Quartic estimate | Apparent reduction |
|---:|---:|---:|---:|
| 100 | 62.50 | 45.34 | 27.5% |
| 1,000 | 625.00 | 47.73 | 92.4% |
| 10,000 | 6,250.00 | 47.97 | 99.2% |

These are reproducible from [`r002_06_motion.cjs`](../../research/r002/r002_06_motion.cjs) and already recorded in [`results_r002_06_motion.json`](../../research/r002/results_r002_06_motion.json). A separately executed reproduction of the same finite-difference definition returned the same rounded values. The quadratic boundary estimate grows with grid resolution; the quartic estimate converges to the analytic value `48`.

The existing R002 experiment also samples the same rest-to-constant-speed extension by discrete third differences. It reports `52.9%` lower sampled jerk energy at `60 Hz` and `74.3%` at `120 Hz` for the quartic, under that specific timing/grid definition. These are sample-rate-dependent measurements, not a universal continuous $L^2$ reduction and not human-perception evidence.

The source comment at [`startFlight`](../../app/src/main/assets/game.js) that the quartic starts with zero velocity/acceleration and ends at normalized speed `2` with zero acceleration remains mathematically correct. The corrected adoption rationale is endpoint smoothness, nonzero exit speed, monotonic motion, and elapsed-time sampling—not the withdrawn `92.4%` claim.

## Reproducibility and next evidence gates

- The local Arrow Atlas baseline uses the dirty working tree present at audit start; its per-file hashes are recorded in [V6 Arrow Atlas baseline](./V6_ARROW_ATLAS_BASELINE.md). They identify the measured bytes, but checking out that report's parent commit alone does not recreate the dirty V5 source state.
- The V6 reference source is frozen at the full SHA above. Any new source-backed comparison still needs matched contracts, inputs, outcome assertions, and measurement boundaries.
- Re-run or redesign model benchmarks only after documenting matching board rules, target arrow counts, solver result assertions, hit-selection contracts, and timing boundaries.
- Rendering decisions require matched implementation fidelity plus Android runtime frame/power measurements.
- Touch claims require current source inspection first and consent-based human validation before any claim about player outcomes.
- Do not make a production change from these preliminary comparative results.
