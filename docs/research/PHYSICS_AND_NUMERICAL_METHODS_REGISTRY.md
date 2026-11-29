# ARROW ATLAS — PHYSICS & NUMERICAL METHODS REGISTRY

Covers analytical kinematics, differential equations, numerical integration stability, arc-length quadrature, and deterministic decoupling of simulation from frame rate.

---

## 1. Frame-Rate Independence & Determinism Contract

- **Core Invariant**: Every command (`attempt`, `rotate`, `reverse`, `undo`, `restart`) commits synchronously in the discrete integer engine (`Board.kt`/`Session.kt` or `engine.js`/`mechanics.js`) **before** any visual animation starts.
- **Consequence**: Escape flights, recoil oscillations, particle bursts, and camera inertia are strictly read-only projections of committed state (`t_elapsed = now - start`). Dropping frames from 120 Hz to 15 Hz can never alter board state, collision outcomes, life counts, or replay digests.

---

## 2. Investigated Mathematical Physics & Numerical Methods

### `PHY-01` — Escape Flight Kinematics (`game.js:startFlight`)
- **Problem**: Smoothly accelerate an escaping arrow along its extended polyline off-screen in $T = 360\text{ ms}$ without an abrupt jerk spike at launch or sluggish terminal deceleration.
- **Benchmarked Trajectories (`EXP-06A`)**:

| Curve $s(u),\; u \in [0, 1]$ | $s'(0)$ | $s''(0)$ | $s'(1)$ | $s''(1)$ | $\int_0^1 (s''')^2 du$ | Endpoint contract / decision |
|---|---:|---:|---:|---:|---:|---|
| Current quadratic $u^2$ | `0` | `2` | `2` | `2` | `0` on the open interval | Acceleration jumps when joined to rest and constant-speed motion; its distributional jerk has no finite $L^2$ energy. Replaced. |
| Cubic ease-in $u^3$ | `0` | `0` | `3` | `6` | `36` | Ends at a different speed and with nonzero acceleration. Not a like-for-like comparison. |
| **Quartic $2u^3 - u^4$** | **`0`** | **`0`** | **`2`** | **`0`** | **`48`** | **Matches rest at launch and constant-speed exit through acceleration; adopted for these boundary conditions.** |
| Flash–Hogan (1985) $10u^3 - 15u^4 + 6u^5$ | `0` | `0` | `0` | `0` | `720` | Rest-to-rest minimum-jerk curve; zero terminal speed is unsuitable for the off-screen exit. |

These are normalized-time analytic values. With travel distance $D$ and duration $T$, physical jerk energy is multiplied by $D^2/T^5$. The prior `-92.4%` claim (`625.00 -> 47.73`) is not a valid invariant energy reduction: its finite-difference result changes from `27.5%` at `N=100` to `92.4%` at `N=1000` and `99.2%` at `N=10000`, because the quadratic's endpoint acceleration jumps are sampled as increasingly large finite jerk. Analytically, its open-interval jerk energy is zero but its joined trajectory has impulsive endpoint jerk, so no finite continuous $L^2$ comparison exists. See [R002 motion results](../../research/r002/results_r002_06_motion.json) and [the reproducible verification script](../../research/r002/r002_06_motion.cjs).

- **Adopted Formula**: `const ease = frac * frac * frac * (2 - frac);` in [`app/src/main/assets/game.js`](../../app/src/main/assets/game.js).

### `PHY-02` — Blocked-Arrow Recoil: Exact Analytical Damped Spring-Damper vs Numerical Integrators
- **Governing ODE**: $\ddot{x} + 2\zeta\omega_n \dot{x} + \omega_n^2 x = 0$, $x(0) = 0, \dot{x}(0) = v_0$ with underdamped tactile parameters $\zeta = 0.55$, $\omega_n = 34\text{ rad/s}$ ($\omega_d = \omega_n\sqrt{1-\zeta^2} \approx 28.40\text{ rad/s}$, first peak at $t_p \approx 34.8\text{ ms}$, realistic `-12.6%` overshoot trough at $t_2 \approx 145.4\text{ ms}$).
- **Integrator Stability Benchmark (`EXP-06B`, $v_0 = 320, T = 240\text{ ms}$)**:

| Frame Rate | $\Delta t$ (ms) | Explicit Euler Max Error (px) | Symplectic Euler Max Error (px) | Classical RK4 Max Error (px) | **Exact Analytical Solution Error (px)** |
|---:|---:|---:|---:|---:|---:|
| `120 FPS` | `8.33` | `1.0100` | `1.4567` | `0.000364` | **`0.000000`** |
| `60 FPS` | `16.67` | `2.5959` | `2.8922` | `0.007235` | **`0.000000`** |
| `30 FPS` | `33.33` | `11.5585` | `7.5336` | `0.157042` | **`0.000000`** |
| `15 FPS` (mobile lag spike) | `66.67` | **`74.0762` (unstable)** | **`6224.2183` (blowup!)** | `4.496829` | **`0.000000`** |

- **Decision**: **Rejected** discrete Euler/RK4 stepping in UI; **Adopted** exact normalized analytical spring-damper curve into `@keyframes recoil-nudge` (`0.22s linear` across 7 exact analytical control stops in [`app/src/main/assets/style.css`](../../app/src/main/assets/style.css)), delivering GPU-composited zero-RAF recoil that is 100% frame-rate independent and automatically suppressed under `prefers-reduced-motion: reduce`.

### `PHY-03` — Arc-Length Parameterization & Quadratic Bézier Corner Quadrature (`touch.js`)
- **Problem**: `Touch.prepareTravel` samples a constant-length moving window along the unrounded polyline while `Touch.roundedPolyline` cuts each 90° bend with a quadratic Bézier curve of radius $r = 7.5$ SVG units.
- **Exact Analytical Derivation vs 8-Point Gauss-Legendre Quadrature (`EXP-06C`)**:
  - Closed-form arc length: $L(r) = r\left(1 + \frac{\ln(1+\sqrt{2})}{\sqrt{2}}\right) = 12.174189$ units.
  - 8-point Gauss-Legendre numerical quadrature: $12.174190$ units (agreement: `2.2e-7`).
  - Deficit vs sharp corner ($2r = 15.0$): `2.8258` SVG units per 90° bend (`5.05%` apparent length contraction on a 2-cell L-arrow during bend traversal).
- **Decision**: Documented accurately; retained fast $O(\log P)$ polyline parameterization because `5.05%` over a `360 ms` exit is sub-perceptual while avoiding per-frame Bézier arc-length inversion cost.

### `PHY-04` — Coordinate Transformations & Anchor-Preserving Pinch-Zoom (`game.js`)
- **Contract**: `local(x, y)` applies exact $3\times 3$ affine inverse `svg.getScreenCTM().inverse()`, and `transformAnchor(p, x, y, z)` enforces fixed-point preservation $T_{\text{after}}^{-1}(x, y) = p$ clamped within bounded pan limits $\pm \frac{\text{span}}{2}(1 - 1/z)$ for $z \in [1.0, 3.5]$.
- **Verification**: Verified under multi-touch pinch & viewport resize in `tools/browser-test.cjs` (`PASS`).

### `PHY-05` — Runtime Performance Measurements
- **Headless Edge-Chromium (`tools/bench-render.cjs`)**:
  - `drawBoardMs` p50 = `0.2–0.3 ms`, p95 = `0.3–1.9 ms` across `5x5` through `48x48` (`1,152` arrows).
  - `rafFrameMs` p50 = `16.7 ms`, p99 = `16.8 ms` (zero dropped 60 Hz frames during multi-flight animation).
- **Android Runtime Measurement Status**: Fresh `app-debug.apk` (`1,289,635` bytes) built cleanly; physical Galaxy A54 (`RZCW41A3NVZ`) disconnected prior to `adb install` (`BLK-ANDROID-HW`). Real hardware `dumpsys gfxinfo` remains open until USB device re-attachment.
