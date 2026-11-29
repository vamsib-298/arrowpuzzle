# ARROW ATLAS — GRAPHICS & COLOR SCIENCE RESEARCH REGISTRY

Covers perceptual color spaces (CIE Lab, CIEDE2000, OKLab/OKLCH), physiological Color Vision Deficiency (CVD) modeling, WCAG 2.1 contrast verification, SVG vector rendering, viewport culling, and procedural silhouette/glyph synthesis.

---

## 1. Perceptual Color Science & CVD Accessibility Audit (`EXP-07` & `EXP-11B`)

- **Methods Verified**:
  1. Exact sRGB gamma linearization -> CIE XYZ (D65) -> CIE $L^*a^*b^*$ -> **CIEDE2000** ($\Delta E_{00}$, Sharma, Wu & Dalal 2005, `LIT-30`).
  2. **OKLab / OKLCH** perceptual lightness/chroma/hue coordinates (Björn Ottosson 2020) for hue rotation without luminance drift.
  3. **WCAG 2.1** relative luminance contrast ratios (`>= 4.5:1` normal text & semantic signals on card, `>= 3.0:1` UI components on tint).
  4. **Machado, Oliveira & Fernandes (2009, `LIT-31`)** physiological severity-1.0 dichromacy matrices in linear RGB for **Protanopia**, **Deuteranopia**, and **Tritanopia**.

### Before vs. After Palette Audit Across All 6 Themes (`app/src/main/assets/style.css`)

| Theme | Before Min WCAG (Text/Card) | After Min WCAG (All Core Pairs) | Before Min CVD `ok` vs `warn` ($\Delta E_{00}$) | After Min CVD `ok` vs `warn` ($\Delta E_{00}$) | Before Min CVD `ink` vs `accent` ($\Delta E_{00}$) | After Min CVD `ink` vs `accent` ($\Delta E_{00}$) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| `light` (Paper) | `>= 4.50` | **`4.75:1`** | `11.12` (Protan) | **`38.80`** (`+249%`) | `>= 12` | **`20.33`** | **`ADOPTED`** |
| `night` | `>= 4.50` | **`5.29:1`** | `11.89` (Protan) | **`36.82`** (`+210%`) | `>= 12` | **`19.11`** | **`ADOPTED`** |
| `contrast` | `>= 4.50` | **`8.41:1`** | `9.12` (Protan) | **`43.84`** (`+381%`) | `>= 12` | **`23.69`** | **`ADOPTED`** |
| `neon` | `>= 4.50` | **`7.45:1`** | `>= 12` | **`16.03`** | `>= 12` | **`16.85`** | **`ADOPTED`** |
| `pastel` | `>= 4.50` | **`5.49:1`** | **`3.79` (Deutan — FAIL)** | **`38.76`** (`+923%`) | `8.24` (Protan) | **`29.92`** | **`ADOPTED`** |
| `nature` | `>= 4.50` | **`5.31:1`** | **`4.80` (Protan — FAIL)** | **`37.24`** (`+676%`) | `6.84` (Protan) | **`16.89`** | **`ADOPTED`** |

- **Scientific Mechanism**: Red-green dichromats (Protanopia/Deuteranopia) collapse the L–M opponent channel, making green `--ok` and rust/rose `--warn` nearly identical (`dE00 = 3.79` in `pastel`, `4.80` in `nature`). Rotating `--ok` into the cool cerulean/teal band engages the intact S-cone blue–yellow opponent channel, increasing dichromatic $\Delta E_{00}$ by **3x–10x** while preserving each theme's aesthetic character and exceeding WCAG 2.1 AA everywhere!
- **Redundant Non-Color Coding Preserved**: Hints and blockers continue to use dashed stroke patterns (`stroke-dasharray: 6 2`) and `!`/`L`/`↻`/`⇄` glyphs in addition to color, so zero gameplay states depend on hue alone.

---

## 2. Vector Rendering, Caching & Viewport Culling (`game.js`, `touch.js`)

| Technique | Implementation | Measured Performance (`tools/bench-render.cjs`) | Notes |
|---|---|---|---|
| Batched static dot-grid single `<path>` | `game.js:ensureStaticGrid` (`M x,y h0.01`) | Eliminates up to `2,304` individual `<circle>` DOM nodes on `48x48` | Static nodes cached per `boardSignature(board)` |
| Per-arrow geometry & bounding-box memoization | `game.js:getArrowGeom` (`shapeCache`) | Avoids recomputing `roundedPolyline` Bézier paths on re-renders | Keyed by `id:rev:turns` |
| Camera frustum culling (`n >= 16` or `z > 1.05`) | `game.js:drawBoard` AABB intersection | `drawBoardMs` p50 = `0.2–0.3 ms`, p95 = `0.3–1.9 ms` even at `48x48` (`1,152` arrows) | Hysteresis pan threshold (`unit` / `0.15` zoom) avoids thrashing |
| Interactive Minimap auto-hide at `100%` zoom | `game.js:updateMinimap` (`cam.z > 1.05`) | Eliminates bottom-right corner occlusion at 1x zoom | Verified visually in Chromium captures |
| Procedural silhouette & 5x7 text-glyph masks | `generator.js:maskCells`, `textToMask` | Implicit polar/algebraic inequalities (`heart`, `star`, `leaf`, `crown`, `butterfly`) + 4-connected isolated-cell pruning | Guarantees every playable cell belongs to a component of size `>= 2` |
