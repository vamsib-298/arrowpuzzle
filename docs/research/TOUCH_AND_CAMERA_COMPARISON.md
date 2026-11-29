# Touch Precision & Camera Comparison Report (C006-05)

- **Raw output:** [`research/v6/results_touch_motion.json`](../../research/v6/results_touch_motion.json)
- **Harness:** `node research\v6\bench_touch_motion.cjs` — 100 stratified Arrow Atlas catalog levels (indices `0..990` step `10`), `13,416` Gaussian-jittered taps ($\sigma = 5.5\text{ CSS px}$, 4 arrowhead + 4 midpoint taps per arrow) across 3 viewports (`320w`, `390w`, `800w`).
- **Epistemic boundary:** Synthetic Gaussian tap simulation on initial board states, **not** human finger calibration. Validating real human error rates requires consented playtesting (`P08-T04`).

## 1. Source-Verified Touch & Camera Comparison

| Mechanism | Skein (`ab05eb29`, `InputHandler.kt` & `TransformationState.kt`) | Arrow Atlas (`43e5bc3`, `touch.js` & `game.js`) |
|---|---|---|
| **Coordinate Transform** | Inverse Compose `graphicsLayer` around center (`scale`, `offsetX`, `offsetY`) | Exact SVG `getScreenCTM().inverse()` matrix transform |
| **Target Geometry** | Single point per snake: `head + (0.5, 0.5) + 0.3 * headDirection` (body segments ignored!) | Full arrow polyline (`polyDistance`) + filled arrowhead triangle (`triangleDistance`, `headBias = 0.84`) |
| **Candidate Search** | Linear scan over all snakes (`snakes.map`), radius `1.3` grid cells (scale-unaware in screen CSS px) | Spatial grid bucket index (`Touch.buildIndex`), viewport-scaled CSS tolerance (`12.5..18 px` assist / `8.5..11 px` standard) |
| **Ranking Rule** | **`compareBy({ isObstructed }, { distSq })`** — **legality-first**! Silently selects a farther unobstructed snake over a closer blocked snake within `1.3` cells | **Pure geometry**, strictly independent of move legality; engine checks legality only *after* target selection |
| **Ambiguity Protection** | None | Explicit margin (`3.0..4.8 CSS px`) returns `-2` (safe prompt to zoom; **never deducts a life**) |
| **Camera Bounds & Zoom** | `scale` `0.2f..6f`, **no pan clamping** (`offsetX += pan.x`), floating Reset View button | `z` `1.0..3.5`, midpoint-anchored pinch zoom, bounded pan clamping, interactive zoomed minimap, 120 ms post-pan settle guard |
| **Gesture Cancellation & Rapid Taps** | Compose `detectTapGestures` / `detectTransformGestures`; `isEntryAnimating` locks taps up to 1.5 s | `pointercancel`/`lostpointercapture` cleanup, 7 px drag-cancel, 300 ms / 8 px accidental double-tap filter |

## 2. Synthetic Benchmark Results (`13,416` Taps per Viewport; `8,136` Intended Blocked)

| Viewport | Picker Model | Correct Selection | Wrong Selection | Safe Ambiguity Reject (`0` life loss) | Missed (`-1`) | Blocked Taps Silently Hijacked to Legal Arrow |
|---|---|---:|---:|---:|---:|---:|
| **`320w`** | Skein legality-first model (`r=1.3`) | `67.06%` | `13.33%` | `0.00%` | `19.61%` | **`610 / 8,136` (`7.50%`)** |
| | Head-center pure geometry (`r=1.3`) | `69.40%` | `10.99%` | `0.00%` | `19.61%` | `0` (pure geometry) |
| | **Arrow Atlas `Touch.pickIndexed`** | **`96.85%`** | **`0.87%`** (`0.56%` life cost) | `1.44%` | `0.83%` | **`0`** |
| **`390w`** | Skein legality-first model (`r=1.3`) | `67.06%` | `13.69%` | `0.00%` | `19.25%` | **`624 / 8,136` (`7.67%`)** |
| | Head-center pure geometry (`r=1.3`) | `69.56%` | `11.20%` | `0.00%` | `19.25%` | `0` |
| | **Arrow Atlas `Touch.pickIndexed`** | **`98.98%`** | **`0.16%`** (`0.10%` life cost) | `0.69%` | `0.18%` | **`0`** |
| **`800w`** | Skein legality-first model (`r=1.3`) | `67.00%` | `13.97%` | `0.00%` | `19.03%` | **`660 / 8,136` (`8.11%`)** |
| | Head-center pure geometry (`r=1.3`) | `69.75%` | `11.22%` | `0.00%` | `19.03%` | `0` |
| | **Arrow Atlas `Touch.pickIndexed`** | **`99.84%`** | **`0.01%`** (`0.01%` life cost) | `0.01%` | `0.14%` | **`0`** |

## 3. Conclusion

- Skein's legality-first selection rule (`InputHandler.kt:42`) hijacked **`7.50%–8.11%`** of intended blocked taps into removing a *different, farther* unobstructed arrow — effectively leaking legality through touch selection.
- Head-only hit testing misses ~`19%` of body taps on bent arrows (whereas players naturally tap shafts as well as tips).
- **Decision:** Strictly **reject** legality-first ranking. Retain Arrow Atlas's pure-geometry `Touch.pickIndexed` + safe ambiguity rejection + bounded pinch/pan camera.
