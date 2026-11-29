# License & Provenance Report (C006-01 & C006-13)

- **Audit date:** 2026-11-29
- **Policy:** Arrow Atlas is an independent codebase. Zero GPL-3.0 or unlicensed third-party source code, graphics, audio, video, or level data was copied into Arrow Atlas. All reference clones remain strictly inside `.work/ref/` (ignored by `.gitignore`).

## 1. Repository License & Accessibility Audit

| Repository | Status at Access | Default Branch & Pinned SHA | Declared License | Size / Stack | Reuse Boundary |
|---|---|---|---|---|---|
| [`robmat/arrows_game`](https://github.com/robmat/arrows_game) (Primary) | Accessible (cloned in `.work/ref/arrows_game`) | `main` @ `ab05eb29fbbf996d442d30626c92e47a8d24a829` (rel 1.13); historical `06bf8e3fe2faf9567131e72fde7966fb8eb0e630` (rel 1.1) | **GPL-3.0** (`LICENSE` 35,823 B, SHA-256 `230184f6...7f4809`) | 94.87 MB working tree (86.92 MB = 26 MP4 videos); Kotlin / Jetpack Compose / Room / Appyx / Koin | **Strong copyleft.** Read-only architectural & behavioral study only. Do NOT copy Kotlin code, icons, shapes, sounds, or videos. |
| [`robmat/release-tools`](https://github.com/robmat/release-tools) (Build sibling) | Accessible (cloned in `.work/ref/release-tools`) | `main` @ `4e76ea3588bb2c18c2ebd2ccbe2f1edcf862a8bf` | No root `LICENSE` file observed | Shared Gradle version catalog (`libs.versions.toml`) & convention scripts | Read-only dependency inspection only. |
| [`HKGoyani/arrows`](https://github.com/HKGoyani/arrows) | **HTTP 404 Not Found** | Unavailable | **UNKNOWN / UNVERIFIED** | Unavailable | Cannot inspect or cite; marked unavailable honestly. |
| [`dinghaoluo/arrows-puzzle-web`](https://github.com/dinghaoluo/arrows-puzzle-web) | Accessible via GitHub API | `main` @ `7e40469d4158d4e8dca7a0dfeddafcf37400b1a5` | **NONE** (All rights reserved by default) | 1,875 KB; vanilla JS + HTML5 Canvas + 54 JSON puzzles | **All rights reserved.** Do NOT copy code or puzzle files; public README structure noted only. |
| [`JasonDistler/arrows-escape-web`](https://github.com/JasonDistler/arrows-escape-web) | Accessible via GitHub API | `master` @ `ba5f50672b8259f22f7df64fbaf4bc591da95366` | **MIT** (declared in `package.json` & `README.md`; no separate `LICENSE` file in root) | 68 KB; vanilla ES modules + HTML5 Canvas + `mulberry32` seeded reverse construction | Permissive intent stated (`MIT`), though missing standalone `LICENSE` text. Studied for architectural comparison only; **zero code copied**. |
| [`abhiabhi94/arrow-game`](https://github.com/abhiabhi94/arrow-game) | Accessible via GitHub API | `main` @ `22793ae9151e052d2e87200648db8d8e12450adb` | **NONE** (All rights reserved by default) | 79.6 MB; Flutter / Dart / Riverpod / SharedPreferences / riddles | **All rights reserved.** Read-only public metadata/README inspection only; zero code copied. |
| [`Hypercubed/arrow-game`](https://github.com/Hypercubed/arrow-game) | Accessible via GitHub API | `main` @ `4af97b30a6670537bee4cd9811d1eed194ce87a5` | **NONE** (All rights reserved by default) | 251 KB; React 19 / TypeScript / Tailwind / Vite | **All rights reserved.** Read-only public README/file-tree inspection only; zero code copied. |

## 2. Secondary Open-Source Architecture Summary (C006-13)

| Repo | Rendering | Generation & Rules | Input & Persistence | Key Takeaway for Arrow Atlas |
|---|---|---|---|---|
| `JasonDistler/arrows-escape-web` (MIT) | Stateless HTML5 Canvas 2D (`src/render/canvas.js`, 270 lines) reading CSS custom properties for themes | Reverse construction (`src/engine/generator.js`) with `mulberry32` PRNG + `0x9E3779B1 ^ imul(level, 2654435761)` deterministic seeds; linear `tryExtract` ray scan (`rules.js`) | Unified `PointerEvents` (`pointer.js`), 6 px tap threshold, 520 ms long-press hint, `localStorage` | Confirms reverse construction + deterministic level seeding is a clean, lightweight industry pattern. Arrow Atlas already exceeds its solver ($O(A+E)$ Kahn + `IncrementalGraph` vs linear scan) and touch index (`Touch.pickIndexed` vs cell-only `arrowAt`). |
| `dinghaoluo/arrows-puzzle-web` (No license) | HTML5 Canvas with pan/pinch zoom | 54 static JSON puzzles (`puzzles/`), Easy/Hard modes, lives, stars | Mouse/touch pan & pinch | Static 54-level corpus cannot support indefinite progression; no code adopted. |
| `abhiabhi94/arrow-game` (No license) | Flutter Canvas/widgets + `flutter_animate` + `confetti` | Dart engine (`lib/engine/puzzle_generator.dart`), 3 lives, riddle-gated continue | Riverpod + `shared_preferences` + PWA keyboard shortcuts (`H`, `+/-`, `G`, `Space`) | Confirms 3 lives + keyboard shortcuts + procedural motion/confetti is clean; riddle-gate continue adds friction not suited to Arrow Atlas's minimal loop. |
| `Hypercubed/arrow-game` (No license) | React 19 + Tailwind | Level `N` = `N` arrows; straight-line blocking; **colors safe arrows blue and blocked arrows red by default** | Web click/drag | Anti-pattern for Arrow Atlas: coloring legal vs blocked arrows violates our explicit-request-only hint constraint. |

## 3. Source Provenance for V6 Benchmark Harnesses & Production Fixes

- `research/v6/bench_generator_solver.cjs`, `bench_touch_motion.cjs`, `bench_rendering_svg_vs_canvas.cjs`: 100% independently written in Node.js to benchmark mathematical concepts (frontier-recursive packing, iterative occupancy solving, legality-first vs pure-geometry hit testing, cubic vs quartic kinematics, SVG vs Canvas 2D). Zero code translated from GPL files.
- All Arrow Atlas production improvements (explicit-request hint isolation, idempotent hint counting, Back-from-victory recovery, long-press haptic preference guard, and native `isDebugBuild()` release sandbox guard) originate strictly from Arrow Atlas's own code audits (`V5-01`, `Audit 003`, `C006-14`).
