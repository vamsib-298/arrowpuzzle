# G07-CVD — Perceptual colour science and colour-vision-deficiency audit of the six themes

Agent: G07-CVD. Production files were read-only and none were modified. I ran no state-changing git commands.
Artefacts:
- `research\r002\r002_07_cvd.cjs` (script)
- `research\r002\results_r002_07_cvd.json` (all numbers)
- `research\r002\evidence\cvd\` (54 simulated PNGs and cached sources)

## Question

Can players with normal vision, protanopia, deuteranopia or tritanopia tell apart every semantic colour that the Arrow Atlas board relies on? The six themes are listed in `app\src\main\assets\game.js:17` (light, night, contrast, neon, pastel, nature).

Where two colours are hard to tell apart, is there a cue that does not depend on colour?

Do any theme colours fall outside sRGB, or use CSS `oklch()` or `color-mix()` that would need gamut mapping in Android WebView?

## Method

1. **Colour extraction.** Every theme variable is a `#rrggbb` hex literal in `style.css:5-10` (light = `body` at L5, night L6, contrast L7, neon L8, pastel L9, nature L10).
   - Semantic roles map to SVG classes in `style.css:78-94` and to where `game.js` emits them.
   - The script holds each role's file:line and re-checks it against the current source with `ev()`: **80 evidence checks, 0 mismatches**.
   - The audit read the **working-tree** contents of `style.css` and `game.js`, and `git status` shows both as already modified by other owners. Line numbers therefore refer to the working tree, not HEAD. I did not edit any production file.

   | Role | Source |
   |---|---|
   | Board background `--card` | style.css:32 |
   | Page background `--bg` | style.css:5 |
   | Normal arrow `--ink` | style.css:78; game.js:669 |
   | Locked arrow (`--ink` at opacity .58, dash 3 3) | style.css:79; game.js:674 |
   | Selected arrow `--ok` | style.css:80; game.js:672 |
   | Preview (`--accent` plus glow) | style.css:81 |
   | Hint or blocker signal (`--accent`, dash 6 2) | style.css:82; game.js:670, 935, 1507 |
   | Breakthrough (`--ok` plus glow) | style.css:83 |
   | Dot grid `--line` | style.css:85 |
   | Portal ring `--accent` | style.css:87 |
   | Gate box (fill `--tint`, stroke `--warn`) | style.css:88 |
   | Glyphs `--accent` | style.css:89 |
   | Ray guide (`--accent` at .75) | style.css:90 |
   | Progress bar (fill `--accent`, track `--line`) | style.css:30-31 |
   | Minimap arrows (`--ink` at .72) | style.css:36 |
   | Text and buttons | style.css:5, 13-14, 24, 26, 42, 50, 63, 66 |

   - Removed arrows use the `.ink` ghost class (game.js:891).
   - Key arrows (locks and gates) have no colour of their own.
   - `--warn` is used only for the gate stroke.
   - Badges (game.js:685-689): `!` for mark, `L` for locked, `↻` for rotating, `⇄` for reversible.

2. **Colour maths.**
   - Conversion path: sRGB → linear (WCAG/IEC piecewise curve, 0.04045) → CIE XYZ (D65, full-precision sRGB matrix, white = M·[1,1,1]) → CIELAB.
   - OKLab and OKLCH follow Ottosson 2020. That source is a web article and **not peer reviewed**.
   - ΔE00 is CIEDE2000 (Sharma, Wu & Dalal 2005) with kL = kC = kH = 1.
   - Contrast ratio uses the WCAG 2.2 relative-luminance formula.
   - Alpha compositing is assumed to happen on 8-bit gamma-encoded sRGB. I checked this assumption on real pixels in Part 2.

3. **Validation.** I ran these checks before using any number:
   - **CIEDE2000** against Sharma's 34 published test pairs (`evidence\cvd\ciede2000testdata.txt`).
   - **OKLab** against Ottosson's XYZ→OKLab table.
   - **CIELAB** and **WCAG** with known-value checks.

4. **CVD simulation.** All simulations are applied in linear RGB, then clamped to [0,1] and rounded to 8 bits for PNGs.
   - **Machado, Oliveira & Fernandes 2009**, severity 1.0, for protan, deutan and tritan. The matrices are from Table 1 on the authors' project page and match the script.
   - **Brettel, Viénot & Mollon 1997**, for protan, deutan and tritan. It uses two half-planes, selected by the sign of the dot product with the separation-plane normal.
   - **Viénot, Brettel & Mollon 1999**, for protan and deutan.
   - The Brettel and Viénot parameters are the values precomputed in libDaltonLens (public domain; `evidence\cvd\libDaltonLens.c.txt`). I did not derive them from the papers myself.

5. **Thresholds.**
   - For state pairs on thin 3.5-4.8 px strokes I use ΔE00 < 5 = "poor" and < 10 = "weak". This is an **engineering heuristic, not a cited standard**. Szafir 2018 shows that the noticeable difference grows as marks get smaller, but I did not fit its model.
   - WCAG 2.2 limits are normative: 4.5:1 for text (SC 1.4.3) and 3:1 for non-text UI (SC 1.4.11).
   - SC 1.4.1 (Use of Color) is the criterion for "colour is the only cue".

6. **Non-colour cue check.**
   - For every flagged pair, the script records the cues in the code: dash pattern, badge, glyph, shape, status text, disabled button.
   - It also records whether there is a cue **on the arrow itself**.
   - A selectable-arrow audit of the shipped adventure levels counts the levels where two selectable arrows carry the same badge.

7. **Part 2 (real pixels).** G07-THEMES wrote `.work\swarm\THEMES_DONE`, which was already present at 18:35 IST.
   - All 73 PNGs in `research\r002\evidence\themes\` (1082x2402, RGB8) were decoded with my own zlib/PNG codec (no new dependencies). A round-trip of the codec was byte-equal.
   - Each unique colour was assigned to the nearest theme-palette entry by ΔE00. "Core" pixels are those within ΔE00 ≤ 3 of their entry.
   - For each class, the measured mode colour was compared with the predicted colour.
   - Every simulation was applied to every pixel. Then the script compared class modes (ΔE00 and contrast ratio) and computed confusion: the share of class-A core pixels whose simulated colour is nearer to another class's simulated mode.
   - Simulated PNGs (Machado protan, deutan and tritan) were saved for the inputs named `*classic-hint`, `*classic-blocked` and `*adventure-selected`: 18 inputs × 3 = **54 PNGs**.

8. **Gamut.**
   - Scanned `app\src\main\assets\*.{css,html,js}` for `oklch(`, `oklab(`, `lab(`, `lch(`, `color-mix(` and `color(`.
   - Round-tripped every theme colour through OKLab and checked the result stays inside the sRGB cube.

## Commands run

| # | Command | Exit | Runtime | Note |
|---|---|---|---|---|
| 1 | `curl.exe` downloads of the Sharma test data, libDaltonLens.c, Ottosson's OKLab article, WCAG 2.2, and Crossref `api.crossref.org/works/<doi>` for 5 DOIs | 0 | a few seconds each | Cached in `research\r002\evidence\cvd\`. `web_fetch` hit proxy errors on GitHub and github.io, so I used curl. |
| 2 | `node research\r002\r002_07_cvd.cjs` (development runs while the script only had Part 1) | 0 | ~6 s | The first runs reported 3 evidence-line mismatches (943, 668, 598). I fixed them in my script, not in production. The final run had 0 mismatches. |
| 3 | PNG codec smoke test (inline `node`, one THEMES PNG) | 0 | <5 s | Decode and re-encode was byte-equal. Real pixels matched the predicted `--card` #191e31 and `--bg` #101321 exactly. I did not keep the exact inline command text. |
| 4 | `node .work\swarm\slot.cjs cpu --tag G07-CVD -- node research\r002\r002_07_cvd.cjs` | 0 | 217.5 s run + 368 s queue wait | Log: `.work\swarm\logs\cpu-G07-CVD-2026-11-28T13-16-25-085Z.log`. Wrote the JSON and 54 PNGs. |
| 5 | Inline `node -` reads of `results_r002_07_cvd.json` to build the tables below | 0 | <2 s each | Read-only. |

## Key output (quoted from the slot log)

```
validation: {"ciede2000":true,"maxErr":0.00004949897727168917,"pairs":34,"oklab":true,"oklabErr":0.0003974199599194872,"lab":true,"wcag":true}
evidence checks: 80 mismatches: 0
selectable audit: {"levels":9,"twoPlus":1,"twoPlusSameBadge":0}
gamut: modern colour fn hits = 0 allInGamut = true maxOklabRoundTripErr = 2.61e-7
  S1 arrowSelected~arrowNormal dE00 n=22.059 minCVD=5.887(machado_tritan) LOW-dE-COLOUR-ONLY        [neon]
  S10 portalRing~gateStroke dE00 n=0 minCVD=0(machado_protan) low-dE-but-has-non-colour-cue        [contrast]
  S11 dotGrid~arrowNormal dE00 n=2.963 minCVD=2.963(machado_protan) low-dE-but-has-non-colour-cue  [contrast]
  U2 cr=2.933 minSim=2.411 need 3 FAIL-WCAG-normal                                                 [night]
  U2 cr=2.02 minSim=1.549 need 3 FAIL-WCAG-normal                                                  [contrast]
wrote research\r002\results_r002_07_cvd.json in 216556 ms
[slot] exit=0 seconds=217.5
```

In the log the theme names are printed as section headers (`== neon`). I added the bracketed theme names above for readability.

Real-pixel line for neon-adventure-selected, ink vs ok, from the JSON (`part2.inputs[].classPairs`):

```
{"a":"ink","b":"ok","per":{"normal":{"dE00":22.059,"cr":1.238},"machado_tritan":{"dE00":5.982,"cr":1.198},"brettel_tritan":{"dE00":7.912,"cr":1.229}, ...},"dE00minCVD":5.982,"crMin":1.198}
```

## Results

### Validation

- **CIEDE2000:** all 34 of Sharma's pairs pass. Maximum absolute error is 4.95e-5, against the 4-decimal precision of the published data.
- **OKLab:** matches Ottosson's table to within 4.0e-4. That table is printed to 3 decimals.
- **CIELAB and WCAG:** the known-value checks pass.

### Palette (hex from style.css:5-10)

| Theme | card | ink | ok (selected) | accent (hint/preview) | locked (ink .58 over card) |
|---|---|---|---|---|---|
| light | #fffef8 | #193f36 | #0f6a8b | #b8431e | #7a8f87 |
| night | #203a33 | #fbf3d9 | #5cd8f0 | #ff9866 | #9fa593 |
| contrast | #ffffff | #000000 | #004f8c | #8a1c00 | #6b6b6b |
| neon | #191e31 | #99ffda | #6be5ff | #ffa4df | #63a093 |
| pastel | #fffaff | #3b2442 | #0d688a | #b3421a | #8d7e91 |
| nature | #f9fbef | #1b381f | #0d6782 | #b54316 | #788a76 |

The full CIELAB and OKLab/OKLCH values per role are in `part1.themes[theme].colours`.

### State pairs (ΔE00, palette-predicted)

"min CVD" is the lowest value across all 8 simulations.

| Pair | light | night | contrast | neon | pastel | nature |
|---|---|---|---|---|---|---|
| S1/S4 selected or breakthrough vs normal | 23.2 / min 16.6 | 29.9 / 25.4 | 30.4 / 28.5 | **22.1 / min 5.89 (Machado tritan)** | 35.4 / 17.3 | 29.4 / 18.7 |
| S2 hint/blocker vs normal | 45.4 / 18.9 | 27.8 / 19.1 | 32.7 / 23.2 | 46.7 / 16.4 | 37.4 / 28.1 | 46.0 / 15.4 |
| S5 locked vs normal | 30.6 / 30.0 | 20.8 / 19.6 | 32.2 / 32.2 | 23.8 / 22.8 | 31.2 / 30.7 | 30.3 / 30.0 |
| S6/S7 hint vs selected | 48.4 / 37.1 | 46.7 / 35.9 | 43.4 / 43.2 | **51.4 / min 7.52 (Brettel deutan)** | 47.7 / 37.8 | 49.1 / 36.2 |
| S10 portal ring vs gate stroke | **3.8 / 3.0** | **5.2 / 2.0** | **0 / 0** (accent = warn = #8a1c00) | **8.3 / 7.4** | **3.4 / 3.1** | **4.0 / 3.5** |
| S11 dot grid vs normal arrow | 58.5 / 55.8 | 45.1 / 42.5 | **2.96 / 2.96** | 54.9 / 50.3 | 64.0 / 63.1 | 60.4 / 59.0 |

S12 (selected vs breakthrough) is 0 in every theme because both use `--ok`. The two states never occur together:
- breakthrough is rules-1 only (game.js:952);
- selection is rules-2 only (game.js:924).

### WCAG contrast

These are all the failures:

| ID | Theme | Pair | Normal | Lowest simulated | Limit | Verdict |
|---|---|---|---|---|---|---|
| U2 | night | progress fill `--accent` vs track `--line` (style.css:30-31) | **2.93** | 2.41 | 3:1 | fails under normal vision |
| U2 | contrast | progress fill vs track | **2.02** | 1.55 | 3:1 | fails under normal vision |
| U2 | nature | progress fill vs track | 3.36 | 2.92 | 3:1 | passes under normal vision; below 3:1 only in simulation |
| T7 | light / pastel / nature | `--bg` text on `--accent` workshop active cell | 4.98 / 5.00 / 4.84 | 4.36 / 4.38 / 4.23 | 4.5:1 | passes under normal vision; below 4.5:1 only in simulation |

Every other O-pair passes in all 6 themes and all 8 simulations: arrow, locked arrow, hint, selected, gate, ray and minimap vs board at 3:1, and glyph at 4.5:1. The other text pairs T1-T6 and U1/U3 also pass.

WCAG does not ask for ratios to hold under CVD simulation. The simulation-only rows are information, not failures.

### Part 2: real pixels (73 PNGs, 0 decode errors)

- **Palette coverage:** core-pixel share is 0.97-0.99 on board screens, 0.71-0.74 on the menu and settings screens (more anti-aliased text), and about 0.26 on the light-family win screens (artwork outside the palette).
- **Arrow vs board, measured ΔE00 (normal / lowest simulated):**

  | Theme | Normal | Lowest simulated |
  |---|---|---|
  | light | 66.86 | 63.16 |
  | night | 67.30 | 64.45 |
  | contrast | 100 | 100 |
  | neon | 85.15 | 80.62 |
  | pastel | 73.67 | 71.49 |
  | nature | 69.93 | 67.00 |

  There is no visibility risk for arrows in any simulation.
- **Real pixels confirm the selected-state result.** On neon-adventure-selected, ink vs ok measures ΔE00 22.06 under normal vision and **5.98 under Machado tritan** (7.91 under Brettel tritan), with contrast ratio ≤ 1.25 in every simulation. This matches the palette prediction (5.887).
  - In `evidence\cvd\neon-adventure-selected__machado_tritan.png` the selected arrow becomes saturated cyan and the others pale mint. They can still be told apart side by side, but the difference is small.
  - Other themes, ink vs ok lowest simulated on real pixels: light 16.8, night 25.6, contrast 28.4, pastel 17.4, nature 18.8.
- **The opacity assumption holds.** Measured mode colours of the composited classes are within ΔE00 0.6-2.9 of the gamma-space alpha prediction. Examples:
  - locked arrow, contrast: #696969 measured vs #6b6b6b predicted, ΔE00 0.77;
  - locked arrow, neon: #63a391 vs #63a093, ΔE00 2.03;
  - minimap, neon: up to 2.84.

  The residual is consistent with anti-aliasing. The selected class (`--ok`) matched exactly.
- **Confusion rates.** Arrow-state classes are 0-1.6 % in all simulations; the worst is ink under Brettel tritan on neon-adventure-selected at 1.57 %. One artefact: minimap ink vs locked arrow reaches 55 % under deutan on neon. Both are ink blended at .72 and .58, they sit in different places on screen, and so this does not matter for play.
- **Gamut.**
  - There are 0 uses of `oklch`, `oklab`, `lab`, `lch`, `color-mix` or `color()` in the shipped assets. All 56 colour literals in style.css are hex, so they are sRGB by definition.
  - The OKLab round-trip maximum error is 2.6e-7, and every colour is in gamut.
  - **No gamut mapping is needed in Android WebView** (minSdk 26, targetSdk 36; app\build.gradle:12-13).
  - I did **not** check which WebView or Chrome versions support `oklch` or `color-mix`, because the app uses neither.

## Failures and negative results

- I did not fetch or read the Brettel 1997 and Viénot 1999 papers. Their simulations rely on the libDaltonLens precomputed parameters, and Crossref confirms the bibliographic details only.
- I did not fit Szafir 2018's size-dependent ΔE model. The 5/10 thresholds are a heuristic.
- The Sharma test data validated my code, but I did not read the paper's full text.
- The win screens have low palette coverage (~0.26), so their class statistics say little. Only the arrow-vs-board figure is used from them.
- The simulated PNGs cover only Machado and only 3 screen types, to limit disk use. All 9 simulations were computed numerically for all 73 screens.
- I did not test with real CVD observers, so all results come from models.

## Verdict

**NO-CHANGE-NEEDED for gamut and for arrow visibility.** Arrows stand out clearly from the board in every theme and simulation (lowest ΔE00 63, contrast ≥ 3:1), and every colour is plain sRGB hex.

Three low-severity accessibility issues are left open for the owner (production changes are not mine to make):
1. The selected or breakthrough state is shown on the arrow by colour alone. It is weakest in neon under tritanopia (ΔE00 ≈ 5.9).
2. The progress bar is below 3:1 in night and contrast. A text equivalent is present.
3. In the contrast theme, dot grid and arrows differ by ΔE00 2.96. Shape tells them apart.

## Lifecycle stage

**BENCHMARKED.** The palette predictions were measured on 73 real-device screenshots, and the CIEDE2000 and OKLab code was validated against published reference data.

## Findings

| ID | Sev | File:line | Problem | Status | Test |
|---|---|---|---|---|---|
| CVD-F1 | P3 | style.css:80, style.css:83, style.css:8 (neon `--ok` #6be5ff vs `--ink` #99ffda) | The selected and breakthrough states change only the arrow's colour; there is no dash, badge or width change on the arrow (WCAG SC 1.4.1). Neon: ΔE00 22.1 normal, **5.9 Machado tritan** (real pixels 5.98), contrast ratio about 1.2. Mitigations elsewhere: status text "Arrow N selected" (game.js:926), the ↻/⇄ badges (game.js:688-689), the disabled inapplicable mech button (game.js:739-740). No shipped level has two selectable arrows with the same badge (9 rules-2 levels, 1 with two selectable: Clockwork Vault, ↻ + ⇄), but workshop or custom boards could. | open | none (proposal: add a non-colour cue to `.ink.selected`, e.g. a thicker stroke or halo ring) |
| CVD-F2 | P3 | style.css:30-31; style.css:6, style.css:7 | Progress fill `--accent` vs track `--line` is below WCAG 1.4.11 3:1: night 2.93, contrast 2.02. Nature is 3.36, dropping to 2.92 under simulation. A text equivalent exists ("N of M arrows left", game.js:731; `aria-valuenow`, game.js:732), so this is P3. | open | none |
| CVD-F3 | P3 | style.css:7 (`--line` #111111 vs `--ink` #000000), style.css:85 | Contrast theme: dot grid vs arrow is ΔE00 2.96, contrast ratio 1.11, the same under every simulation. Only shape and stroke width tell them apart. | open | none |
| CVD-F4 | info | style.css:87-88; style.css:7 | Portal ring (`--accent`) vs gate stroke (`--warn`) is ΔE00 0-8.3 across themes and 0 in contrast, where accent = warn = #8a1c00. Not a problem: the shape (ring vs box) and the gate label glyphs (style.css:89) tell them apart. | open (no action proposed) | none |
| CVD-F5 | info | style.css:5, 9, 10 (`--bg` on `--accent`, workshop active cell) | T7 passes 4.5:1 under normal vision (4.84-5.00), but drops to 4.23-4.38 in deutan/protan simulation. WCAG does not require ratios under simulation. | open (info) | none |

## Needs other owner

- **Production owner of style.css (CVD-F1).** Consider a non-colour cue for `svg .ink.selected` (style.css:80), such as a larger stroke width, a halo or a different dash. Or move neon `--ok` (style.css:8) further from `--ink` in the tritan direction. A lower-L*, more blue `--ok` would raise the tritan ΔE00; this has not been measured yet.
- **Production owner of style.css (CVD-F2).** Use a darker or lighter `--line`-based track, or an outlined fill, for the progress bar in the night and contrast themes (style.css:6-7, 30-31).
- **G07-THEMES.** Nothing more is needed; the screenshots were fit for purpose.

## Literature used

| Source | Status |
|---|---|
| Sharma G., Wu W., Dalal E.N. (2005). The CIEDE2000 color-difference formula: implementation notes, supplementary test data, and mathematical observations. *Color Research & Application* 30(1):21-30. doi:10.1002/col.20070 (Crossref "issued" 2004; print issue Feb 2005) | **Test data file read and used for validation**; paper bibliographic only |
| Machado G.M., Oliveira M.M., Fernandes L.A.F. (2009). A physiologically-based model for simulation of color vision deficiency. *IEEE TVCG* 15(6):1291-1298. doi:10.1109/TVCG.2009.113 | **Authors' project page read** (severity-1.0 matrices, Table 1); paper bibliographic only |
| Brettel H., Viénot F., Mollon J.D. (1997). Computerized simulation of color appearance for dichromats. *JOSA A* 14(10):2647. doi:10.1364/JOSAA.14.002647 | Bibliographic only (Crossref); parameters from libDaltonLens |
| Viénot F., Brettel H., Mollon J.D. (1999). Digital video colourmaps for checking the legibility of displays by dichromats. *Color Research & Application* 24(4):243-252. doi:10.1002/(SICI)1520-6378(199908)24:4<243::AID-COL5>3.0.CO;2-3 | Bibliographic only (Crossref); parameters from libDaltonLens |
| Burrus N. libDaltonLens.c (public domain), daltonlens.org | **Read** (code; source of the Brettel and Viénot precomputed parameters) |
| Ottosson B. (2020). A perceptual color space for image processing (web article, **not peer reviewed**) | **Read** (matrices and test table) |
| W3C (2023). Web Content Accessibility Guidelines (WCAG) 2.2. https://www.w3.org/TR/WCAG22/ | **Read** (relative luminance, contrast ratio, SC 1.4.1, 1.4.3, 1.4.11) |
| Szafir D.A. (2018). Modeling color difference for visualization design. *IEEE TVCG* 24(1):392-401. doi:10.1109/TVCG.2017.2744359 | Bibliographic only (Crossref); cited for the mark-size argument behind the heuristic thresholds |
