# Google Play Store Listing Draft — Arrow Atlas

## App Identity
- **App Name**: Arrow Atlas
- **Package ID**: `studio.arrowpuzzle.game`
- **Version**: `0.1.0` (`versionCode: 1`)
- **Category**: Puzzle
- **Monetization / Network**: 100% offline playable; optional local/sandbox supporter entitlements only (no active live telemetry, ads SDK, or real-money billing in v0.1.0).

## Short Description (78 / 80 chars)
Untangle directional arrows across 1,000 certified offline logic puzzles.

## Full Description
Arrow Atlas is a clean, thoughtfully engineered spatial logic puzzle about finding clear exit paths without guessing.

Every arrow points toward an orthogonal direction past its tip. If every grid square along that exit line is free, tap the arrow to watch it escape and open the board for blocked neighbors.

### Features Verified in v0.1.0
- **1,000 Certified Hand-Verified & Procedurally Generated Classic Boards**: Every included puzzle is verified solvable end-to-end by an independent Kotlin solver and replay verifier.
- **Educational Hint System**: Explains *why* an arrow is clear to exit and which trapped arrow it unlocks next.
- **Multiple Distinct Play Modes**:
  - **Classic (3 Lives)** & **Zen (Unlimited Lives)** across 1,000 ordered boards.
  - **Daily Challenge**: Deterministic UTC calendar challenge.
  - **Adaptive Endless**, **Flow**, **Time Attack**, **Mastermind**, and **Silhouettes**.
  - **Expert Mode**: Large deep-chain grids (12×12 up to 24×24) with an interactive overview minimap for instant pan navigation.
  - **Adventure Chapters**: Rules v2 spatial puzzles combining locks & keys, linked groups, 90° rotating arrows, two-way reversals, portals, and gates.
- **Interactive Puzzle Studio**:
  - Visual grid puzzle painter with live validation.
  - Custom Text-Glyph Puzzle generator (1–8 characters).
  - Dependency Graph Inspector, Generator Batch Lab, and First-Divergence Replay Debugger.
- **Accessibility & Comfort**: Six curated high-contrast/palette themes (Paper, Night, High Contrast, Neon, Pastel, Nature), scalable UI typography (`Normal`, `Large`, `Extra Large`), thicker arrow strokes, enlarged tap hitboxes, reduced-motion mode, Web Audio synthesis with bundled CC0 soundscapes + Android AudioFocus support, keyboard/TalkBack board navigation, and optional device haptics.
- **Private & Reliable Offline Storage**: Dual-slot atomic saves (`localStorage` mirror + checksum verification) protect your progress across restarts and interruptions.

## Storefront Visual Assets (`docs/release/`)
- `docs/release/feature-graphic.svg` & `feature-graphic.png` (1024×500)
- `docs/release/store-icon.svg` & `store-icon.png` (512×512)
