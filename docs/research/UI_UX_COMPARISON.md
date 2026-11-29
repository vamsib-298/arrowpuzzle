# UI/UX Competitive Audit & Visual Comparison (C006-07)

- **Reference visual evidence inspected directly:** All 4 repository screenshots from `robmat/arrows_game@ab05eb29`:
  - `Screenshot_20260827_172837.png` (Home screen: dark olive theme, centered "Skein" + "Level 1", yellow pill "Continue" button, 3-tab bottom bar: locked "Level 20", "Home", "Settings").
  - `Screenshot_20260827_163522.png` (Gameplay Level 1: top bar Back, Restart, 5 red life dots, ad-icon Hint button; thin green progress line; clean 6-arrow board with pulsing `TouchApp` intro hand; bottom-left Reset View & bottom-right Guidance Grid floating buttons).
  - `Screenshot_20260827_172821.png` (Gameplay dense wrench-shaped board: dark red theme, ~70+ closely packed coral arrows, identical minimal chrome).
  - `Screenshot_20260827_163629.png` (Custom Generator screen: Width/Height sliders `20..100`, 5×4 shape icon grid, green "Generate & Start" pill).
- **Arrow Atlas visual evidence inspected directly:**
  - Headless Edge captures at 4 viewports (`320×568`, `390×800`, `800×390`, `800×1280`), failure dialog, and level-1,000 win dialog (`docs/testing/evidence/v5/`).
  - Android `emulator-5554` (`1080×2400`, API 36) captures (`docs/testing/evidence/v6/emulator-*.png`).

## 1. Screen-by-Screen Comparison

| Dimension | Skein (`ab05eb29` Screenshots & Compose Source) | Arrow Atlas (`43e5bc3` Captures & DOM) | Assessment |
|---|---|---|---|
| **Startup & Interaction Cost** | Opens to Home screen (`Continue` / `Play` required = **1 extra tap** before seeing board). | Opens **directly onto the active Classic board** (**0 extra taps** to make a move). | **ARROW_ATLAS_BETTER** (zero-tap entry) |
| **Gameplay Board Ratio & Chrome** | Board fills ~78–82% of screen height. Only 4 top controls (Back, Restart, Lives, Hint) + thin progress bar + 2 bottom floating icons (Reset View, Guidance Lines). Zero text clutter. | Board is `min(51svh, 480px)` (~51% height), surrounded by 10 non-board buttons (Achievements, Settings, Mode dropdown, Family pill, Library, Zoom, Hint, Undo, Pause, How to play, Studio & Editor). On `320×568` (`644 > 568`) and `800×390` (`576 > 390`), toolbar overflows vertically! | **REFERENCE_BETTER** (board dominance & visual calm) |
| **Tutorial / Onboarding** | Auto-pulsing white `TouchApp` hand over a removable snake (`IntroFingerOverlay`) on first level. Clear visually, but automatically reveals a valid move. | Inline non-leaking 1-line lesson text + optional 4-step "How to play" dialog. Respects explicit-hint-only constraint. | **DIFFERENT_TRADEOFF** |
| **Hint UI** | Top-right pill with video-ad icon (`Hint`); resets zoom and flashes snake red for 3 s. Also has a permanent toggleable Guidance Lines overlay (`Grid4x4`). | Bottom toolbar `✧ Hint`; highlights arrow + clear exit ray + explains *why* on 2nd tap. **No automatic guidance lines.** (V6 fixes unsolicited `.breakthrough` highlight & double-counting.) | **ARROW_ATLAS_BETTER** (explicit, educational, non-leaking) |
| **Victory & Retry** | Full-screen MP4 video (5 s fade-in/display/fade-out, unskippable) + Konfetti + auto-return to Home; Game Over dialog puts "Watch Ad (+1 life)" as primary green button and "Restart board" as red text button. | Instant modal with procedural confetti + Next puzzle / Library / Play again. Failure offers Undo, Retry, and Zen (no forced ads). V6 fixes Back-button dismissal stranding on won boards. | **ARROW_ATLAS_BETTER** (fast, fair, zero ad coercion) |
| **Accessibility & Themes** | 6 dark themes (`Color.White` text), no high-contrast light theme, no font-size scale, no keyboard focus order, no `prefers-reduced-motion` support, red-only flash on blocked tap. | 6 WCAG 2.1 AA + Machado-2009 CVD-verified themes (`Paper`, `Night`, `High contrast`, `Neon`, `Pastel`, `Nature`), 3 font scales, thick arrows, larger tap area, keyboard `[`/`]`/`H`/`U`, dashed non-color blocker cue, reduced-motion mode. | **ARROW_ATLAS_BETTER** |
| **Localization** | 15 languages (`values-ar` .. `values-zh`). | English only. | **REFERENCE_BETTER** |

## 2. Original Arrow Atlas V6/V7 UI Simplification Direction (No Asset Copying)

1. Keep Arrow Atlas's **0-tap direct-to-board** launch (do not insert a mandatory splash/home gate).
2. In the upcoming V5-07 UI pass, raise board vertical allocation from `51svh` to `~68–72svh` on portrait phones, collapse secondary modes/Studio/Achievements/Library behind one compact menu drawer, and verify zero vertical toolbar clipping at `320×568` and `800×390`.
3. Keep Arrow Atlas's light `Paper` default, CVD-verified themes, non-color dashed cues, and explicit-only hints — do not copy Skein's dark palette, icons, or 26 celebration videos.
