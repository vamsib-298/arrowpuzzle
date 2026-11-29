# Arrow Atlas V5-01 — Product inventory and simplification review

Status: **V5-01 inventory: 11 modes, 19 dialog states, four viewport captures. V5-02 public-source research; native competitor gameplay remains unverified. V5-03 now continues Classic past 1,000. See the [historical baseline](#measured-baseline), [generator identity correction](#v5-03-generator-identity-correction), and [post-change evidence](./INFINITE_PROGRESSION_ARCHITECTURE.md).**

Date: 28 November 2026

Scope: working-tree UI and product code at the recorded baseline, existing master registry and Audit 003, prior R002 findings, available Android captures, and public competitor evidence. The [competitor register](./COMPETITOR_BLACKBOX_RESEARCH.md#8-follow-up-evidence) distinguishes listings, reviews, promotional stills and direct interaction with the 2048 web tutorial. No native competitor was played.

## Executive summary

The current app already opens directly into a puzzle, which fits the requested “open → play → win/lose → continue/retry” loop. The primary board is surrounded by a broad mode picker, achievement and settings buttons, library, tutorial and Studio entry points. Several of these expose developer/research capabilities alongside ordinary play. Settings also mix accessibility, presentation, analytics, ads and a sandbox storefront.

The recommendation is to **keep the puzzle loop and reliability/accessibility foundations**, make optional play styles secondary rather than deleting them, and hide research tools and nonfunctional service status from the ordinary path. Do not delete saved fields, modes, or schemas during a UI simplification. The current mock purchase/refund controls are a release-readiness issue already identified by Audit 003; remove them from production-facing UI only after checking flavor/build and save compatibility.

This is a classification, not authorization to remove features. The V5-01 audit changed no player-facing behavior. V5-03 then corrected provenance and added Classic continuation without deleting modes or changing packaged layouts.

## Evidence reviewed

- Current `index.html` and the relevant `game.js`, `generator.js`, `engine.js`, `mechanics.js`, and `services.js` sections for the board, modes, dialogs, progression, settings, Workshop/Studio, solver and purchase/ad adapters.
- `docs/master/MASTER_TASK_REGISTRY.json`, `FEATURE_MATRIX.md`, `MASTER_PLAN.md`, `PROGRESS_TRACKER.md`, `REQUIREMENTS_TRACEABILITY.md`.
- `docs/reports/AUDIT003_EVIDENCE_RECONCILIATION.md`, `REMAINING_WORK.md`, `MOBILE_USABILITY_REPORT.md`, and `docs/research/REFERENCE.md`.
- Current R002 agent reports and research results where available; six-theme Android board, settings and victory captures under `research/r002/android/visual/`.
- Existing browser accessibility captures for the mode chooser at 200% text, Classic HUD, victory dialog at 200% text, settings, Studio, Adventure at 200% text, forced-colors Adventure, and keyboard focus. These are supplementary browser evidence, not Android captures.
- The V5-02 report's official Google Play listings and Apple's iTunes Search/Lookup API records.

Audit 003 is an important constraint on this review: it records that **77 completion claims were downgraded** after evidence reconciliation and that multiple UI, progression, migration, billing and device-verification tasks remain incomplete or blocked. The master registry is therefore a map of prior scope, not proof that each visible feature is product-ready. The registry contains 902 microtasks at its documented baseline; V5 work should reconcile to those tasks instead of creating duplicates.

The Android screenshots are debug-build evidence from the earlier R002 run, not a final release build or human usability study. They show a board, victory dialog and settings dialog; they do not prove all modes or every setting at every device size.

The initial competitor scan examined store descriptions and metadata. The follow-up inspected two promotional screenshots, additional store panels and reviews, and an adjacent web-game tutorial. The publisher-linked trailer did not play. Native first launch, touch handling, recovery and performance remain **unverified**. Ambiguous names such as “Arrow Tap” are pinned to specific listings.

The existing browser captures add limited states: mode chooser and win dialog at 200% text, Classic HUD, settings, Studio, Adventure at 200% text, forced-colors Adventure, and keyboard focus on Hint. They are useful for identifying visible controls and clipped content, but do not constitute a complete screen/viewport sweep or Android evidence. For example, the 200%-text mode chooser and victory dialog show only a scrollable subset of their content in the captured viewport.

### Source anchors

- The single primary board and its directly visible controls are in `app/src/main/assets/index.html:9-54`; it has no separate home/resume screen.
- Mode names and theme names are defined in `app/src/main/assets/game.js:4-15`.
- Local persistence and the XP ledger are in `game.js:234-315`; mode categories and stream bound are in `game.js:322-342`; board selection is in `game.js:344-374`.
- Win/failure/retry/pause/library are in `game.js:1034-1092`.
- Settings, sandbox storefront, local service-status panel and mastery view are in `game.js:1094-1245`.
- The five Studio tabs and the Workshop screen are in `game.js:1247-1454`; the four-step tutorial and mode chooser are in `game.js:1456-1488`; the explicit Hint button handler starts at `game.js:1490`.
- Generator seed arithmetic and current generator version are in `app/src/main/assets/generator.js:5-10,103,139`.
- The six-theme live Android captures include [the board](../../research/r002/android/visual/light-1-board.png), [victory dialog](../../research/r002/android/visual/light-4-win.png) and [settings](../../research/r002/android/visual/settings-sheet-before.png).

## Current player-facing inventory and recommendation

Classification definitions:

- **KEEP** — supports the core loop, accessibility, correctness or reliable recovery.
- **SIMPLIFY** — retain the purpose but reduce steps or visible choices.
- **CONSOLIDATE** — group related options without merging their saved identities or changing their rules.
- **HIDE_FROM_PRIMARY_UI** — retain for existing users/power users but move out of the first-play path.
- **DEFER** — do not expand or promote until a stated proof or human test exists.
- **REMOVE_AFTER_COMPATIBILITY_REVIEW** — remove the current surface only after confirming release/build and persisted-data compatibility.

| Surface or capability | Current evidence | Classification | Reason / safe boundary |
|---|---|---|---|
| Puzzle board, arrow removal, remaining count, clear/block feedback | Main `index.html` board and toolbar; `game.js` render/command paths | **KEEP** | This is the product. Keep rules and saved board state stable while simplifying navigation. |
| Classic, three lives | `game.js` mode label and mode chooser; lifecycle and Android captures | **KEEP** | Best fit for the default learn-and-progress loop. Keep it as the first/default path. |
| Undo, pause/resume, retry, next puzzle, victory/failure dialogs | `game.js` `undo`, `restart`, `terminal`, `showPause`; UI actions in `index.html` | **KEEP** | These are recovery and continuation, not feature clutter. Preserve exactly-once win/reward behavior. |
| Manual Hint | Explicit toolbar button and click handler in `game.js` | **KEEP** | Keep assistance player-initiated. V5-06 must separately verify no solver result leaks before activation and make the resource/deduction transaction atomic. |
| Pinch zoom, pan, fit/zoom control and larger tap area | `index.html` zoom control; `touch.js`; Audit 003 mobile usability report | **KEEP** | Supports accurate input, especially on dense boards. Do not simplify by removing access to the board. |
| Zen | Separate mode; `game.js` creates unlimited-life session for Zen | **CONSOLIDATE** | Keep the no-lives practice option, but present it as a secondary play style or rule choice. Preserve existing `zen` save key and semantics. |
| Daily | Separate date-keyed board and completion reward | **HIDE_FROM_PRIMARY_UI** | Useful optional replay, not required to understand the main campaign. Keep its saved history and daily identity. |
| Adventure / advanced mechanics | Nine chapter-based rules-2 levels; lock, link, rotate, reverse, portal and gate mechanics in tutorial | **HIDE_FROM_PRIMARY_UI** | Preserve the authored content and rules. Introduce it after the basic loop or place it under “More”; do not mix it into first-run Classic. |
| Endless, Flow and Expert generated streams | `game.js` treats these as stream modes; generator creates boards with deterministic seeds and bounded attempts | **CONSOLIDATE** | Group generated/repeatable play under a secondary “More puzzles” entry. Do not claim mathematically infinite unique content: the current stream has a finite index bound and seed space. V5-03 must design identity/versioning before changing it. |
| Silhouettes and text-shaped puzzles | Silhouette mode plus Studio text-puzzle tab | **HIDE_FROM_PRIMARY_UI** | Keep as optional variety. It should not compete with “Play/Resume” on first launch. |
| Time Attack and Mastermind | Separate modes in the current mode list | **DEFER** | Preserve compatibility, but do not promote or add variants until state-machine, accessibility and human challenge value are verified. |
| Workshop, Visual Editor, Text Puzzle, Solver Graph, Generation Lab, Replay Debugger | Workshop entry and five Studio tabs in `game.js` | **HIDE_FROM_PRIMARY_UI** | These are valuable creator/research tools, but are not part of the ordinary player loop. Keep accessible through a clearly secondary tools entry; never delete existing custom puzzles. |
| Tutorial / How to play | Four-step modal and persistent `tutorialDone` flag | **SIMPLIFY** | Keep a short, skippable first-play lesson. Reveal advanced rules only when entering Adventure. Preserve the completion flag. |
| Puzzle library / direct level entry | Library accepts a numeric puzzle from the packaged corpus | **HIDE_FROM_PRIMARY_UI** | Useful for replay and QA, but secondary to Continue/Next. Keep for compatibility and testing. |
| Achievements, XP, mastery statistics | Header star opens mastery; XP ledger and achievements in `game.js` | **HIDE_FROM_PRIMARY_UI** | Keep durable records and reward invariants, but make them optional. Avoid making a player learn XP/achievement terminology before solving a puzzle. |
| Theme, font size, thicker arrows, larger tap area, reduced motion | Settings; six themes and accessibility preferences in `game.js` | **KEEP** | Keep accessibility controls easy to find. Group them under “Display & accessibility”; retain high contrast and large text. Cosmetic themes may be a subordinate selector. |
| Sound effects, ambient pad, haptics | Optional settings and game feedback paths | **CONSOLIDATE** | Keep optional and grouped under “Sound & feedback.” Verify defaults, Android audio focus and haptic toggles before shipping changes. |
| Adaptive difficulty and local mastery analytics | Settings include “Adaptive difficulty” and “Local mastery stats”; current default is enabled for personalization | **DEFER** | Keep the existing stored preference for compatibility, but do not expand/promote adaptive pacing until consent-based player validation. Never tie it to spending, ads or resource balance. |
| Daily reminder | Optional local reminder setting | **HIDE_FROM_PRIMARY_UI** | Keep opt-in and permission-gated, but make it subordinate to gameplay and settings. Do not turn it on by default. |
| “Cloud & Leaderboard Status” | Settings action opens a local compliance/status description; Audit 003 says production backend is blocked | **REMOVE_AFTER_COMPATIBILITY_REVIEW** | Do not imply live cloud or leaderboard service. Hide/remove the nonfunctional player-facing status until a real service exists. Keep local-only/offline play. |
| “Shop & Sandbox Purchases”, Buy (Sandbox), Refund (Test), ad-consent sandbox | Settings/shop controls in `game.js`; Audit 003 flags mock controls in the release APK and real billing as blocked | **REMOVE_AFTER_COMPATIBILITY_REVIEW** | No mock production purchase flow. First confirm build variants, entitlement-save compatibility and test needs; then ensure sandbox controls cannot appear in release. |
| New puzzle families from R002 prototypes | GF(2), colouring, flow, modular rotation and scheduling research reports | **DEFER** | Research prototypes only. None has a production renderer, full UX validation and device integration proof. Do not add them simply to increase mode count. |
| Procedural expressions / character system | No current player-facing implementation established in reviewed UI | **DEFER** | Not needed for the loop. Prototype only if a later visual design test shows a clear purpose; do not infer player emotion. |

## First-play path assessment

The app's initial surface is already the board rather than a separate home screen. That is a strength to preserve. The visible board has a mode dropdown, a header achievements button, settings, a library button, progress/lives, zoom, status text, Hint/Undo/Pause, and footer links to How to play and Studio. The current first screen therefore exposes several nonessential choices at once.

The smallest V5 direction is:

1. Keep opening directly to the saved/current Classic board.
2. Keep the primary board controls and explicit Hint, Undo and Pause.
3. Keep victory/failure with the next/retry choices and a clear way back.
4. Move mode selection, library, achievements, Workshop/Studio and optional reminders into secondary navigation.
5. Keep accessibility controls reachable from a compact settings surface.
6. Remove sandbox purchase and false cloud/leaderboard affordances from the release surface only after compatibility/build-flavor review.

This is a source-based recommendation, not a validated claim that users will find it easier. V5-07 requires rendered visual regression coverage, and any experience claim requires consent-based human testing.

## V5-02 competitor evidence (initial store-text pass)

The first-party scan covered the requested arrow games where a listing could be identified, plus Unblock Me, Tap Away and Mini Metro as adjacent references. Names are ambiguous; the report records exact package/store IDs so future work does not compare the wrong app.

Examples independently checked against official listing pages during this pass:

- Google Play describes **Arrow Tap: Brain Puzzle** as having three hearts, a Hint and Lines aid, growing boards, daily challenges, and offline level play. This is the developer's listing text, not an observed app test.
- Google Play describes **Arrow Escape by klebo** as a TV-remote puzzle with 400 puzzles, three hearts, hints, no timers, and automatic progress saving. This is also listing text only.
- The report records **Unblock Me** as marketing over 18,000 puzzles and online/offline play, with ads and in-app purchases shown in store metadata. The current ad cadence and in-app behavior were not observed.

These are category examples, not evidence that the features improve retention or usability. No feature should be adopted from a listing alone. See the [follow-up evidence](./COMPETITOR_BLACKBOX_RESEARCH.md#8-follow-up-evidence) for the 17-reference register and remaining native-device gaps.

## Reconciliation with existing work

| V5 task | Existing registry/evidence to reuse | Remaining V5-specific work |
|---|---|---|
| V5-01 product inventory | Audit 003; `MASTER_TASK_REGISTRY.json`; P14 screens, P17 modes, P18 rewards, P19 persistence, P20 economy, P21 tools | Source inventory and initial disposition are recorded; finish all-screen Android/runtime inspection and compatibility review before hiding/removing controls. No existing task is marked complete by this report. |
| V5-02 competitors | P01-T04 and `docs/research/REFERENCE.md` (publisher listing/review only; reference executable access was blocked); [COMPETITOR_BLACKBOX_RESEARCH.md](./COMPETITOR_BLACKBOX_RESEARCH.md) | Store metadata/descriptions gathered; hands-on black-box coverage, screenshots/trailers and all unlisted behaviors remain unverified. P01-T04's pre-existing listing/review status is not evidence of hands-on coverage. |
| V5-03 infinite progression | P06 generation, P16 curriculum/endless, P19 versioning; A04I-1/4 | Classic and Zen use exact decimal progression and checked generation after 1,000. Actual collisions show why seeds cannot key wins. See [contracts, limits and tests](./INFINITE_PROGRESSION_ARCHITECTURE.md); a multi-version archive and unlimited unique geometry are not claimed. Optional stream limits are unchanged. |
| V5-04 puzzle quality | P05 graph/solver work; P06/P07 generation and DNA; R002 proof and experiment reports | Use only validated structural metrics; no synthetic proxy presented as human difficulty. |
| V5-05 state machine | P03 state contracts; P15 recovery; P18 rewards; P19 lifecycle | Reconcile recent frame-rate-dependent undo-after-win and rapid-input findings; exact-once terminal transitions. |
| V5-06 hints | P15-T02 explainable hints; R002 reward/persistence and hint audits | Explicit-request leakage audit and transactional resource protocol. |
| V5-07 UI | P14 screens/accessibility; P23 visual checks; Android screenshots | Premium/minimal layout proposal and visual regressions across supported sizes; no broad redesign before decisions. |
| V5-08 motion | P12 animation; R002-06 analytical curve/frame tests; Android R002-09 | Use physical-device measures and fix confirmed state/timing defects before adding effects. |
| V5-09 expression | Existing celebration/audio/haptic paths | New feature only after a concrete UX need and prototype; not required for launch. |
| V5-10 pacing | P09 DDA and P08 human calibration; R002 pacing research | Human validation remains blocked; ensure spending/ad independence. |
| V5-11 economy | P18/P20; R002 CRDT, zero-credit and reward integrity work | Production purchase/ad tests require credentials/services; sandbox controls must remain non-production. |
| V5-12 research | Existing 13 registries and R002 experiment reports | Reconcile evidence and update existing registries, do not duplicate them. |
| V5-13 simulation | P08 virtual players; P23 stress/property tests | Add long-progression workload only after versioned generator and save identity contracts are defined. |
| V5-14 Android | P23/P24 and R002 physical A54 captures/tests | Final build evidence must be rebuilt after all accepted code changes; current captures are not final-release proof. |
| V5-15 release packet | P24 final reconciliation and release tasks | New V5 reports, exact artifact hashes, final tests and signed-release blockers. |

## Compatibility guardrails

- Do not delete `book.mode`, session keys, wins, XP ledger, entitlements, achievements, or reminder/settings fields as part of visual simplification.
- Keep mode IDs stable even if the UI label or navigation changes.
- Keep custom puzzle data and Workshop/Studio capabilities loadable for existing saves.
- Hide sandbox UI by build type only after tests prove debug tooling remains available and release builds cannot expose it.
- Active boards are stored as full board data in `boardSig` and resolved through `ProfileJournal.resolveBoard` when a newly generated/catalog candidate differs. A focused regression test now covers this fallback; Audit 003's statement that this fallback is absent is stale for the current working tree. End-to-end upgrade coverage across changed catalog levels remains open.
- Do not state that content is infinite or unique without bounds/period analysis. The current stream is capped at `2147483646` in `game.js`; the generator uses 32-bit seed arithmetic in `generator.js`.

## Open items / stop conditions

1. Review V5-02's first-party evidence before making competitor-derived product decisions.
2. Capture and review every current screen/state (tutorial, pause, failure, library, all settings sections, shop/status, achievements, Workshop and five Studio tabs) on supported Android viewports; available phone evidence covers only a subset.
3. Obtain consent-based player evidence before claiming difficulty, onboarding, retention, or usability improvements.
4. Reconcile all current R002 agent findings and test results against the live master registry; do not mark any task complete from a report alone.
5. Complete release-build inspection of sandbox shop and cloud/leaderboard surfaces before changing them.
6. Preserve the [V5-03 identity and snapshot contracts](./INFINITE_PROGRESSION_ARCHITECTURE.md) before introducing a second generation algorithm or changing the shipping Android package.

No packaged puzzle geometry changed. The first V5-03 change corrected provenance; the later continuation adds generated boards through Next and the library.

### V5-03 generator identity correction

The current algorithm is generator version 2. A prior audit found that all 1,000 shipped levels and two content tools stamped version 3 even though they used the v2 runtime, while `generateBoard` silently ignored a requested version. The working tree now exports the runtime version, validates explicit generation requests, and uses that value in save defaults, worker requests, and content-generation tools. All shipped level metadata is normalized to v2; `contentRevision` 2/3 remains unchanged.

`ProfileJournal.resolveBoard` already reconstructs the saved board when the current candidate differs. The new focused test exercises that contract. A comparison against `HEAD` verified that all 1,000 level records are unchanged except for `generatorVersion`.

Validation:

- `node --test tools/test-generator-identity.cjs` — 3 tests passed.
- `node tools/test-stage02.cjs` — passed.
- `node --test tools/test-stage05-persistence.cjs` — 2 tests passed with `CHROME_BIN` set to the installed headless Edge executable. The default Chrome path was unavailable; the test was rerun successfully in Edge.

## Measured baseline

The measurements below are from a disposable browser profile on 28 November 2026.
Git parent: `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`, **with uncommitted changes**.
The [raw observation](../testing/evidence/v5/product-surface.json) includes a SHA-256 for
each inspected HTML, CSS and JavaScript asset. The working tree continued changing
during the investigation; use these hashes, not the branch name, to identify this baseline.
No account, existing player's save, purchase or live ad was used.

| What the player sees | Observation and decision |
|---|---|
| Cold start and resume | A new profile opens on a playable four-arrow board. There are ten non-board button elements participating in layout, including disabled Undo. No home or tutorial gate. **KEEP** direct entry; resume the existing mode rather than silently switching returning players to Classic. |
| Board chrome | Level, hearts, theme-aware ink and accessible status have a purpose. **SIMPLIFY** the separate family badge, percentage bar and remaining count; a player need not know what “Breather” means. Keep remaining/lives accessible to assistive technology. |
| Selection, long press, keyboard and minimap | **KEEP** preview of the player's *own selection*, board coordinates, cancellation, zoom and non-pointer access. The minimap appears when zoomed, not only in Expert. Long press is 380 ms in the handler, not the 550 ms described by the guide. It calls native haptics directly without testing the preference. Check the toggle on a device. |
| Blocked/escaped, milestones, sound and motion | **KEEP** feedback about the action just taken: escape ghost, recoil, region/quarter completion, victory; preserve quiet and reduced-motion choices. **REMOVE_AFTER_COMPATIBILITY_REVIEW** the *unsolicited next-arrow cue*, not these effects. On Puzzle 1, activating arrow ID 0 turned live ID 1 into `.breakthrough` with **zero hints used** and no hint ray. Undo restored its blocker but left the cue on that now-blocked arrow. A test looking only for an inactivity timer or `.ray-guide` would miss both. Also examine blocker markings, unlock-count text and the breakthrough sound independently before V5-06 acceptance. |
| Failure and retry | **SIMPLIFY** the failure choices: make Retry primary, keep Undo and Zen as secondary recovery. Today Undo comes first. Three blocked commands took three lives; Retry restored identical geometry, three lives and zero attempts. This observation does not certify every lifecycle race. |
| Clearing the last packaged level | **KEEP** the packaged board, **CONSOLIDATE** its continuation into the same Classic campaign. Replaying the stored solution at level 1,000 produced a win with only *Puzzle library* and *Play again*. Asking the player to switch to Endless is not continuation. |
| Preferences and local stats | **KEEP** reset of local mastery as a privacy control, separate from save deletion. **HIDE_FROM_PRIMARY_UI** the XP badges, progress counters and debug guest/challenge identifiers. Keep the saved opt-ins, earned records, daily dates and reset semantics. |
| Currency and optional services | **DEFER** spendable coins, rewarded continuation and subscriptions until there is durable accounting and an actual provider. The three listed sandbox SKUs are non-consumables; a Founder pass is **not** an expiring subscription. XP is not a coin balance. Hints presently have no spend transaction; repeated requests can count more than once. |
| Solver, generator, analytics | **KEEP** exact ray/blocker compilation, topological solve and independent witness replay behind the board. **HIDE_FROM_PRIMARY_UI** solution traces, seed choices, batch quality, replay diffs and playtest exports. Keep Workshop import/export and advanced rules accessible to owners of existing custom boards. They do not belong on the default board. |

### Layout evidence

These are real browser screenshots at CSS pixel ratio 1, not mockups, Android
screenshots or claims about all devices. The first screen was captured at scroll position zero.

| CSS viewport | Bottom of toolbar / viewport height | What is visible |
|---|---:|---|
| [320 x 568](../testing/evidence/v5/classic-320x568.png) | 644 / 568 px | Board fits, but Hint, Undo and Pause require scrolling. |
| [390 x 800](../testing/evidence/v5/classic-390x800.png) | 759 / 800 px | Toolbar fits; optional Studio link is still in the first view. |
| [800 x 390](../testing/evidence/v5/classic-800x390.png) | 576 / 390 px | Even the bottom of the board is clipped at first paint. |
| [800 x 1280](../testing/evidence/v5/classic-800x1280.png) | 846 / 1280 px | Board and controls fit in the centered column. |

Compare the [failure actions](../testing/evidence/v5/classic-loss.png) with the
[last Classic victory](../testing/evidence/v5/classic-1000-win.png).
V5-07 should test **vertical reachability** at normal text sizes, not just
horizontal overflow. At enlarged text, allow intentional scrolling rather than
shrinking controls or hiding accessibility settings.

### Four edge cases on the pinned APK's web assets

A [separate disposable browser run](../testing/evidence/v5/secondary-transitions.json)
served the JS/HTML/CSS/WAV files extracted from the debug APK identified below.
This exercised the browser engine, **not** the native Kotlin bridge.

1. **Victory navigation:** Clear Puzzle 1 normally. Next, Library and Play again
   are present. Invoke the app Back handler: the dialog closes, the board stays
   won, **no visible Next remains**, and XP stays at 40. The serial guard in
   `terminal()` suppresses re-presentation as well as duplicate handling. V5-05
   must separate an idempotent award from the ability to reopen the victory UI.
2. **Two explicit hints:** Activate Hint twice without a move. One ray is
   visible, all four arrows and three lives remain, but the hint counter is
   already **2**. Repeating an explanation must not turn into a second charge.
3. **Adventure selection:** In chapter 4's Quarter Turn, select the rotating
   arrow. Exit and Rotate are enabled; Flip is visible but disabled. **KEEP**
   these actions scoped to existing advanced sessions; Classic does not need them.
4. **Timer:** Enter Time Attack and leave it visible. After 90.629 seconds of
   wall-clock observation, the dialog said *Time expired*, with zero seconds
   and engine status still `playing`. Retry reset the timer to 90 and lives
   to three. Test dismissal, reload and background/resume explicitly; this is
   a UI terminal state, not evidence that the underlying engine reached `lost`.

### What to reuse before changing progression

- Both the packaged witness and an independently replayed freshly solved order
  passed for **1,000/1,000** boards. At capture time all levels used rules 1 and
  carried generator version 3; the later V5-03 correction aligned all records
  with runtime generator v2 without changing board payloads. The 332/668 split
  between content revisions 2 and 3 remains. `contentRevision` tracks corpus
  edits; `generatorVersion` tracks the runtime algorithm. The old PRNG proposal
  for algorithm v3 is not implemented.
- Each tuple below is `(arrows, longest dependency chain, initially clear arrows,
  side length)`. Levels **1** `(4,2,3,5)`, **10** `(5,3,3,7)`, **50**
  `(9,5,5,9)`, **100** `(9,5,4,10)`, **500** `(17,7,4,12)`, **1,000**
  `(26,10,7,15)`. More pieces did not consistently mean fewer opening choices.
  Keep the graph measures separate from screen-space gaps and wrong-touch rates.
  These are not human difficulty scores or a certified phone limit.
- [Workshop](../../app/src/main/assets/workshop.js) has bounded candidate
  selection, witness checking, a fallback, and a separate asynchronous API.
  At this baseline Classic did **not** call that API, and timeout checks and cache
  keys were insufficient. The [subsequent change](./INFINITE_PROGRESSION_ARCHITECTURE.md)
  keys results on generation inputs, aborts unused work, and separates prefetch from selection.
- [ProfileJournal](../../app/src/main/assets/journal.js) can recompile drifted
  `r1:` snapshots and full `r2s:` specs. This is newer than the Audit 003
  baseline finding. The legacy `r2:` signature includes arrows, not all locks/gates;
  it cannot prove that two different rules-2 specs are equivalent. Keep both
  journal slots and test old saves against revised content; do not throw away a
  saved board just because an entry point moved.
- There is also an **Android upgrade boundary**: this checkout uses
  `studio.arrowpuzzle.game`; the locally available `origin/main` at `90c316d`
  uses `com.arrowpuzzlee.app`. Different Android app IDs have separate app data.
  A JSON migration inside the new app does not import the old WebView storage.
  Confirm which package was distributed before promising an in-place upgrade.
- Cross-check the [experiment log](./EXPERIMENT_RESULTS.md) against the later
  [R002 experiments](../../research/r002/): width and critical-path analytics
  can inform curation; neither the treewidth surrogate nor a PRNG replacement
  has demonstrated a player benefit. SAT/DLX and new colouring, flow, GF(2),
  scheduling and modular puzzles do not solve the immediate product problems.
  The [frame study](../../research/r002/agents/M06-FRAME.md) separates
  engine determinism from what Undo can do before a winning flight finishes.
  None of these synthetic results replaces consented human testing.

### Reproduction and limits

Run from the repository root in PowerShell. Use a disposable loopback browser
profile. The [surface probe](../../tools/audit-product-surface.js) only accepts a
fresh profile; it plays moves, uses Undo/Retry and opens optional screens. It
does not click Buy or request notification permission. It returns button/field
labels and state observations; accessibility activation is not a physical touch.

```powershell
$env:CHROME_BIN='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node -e "const fs=require('node:fs'); (async()=>{const p=await require('./research/lib/cdp.cjs').launch();try{await p.wait('document.querySelectorAll(\'#board [role=button]\').length===4');console.log(JSON.stringify(await p.js(fs.readFileSync('tools/audit-product-surface.js','utf8')),null,2))}finally{await p.close()}})().catch(e=>{console.error(e);process.exitCode=1})"
node tools\browser-test.cjs
node -e "const f=require('node:fs'),vm=require('node:vm'),e=require('./app/src/main/assets/engine.js');const levels=vm.runInNewContext(f.readFileSync('app/src/main/assets/levels.js','utf8')+';LEVELS');for(const l of levels){const b=e.compile(l.n,l.paths),s=e.solve(b);if(!s.solved||!e.verifyOrder(b,s.order)||!e.verifyOrder(b,l.solution))throw Error(l.id)}console.log(levels.length+' stored and computed orders passed')"
node --test tools\test-engine.cjs tools\test-mechanics.cjs tools\test-touch.cjs tools\test-economy-crdt-fuzz.cjs
node --test tools\test-stage05-persistence.cjs
$env:ANDROID_HOME=Join-Path $env:LOCALAPPDATA 'Android\Sdk'
.\gradlew.bat :engine:test --rerun --offline --console=plain
.\gradlew.bat :app:assembleDebug --offline --console=plain
```

The loopback driver is the [research helper from this working tree](../../research/lib/cdp.cjs);
the probe can also run as a browser DevTools snippet against an isolated copy of
the captured assets. No browser add-on or production code change is needed.
The first run produced 19 dialog entries, 11 mode IDs, and zero page exceptions.
The browser gameplay suite passed; the four Node suites passed, including
100,000 synthetic touch cases; the two migration tests passed with the updated
fixture (the old Stage 05 failure is not current here). The economy fuzz program
exited successfully **but** reported `rawValueLawViolations:1`,
`stalePendingStates:122` and `expiryTimeIgnored:true`; that is not production
purchase verification. The forced JVM run reported 8 engine tests and 1
cross-engine test, zero failures/errors/skips. The separate 100,000-seed Gradle
task was not rerun.

The debug APK build succeeded, 1,418,920 bytes, SHA-256
`a0cc56a1b8d49fcc0b6795ec03a112e7319396e8ade6b5caa82ab9eaf5518abb`.
This is a **baseline debug APK**, not a V5 release. The ADB check found zero
authorized physical devices and zero emulators. No new Android recording,
input-latency, frame-time, listening, accessibility-user or human difficulty
measurements were made. Previous device captures remain historical evidence.
