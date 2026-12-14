# ARROW ATLAS — MOBILE USABILITY & TOUCH PRECISION REPORT (`A003-02`)

The December [mobile recheck](QUALITY_RECHECK.md) supersedes the historical catalog counts below. See the [new screen captures](../testing/evidence/audit003/celebrations/) for the revised controls, Cube and Classic layouts.

- **Date**: 28 November 2026
- **Scope**: Diagnostic validation (`A003-02.01`), multi-viewport rendered geometry analysis (`A003-02.02`), touch precision & preview engine (`A003-02.03`), noisy finger heatmap testing (`A003-02.04`), and 1,000-level spacing optimization (`A003-02.05` / `A003-02.06`)

---

## 1. Root Cause Audit of Audit 002's Diagnostic Findings

Audit 002 flagged `559` high-risk boards, `275` zoom-required boards at `390px`, and `avgClutterScore = 0.73` using [`diagnoseUsability`](../../app/src/main/assets/dna.js). Cross-checking the diagnostic formula against live Chromium DOM/SVG measurements across viewports revealed **three concrete causes**:

1. **False-positive density inflation on moderate grids**: The Audit 002 formula `clutterScore = min(1, (count / (n * 1.4)) * 0.55 + (1 - min(1, cellSizePx / 36)) * 0.45)` weighted raw `arrowCount / n` heavily without checking physical occupied-cell fraction or adjacent segment spacing. Example: [`atlas-0319`](../testing/evidence/audit003/usability-baseline/high_falsepos_atlas0319_390w.png) (`9x9`, `17` arrows) had spacious `32.08 CSS px` rendered cell pitch, yet scored `0.742` (`high`).
2. **SVG padding & height cap mismatch vs `(viewportWidthPx - 48) / n`**: Live DOM checks showed `390px` viewports previously rendered `cellCssPx = 49.34px` on `5x5` (`diag` assumed `68.4px`), `25.23px` on `12x12` (`diag` assumed `28.5px`), and `17.91px` on `16x16` (`diag` assumed `21.4px`), because `svg` used `pad = 23`, `main` used `20px` side padding, and `#board` height was capped at `min(48svh, 455px)` (`768px` tablet rendered `70.6px` vs `144px` estimated).
3. **Genuine cramped/occlusion UX defects found visually**:
   - **Minimap occlusion at `100%` zoom**: [`game.js`](../../app/src/main/assets/game.js#L455) previously rendered `#minimap` whenever `board.n >= 12` even at `cam.z === 1`, visually obscuring bottom-right corner arrows on [`atlas-0651`](../testing/evidence/audit003/usability-baseline/high_dense_atlas0651_390w.png) and [`atlas-1000`](../testing/evidence/audit003/usability-baseline/high_expert_atlas1000_390w.png).
   - **Missing touch engine capabilities**: [`touch.js`](../../app/src/main/assets/touch.js) scanned traces linearly, ignored filled arrowhead triangles, used unscaled SVG tolerances, and had no live `pointerdown` preview highlight.

---

## 2. Implemented Engineering Upgrades

1. **Dual Legacy + Device-Aware Diagnostics (`dna.js`)**: Retained the **exact unchanged Audit 002 legacy fields** (`cellSizePx`, `minTipSpacingPx`, `requiresZoomAt390px`, `clutterScore`, `riskBand`) alongside true rendered CSS/device metrics (`device.renderedCellCssPx`, `renderedStrokeCssPx`, `renderedHeadWidthCssPx`, `renderedGapCssPx`, `minTipGapCssPx`, `tightAdjRatio`, `headCrowdingRatio`, `ambiguousTouchRatio`, `minPracticalZoom`, `denseExpertIntent`).
2. **Touch Engine & Visual Stage Upgrades (`touch.js`, `style.css`, `game.js`)**:
   - Added [`Touch.buildIndex`](../../app/src/main/assets/touch.js) spatial cell-bucket index, [`Touch.arrowHeadTriangle`](../../app/src/main/assets/touch.js) / `triangleDistance` filled arrowhead hit-zone scoring, and CSS-scaled [`Touch.pickIndexed`](../../app/src/main/assets/touch.js).
   - Added live `pointerdown` `.preview` highlight (`setPreview`), `380ms` long-press inspection without unintended life loss, `120ms` `panSettleUntil` post-pinch/pan guard, and drag-away cancel (`dist > 7px`).
   - Reduced excess inner SVG padding (`pad = 15`), widened mobile stage bounds (`main` side padding `14px`, `#board` height `min(51svh, 480px)`), and hid `#minimap` at `100%` zoom (`cam.z > 1.05`) so bottom-right corner arrows are unobstructed ([after `atlas-0651`](../testing/evidence/audit003/usability-after/after_atlas0651_390w.png), [after `atlas-1000`](../testing/evidence/audit003/usability-after/after_atlas1000_390w.png)).
3. **1,000-Level Spacing & Curriculum Optimization (`workshop.js`, `tools/optimize-layouts.cjs`, `tools/polish-curriculum.cjs`)**:
   - Added topology-preserving spacer expansion [`Workshop.expandBoard`](../../app/src/main/assets/workshop.js) and [`Workshop.optimizeLayout`](../../app/src/main/assets/workshop.js).
   - Upgraded cramped early/mid boards (`47` expanded + spacious re-optimized boards across `levels 1–1000`) while keeping tutorial `atlas-0001` identical and capping Pinnacle Expert boards at `n <= 15`.

---

## 3. Before vs. After Usability Metrics (`1,000` Levels)

### A. Unchanged Audit 002 Legacy Formula (`390px`)
| Metric | Before (Audit 002) | After (Audit 003) | Change |
|---|---:|---:|---|
| Low-risk levels (`clutter < 0.45`, no zoom) | `59` | **`100`** | `+41` (`100 / 100` in levels `1–100`) |
| Medium-risk levels | `382` | **`650`** | `+268` (`500 / 500` in `101–600`, `150 / 150` in `601–750`) |
| High-risk levels (`clutter >= 0.72` or `< 20px`) | `559` | **`250`** | **`-309` (`-55.3%`)**; strictly Expert `751–1000` |
| `requiresZoomAt390px` | `275` | **`250`** | **`0` in levels `1–750`** (strictly `751–1000`) |
| Average `clutterScore` | `0.730` | **`0.650`** | **`-0.080`** |

### B. Device-Aware Multi-Viewport Geometry (`A003-02.02`, All `1,000` Levels)
Source: [`USABILITY_DIAGNOSTICS.json`](../analytics/USABILITY_DIAGNOSTICS.json) vs [`usability-before-layouts.json`](../testing/evidence/audit003/usability-before-layouts.json).

| Viewport (`width x dpr`) | Before Min Cell | After Min Cell | Before Req. Zoom | After Req. Zoom | After Device Risk (`Low / Med / High`) |
|---|---:|---:|---:|---:|---|
| `320w` (`dpr=2`) | `18.04 CSS px` | **`19.24 CSS px`** | `400` | `532` (tightened pitch threshold) | `196 / 804 / 0` (was `13 High`) |
| `360w` (`dpr=3`) | `20.53 CSS px` | **`21.90 CSS px`** | `150` | **`100`** | `271 / 729 / 0` |
| `390w` (`dpr=3`) | `22.40 CSS px` | **`23.89 CSS px`** | `100` | **`40`** | `356 / 644 / 0` |
| `412w` Emu (`dpr=2.625`) | `23.77 CSS px` | **`25.35 CSS px`** | `50` | **`0`** | `419 / 581 / 0` |
| `480w` (`dpr=2`) | `25.45 CSS px` | **`27.14 CSS px`** | `0` | **`0`** | `495 / 505 / 0` |
| `768w` Tablet (`dpr=2`) | `29.74 CSS px` | **`31.72 CSS px`** | `0` | **`0`** | `611 / 389 / 0` |

> [!NOTE]
> At `390w` under the device-aware metric (`40` boards requiring optional pinch-zoom in `961–1000`), **`0` levels** fall into genuinely cramped unusable layouts (`unusableCrampedCount = 0`), while `464` late levels qualify cleanly as intentional Expert dense zoom showcases (`denseExpertIntentCount = 464`).

---

## 4. Simulated Noisy-Touch Precision Comparison (`A003-02.04`)

Simulated thumb imprecision radii `[4, 8, 11, 14] CSS px` around arrow midpoints and tips via [`tools/audit-touch-heatmap.cjs`](../../tools/audit-touch-heatmap.cjs):

| Cohort / Viewport | Before Intended Hit | After Intended Hit | Before Wrong Arrow | After Wrong Arrow | Before Stage Ambiguity | After Stage Ambiguity |
|---|---:|---:|---:|---:|---:|---:|
| Stratified 200 (`390w`) | `0.9658` | **`0.9904`** | `0.0031` | **`0.0006`** (`-81%`) | `0.0470` | **`0.0241`** (`-49%`) |
| Beginner 100 (`360w`) | `1.0000` | **`0.9998`** | `0.0000` | **`0.0000`** | `0.0045` | **`0.0077`** |
| Expert 100 (`390w`) | `0.9451` | **`0.9819`** | `0.0039` | **`0.0010`** (`-74%`) | `0.0807` | **`0.0410`** (`-49%`) |
| Small Screen 200 (`320w`) | `0.9082` | **`0.9592`** | `0.0172` | **`0.0082`** (`-52%`) | `0.0850` | **`0.0385`** (`-55%`) |

All interactive runtime touch guarantees — live `pointerdown` `.preview` highlight, drag-away cancel with zero life penalty, `380ms` long-press tactile inspection, and hidden minimap at `100%` zoom — passed in headless Chromium (`livePointerdownPreview = true`, `dragCancelLives = 3`, `longPressInspect = true`).
