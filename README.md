# Arrow Atlas
An original offline Android arrow puzzle. Open the project in Android Studio, or run `gradlew.bat :app:assembleDebug` with JDK 21 and Android SDK 36. The build uses Gradle 8.14.8, Android Gradle Plugin 8.11.1 and Kotlin 2.2.20. Android gameplay uses the pure Kotlin `:engine` module with a local WebView renderer. The browser version and content pipeline use the JavaScript rules engine.

Tap an arrow whose exit line is free, pinch to zoom, or use the zoom button. A blocked Classic attempt costs one life. Undo restores the last attempt. Zen has unlimited lives. Daily challenges use UTC. Endless adjusts difficulty between completed boards. Additional modes include Adventure (`rules=2` locks, links, rotations, reversible arrows, portals, toggle gates), Silhouette Shapes (9 silhouettes), Time Attack, Mastermind, Interactive Tutorial, Achievements, and Puzzle Studio & Editor. The Classic library contains 1,000 certified puzzles. Settings include sound, haptics, touch assist, thicker arrows, reduced motion, font scaling, high contrast, privacy toggles, and six themes.

[Android artifacts](docs/release/ARTIFACTS.md) · [Gameplay rules](docs/game-design/RULES.md) · [Architecture](docs/architecture/KOTLIN-SLICE.md) · [Device measurements](docs/benchmarks/SLICE.md) · [Independent Audit 001](docs/reports/INDEPENDENT_AUDIT_001.md) · [Release backlog](docs/release/BACKLOG.md)

| Reproduce | Command from project root |
|---|---|
| Geometry and session rules | `node tools/test-engine.cjs` |
| Kotlin rules, `rules=2`, and all packaged witnesses | `gradlew.bat :engine:test` |
| Compare Kotlin and JavaScript on 100,000 seeds | `gradlew.bat :engine:seedTest` |
| Experimental mechanics fixtures | `node tools/test-mechanics.cjs` |
| Generate and certify packaged levels | `node tools/content.cjs` |
| Property and differential stress | `node tools/stress.cjs 100000` |
| Multidimensional generator, adversarial, 1M invariant, and mutation suite | `node tools/audit-suite.cjs 50` |
| Touch and animation geometry | `node tools/test-touch.cjs` |
| Small-board solver comparison | `node tools/test-lab.cjs` |
| Compare virtual players | `node tools/lab.cjs compare 1000` |
| Inspect a seed, graph, solution and metrics | `node tools/lab.cjs seed 42 2` |
| Inspect a custom board | `node tools/lab.cjs inspect board.json` |
| Browser end-to-end tests | `node tools/browser-test.cjs` |
| Extended Chromium E2E suite (Adventure, Studio, Migration) | `node tools/browser-extended-test.cjs` |

Node 24 was used for testing. Set CHROME_BIN for another installed Chromium path. The browser test starts a loopback-only server and writes evidence under .work. Supported custom board JSON supports `rules=1` and `rules=2`, `n` and `paths`. The lab is a host tool. [Test procedures](docs/testing/SLICE.md) · [REA verification](docs/rea-audit/READINESS.md) · [Final Audit Packet](docs/reports/FINAL_AUDIT_PACKET.md)
