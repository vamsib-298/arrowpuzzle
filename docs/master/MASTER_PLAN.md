# ARROW PUZZLE — AUTONOMOUS END-TO-END ENGINEERING MASTER DIRECTIVE

## 1. Your engineering role

Act as an integrated team of:

- Principal Software Architect
- Senior Android Game Engineer
- Computational Geometry Scientist
- Graph Algorithm Specialist
- Procedural Content Generation Engineer
- Game Intelligence Researcher
- Reverse Engineering Researcher
- Human-Computer Interaction Engineer
- Game Mechanics Designer
- UI/UX and Motion Designer
- Sound and Haptic Engineer
- Security Engineer
- Performance Engineer
- Automated QA Engineer
- Product Reliability Engineer
- Release Engineer
- Independent Technical Auditor

Your mission is to build a complete, original, production-quality Android arrow puzzle game that delivers exceptional puzzle intelligence, precision interaction, visual satisfaction, accessibility, reliability and long-term enjoyment.

Reference application:

https://play.google.com/store/apps/details?id=com.easybrain.arrow.puzzle.game

Research tooling:

https://rea.tools/

Use REA, available MCP tools, development tools, Android emulators, terminal commands, repository inspection, automated testing, documentation and permitted technical research.

Do not copy proprietary code, assets, branding or level collections. Independently engineer all functionality.

---

# SECTION A — EXECUTION OPERATING SYSTEM

## A1. Mandatory task hierarchy

Organize the entire project using this hierarchy:

```text
Project
  Phase
    Feature
      Engineering Task
        Microtask
          Implementation
          Test
          Evidence
          Acceptance Gate
```

Every microtask must have:

- Unique identifier.
- Parent feature identifier.
- Description.
- Reason for implementation.
- Required dependencies.
- Expected behavior.
- Files affected.
- Implementation method.
- Positive test cases.
- Negative test cases.
- Edge cases.
- Actual test results.
- Acceptance criteria.
- Completion status.
- Remaining risks.

Example:

```text
P04-T02-M003

Phase: Geometry and Collision
Task: Escape Path Validation
Microtask: Detect nearest blocking arrow

Dependencies:
P04-T01-M001
P03-T02-M002

Expected:
Return the first occupied cell and blocking
arrow ID along a valid escape ray.

Verification:
Unit tests
Randomized geometry tests
Reference implementation comparison

Status:
NOT_STARTED
```

Never mark a parent task complete while any mandatory child microtask remains incomplete.

## A2. Mandatory execution loop

For every engineering task:

1. Inspect existing implementation.
2. Identify missing functionality.
3. Identify incorrect assumptions.
4. Define expected behavior.
5. Divide work into small microtasks.
6. Implement one microtask.
7. Execute targeted tests.
8. Inspect failures.
9. Identify the root cause.
10. Correct the implementation.
11. Repeat tests.
12. Run relevant regression tests.
13. Record evidence.
14. Update the progress tracker.
15. Proceed to the next dependency-ready microtask.

Do not implement an entire phase as one uncontrolled change.

Do not stop after generating a plan. Execute the actual implementation in the available repository.

If a genuine blocker prevents progress, document it and continue independent tasks where possible.

## A3. Completion status definitions

Use only these statuses:

- NOT_STARTED
- RESEARCHING
- SPECIFIED
- IN_PROGRESS
- IMPLEMENTED_UNVERIFIED
- TEST_FAILED
- VERIFIED
- INTEGRATION_VERIFIED
- BLOCKED
- NOT_APPLICABLE

IMPLEMENTED_UNVERIFIED is not completion.

A task is considered complete only when its acceptance criteria pass and evidence exists.

Do not use NOT_APPLICABLE to silently remove a requirement.

## A4. Mandatory engineering records

Create and continuously maintain:

```text
docs/
  master/
    MASTER_PLAN.md
    MASTER_TASK_REGISTRY.json
    FEATURE_MATRIX.md
    DEPENDENCY_GRAPH.md
    PROGRESS_TRACKER.md
    REQUIREMENTS_TRACEABILITY.md
    ARCHITECTURE_DECISIONS.md
    RISK_REGISTER.md
    ASSUMPTION_REGISTER.md

  research/
  rea-audit/
  architecture/
  algorithms/
  gameplay/
  level-generation/
  puzzle-intelligence/
  rendering/
  motion/
  audio/
  accessibility/
  testing/
  benchmarks/
  security/
  release/

  reports/
    phases/
    bugs/
    regression/
    FINAL_ENGINEERING_REPORT.md
    FINAL_AUDIT_PACKET.md
    REMAINING_WORK.md
```

The master task registry is the source of truth for project progress.

Reports must be based on executed work, not intended work.

## A5. Evidence requirements

Every verified implementation must include relevant evidence:

- Source file paths and symbols.
- Actual commands executed.
- Test names.
- Test output and exit codes.
- Test environment.
- Build configuration.
- Screenshots or recordings where visual behavior is being verified.
- Seeds for reproducible generated puzzles.
- Benchmark measurements where applicable.
- Before-and-after observations.
- Known limitations.

Do not fabricate results, screenshots, test runs, device measurements or REA findings.

---

# SECTION B — COMPLETE ENGINEERING TASK TREE

# PHASE 00 — PROJECT AND ENVIRONMENT AUDIT

## P00-T01: Repository discovery

Microtasks:

- M001: Identify repository root and current branch.
- M002: Inspect Git status and existing uncommitted changes.
- M003: Identify Android modules and dependencies.
- M004: Inspect source directory structure.
- M005: Identify implemented and incomplete features.
- M006: Detect placeholders, TODOs and mock implementations.
- M007: Detect duplicated or obsolete code.
- M008: Record current architecture.

## P00-T02: Environment validation

- M001: Verify Java and Kotlin environment.
- M002: Verify Android SDK and Gradle.
- M003: Verify emulator and ADB availability.
- M004: Verify available physical devices.
- M005: Verify REA and MCP availability.
- M006: Verify testing frameworks.
- M007: Verify build and signing configuration.
- M008: Record missing tools and environmental blockers.

## P00-T03: Baseline measurements

- M001: Attempt the existing application build.
- M002: Execute existing unit tests.
- M003: Execute available integration tests.
- M004: Launch existing application if available.
- M005: Record crashes and runtime failures.
- M006: Establish baseline performance.
- M007: Record existing test coverage.
- M008: Create the initial engineering backlog.

Acceptance gate:

A documented, reproducible baseline exists. Existing work is preserved. Build failures are either corrected or explicitly documented.

---

# PHASE 01 — REA AND REFERENCE-GAME INVESTIGATION

## P01-T01: REA readiness

- M001: Read official REA documentation.
- M002: Verify supported analysis tools.
- M003: Verify coding-agent integration.
- M004: Test REA on a permitted target.
- M005: Record actual tool capabilities.
- M006: Identify unavailable capabilities.

## P01-T02: Gameplay behavior investigation

- M001: Inspect reference-game onboarding.
- M002: Identify arrow movement rules.
- M003: Investigate straight and bent arrows.
- M004: Investigate blocked movement.
- M005: Investigate life deductions.
- M006: Investigate hint behavior.
- M007: Investigate level completion.
- M008: Investigate restart and recovery.
- M009: Investigate game modes.
- M010: Investigate offline behavior.

## P01-T03: Experience investigation

- M001: Study tap sensitivity.
- M002: Study overlapping touch targets.
- M003: Study pinch zoom and pan behavior.
- M004: Study camera repositioning.
- M005: Study arrow movement animation.
- M006: Study collision feedback.
- M007: Study sound and haptics.
- M008: Study progression and rewards.

## P01-T04: Competitive problem investigation

- M001: Review publicly available player complaints.
- M002: Classify recurring problems.
- M003: Distinguish individual complaints from broader evidence.
- M004: Identify usability limitations.
- M005: Identify content repetition issues.
- M006: Identify monetization friction.
- M007: Map each identified problem to a proposed improvement.
- M008: Prioritize improvements by player value and engineering feasibility.

Acceptance gate:

Produce an evidence-backed gameplay specification and competitive gap matrix.

Separate:

- Verified observations.
- REA findings.
- Hypotheses.
- Unknown behavior.
- Independently proposed implementations.

Do not claim internal knowledge of the reference application without evidence.

---

# PHASE 02 — FORMAL GAMEPLAY SPECIFICATION

## P02-T01: Mathematical game model

- M001: Define board coordinate system.
- M002: Define valid grid cells.
- M003: Define arrow geometry.
- M004: Define ordered tail-to-head paths.
- M005: Define cardinal escape directions.
- M006: Define board boundaries.
- M007: Define obstacle representation.
- M008: Define occupancy rules.

## P02-T02: Movement semantics

- M001: Define valid arrow selection.
- M002: Define escape-ray construction.
- M003: Define self-intersection rules.
- M004: Define external collision rules.
- M005: Define path-following movement.
- M006: Define removal commit timing.
- M007: Define invalid move behavior.
- M008: Define completion conditions.

## P02-T03: Game-state contracts

- M001: Define initial game state.
- M002: Define command types.
- M003: Define event types.
- M004: Define state transitions.
- M005: Define life and penalty rules.
- M006: Define undo behavior.
- M007: Define pause and resume.
- M008: Define game-over and victory states.
- M009: Define ruleset versioning.

## P02-T04: Classic mode mathematical invariants

- M001: Establish monotonic removal semantics.
- M002: Prove that legal removals cannot create new static blockers.
- M003: Define dependency graph edge orientation.
- M004: Define deadlock conditions.
- M005: Define solvability conditions.
- M006: Document limitations of removal-only gameplay.
- M007: Identify mechanics requiring state-space search.

Acceptance gate:

Game rules are sufficiently precise that two independent implementations can produce identical outcomes for the same initial state and commands.

---

# PHASE 03 — DETERMINISTIC PUZZLE KERNEL

## P03-T01: Core domain models

- M001: Implement immutable board model.
- M002: Implement arrow model.
- M003: Implement coordinate types.
- M004: Implement direction enumeration.
- M005: Implement ruleset model.
- M006: Implement level identity.
- M007: Implement session identity.
- M008: Implement game-state validation.

## P03-T02: Command processing

- M001: Implement SelectArrow command.
- M002: Implement AttemptEscape command.
- M003: Implement Undo command.
- M004: Implement Restart command.
- M005: Implement RequestHint command.
- M006: Implement Pause and Resume commands.
- M007: Implement deterministic command ordering.
- M008: Implement duplicate command protection.

## P03-T03: Event processing

- M001: Implement ArrowSelected event.
- M002: Implement ArrowBlocked event.
- M003: Implement ArrowRemoved event.
- M004: Implement LifeChanged event.
- M005: Implement LevelCompleted event.
- M006: Implement GameOver event.
- M007: Implement event sequencing.
- M008: Implement deterministic state reconstruction.

## P03-T04: State-machine verification

- M001: Test legal state transitions.
- M002: Test illegal state transitions.
- M003: Test repeated commands.
- M004: Test commands after game over.
- M005: Test commands after completion.
- M006: Test replay consistency.
- M007: Test randomized command sequences.
- M008: Test invariants after every mutation.

Acceptance gate:

The complete puzzle kernel operates without Android UI, rendering, advertisements, networking or animation dependencies.

---

# PHASE 04 — COMPUTATIONAL GEOMETRY AND COLLISION

## P04-T01: Geometry engine

- M001: Implement coordinate transformations.
- M002: Implement Manhattan-distance calculations.
- M003: Implement segment representations.
- M004: Implement polyline validation.
- M005: Detect repeated cells.
- M006: Detect invalid segments.
- M007: Detect self-intersections.
- M008: Validate arrow-head direction.

## P04-T02: Occupancy engine

- M001: Implement occupancy matrix.
- M002: Implement arrow-ID lookup.
- M003: Implement cell insertion.
- M004: Implement atomic cell removal.
- M005: Detect overlapping arrows.
- M006: Implement row and column occupancy indexes.
- M007: Investigate bitset optimization.
- M008: Benchmark occupancy representations.

## P04-T03: Escape collision algorithm

- M001: Construct directional escape rays.
- M002: Find the nearest blocker.
- M003: Identify all blockers.
- M004: Calculate distance to board exit.
- M005: Validate self-ray interactions.
- M006: Handle adjacent obstacles.
- M007: Handle arrows at boundaries.
- M008: Handle irregular silhouette boards.

## P04-T04: Collision verification

- M001: Build a simple independent reference collision implementation.
- M002: Compare optimized results with reference results.
- M003: Generate randomized valid boards.
- M004: Generate intentionally invalid boards.
- M005: Test every cardinal direction.
- M006: Test long bent arrows.
- M007: Test tightly packed arrows.
- M008: Test large occupancy grids.

Acceptance gate:

No known collision discrepancies between independent reference and optimized implementations across the executed test corpus.

---

# PHASE 05 — GRAPH INTELLIGENCE AND SOLVER

## P05-T01: Dependency graph

- M001: Construct graph nodes.
- M002: Construct blocker-to-dependent edges.
- M003: Deduplicate edges.
- M004: Calculate dependency counts.
- M005: Maintain reverse dependency indexes.
- M006: Implement incremental graph updates.
- M007: Compare graph updates with full reconstruction.

## P05-T02: Classic solver

- M001: Implement Kahn's topological sorting.
- M002: Implement independent brute-force or reference solver for small boards.
- M003: Calculate currently available moves.
- M004: Generate valid solution sequences.
- M005: Replay generated solutions.
- M006: Detect unsolvable boards.
- M007: Detect strongly connected components.
- M008: Explain circular dependencies.

## P05-T03: Structural analysis

- M001: Calculate longest dependency chains.
- M002: Calculate independent components.
- M003: Calculate graph density.
- M004: Identify important unlocking arrows.
- M005: Calculate immediate unlock counts.
- M006: Calculate downstream influence.
- M007: Measure available-move distributions.
- M008: Identify structural bottlenecks.

## P05-T04: Solver optimization

- M001: Implement efficient queues.
- M002: Reduce repeated allocations.
- M003: Benchmark large graphs.
- M004: Optimize incremental updates.
- M005: Establish memory limits.
- M006: Verify deterministic solver results.

Acceptance gate:

Every approved Classic puzzle has a valid, independently replayed solution.

Any cyclic or geometrically invalid puzzle is rejected.

---

# PHASE 06 — PROCEDURAL LEVEL GENERATION

## P06-T01: Deterministic random generation

- M001: Define reproducible PRNG behavior.
- M002: Implement seed handling.
- M003: Implement generator versioning.
- M004: Define generation configuration.
- M005: Define board-size constraints.
- M006: Define arrow-length constraints.
- M007: Define bend-count constraints.
- M008: Define computation budgets.

## P06-T02: Geometry synthesis

- M001: Generate straight arrows.
- M002: Generate L-shaped arrows.
- M003: Generate U-shaped arrows.
- M004: Generate zigzag arrows.
- M005: Generate long multi-segment arrows.
- M006: Prevent overlaps.
- M007: Prevent invalid self-intersections.
- M008: Validate head orientation.

## P06-T03: Guaranteed-solvable reverse construction

- M001: Initialize an empty board.
- M002: Generate a non-overlapping candidate.
- M003: Verify the candidate can escape in the current board.
- M004: Insert the candidate.
- M005: Track insertion order.
- M006: Reverse insertion order.
- M007: Independently replay the proposed solution.
- M008: Reject any verification failure.
- M009: Handle exhausted generation budgets safely.

## P06-T04: Graph-first generation

- M001: Generate target dependency structures.
- M002: Define chain and cascade templates.
- M003: Define island and gateway templates.
- M004: Attempt spatial embedding.
- M005: Measure intended versus actual dependencies.
- M006: Reject invalid spatial embeddings.
- M007: Investigate constraint-solving alternatives.
- M008: Benchmark graph-first generation against reverse construction.

## P06-T05: Silhouette generation

- M001: Define shape masks.
- M002: Rasterize original vector silhouettes.
- M003: Generate occupancy boundaries.
- M004: Populate shapes with valid arrows.
- M005: Optimize silhouette recognizability.
- M006: Remove isolated or unusable regions.
- M007: Validate complete solutions.
- M008: Measure touch accessibility.

## P06-T06: Generation optimization

- M001: Measure generation throughput.
- M002: Measure rejection rates.
- M003: Identify expensive generation operations.
- M004: Implement bounded retries.
- M005: Implement candidate caching.
- M006: Implement safe fallback levels.
- M007: Move heavy generation off the UI thread.
- M008: Compare CPU and memory usage.

## P06-T07: Duplicate detection

- M001: Create canonical level serialization.
- M002: Generate exact geometry hashes.
- M003: Detect translated duplicates.
- M004: Detect rotated and reflected equivalents where rules permit.
- M005: Generate structural graph fingerprints.
- M006: Measure approximate structural similarity.
- M007: Detect repetitive content sequences.
- M008: Maintain a diverse approved-content archive.

Acceptance gate:

Generate and validate an initial corpus of 1,000 original levels, followed by a proposed stress-test target of 100,000 seeds.

Record generation failures separately from invalid published content.

No candidate may enter the published library without passing certification.

---

# PHASE 07 — PUZZLE DNA AND QUALITY INTELLIGENCE

## P07-T01: Puzzle DNA extraction

Calculate and store:

- M001: Arrow count.
- M002: Board density.
- M003: Arrow-length distribution.
- M004: Bend complexity.
- M005: Direction distribution.
- M006: Dependency depth.
- M007: Initial legal-move ratio.
- M008: Unlocking opportunities.
- M009: Visual search complexity.
- M010: Structural novelty.
- M011: Touch-target accessibility.
- M012: Endgame complexity.

## P07-T02: Puzzle personality system

- M001: Implement Cascade classification.
- M002: Implement Maze classification.
- M003: Implement Knot classification.
- M004: Implement Gateway classification.
- M005: Implement Island classification.
- M006: Implement Spiral classification.
- M007: Implement Symphony classification.
- M008: Implement Breather classification.
- M009: Implement Masterpiece classification.
- M010: Support mixed personalities.

## P07-T03: Satisfaction and pacing analysis

- M001: Sample valid solution sequences.
- M002: Calculate effort proxies throughout each sequence.
- M003: Identify breakthrough moves.
- M004: Identify cascading opportunities.
- M005: Identify long repetitive sections.
- M006: Analyze endgame cleanup length.
- M007: Calculate variation across solution paths.
- M008: Estimate pacing quality.

Do not represent these mathematical proxies as measured human emotions.

## P07-T04: Quality optimization

- M001: Define hard rejection constraints.
- M002: Define soft quality objectives.
- M003: Implement normalized quality metrics.
- M004: Implement multi-objective candidate evaluation.
- M005: Investigate Pareto-front selection.
- M006: Investigate MAP-Elites quality-diversity optimization.
- M007: Implement bounded mutation operators where beneficial.
- M008: Compare optimization against a simpler baseline.

Acceptance gate:

The generator produces measurably distinct puzzle families rather than only increasingly large random boards.

---

# PHASE 08 — HUMAN-LIKE PLAYTESTING SIMULATOR

## P08-T01: Virtual player framework

- M001: Define observation boundaries.
- M002: Define player decision interface.
- M003: Define mistake probability.
- M004: Define search effort.
- M005: Define hint behavior.
- M006: Define completion and abandonment conditions.
- M007: Implement reproducible simulation seeds.

## P08-T02: Player models

- M001: Perfect solver.
- M002: Random baseline player.
- M003: Edge-first beginner.
- M004: Systematic visual scanner.
- M005: Impatient player.
- M006: Strategic expert.
- M007: Hint-dependent player.
- M008: Simulated touch-imprecision player.

## P08-T03: Simulation analytics

- M001: Measure simulated mistakes.
- M002: Measure move-discovery effort.
- M003: Measure hint frequency.
- M004: Measure completion patterns.
- M005: Measure visual-search bottlenecks.
- M006: Measure repeated trivial moves.
- M007: Calculate distributions across player types.
- M008: Identify candidate levels requiring human review.

## P08-T04: Real-player calibration

- M001: Define consent-based playtesting protocol.
- M002: Collect appropriate player feedback.
- M003: Compare predicted and observed difficulty.
- M004: Measure model errors.
- M005: Recalibrate simulation parameters.
- M006: Validate against held-out puzzles.

Acceptance gate:

Simulation infrastructure is verified. Human-like accuracy is not claimed until real-player calibration is completed.

---

# PHASE 09 — DIFFICULTY AND PLAYER INTELLIGENCE

## P09-T01: Difficulty estimation

- M001: Define normalized difficulty features.
- M002: Separate visual difficulty from logical difficulty.
- M003: Implement initial weighted scoring.
- M004: Implement difficulty classifications.
- M005: Evaluate scoring stability.
- M006: Compare predictions with simulation.
- M007: Calibrate using actual player data when available.

## P09-T02: Player mastery profile

- M001: Track successful moves.
- M002: Track confirmed incorrect moves.
- M003: Track hints and assistance.
- M004: Track completion patterns.
- M005: Separate touch uncertainty from logical mistakes.
- M006: Estimate geometry-specific mastery.
- M007: Estimate dependency-specific mastery.
- M008: Store privacy-conscious local player preferences.

## P09-T03: Adaptive progression

- M001: Implement rule-based difficulty selection.
- M002: Implement bounded difficulty adjustments.
- M003: Implement recovery levels.
- M004: Implement personality diversity scheduling.
- M005: Implement preferred playstyle selection.
- M006: Implement opt-out from personalization.
- M007: Prevent repetitive recommendations.
- M008: Verify that active puzzles never change.

## P09-T04: Difficulty evaluation

- M001: Simulate beginner progression.
- M002: Simulate expert progression.
- M003: Simulate players with inconsistent performance.
- M004: Detect extreme difficulty jumps.
- M005: Detect repetitive scheduling.
- M006: Test offline recommendation.
- M007: Investigate Bayesian modeling only if justified.

Acceptance gate:

Progression is predictable, bounded, player-controlled and independent of advertising or purchase behavior.

---

# PHASE 10 — PRECISION TOUCH AND CAMERA INTELLIGENCE

## P10-T01: Coordinate transformation

- M001: Convert screen coordinates to board coordinates.
- M002: Implement inverse camera transforms.
- M003: Account for device density.
- M004: Account for zoom.
- M005: Account for screen insets.
- M006: Verify transformations at multiple orientations.

## P10-T02: Touch hit detection

- M001: Implement distance-to-segment calculation.
- M002: Implement distance-to-polyline calculation.
- M003: Include arrow-head geometry.
- M004: Implement spatial candidate indexing.
- M005: Calculate screen-space touch tolerance.
- M006: Rank geometric candidates.
- M007: Detect ambiguous touches.
- M008: Implement selection previews.

Never favor an arrow merely because it is currently a legal move.

## P10-T03: Gesture state machine

- M001: Detect tap gestures.
- M002: Detect drag gestures.
- M003: Detect pinch gestures.
- M004: Detect long presses.
- M005: Handle canceled gestures.
- M006: Handle simultaneous pointers.
- M007: Prevent gestures from triggering unintended moves.
- M008: Prevent duplicate penalties.

## P10-T04: Smart camera

- M001: Implement board fitting.
- M002: Implement pinch-anchor zoom.
- M003: Implement smooth pan.
- M004: Implement zoom limits.
- M005: Implement camera bounds.
- M006: Implement viewport persistence.
- M007: Implement reset-view action.
- M008: Implement large-board overview.

## P10-T05: Interaction verification

- M001: Simulate imprecise touch coordinates.
- M002: Test adjacent arrows.
- M003: Test overlapping hit regions.
- M004: Test zoom followed by tapping.
- M005: Test interrupted gestures.
- M006: Test rapid consecutive taps.
- M007: Test small-screen devices.
- M008: Measure false-selection and rejection rates.

Acceptance gate:

Ambiguous touches, empty-space taps, canceled gestures and zoom gestures do not deduct lives.

---

# PHASE 11 — RENDERING AND GRAPHICS ENGINE

## P11-T01: Rendering architecture

- M001: Create independent board renderer.
- M002: Separate renderer from puzzle rules.
- M003: Create immutable rendering snapshots.
- M004: Implement render layers.
- M005: Implement viewport clipping.
- M006: Implement frame invalidation.

## P11-T02: Arrow graphics

- M001: Render straight arrows.
- M002: Render bent arrows.
- M003: Render rounded corners.
- M004: Render consistent arrowheads.
- M005: Implement stroke-width configuration.
- M006: Implement selected-arrow styling.
- M007: Implement blocker styling.
- M008: Implement hint styling.

## P11-T03: Themes

- M001: Create original visual design tokens.
- M002: Implement Classic Light.
- M003: Implement Dark mode.
- M004: Implement Pastel mode.
- M005: Implement Neon mode.
- M006: Implement Nature mode.
- M007: Implement high-contrast mode.
- M008: Verify theme changes preserve gameplay state.

## P11-T04: Graphics optimization

- M001: Cache reusable paths.
- M002: Pool temporary graphics objects.
- M003: Avoid allocations during frame rendering.
- M004: Implement offscreen culling.
- M005: Optimize large-board rendering.
- M006: Measure frame-time percentiles.
- M007: Test graphics across device capabilities.

Acceptance gate:

Original, readable, premium graphics operate consistently across supported screen sizes and measured device performance budgets.

---

# PHASE 12 — MOTION AND ANIMATION ENGINE

## P12-T01: Path-following animation

- M001: Calculate cumulative path lengths.
- M002: Implement arc-length sampling.
- M003: Extend paths in escape directions.
- M004: Animate head and tail positions.
- M005: Preserve arrow length during movement.
- M006: Render corner transitions.
- M007: Remove arrows when animation exits the board.

## P12-T02: Animation state machine

- M001: Define idle state.
- M002: Define anticipation state.
- M003: Define traveling state.
- M004: Define completion state.
- M005: Define cancellation behavior.
- M006: Define animation interruption behavior.
- M007: Implement deterministic synchronization with the puzzle kernel.

## P12-T03: Concurrent movement

- M001: Define logical occupancy policy.
- M002: Define visual occupancy policy.
- M003: Implement animation reservations or safe scheduling.
- M004: Prevent visual arrow intersections.
- M005: Prevent repeated removal events.
- M006: Handle fast input sequences.
- M007: Handle backgrounding during animation.

## P12-T04: Satisfaction effects

- M001: Implement subtle selection feedback.
- M002: Implement successful escape effects.
- M003: Implement collision recoil.
- M004: Implement hint pulses.
- M005: Implement breakthrough feedback.
- M006: Implement regional completion effects.
- M007: Implement level completion effects.
- M008: Implement reduced-motion alternatives.

Acceptance gate:

Animations remain synchronized with logical state under rapid interaction, app interruption and frame-rate variation.

---

# PHASE 13 — SOUND AND HAPTIC ENGINEERING

## P13-T01: Audio infrastructure

- M001: Create independent audio service.
- M002: Preload required sound effects.
- M003: Manage audio lifecycle.
- M004: Handle audio focus.
- M005: Handle muted mode.
- M006: Prevent sound resource leaks.

## P13-T02: Original sound design

- M001: Create or license original tap sound.
- M002: Create escape sound.
- M003: Create collision sound.
- M004: Create hint sound.
- M005: Create breakthrough sound.
- M006: Create completion melody.
- M007: Create optional ambient sound.
- M008: Maintain asset licensing records.

## P13-T03: Responsive sound system

- M001: Synchronize sound with gameplay events.
- M002: Prevent duplicate sound playback.
- M003: Limit excessive overlapping sounds.
- M004: Implement volume configuration.
- M005: Implement optional harmonic combo progression.
- M006: Handle background and resume.

## P13-T04: Haptic system

- M001: Implement light success feedback.
- M002: Implement error feedback.
- M003: Implement breakthrough feedback.
- M004: Implement completion feedback.
- M005: Detect supported device capabilities.
- M006: Respect system and application settings.

Acceptance gate:

Audio and haptic feedback enrich gameplay without delays, duplication, excessive intensity or mandatory sensory effects.

---

# PHASE 14 — COMPLETE UI/UX AND ACCESSIBILITY

## P14-T01: Design system

- M001: Define typography.
- M002: Define color tokens.
- M003: Define spacing.
- M004: Define iconography.
- M005: Define component states.
- M006: Define motion principles.
- M007: Define responsive layouts.

## P14-T02: Application screens

- M001: Splash and startup.
- M002: Home.
- M003: Gameplay.
- M004: Level selection.
- M005: Mode selection.
- M006: Daily challenges.
- M007: Collections.
- M008: Achievements.
- M009: Theme selection.
- M010: Settings.
- M011: Help and tutorial.
- M012: Privacy settings.
- M013: Optional purchase screen.
- M014: Error and recovery screens.

## P14-T03: Gameplay interface

- M001: Implement level indicator.
- M002: Implement life indicator.
- M003: Implement progress indicator.
- M004: Implement hint control.
- M005: Implement undo control.
- M006: Implement restart control.
- M007: Implement pause.
- M008: Implement camera controls.
- M009: Implement completion interface.
- M010: Implement game-over recovery.

## P14-T04: Accessibility

- M001: Implement scalable text.
- M002: Implement adjustable arrow thickness.
- M003: Implement high contrast.
- M004: Implement color-independent indicators.
- M005: Implement accessible control descriptions.
- M006: Investigate accessible board navigation for TalkBack.
- M007: Implement reduced motion.
- M008: Implement separate sound and haptic controls.
- M009: Implement larger touch assistance.
- M010: Test accessibility with representative users where available.

Acceptance gate:

All screens are connected to real functionality. No decorative controls, fake counters or nonfunctional buttons remain.

---

# PHASE 15 — TUTORIAL, HINT AND RECOVERY INTELLIGENCE

## P15-T01: Interactive tutorials

- M001: Teach basic selection.
- M002: Teach arrow direction.
- M003: Teach blocked paths.
- M004: Teach bent arrows.
- M005: Teach zoom and pan.
- M006: Teach hints.
- M007: Teach undo.
- M008: Teach advanced mechanics individually.
- M009: Implement tutorial skipping.

## P15-T02: Explainable hint engine

- M001: Obtain valid moves from the solver.
- M002: Rank hints by educational value.
- M003: Highlight promising regions.
- M004: Highlight escape directions.
- M005: Highlight specific arrows.
- M006: Explain blocked paths.
- M007: Identify nearest blockers.
- M008: Implement guided assistance.
- M009: Invalidate stale hints after state changes.

## P15-T03: Recovery system

- M001: Implement undo.
- M002: Implement restart.
- M003: Implement retry.
- M004: Implement voluntary assistance.
- M005: Implement optional Zen conversion where appropriate.
- M006: Prevent duplicate deductions.
- M007: Verify recovery after app interruption.

Acceptance gate:

Every hint is valid for the current state, and the player can understand why an attempted move is blocked.

---

# PHASE 16 — LEVEL CURRICULUM AND CONTENT LIBRARY

## P16-T01: Curriculum planning

- M001: Define learning objectives for levels 1–10.
- M002: Define geometry progression for levels 11–30.
- M003: Introduce dependencies.
- M004: Introduce dense layouts gradually.
- M005: Introduce varied personalities.
- M006: Introduce recovery levels.
- M007: Introduce milestone puzzles.
- M008: Define long-term progression beyond level 1,000.

## P16-T02: Curated content

- M001: Create handcrafted tutorial levels.
- M002: Generate beginner candidates.
- M003: Generate intermediate candidates.
- M004: Generate expert candidates.
- M005: Generate silhouette candidates.
- M006: Generate relaxing candidates.
- M007: Remove duplicates.
- M008: Review and certify the selected library.

## P16-T03: Content certification

- M001: Validate geometry.
- M002: Validate occupancy.
- M003: Validate solution proof.
- M004: Validate difficulty.
- M005: Validate novelty.
- M006: Validate screen usability.
- M007: Validate serialization.
- M008: Validate generator and ruleset versions.
- M009: Generate content manifests and checksums.

## P16-T04: Endless content

- M001: Implement deterministic seed sequences.
- M002: Implement background generation.
- M003: Implement certified content caching.
- M004: Implement generation timeout handling.
- M005: Implement fallback selection.
- M006: Prevent repetitive consecutive levels.

Acceptance gate:

Every shipped level is certified and reproducible. Aim for at least 1,000 quality-controlled launch levels without sacrificing quality to achieve the count.

---

# PHASE 17 — GAME MODES AND ADVANCED MECHANICS

## P17-T01: Classic mode

- M001: Connect deterministic engine.
- M002: Implement life rules.
- M003: Implement standard hints.
- M004: Implement level progression.
- M005: Implement recovery.
- M006: Verify full gameplay flow.

## P17-T02: Zen mode

- M001: Disable life restrictions.
- M002: Disable time pressure.
- M003: Implement gentle error feedback.
- M004: Implement relaxing visual themes.
- M005: Prevent disruptive monetization.
- M006: Verify complete offline operation.

## P17-T03: Endless and Flow modes

- M001: Connect certified generation.
- M002: Implement personality scheduling.
- M003: Implement session continuation.
- M004: Implement cascade-oriented content.
- M005: Implement fatigue-aware pacing.
- M006: Verify fallback behavior.

## P17-T04: Daily challenges

- M001: Define stable daily challenge identity.
- M002: Define timezone policy.
- M003: Generate or distribute certified daily content.
- M004: Save daily completion.
- M005: Handle date changes.
- M006: Prevent duplicate rewards.

## P17-T05: Artistic silhouette mode

- M001: Create original shape library.
- M002: Connect silhouette generator.
- M003: Implement collections.
- M004: Implement artistic completion reveals.
- M005: Test shape readability.
- M006: Test solution and touch accessibility.

## P17-T06: Advanced mechanics framework

- M001: Define mechanic plugin interface.
- M002: Define state-dependent occupancy.
- M003: Define state-dependent action legality.
- M004: Implement canonical state hashing.
- M005: Implement visited-state tracking.
- M006: Implement bounded breadth-first or depth-first search.
- M007: Investigate A* or IDA* when suitable.
- M008: Define dead-end recovery policies.

## P17-T07: Locked arrows

- M001: Formalize unlock prerequisites.
- M002: Implement lock states.
- M003: Implement key events.
- M004: Implement visual lock indicators.
- M005: Extend solver.
- M006: Generate validated levels.
- M007: Test cycles and unreachable keys.

## P17-T08: Linked arrows

- M001: Define linked movement rules.
- M002: Define simultaneous collision semantics.
- M003: Implement atomic group actions.
- M004: Implement combined occupancy validation.
- M005: Extend solver.
- M006: Test partial failure.
- M007: Generate certified linked-arrow puzzles.

## P17-T09: Rotating and reversible arrows

- M001: Define rotation pivots.
- M002: Define allowed rotation angles.
- M003: Validate transformed geometry.
- M004: Update occupancy atomically.
- M005: Implement reversible direction actions.
- M006: Extend state-space solver.
- M007: Detect repeated states.
- M008: Validate dead-end recovery.

## P17-T10: Portals and gates

- M001: Formalize portal entrance and exit behavior.
- M002: Define direction transformations.
- M003: Detect infinite portal cycles.
- M004: Define gate-switch state.
- M005: Validate changing obstacles.
- M006: Extend solver.
- M007: Verify advanced-level solvability.
- M008: Implement understandable tutorials.

## P17-T11: Additional modes

- M001: Implement optional Time Attack.
- M002: Implement Expert mode.
- M003: Implement Adventure chapters.
- M004: Implement Mastermind strategic mode.
- M005: Implement puzzle creation.
- M006: Implement custom name or text puzzles.
- M007: Implement safe puzzle sharing.
- M008: Validate imported puzzle data.

Acceptance gate:

Each mechanic is independently specified, implemented, tested, teachable and solver-compatible before combining it with other mechanics.

Advanced mechanics must not alter Classic rules unexpectedly.

---

# PHASE 18 — PROGRESSION, REWARDS AND RETENTION

## P18-T01: Progression system

- M001: Implement level completion records.
- M002: Implement chapter unlocking.
- M003: Implement mastery milestones.
- M004: Implement optional experience points.
- M005: Implement progression migration.
- M006: Prevent duplicate progression events.

## P18-T02: Reward system

- M001: Define reward policies.
- M002: Implement atomic reward transactions.
- M003: Implement unique transaction identifiers.
- M004: Implement achievement rewards.
- M005: Implement theme unlocking.
- M006: Implement collection rewards.
- M007: Test process interruption during reward delivery.

## P18-T03: Ethical retention

- M001: Implement optional daily reminders.
- M002: Implement nonpunitive streaks.
- M003: Implement personal milestones.
- M004: Implement player-selected goals.
- M005: Implement optional session summaries.
- M006: Prevent forced engagement patterns.

Acceptance gate:

Progression and rewards are reliable, transparent and independent of artificial difficulty manipulation.

---

# PHASE 19 — PERSISTENCE AND OFFLINE RELIABILITY

## P19-T01: Storage architecture

- M001: Define database schema.
- M002: Implement level progress storage.
- M003: Implement active game-state storage.
- M004: Implement preference storage.
- M005: Implement reward transaction storage.
- M006: Implement content version storage.

## P19-T02: State recovery

- M001: Implement atomic saves.
- M002: Implement command replay where appropriate.
- M003: Restore last committed state.
- M004: Restore camera state.
- M005: Recover from interrupted animation.
- M006: Recover from interrupted rewards.
- M007: Detect corrupted saves.
- M008: Implement safe recovery fallback.

## P19-T03: Lifecycle engineering

- M001: Test backgrounding.
- M002: Test process death.
- M003: Test device rotation.
- M004: Test screen locking.
- M005: Test incoming interruptions.
- M006: Test low-memory conditions.
- M007: Test app updates.

## P19-T04: Migration and versioning

- M001: Implement schema migrations.
- M002: Preserve previous ruleset behavior.
- M003: Preserve generator versions.
- M004: Preserve purchase entitlements.
- M005: Test upgrades from previous supported versions.

Acceptance gate:

The player can close, reopen or interrupt the app without losing committed gameplay progress or receiving duplicate rewards.

---

# PHASE 20 — ONLINE SERVICES AND MONETIZATION

## P20-T01: Online architecture

- M001: Define minimal backend requirements.
- M002: Define API contracts.
- M003: Define optional account behavior.
- M004: Define authentication.
- M005: Define cloud-save synchronization.
- M006: Define conflict-resolution rules.
- M007: Define offline fallback.

## P20-T02: Competitive systems

- M001: Implement identical seeded challenges.
- M002: Define transparent scoring.
- M003: Implement replay submission.
- M004: Implement server-side score validation.
- M005: Detect invalid or duplicate submissions.
- M006: Implement leaderboard pagination.
- M007: Implement friend challenges.
- M008: Implement tournament rules.
- M009: Define assisted versus unassisted rankings.

## P20-T03: Advertising

- M001: Implement advertisement abstraction.
- M002: Implement consent handling.
- M003: Implement appropriate interstitial boundaries.
- M004: Implement frequency caps.
- M005: Implement optional rewarded advertisements.
- M006: Handle no-fill and load errors.
- M007: Prevent duplicate advertisement rewards.
- M008: Verify advertising never blocks offline gameplay.

## P20-T04: Purchases

- M001: Define product catalog.
- M002: Implement billing integration.
- M003: Implement pending purchase handling.
- M004: Implement purchase verification.
- M005: Implement entitlement restoration.
- M006: Implement permanent ad removal.
- M007: Implement optional premium themes.
- M008: Test cancellations, refunds and interrupted transactions.

Acceptance gate:

Core gameplay remains functional without network connectivity.

Any service requiring external credentials must be marked BLOCKED until its real integration can be verified. Test or sandbox integrations must be labeled accurately.

---

# PHASE 21 — INTERNAL PUZZLE ENGINEERING STUDIO

## P21-T01: Level editor

- M001: Implement board editing.
- M002: Implement arrow drawing.
- M003: Implement arrow deletion.
- M004: Implement geometry editing.
- M005: Display occupancy conflicts.
- M006: Display invalid escape paths.
- M007: Implement solver validation.
- M008: Implement versioned level export.

## P21-T02: Solver visualizer

- M001: Display dependency graphs.
- M002: Display blocking relationships.
- M003: Display available moves.
- M004: Highlight critical arrows.
- M005: Display solution sequences.
- M006: Display deadlocks.
- M007: Display advanced state transitions.

## P21-T03: Generation laboratory

- M001: Configure generator parameters.
- M002: Generate candidate batches.
- M003: Inspect individual puzzle DNA.
- M004: Compare generator versions.
- M005: Display rejection reasons.
- M006: Display diversity metrics.
- M007: Approve or reject candidate content.

## P21-T04: Replay debugger

- M001: Import recorded game commands.
- M002: Reconstruct initial state.
- M003: Replay state transitions.
- M004: Inspect occupancy changes.
- M005: Inspect duplicate commands.
- M006: Identify first divergent state.
- M007: Export reproducible bug cases.

Acceptance gate:

Engineers can generate, inspect, solve, certify and debug puzzles without manually modifying production game code.

---

# PHASE 22 — ANALYTICS AND CONTINUOUS IMPROVEMENT

## P22-T01: Measurement infrastructure

- M001: Define event schema.
- M002: Define privacy requirements.
- M003: Measure first successful move.
- M004: Measure confirmed incorrect moves.
- M005: Measure ambiguous touches.
- M006: Measure hint usage.
- M007: Measure completion and abandonment.
- M008: Measure puzzle personality preference.

## P22-T02: Quality analytics

- M001: Identify unusually difficult levels.
- M002: Identify misleading visual layouts.
- M003: Identify high touch-error regions.
- M004: Identify repetitive puzzles.
- M005: Identify long endgame cleanup.
- M006: Identify problematic tutorials.
- M007: Identify performance-related abandonment.

## P22-T03: Improvement pipeline

- M001: Convert evidence into engineering hypotheses.
- M002: Define measurable success criteria.
- M003: Modify generator or UX parameters.
- M004: Run controlled comparisons.
- M005: Verify regression behavior.
- M006: Record experiment outcomes.
- M007: Approve or reject changes.

## P22-T04: Machine learning evaluation

- M001: Identify limitations of rule-based approaches.
- M002: Evaluate available training data.
- M003: Establish baseline prediction accuracy.
- M004: Investigate interpretable prediction models.
- M005: Prevent training and evaluation data leakage.
- M006: Evaluate held-out performance.
- M007: Reject unnecessary complexity.

Acceptance gate:

The project can improve using evidence rather than unsupported assumptions.

No external analytics collection occurs without appropriate privacy controls.

---

# PHASE 23 — COMPREHENSIVE QA, SECURITY AND PERFORMANCE

## P23-T01: Unit and property-based testing

- M001: Test coordinate mathematics.
- M002: Test geometry invariants.
- M003: Test occupancy invariants.
- M004: Test collision semantics.
- M005: Test solver correctness.
- M006: Test generator reproducibility.
- M007: Test progression rules.
- M008: Test rewards and persistence.

## P23-T02: Differential testing

- M001: Compare optimized collision with reference collision.
- M002: Compare graph solver with independent solver.
- M003: Compare incremental graph with reconstructed graph.
- M004: Compare original state with replayed state.
- M005: Compare generated solution with actual command execution.
- M006: Record and minimize counterexamples.

## P23-T03: Stress testing

- M001: Test at least 100,000 generation seeds as an initial target.
- M002: Execute large randomized command sequences.
- M003: Simulate at least 100,000 touch cases as an initial target.
- M004: Test extreme board sizes.
- M005: Test long gameplay sessions.
- M006: Test memory growth.
- M007: Test corrupted inputs.
- M008: Test generator budget exhaustion.

## P23-T04: End-to-end gameplay testing

- M001: Fresh installation.
- M002: First launch.
- M003: Tutorial completion.
- M004: Classic gameplay.
- M005: Blocked moves.
- M006: Hints and undo.
- M007: Game-over recovery.
- M008: Level completion.
- M009: Mode switching.
- M010: Theme switching.
- M011: Daily challenge.
- M012: Offline restart.
- M013: Advanced mechanics.
- M014: Puzzle sharing.
- M015: Reward restoration.
- M016: Purchase sandbox flow.

## P23-T05: Performance engineering

- M001: Measure cold startup.
- M002: Measure warm startup.
- M003: Measure input latency.
- M004: Measure rendering frame times.
- M005: Measure solver execution time.
- M006: Measure generation time.
- M007: Measure peak memory.
- M008: Measure long-session memory growth.
- M009: Measure storage usage.
- M010: Measure battery and thermal behavior where hardware is available.
- M011: Optimize identified bottlenecks.
- M012: Repeat benchmarks after optimization.

## P23-T06: Security and privacy

- M001: Audit dependency vulnerabilities.
- M002: Audit Android permissions.
- M003: Audit exported components.
- M004: Validate imported puzzle data.
- M005: Bound resource-intensive operations.
- M006: Protect credentials and secrets.
- M007: Audit network configuration.
- M008: Audit purchase and reward validation.
- M009: Audit competitive replay validation.
- M010: Audit personal data handling.

## P23-T07: Visual and accessibility verification

- M001: Capture actual screenshots.
- M002: Test small screens.
- M003: Test large screens.
- M004: Test font scaling.
- M005: Test high contrast.
- M006: Test reduced motion.
- M007: Test dark and light themes.
- M008: Test accessibility navigation.
- M009: Inspect animation recordings.
- M010: Fix clipping, overlap and interaction defects.

## P23-T08: Independent bug audit

- M001: Review all feature requirements.
- M002: Identify untested code paths.
- M003: Identify silently ignored failures.
- M004: Identify placeholder implementations.
- M005: Identify unreachable functionality.
- M006: Identify race conditions.
- M007: Identify architectural coupling.
- M008: Fix confirmed defects.
- M009: Add regression tests for each fix.

Acceptance gate:

No unresolved critical defects or unexplained test failures remain. Any remaining limitations are documented and evaluated against release criteria.

---

# PHASE 24 — PRODUCTION RELEASE AND FINAL AUDIT

## P24-T01: Release preparation

- M001: Verify application identifiers.
- M002: Verify release configuration.
- M003: Verify dependency versions.
- M004: Verify target Android requirements.
- M005: Verify signing readiness.
- M006: Build release APK or AAB as appropriate.
- M007: Verify release build installation where possible.
- M008: Execute release-build smoke tests.

## P24-T02: Store readiness

- M001: Create original app icon.
- M002: Create original feature graphic.
- M003: Capture actual gameplay screenshots.
- M004: Prepare accurate store description.
- M005: Prepare privacy policy.
- M006: Prepare Data Safety declarations.
- M007: Verify asset licensing.
- M008: Verify applicable Google Play policies using current official documentation.

## P24-T03: Final requirements reconciliation

- M001: Compare implementation against every feature.
- M002: Compare tasks against every microtask.
- M003: Verify all completion claims.
- M004: Verify actual test evidence.
- M005: Verify integration coverage.
- M006: Identify unresolved assumptions.
- M007: Identify blocked external integrations.
- M008: Identify features requiring real-user validation.
- M009: Generate final completion matrix.

## P24-T04: Independent final engineering audit

Reinspect the application as if another team implemented it.

- M001: Audit architectural boundaries.
- M002: Audit algorithm correctness.
- M003: Audit mathematical invariants.
- M004: Audit gameplay experience.
- M005: Audit UI/UX.
- M006: Audit audio and animations.
- M007: Audit reliability.
- M008: Audit offline behavior.
- M009: Audit security.
- M010: Audit performance.
- M011: Audit release readiness.
- M012: Attempt to disprove completion claims.
- M013: Correct discovered defects.
- M014: Execute final regression tests.

## P24-T05: Final audit package

- M001: Generate FINAL_ENGINEERING_REPORT.md.
- M002: Generate FINAL_AUDIT_PACKET.md.
- M003: Generate REMAINING_WORK.md.
- M004: Export machine-readable task registry.
- M005: Export requirements traceability.
- M006: Export executed test summary.
- M007: Export measured benchmark results.
- M008: Export bug-resolution history.
- M009: Export release artifact locations.
- M010: Produce the mandatory final copyable audit report.

---

# SECTION C — ALGORITHM ENGINEERING REQUIREMENTS

Investigate and implement algorithms according to demonstrated requirements.

## Fundamental algorithms

- Computational geometry.
- Directional ray casting.
- Grid occupancy matrices.
- Bitset occupancy indexes.
- Distance-to-segment and polyline calculations.
- Spatial hashing.
- Coordinate transformations.
- Arc-length parameterization.

## Graph algorithms

- Directed dependency graphs.
- Kahn's topological sorting.
- Strongly connected components.
- Longest path in a DAG.
- Incremental dependency updates.
- Reachability analysis.
- Connected-component analysis.
- Structural fingerprints.

## Procedural generation

- Deterministic PRNG.
- Guaranteed-solvable reverse construction.
- Graph-first spatial synthesis.
- Shape-mask generation.
- Constraint solving.
- Bounded rejection sampling.
- Canonicalization and duplicate detection.

## Optimization research

- Beam search.
- Simulated annealing.
- Genetic mutation operators.
- Pareto optimization.
- MAP-Elites.
- Multi-objective candidate evaluation.

Only retain sophisticated algorithms when they provide measurable benefits over simpler implementations.

## Advanced puzzle search

- Breadth-first search.
- Depth-first search.
- A* search.
- IDA* search.
- State hashing.
- Transposition or visited-state tables.
- Cycle detection.
- Resource-constrained search.
- Bounded computation.

For advanced mechanics, explicitly distinguish:

- At least one valid solution exists.
- Every reachable state is solvable.
- Intentional dead ends exist but are recoverable through undo or restart.

Do not confuse these guarantees.

## Player intelligence

- Rule-based adaptive scheduling.
- Multi-dimensional mastery profiles.
- Difficulty prediction.
- Bayesian estimation where justified.
- Human-like simulation.
- Preference-aware recommendations.
- Controlled experiment analysis.

The game must not require generative AI or internet access to perform ordinary puzzle solving and generation.

---

# SECTION D — ENGINEERING QUALITY GATES

Treat the following as proposed initial targets. Revise only with documented measurements and justification.

| Metric | Initial target |
|---|---|
| Published puzzle solvability | 100% |
| Invalid published geometry | Zero |
| Known deterministic replay mismatches | Zero |
| Duplicate committed rewards | Zero |
| Generation stress test | 100,000 seeds |
| Random state-transition tests | 1,000,000 transitions |
| Simulated touch cases | 100,000 |
| Core branch coverage | At least 95%, with meaningful assertions |
| Curated launch levels | At least 1,000 certified levels |
| Rendering | Target 60 FPS on defined representative devices |
| Frame budget at 60 FPS | Approximately 16.7 ms |
| Visible input feedback | Target within 50 ms |
| Offline core functionality | Fully operational |
| Critical unresolved defects | Zero |

Track median, p95, p99 and worst-case results where appropriate.

Do not report average FPS alone as evidence of smoothness.

Do not claim crash-free session percentages without sufficient actual session data.

Use smaller test batches during development and execute full stress targets at the appropriate release gates.

---

# SECTION E — MANDATORY REPORTING PROTOCOL

## E1. Microtask completion report

After completing each microtask, update the persistent task registry with:

```text
MICROTASK ID:
PARENT TASK:
STATUS:
DEPENDENCIES:

EXPECTED BEHAVIOR:

IMPLEMENTATION:
- What was changed
- Why it was changed

FILES AND SYMBOLS:
- Path
- Class/function
- Relevant line range or commit

TESTS:
- Test name
- Command executed
- Exit code
- Actual result

EDGE CASES VERIFIED:

KNOWN LIMITATIONS:

ACCEPTANCE CRITERIA:
- PASS / FAIL / NOT_RUN

NEXT DEPENDENCY-READY TASK:
```

Do not fill reports with generic statements such as "everything works perfectly."

## E2. Phase completion report

At the end of each phase, generate a report in `docs/reports/phases/`.

Use this exact structure:

```text
PHASE COMPLETION REPORT

Phase:
Git commit:
Date:
Environment:

1. PHASE OBJECTIVES

2. IMPLEMENTED FEATURES

3. TASK COMPLETION MATRIX
Task ID | Description | Status | Evidence

4. MICROTASK COUNTS
Total:
Verified:
Integration verified:
Failed:
Blocked:
Pending:

5. FILES CREATED

6. FILES MODIFIED

7. ALGORITHMS IMPLEMENTED

8. ARCHITECTURE DECISIONS

9. TEST COMMANDS EXECUTED

10. ACTUAL TEST RESULTS
Passed:
Failed:
Skipped:
Not run:

11. PERFORMANCE RESULTS

12. BUGS DISCOVERED

13. ROOT CAUSES

14. BUGS FIXED

15. REGRESSION TESTS ADDED

16. VISUAL OR RUNTIME EVIDENCE

17. REMAINING LIMITATIONS

18. UNVERIFIED ASSUMPTIONS

19. EXTERNAL BLOCKERS

20. ACCEPTANCE GATE
PASS / FAIL / BLOCKED

21. NEXT PHASE AND DEPENDENCIES

22. INDEPENDENT AUDITOR QUESTIONS
```

Produce a concise user-facing copy of this report at each phase boundary so the owner can submit it to ChatGPT for external review.

## E3. Final copyable report

Once all scoped work is complete or every genuine remaining blocker is documented, generate the following report directly in the conversation and save it to:

`docs/reports/FINAL_AUDIT_PACKET.md`

```text
============================================
ARROW PUZZLE FINAL INDEPENDENT AUDIT PACKET
============================================

PROJECT:
REPOSITORY:
BRANCH:
COMMIT:
APP VERSION:
AUDIT DATE:

A. EXECUTIVE COMPLETION SUMMARY

Total phases:
Completed phases:
Total features:
Verified features:
Integration-verified features:
Total tasks:
Total microtasks:
Verified microtasks:
Failed microtasks:
Blocked microtasks:
Pending microtasks:

B. PHASE-BY-PHASE STATUS

P00:
P01:
P02:
...
P24:

C. COMPLETE FEATURE MATRIX

Feature ID:
Feature name:
Implementation status:
Runtime verification:
Test evidence:
Known limitations:

Repeat for every feature.

D. ARCHITECTURE SUMMARY

Module structure:
State management:
Puzzle kernel:
Rendering:
Persistence:
Online services:

E. ALGORITHM REPORT

For every implemented algorithm:

Algorithm:
Purpose:
Implementation location:
Correctness evidence:
Time complexity:
Space complexity:
Benchmark:
Known limitations:
Reason chosen over alternatives:

F. LEVEL GENERATION REPORT

Seeds attempted:
Successful generations:
Failed generations:
Invalid candidates rejected:
Certified levels:
Duplicate levels rejected:
Solver verification failures:
Generation time percentiles:
Puzzle personality distribution:
Difficulty distribution:

G. GAMEPLAY CORRECTNESS

Movement:
Collision:
Dependencies:
Life management:
Hints:
Undo:
Restart:
Completion:
Advanced mechanics:

Include evidence for each.

H. PLAYER EXPERIENCE

Touch accuracy:
Gesture handling:
Camera:
Animations:
Sound:
Haptics:
Accessibility:
Tutorial:
Progression:

I. PERFORMANCE RESULTS

Device specifications:
Android version:
Build variant:
Startup measurements:
Frame-time percentiles:
Input latency:
Memory consumption:
Generation speed:
Solver speed:

J. TEST RESULTS

Exact commands:
Unit tests:
Integration tests:
Property-based tests:
Differential tests:
Instrumentation tests:
End-to-end tests:
Stress tests:
Skipped tests:
Failed tests:
Tests not executed:

K. BUG AND RISK REGISTER

Critical:
High:
Medium:
Low:

Resolved bugs:
Unresolved bugs:
Known technical debt:

L. SECURITY AND PRIVACY

Dependencies:
Permissions:
Data handling:
Credentials:
Network:
Purchases:
Competitive validation:

M. REA RESEARCH

Tools actually executed:
Targets inspected:
Verified observations:
Unsupported hypotheses:
Unavailable investigations:

N. REAL PLAYER VALIDATION

Participants:
Methodology:
Actual observations:
Results:
Limitations:

If not conducted, state NOT_RUN.

O. RELEASE READINESS

Debug build:
Release build:
Signing:
APK/AAB:
Installation test:
Store assets:
Privacy policy:
Data Safety:
External configuration:

P. REMAINING WORK

Every incomplete feature:
Every blocked dependency:
Every unverified requirement:
Every missing test:
Every unresolved performance issue:

Q. QUESTIONS FOR INDEPENDENT REVIEWER

Which architectural decisions should be
challenged?

Which algorithm assumptions need inspection?

Which areas have the weakest evidence?

Which features require additional testing?

What could still fail in real-world usage?

R. FINAL VERDICT

READY_FOR_INTERNAL_TESTING
READY_FOR_CLOSED_TESTING
READY_FOR_PRODUCTION
NOT_READY

Select only the verdict supported by evidence.

============================================
END OF INDEPENDENT AUDIT PACKET
============================================
```

Never declare production readiness merely because the application compiles.

---

# SECTION F — FINAL EXECUTION RULES

1. Inspect the actual repository before implementation.
2. Preserve existing valid work.
3. Do not restart the entire project unnecessarily.
4. Use REA where available and appropriate.
5. Complete the task registry before uncontrolled feature expansion.
6. Expand this task tree whenever additional required microtasks are discovered.
7. Work sequentially according to dependencies.
8. Independently verify important optimized algorithms.
9. Test after every meaningful implementation change.
10. Never hide failed or skipped tests.
11. Never invent benchmark measurements.
12. Never confuse a mock integration with a production integration.
13. Never claim visual quality without inspecting rendered screens.
14. Never claim human satisfaction without human evidence.
15. Never publish unvalidated puzzle content.
16. Never silently weaken acceptance criteria.
17. Never add architectural complexity without a reason.
18. Maintain deterministic and reproducible gameplay.
19. Maintain complete offline core functionality.
20. Deliver the final independent audit packet.

The owner will submit phase reports and the final audit packet to an independent ChatGPT reviewer.

When corrective feedback is received:

- Register it as an independent audit finding.
- Assign severity.
- Identify affected requirements.
- Investigate the actual code.
- Confirm or disprove the finding using evidence.
- Implement corrections where required.
- Add regression tests.
- Rerun relevant verification.
- Update the master task registry.
- Produce a corrective audit report.

Begin with Phase 00 now. Do not merely summarize these instructions. Create the execution records, inspect the real project, establish the baseline and proceed with actual engineering work.
