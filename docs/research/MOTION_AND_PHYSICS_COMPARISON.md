# Motion, Physics & Expressive Feedback Comparison (C006-09 & C006-10)

- **Raw outputs:** [`research/v6/results_touch_motion.json`](../../research/v6/results_touch_motion.json), [`research/r002/results_r002_06_motion.json`](../../research/r002/results_r002_06_motion.json).
- **Correction note:** Per [`V6_PRELIMINARY_EVIDENCE_AUDIT.md`](./V6_PRELIMINARY_EVIDENCE_AUDIT.md), the earlier continuous `92.4%` $L^2$ jerk reduction claim against $u^2$ is **withdrawn** (because piecewise $u^2$ has boundary impulse discontinuities whose finite-difference norm diverges with $N$). All figures below use exact analytic calculus and sample-rate-explicit discrete metrics.

## 1. Escape Flight Kinematics: Skein Cubic $u^3$ vs Arrow Atlas Quartic $2u^3 - u^4$

| Curve $s(u),\, u \in [0, 1]$ | $v(0)$ | $a(0)$ | $v(1)$ | $a(1)$ | $\max |a|$ | Analytic $\int_0^1 (s''')^2 du$ | Endpoint Smoothness |
|---|---:|---:|---:|---:|---:|---:|---|
| **Skein `RemovalAnimator` cubic $u^3$** | `0` | `0` | `3.0` | **`6.0` (abrupt)** | `6.0` | `36` (interior only; jump at $u=1$) | $C^2$ at start, acceleration jump at exit |
| **Arrow Atlas `startFlight` quartic $2u^3 - u^4$** | **`0`** | **`0`** | **`2.0`** | **`0`** | **`3.0`** | **`48`** (exact analytic minimum-jerk for these BCs) | **$C^2$ at BOTH start ($v=a=0$) and exit ($v=2, a=0$)** |

Under discrete 3rd-difference sampling (rest before $u=0$, constant-speed continuation after $u=1$, `r002_06_motion.cjs`), Arrow Atlas's quartic reduces sampled jerk energy vs $u^2$ by **`52.9%` at 60 Hz** and **`74.3%` at 120 Hz** with half the peak acceleration (`3.0` vs `6.0`) of Skein's cubic.

## 2. Frame Synchronization & Job Lifecycle Comparison

| Aspect | Skein (`ab05eb29`) | Arrow Atlas (`43e5bc3`) |
|---|---|---|
| **Clock source during removal** | `RemovalAnimator.kt:33-34` loops `delay(16); elapsed += 16`. Under a 30 FPS frame time (`33.33 ms`), a `360 ms` animation stretches to **`766.6 ms` (`+112.9%` drift)**; at 20 FPS (`50 ms`), **`1,150 ms` (`+219.4%`)**! *(Note: Skein fixed this in `EntryAnimator.kt` via `System.nanoTime()`, but did not fix `RemovalAnimator.kt`.)* | `game.js:startFlight` computes `frac = Math.min(1, (now - f.start) / 360)` from monotonic `performance.now()` on `requestAnimationFrame`. Real duration stays **`~367 ms`** across 120/60/30 FPS. |
| **Cancellation on Restart / Level Switch** | `RemovalAnimator.clear()` only resets `removalProgress = emptyMap()` without cancelling launched coroutines — an in-flight coroutine can still invoke `onComplete(snakeId)` later! | `stopMotion()` calls `cancelAnimationFrame(raf)`, removes every ghost SVG node, clears `flights`, and cancels celebration timers/oscillators cleanly. |
| **Path Geometry & Arc-Length** | Skein shrinks the tail by vertex index (`(body.size - 1) * (1 - p)`) while shifting the head linearly (`moveDist * p`). | Arrow Atlas uses `Touch.prepareTravel(extended)` binary-searched cumulative arc-length parameterization, moving head and tail continuously along the polyline at matched speed. |
| **Collision Recoil** | 3-second red alpha blink (`FlashingRed`); no physical recoil. | Exact closed-form underdamped spring-damper ($\zeta=0.55, \omega_n=34$, `0.0000 px` integration error at any FPS) + non-color dashed blocker outline. |
| **Reduced Motion** | Not implemented (`prefers-reduced-motion` / Android animator scale ignored). | Honors both `book.prefs.reduced` and `@media (prefers-reduced-motion: reduce)`: disables flights, recoil keyframes, region pulses, and confetti while keeping instant state feedback. |

## 3. Expressive Celebrations (C006-10): Procedural Engine vs 86.9 MB Videos

- **Skein:** Bundles **26 MP4 videos (`86.92 MB`, `91.6%` of repository size)** + Konfetti + 10 congratulatory strings (`WinCelebrationScreen.kt`), locking victory transitions for `~5.05 seconds` (`50 + 1000 + 3000 + 1000 ms`) when enabled.
- **Arrow Atlas:** Uses a **`2.8 KB` procedural module (`celebration.js`)** delivering deterministic quarter-milestone (`25/50/75/100%`) confetti bursts and a single-oscillator pentatonic chime synced to actual committed board removals, with instant skippable victory continuation and zero video bloat.
- **Decision:** Keep Arrow Atlas's lightweight procedural celebration & motion system. Do **not** bundle victory MP4 videos or infer player emotions.
