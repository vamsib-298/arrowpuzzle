# Arrow Atlas

An original offline-first Android arrow puzzle (`v0.1.0`, `versionCode=1`). Built with Gradle 8.14.8, AGP 8.11.1, Kotlin 2.2.20, JDK 21, and Android SDK 36. Android gameplay executes the pure Kotlin `:engine` module (`Board.kt`, `Session.kt`, `Mechanics.kt`, `SpatialOccupancyIndex`, `IncrementalGraph`) bridged via `MainActivity` / `PuzzleBridge` to an isolated local WebView renderer (`https://game.arrowatlas.invalid/`).

Modes: **Classic (3 lives, 1,000 packaged boards, then [offline generated puzzles](docs/research/INFINITE_PROGRESSION_ARCHITECTURE.md))**, **Zen**, **Daily (UTC)**, **Adaptive Endless**, **Flow**, **Expert (up to 24×24 with interactive minimap)**, **Silhouettes (9 shapes)**, **Adventure (`rules=2`: locks, links, rotations, reversals, portals, gates)**, **Time Attack**, **Mastermind**, **Custom Text Glyph Puzzles**, **Puzzle Studio & Editor** (including **First-Divergence Replay Debugger** & **Gen Lab**), **Achievements**, and **Local Sandbox Shop / Online Compliance Views**.

[Independent Audit 002](docs/reports/INDEPENDENT_AUDIT_002.md) · [Final Audit Packet](docs/reports/FINAL_AUDIT_PACKET.md) · [Remaining Work](docs/reports/REMAINING_WORK.md) · [Artifacts](docs/release/ARTIFACTS.md) · [Architecture](docs/architecture/KOTLIN-SLICE.md) · [Play Policy Checklist](docs/release/PLAY_POLICY_CHECKLIST.md)

**V5 investigation:** [Product inventory and measured baseline](docs/research/PRODUCT_SIMPLIFICATION_REPORT.md) · [Competitor evidence](docs/research/COMPETITOR_BLACKBOX_RESEARCH.md) · [Release gates, screenshots and artifact hashes](docs/reports/V5_RELEASE_READINESS.md). These are investigation results, not a V5 release.

**V6 competitive source research & surgical fixes:** [Competitive source audit](docs/research/COMPETITIVE_SOURCE_AUDIT.md) · [Advantage matrix](docs/research/COMPETITIVE_ADVANTAGE_MATRIX.md) · [Android emulator evidence](docs/reports/ACTUAL_ANDROID_EVIDENCE.md) · [V6 release readiness](docs/reports/V6_RELEASE_READINESS.md).

| Verification / Benchmark Suite | Command from project root |
|---|---|
| Geometry, Row/Col & Incremental DAG, `rules=2`, and 1,000 witnesses | `.\gradlew.bat :engine:test --offline` |
| 100,000-seed Kotlin/JS equivalence sweep | `.\gradlew.bat :engine:seedTest --offline` |
| Unit & Stage 02–07 Node/Chromium test suites (`test-*.cjs`) | `node --test tools/test-*.cjs` |
| 100,000-seed property & differential stress | `node tools/stress.cjs 100000` |
| 7-category matrix, 1M transitions, 350 metamorphic, 7/7 mutation kills | `node tools/audit-suite.cjs 50` |
| Occupancy & Incremental DAG speedup benchmark | `node tools/bench-stage02.cjs` |
| Render culling, WAV/AudioFocus, & 120-puzzle soak benchmarks | `node tools/bench-render.cjs` & `node tools/stage08-benchmarks.cjs` |
| 1,000-level quality, mobile usability & grouped CV difficulty eval | `node tools/audit-quality-1000.cjs`, `node tools/audit-usability.cjs`, `node tools/evaluate-difficulty.cjs` |
| Full Chromium E2E suites | `node tools/browser-test.cjs` & `node tools/browser-extended-test.cjs` |
| Android lifecycle E2E & `SliceTest` (emulator) | `powershell -ExecutionPolicy Bypass -File tools/android-e2e.ps1` & `SliceTest` |
