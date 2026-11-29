# Reference Repository Inventory: Skein (robmat/arrows_game)

Audit date: 2026-11-29. Method: local clone at the ignored path `.work/reference-skein` (`.gitignore:7 .work/`; `git check-ignore -v` confirms) plus the GitHub REST API for repo metadata. Nothing was copied into Arrow Atlas. No production code was edited, nothing was staged or committed, and no existing dirty file was touched by the source-audit agent.

Pins:
- `MAIN` = `ab05eb29fbbf996d442d30626c92e47a8d24a829`, current `main` frozen at access ("rel: 1.13", 2026-11-29 06:52:41 +0100, author Bator). `git ls-remote` and the clone HEAD both returned this SHA. 320 commits.
- `HIST` = `06bf8e3fe2faf9567131e72fde7966fb8eb0e630` (prefix `06bf8e3f`; "rel: 1.1", 2026-02-09 08:32:19 +0100). It exists and is an ancestor of `MAIN`.
- `MAIN` vs `HIST`: 369 files changed, +14141/-6732.

Citations use commit-pinned URLs. Line numbers come from the local checkout of each SHA. MAIN base: `https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829`. HIST base: `https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630`.

## 1. Identity and license

- Public, non-fork, not archived. API: `full_name=robmat/arrows_game`, `default_branch=main`, `pushed_at=2026-11-29T07:27:54Z`.
- README title "Skein (Android)", Play id `com.batodev.arrows`: [README.md#L1-L5](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/README.md#L1-L5). Gradle root project `Skein`: [settings.gradle.kts#L30-L43](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/settings.gradle.kts#L30-L43). applicationId: [app/build.gradle.kts#L20-L28](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L20-L28).
- Authors in git history: Bator, Robert Batorowski, robmat.
- **License: GPL-3.0.** The `LICENSE` file is the GNU GPL v3 text (674 lines, "Version 3, 29 June 2007"): [LICENSE#L1-L2](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/LICENSE#L1-L2). The API reports `license.spdx_id = "GPL-3.0"` (key `gpl-3.0`). SHA-256 of `LICENSE` at MAIN: `230184F60BAE2FEAF244F10A8BAC053C8FF33A183BCC365B4D8B876D2B7F4809`. `LICENSE` also exists at HIST.
- No per-file SPDX headers were found (`git grep -i SPDX` at MAIN found nothing). I found no NOTICE file. No separate license is stated for assets (videos, audio, shape images).
- Implication: strong copyleft. Copying or translating its source or assets into Arrow Atlas would carry GPL-3.0 obligations. Treat it as read-only reference for ideas.

## 2. Project shape

README says the project is "an experiment in board generation": [README.md#L9-L11](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/README.md#L9-L11).

**MAIN** includes 13 project modules (`:app`, `:core:models|resources|testing|ui`, `:domain`, `:data`, `:ads`, `:feature:home|game|generate|settings`, `:navigation`) and two included builds (`build-logic` and the external `../release-tools`). [settings.gradle.kts#L2-L3](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/settings.gradle.kts#L2-L3), [settings.gradle.kts#L23-L43](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/settings.gradle.kts#L23-L43).

**HIST** is a single `:app` module with all engine/UI/data code under `app/src/main/java/com/batodev/arrows/`. Its version catalog `gradle/libs.versions.toml` is in-tree.

| Concern | MAIN path |
|---|---|
| Models/constants | `core/models/.../GameConstants.kt`, `engine/GameModels.kt` |
| Generator | `domain/.../engine/GameGenerator.kt` (145 lines), `SnakeBuilder.kt` (221), `GenerationUtils.kt` |
| Solver | `domain/.../engine/SolvabilityChecker.kt` (56) |
| Tap line of sight | `domain/.../engine/LineOfSight.kt` (39) |
| Progression | `domain/.../engine/LevelProgression.kt` (60) |
| Touch | `feature/game/.../engine/InputHandler.kt` (61), `TapHandler.kt` (57), `TransformationState.kt` |
| Renderer/animation | `feature/game/.../SkeinBoardRenderer.kt` (594), `engine/RemovalAnimator.kt` (50), `EntryAnimator.kt` (97) |
| Engine/state | `feature/game/.../engine/GameEngine.kt` (339), `LevelManager.kt` (145) |
| Persistence | `data/.../AppDatabase.kt`, `GameStateDao.kt`, `UserPreferencesEntity.kt`, `UserPreferencesRepository.kt` |
| Ads/economy | `ads/...` (`RewardAdManager`, `InterstitialAdManager`, `ConsentManager`) |

## 3. Implementations (all from reading source; the game was not run)

### 3.1 Generation (MAIN)
- Entry: `GameGenerator.generateSolvableLevel`: [GameGenerator.kt#L19-L59](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GameGenerator.kt#L19-L59).
- RNG is `Random(System.currentTimeMillis())`, so it is non-reproducible: [GameGenerator.kt#L15-L17](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GameGenerator.kt#L15-L17). `DEFAULT_STRAIGHT_PREFERENCE = 0.90f`: [GameConstants.kt#L71](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L71). Fill-board mode clamps size to `MAX_FILL_BOARD_SIZE = 35`: [GameConstants.kt#L72](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L72).
- Walls come from an optional `boardShape` mask.
  - The first snake gets a random head and direction, up to 100 attempts: [SnakeBuilder.kt#L12-L37](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SnakeBuilder.kt#L12-L37).
  - Each next snake is picked from a shuffled frontier of `(point, direction)` candidates with a clear line of sight (LoS) at placement time. The longest snake found is kept: [SnakeBuilder.kt#L39-L84](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SnakeBuilder.kt#L39-L84), [GameGenerator.kt#L61-L117](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GameGenerator.kt#L61-L117).
  - The fill pass (`buildLastSnake`) accepts a candidate only if `SolvabilityChecker.isResolvable` passes on the extended level: [SnakeBuilder.kt#L86-L155](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SnakeBuilder.kt#L86-L155), [GameGenerator.kt#L119-L131](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GameGenerator.kt#L119-L131).
- The initial placement is constructive (LoS at placement). I saw no difficulty rating, uniqueness check or seed in these files. `GenerationCriterion` and the recursive body builder (`SnakeBuilder.kt#L157-L221`) were not read in detail.

### 3.2 Solver (MAIN)
- `isResolvable` is greedy. It repeatedly removes the first snake whose head ray to the edge is clear, and fails if none exists. It is bounded to `snakes + 10` iterations: [SolvabilityChecker.kt#L3-L25](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SolvabilityChecker.kt#L3-L25). `findRemovableSnake` serves the hint: [L27-L33](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SolvabilityChecker.kt#L27-L33).
- It is a feasibility check only. It does not count solutions, rate difficulty or find a shortest solution.
- The solver ignores a snake's own body ([L41](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SolvabilityChecker.kt#L41)). Tap `LineOfSight` counts it as blocking. The source comment says the two agree only because the generator never puts a body on its own head ray: [LineOfSight.kt#L3-L13](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/LineOfSight.kt#L3-L13).

### 3.3 Touch selection (MAIN)
- Tap to grid: the pan/zoom transform is inverted, then the point is mapped into the centred board rect: [InputHandler.kt#L10-L29](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/InputHandler.kt#L10-L29).
- Snake pick: the tap target is 0.3 cells ahead of the head along its direction. The radius is 1.3 cells. Unobstructed candidates win over obstructed ones, then the nearest wins. The obstruction test runs only for nearby candidates (a source comment cites ANRs on large boards): [InputHandler.kt#L31-L60](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/InputHandler.kt#L31-L60). Constants: [GameConstants.kt#L202-L204](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L202-L204).
- `LineOfSight` uses a precomputed occupancy array: [LineOfSight.kt#L15-L36](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/LineOfSight.kt#L15-L36). Snakes mid-removal-animation are ignored. [GameEngine.kt#L215-L263](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/GameEngine.kt#L215-L263).
- An obstructed tap costs a life and flashes the snake (`FLASH_DURATION_MS = 3000`). A free tap starts the removal animation: [TapHandler.kt#L20-L52](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/TapHandler.kt#L20-L52).
- Zoom/pan scale: 0.94 default, 0.2 min, 6 max: [GameConstants.kt#L98-L100](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L98-L100).

### 3.4 Progression (MAIN)
[LevelProgression.kt#L7-L29](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/LevelProgression.kt#L7-L29); constants at [GameConstants.kt#L79-L93](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L79-L93).
- Height = `5 + (L-1)/2`, width = `5 + L/2`, each minus `3 * (L/10)`, floored at 1.
- Lives = `5 - L/10`, floored at 1.
- Max snake length = `clamp(3 + L/2, 4, 30)`.
- Shape probability (MAIN only): 0 below max-dimension 20, 1 at 100 or more, linear in between from a 0.5 base: [LevelProgression.kt#L36-L59](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/LevelProgression.kt#L36-L59).
- The custom generator unlocks at level 20: [GameConstants.kt#L15](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L15).
- On a win, a custom game only clears the save. A regular game calls `advanceLevel`: [GameEngine.kt#L265-L284](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/GameEngine.kt#L265-L284).

### 3.5 Renderer and animation (MAIN)
- `SkeinBoardRenderer.Board` is a Compose `Canvas`: [SkeinBoardRenderer.kt#L41-L117](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/SkeinBoardRenderer.kt#L41-L117). It draws snake bodies as curved paths ([L339-L451](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/SkeinBoardRenderer.kt#L339-L451)), arrow heads ([L524-L578](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/SkeinBoardRenderer.kt#L524-L578)), guidance lines, and a flash pulse from an infinite transition ([L580-L585](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/SkeinBoardRenderer.kt#L580-L585)).
- `RemovalAnimator` ([L12-L50](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/RemovalAnimator.kt#L12-L50)) and `EntryAnimator` with ripple ordering ([L13-L97](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/src/main/java/com/batodev/arrows/engine/EntryAnimator.kt#L13-L97)) drive per-snake progress. I only inspected their declarations.

### 3.6 Persistence and economy (MAIN)
- Room database version 2, with separate DAOs for core, gameplay, debug and monetization preferences plus `GameStateDao`: [AppDatabase.kt#L88-L107](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/data/src/main/java/com/batodev/arrows/data/AppDatabase.kt#L88-L107). A `DataStoreMigration.kt` exists.
- Saved boards are stored relationally (boards, snakes, body points) keyed by `stateType` such as `CURRENT`: [GameStateDao.kt#L14-L83](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/data/src/main/java/com/batodev/arrows/data/GameStateDao.kt#L14-L83).
- Preferences row (theme, speed, vibration, sounds, fill-board, levelNumber, currentLives, debug-forced values, `isAdFree`, `rewardAdCount`, `gamesCompleted`, intro/win-video flags): [UserPreferencesEntity.kt#L7-L26](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/data/src/main/java/com/batodev/arrows/data/UserPreferencesEntity.kt#L7-L26).
- Economy: lives, rewarded-ad recovery, and ad-free after 30 rewarded ads ([GameConstants.kt#L192](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L192)). Interstitial every 3 games ([L106](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/src/main/java/com/batodev/arrows/GameConstants.kt#L106)). I found no soft currency or store in the file list. Ad flow behavior was not exercised.

## 4. Tests (static counts; NOT executed)
- MAIN: 38 `*Test.kt` files under `src/test` and `src/androidTest`, with 215 `@Test` annotations. HIST: 60 `@Test`.
- Relevant: `domain/src/test/.../GameGeneratorTest.kt`, `GameGeneratorShapeTest.kt`, `GameGeneratorFillBoardLimitTest.kt`, `LevelProgressionTest.kt`, `LineOfSightTest.kt`; `feature/game/src/test/.../InputHandlerTest.kt`, `GameEngineTapTest.kt`, `EntryAnimatorTest.kt`; `data/src/test/.../ShapeRegistryTest.kt`.
- There is no `SolvabilityCheckerTest.kt` at MAIN. Solver coverage is indirect via generator tests. No `.github` workflows are tracked.

## 5. Build configuration and production dependencies
- MAIN: compileSdk 37, targetSdk 37, minSdk 29, Java 11, release minify on, JaCoCo 0.8.13: [app/build.gradle.kts#L20-L28](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L20-L28), [L52](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L52), [L76-L77](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L76-L77), [L96](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L96).
- versionCode 14 / versionName 1.13: [app/version.properties#L3-L4](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/version.properties#L3-L4). Gradle wrapper 9.9.3: [gradle-wrapper.properties#L3](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/gradle/wrapper/gradle-wrapper.properties#L3).
- Production dependencies at MAIN (versions known only where `strictly()` pins them):
  - androidx core-ktx 1.17.0, lifecycle-runtime-ktx 2.10.0, activity-compose 1.12.4
  - Compose BoM (alias `libs.arrows.androidx.compose.bom`, version unknown), ui, foundation
  - Appyx, Koin (android and compose)
  - Room runtime/ktx plus KSP compiler, DataStore 1.2.1
  - kotlinx-coroutines-core 1.10.2
  - Konfetti compose
  - Play Services Ads 25.0.0, Google UMP, WorkManager
  - AboutLibraries plugin 14.0.0-b02
  - Test only: JUnit, Mockito 5.22.0, mockito-kotlin, coroutines-test 1.10.2.
  - Sources: [app/build.gradle.kts#L156-L199](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L156-L199), [ads/build.gradle.kts#L36-L44](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/ads/build.gradle.kts#L36-L44), [data/build.gradle.kts#L18-L36](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/data/build.gradle.kts#L18-L36), [feature/game/build.gradle.kts#L24-L35](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/feature/game/build.gradle.kts#L24-L35), [core/models/build.gradle.kts#L8](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/core/models/build.gradle.kts#L8).
- HIST catalog: AGP 9.0.0, Kotlin 2.3.10, Compose BoM 2026.01.01, DataStore 1.2.0, play-services-ads 24.9.0, konfetti 2.0.5, mockito 5.21.0, detekt 1.23.8, plus gson and play-review: [gradle/libs.versions.toml](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/gradle/libs.versions.toml).

## 6. MAIN vs HIST (verified by blob comparison and reading)
The blobs of `SnakeBuilder`, `GameGenerator`, `GenerationUtils`, `SolvabilityChecker`, `LevelProgression` and `InputHandler` differ between the commits. HIST paths are `app/src/main/java/com/batodev/arrows/engine/<File>.kt`.

I compared [`GameGenerator.kt` (HIST)](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/GameGenerator.kt) and [MAIN](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GameGenerator.kt), [`SnakeBuilder.kt` (HIST)](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/SnakeBuilder.kt) and [MAIN](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/SnakeBuilder.kt), and [`GenerationUtils.kt` (HIST)](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/GenerationUtils.kt) and [MAIN](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/domain/src/main/java/com/batodev/arrows/engine/GenerationUtils.kt). Their code moved into `:domain` and received formatting changes (including trailing commas and expression-body formatting); the generation conditions, candidate ordering, recursive construction, solvability check placement, and geometry/occupancy checks are unchanged in the source diff. This is a source comparison, not a runtime-equivalence test. The other differing blobs below were not compared line by line here.

| Item | HIST `06bf8e3f` | MAIN `ab05eb29` |
|---|---|---|
| Layout | single `:app` | 13 project modules; two included builds |
| Tap LoS | `SolvabilityChecker.isLineOfSightObstructed` scans every snake body with `other.body.contains(current)` per ray cell: [GameEngine.kt#L173](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/GameEngine.kt#L173), [SolvabilityChecker.kt#L40-L46](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/SolvabilityChecker.kt#L40-L46) | separate `LineOfSight` class with an occupancy array (3.3) |
| `isResolvable` | same greedy algorithm: [L8-L24](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/SolvabilityChecker.kt#L8-L24) | same (3.2) |
| Progression | same formula, private file consts: [LevelProgression.kt#L3-L33](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/engine/LevelProgression.kt#L3-L33) | consts moved to `GameConstants`; adds `shouldApplyShape` |
| Persistence | DataStore preferences: [UserPreferencesRepository.kt#L4-L7](https://github.com/robmat/arrows_game/blob/06bf8e3fe2faf9567131e72fde7966fb8eb0e630/app/src/main/java/com/batodev/arrows/data/UserPreferencesRepository.kt#L4-L7) | Room v2 plus `DataStoreMigration` |
| Renderer | `ArrowsBoardRenderer.kt` (429 lines) | `SkeinBoardRenderer.kt` (594 lines) |
| Branding | `ArrowsApplication.kt` | `SkeinApplication.kt` |


## 7. Gaps and blockers
- **Dependency catalog is not reproducible at MAIN.** `settings.gradle.kts` reads `../release-tools/gradle/libs.versions.toml` and `includeBuild("../release-tools")` ([L3](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/settings.gradle.kts#L3), [L23-L27](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/settings.gradle.kts#L23-L27)), and the app uses the `com.batodev.releasetools` plugin ([app/build.gradle.kts#L7](https://github.com/robmat/arrows_game/blob/ab05eb29fbbf996d442d30626c92e47a8d24a829/app/build.gradle.kts#L7)). That sibling project is not in the repo. The Compose BoM, Koin, Room, Appyx, Konfetti, AGP and Kotlin versions at MAIN are unverified. A clean clone cannot be built.
- Tests were not run. Attempted `.\gradlew.bat -p .\.work\reference-skein test --no-daemon`; it exited 1 before project configuration because the wrapper could not download Gradle 9.9.3 (10-second connection timeout). The configured `../release-tools` included build is also absent locally, so the build would remain blocked after Gradle became available. Android SDK availability was not verified. Test count: 0 executed.
- Asset provenance and licensing (shapes, 26 win videos, audio, translations) were not audited.
- Balance, difficulty and play quality were not assessed.
- The local clone already existed under `.work/reference-skein` at an older commit ("rel: 1.12", 5104c7ee). I fetched it and detached it at MAIN. It is ignored and left in place.

## 8. Follow-up resolution (2026-11-29 — sibling `release-tools`, size breakdown & screenshots)

- **Sibling `release-tools` resolved:** Cloned `https://github.com/robmat/release-tools.git` at `4e76ea3588bb2c18c2ebd2ccbe2f1edcf862a8bf` into `.work/ref/release-tools` alongside `.work/ref/arrows_game` (`ab05eb29fbbf996d442d30626c92e47a8d24a829`). Resolved exact catalog pins from `gradle/libs.versions.toml`: AGP `9.4.1`, Kotlin `2.4.10`, KSP `2.3.12`, `arrowsComposeBom = 2026.02.01`, Room `2.8.4`, Koin `4.0.0`, Appyx `1.7.1`, Konfetti `2.0.5`, Google UMP `4.0.0`, `play-services-ads` strictly `25.0.0`, `androidx.work:work-runtime` `2.10.1`.
- **Exact file & byte inventory (`ab05eb29`):** `314` tracked files, `94,866,601` bytes (`94.87 MB`) working tree (`151` `.kt` = `0.48 MB`, `26` `.mp4` celebration videos = **`86.916 MB` / `91.6%`**, `38` `.wav` = `2.05 MB`, `31` `.png` = `0.576 MB`, `26` `.xml` = `0.107 MB`, `4` `.mp3` = `0.152 MB`).
- **Four repository screenshots directly inspected:** `Screenshot_20260827_172837.png` (Home), `Screenshot_20260827_163522.png` (Level 1 + pulsing intro finger), `Screenshot_20260827_172821.png` (dense wrench silhouette), and `Screenshot_20260827_163629.png` (Custom Generator). Visual findings are recorded in [`UI_UX_COMPARISON.md`](./UI_UX_COMPARISON.md).
- **Local Gradle execution remains blocked:** Running `.\gradlew.bat -p .work\ref\arrows_game :domain:test --no-daemon` hung/timed out downloading Gradle `9.9.3` (`networkTimeout=10000`). Local Android SDK platforms `android-34`, `35`, `36`, `36.1`, and `37.0` are present; JDK `25.0.5.1` is installed. Skein tests remain `0 executed`.