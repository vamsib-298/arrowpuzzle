# E08-DES: discrete-event and Monte Carlo model of the real resource system

Agent: E08-DES (R002 swarm). Owned files: `research/r002/r002_08b_des.cjs`, `research/r002/results_r002_08b_des.json`, this report. No production files were changed.

## Question

1. What resources does Arrow Atlas actually have? For each, what are the sources and sinks, with file:line quotes, and what does *not* exist?
2. Can any player reach a zero-credit dead end, i.e. be blocked from ordinary play unless they watch an ad or pay? This is proved from the code and then checked in simulation.
3. Under labelled behaviour **assumptions**, how fast do XP and achievements accrue? How often do players hit "Out of lives"? What ad exposure would the real cadence rules allow if interstitials were wired?
4. Which assumed behaviour parameters drive which outputs (OAT plus LHS/Sobol)?
5. Do the transaction invariants hold on every simulated trajectory when the **real** `grantReward` / `save` / `checkAchievements` code runs?

Out of scope, because R002-08 already covered them in `research/r002/r002_08_economy.cjs` and `results_r002_08_economy_after_fix.json`: Economy v2 CRDT laws, and the single-session interstitial cadence sensitivity study.

## Method

- **Inventory.** `inventory()` greps the production assets and records `file:line` and the code text (`result.inventory.items`). It also records zero-match counts for things that do not exist (`result.inventory.absent`).
- **Lockout proof.** The argument is analytical (below). It is then checked exhaustively on all 1000 shipped classic `LEVELS` boards and all 11 Adventure levels (`lockoutProof()`):
  - the blocker graph is acyclic;
  - the real `Engine.hint` policy solves every board;
  - every initially blocked arrow is tapped until the board is `lost`, and then real `undo` and `restart` are dispatched;
  - a Zen session is tapped on blocked arrows 10 times each.
- **Real code in a sandbox, not reimplemented.** These pieces were extracted verbatim from `app/src/main/assets/game.js` and run in a `vm` context: `const defaults` (L18-50), `ACHIEVEMENTS` (L51-59), `grantReward` (L260-265), `checkAchievements` (L267-275) and `save` (L279-320). Stubs are used for `persist`, `boardSignature` and `Engine`. `Date` is replaced by the simulation clock, so `today()` and ledger timestamps follow simulated time. Board play uses the real `Engine` (rules-1) and `Mechanics.createSession` (rules-2 Adventure). Ads use the real `AtlasServices.createAdAdapter()`. Merge uses the real `AtlasServices.mergeProfiles`.
- **Discrete-event simulation** (`makeSim`). Sessions follow a renewal process:
  - Sessions per day ~ Poisson(`sessionsPerDay`). Start times are uniform over local 07:00-23:30, converted to UTC by `tzOffsetMin`.
  - Session length ~ lognormal(mean `sessionMin`, σ=0.6). Think time per tap ~ lognormal(mean `secPerArrow`, σ=0.5).
  - On each tap, with probability `mistakeP` the player taps a currently blocked arrow, which costs a life through the real engine. Otherwise they tap a free arrow. Hints per board ~ Poisson(`hintsPerBoard`), served by the real hint function.
  - When a board is lost, the player picks one of the real panel options (game.js:1054-1057): quit, Zen, undo or retry.
  - A Daily is attempted first with probability `dailyProb`. A session is a cold start (new ad adapter, game.js:244) with probability `coldStartProb`. The mode mix is classic, endless, art or adventure.
  - After each win, `save()` runs once, plus a second time with probability 0.5 to stand in for pause/visibility re-saves, and once more on "Play again" (`replayProb`). These exercise duplicate-grant rejection.
  - Endless boards are stand-ins: classic `LEVELS[(i*7+3)%1000]`, because the endless generator was not run. Art boards are real `Workshop.silhouette` boards.
- **Ads are hypothetical.** `recordInterstitial` has 0 call sites in game.js, so production shows 0 ads. To measure what the real cadence rules *would* allow, the simulation calls `adapter.recordInterstitial('level_complete', now)` after **every** win. That is an upper bound, labelled `adsHypotheticalWiring`.
- **Estimators.**
  - Per-trajectory outputs are reported as mean, SE, normal 95% CI and percentiles.
  - Rates (XP per play-hour, out-of-lives per 100 lives-boards or per play-hour, ads per play-hour) use the renewal-reward ratio estimator ΣR/ΣT over independent trajectories, with a delta-method SE.
  - "Time to achievement" is reported both as calendar day and as cumulative play-minutes.
- **Sensitivity.**
  - OAT: each of 10 parameters is set to its low and high bound with the others at BASE (7-day horizon, common random numbers).
  - Global: Saltelli-2010 first-order S1 and Jansen-1999 total-effect ST on Latin-hypercube A/B matrices, with 200 bootstrap resamples for CIs, plus Spearman rank correlations.
  - All seeds are fixed (`result.seeds`).
- **Invariants.** Every `grantReward` call made by real `save()`/`checkAchievements()` passes through a checking wrapper. A full ledger audit runs weekly and at the end of every trajectory (see the invariant list below).

## Commands run

| Command | Exit | Runtime | Notes |
|---|---|---|---|
| `node research\r002\r002_08b_des.cjs --quick` (direct, smoke test) | 0 | ~226 s | Too slow for the planned full budget. I profiled it, then cut scenario sizes, set the OAT/Sobol horizon to 7 days, and made the full ledger audit weekly. The scratch quick JSON was deleted and is not cited. |
| `node .work\swarm\slot.cjs cpu --tag E08-DES --timeout 40 -- node research\r002\r002_08b_des.cjs` | <!--GEN:exit--> | <!--GEN:runtime--> | Writes `research/r002/results_r002_08b_des.json` |

Key stdout lines:

```
<!--GEN:stdout-->
```

## Resource inventory (from code)

| Resource | Sources | Sinks | Evidence (file:line, code) |
|---|---|---|---|
| **XP** (`book.xp`) | `win:<sessionKey>/<index>` 15 XP (rules-1) or 30 XP (rules-2); `daily:<today()>` 40 XP; `shape:<name>` 35 XP; `ach:<id>` 25-90 XP | **none** | game.js:28 `xp: 0,`; game.js:261-263 `if (!txnId \|\| book.ledger[txnId]) return false;` / `book.ledger[txnId] = { ts: Date.now(), xp: xpAmount, ...meta };` / `book.xp += xpAmount;`; game.js:302 `grantReward('win:' + winKey, board.rules === 2 ? 30 : 15, …)`; game.js:306 `grantReward('daily:' + d, 40, { date: d });`; game.js:310 `grantReward('shape:' + activeShapeName, 35, …)`; game.js:270 `grantReward('ach:' + a.id, a.xp, …)`; services.js:81 merge recomputes `base.xp` as the sum of positive-integer ledger `xp`. Zero `book.xp -=` / spend sites (`absent.xp_spend_or_decrement_in_game_js = 0`). |
| **Achievements** (7, one-shot) | first_clear 25, ten_clears 60, deep_chain 75, bent_master 50, silhouette_3 80, daily_3 70, adv_1 90 XP | none | game.js:52-58. deep_chain uses `b.mastery.deepSolved >= 5` (L54) and bent_master uses `b.mastery.bentSolved >= 5` (L55). Those counters only increase inside `if (firstWin && book.analytics !== false && book.prefs.analytics) {` (game.js:312). The pref is labelled `'Local mastery stats'` (game.js:1127). |
| **Lives** | 3 per board at load, restored by restart; undo restores the pre-attempt count | -1 per blocked tap in non-Zen/Flow modes | engine.js:101 `lives:3`; mechanics.js:305 `lives: 3,`; engine.js:151 `if(!['zen','flow'].includes(s.mode)) next.lives=Math.max(0,next.lives-1)`; mechanics.js:369; restart engine.js:141, mechanics.js:326; undo engine.js:146 `next.lives=last.lives`, mechanics.js:342. Unlimited modes: game.js:322 `function unlimited() { return ['zen', 'flow'].includes(book.mode); }`, display game.js:729. No `lives` field in profile defaults, no timer or regeneration, no cross-board pool (`absent.lives_field_in_profile_defaults = 0`). |
| **Out of lives** | n/a | n/a | game.js:1054-1057: `panel('Out of lives', 'Undo the last attempt, retry this board, or switch to Zen mode.', [ ['Undo last attempt', undo], ['Retry puzzle', restart], ['Continue in Zen mode', () => { book.mode = 'zen'; load(index); }]`. All three options are free. None involves an ad or a purchase. |
| **Hints** | unlimited, free | none | game.js:1490-1496: `by('hint').onclick = () => {` / `if (sheet.open \|\| Engine.status(state) !== 'playing') return;` / `boardHints++;` / `if (book.prefs.analytics) book.mastery.hintsUsed++;`. `boardHints` is only counted and never compared to a limit (`absent.boardHints_comparisons_in_game_js = 0`). No paid hint exists. `requestRewarded(txnId, placement = 'hint_boost')` exists in services.js:259 but has 0 call sites. |
| **Daily** | one 40 XP grant per UTC date | none | game.js:229 `function today() { return new Date().toISOString().slice(0, 10); }`; L230 `key()` returns `'daily/' + today()`; L231 `dailyIndex()`; L305-306 credit `today()` at **save** time. No streak concept (`absent.streak_words_in_game_js = 0`). daily_3 counts dates, not consecutive days. |
| **Entitlements** | sandbox purchases: remove_ads $2.99, theme_bundle $1.99, founder_pass $4.99 | none | services.js:10-12 CATALOG; services.js:61 `adFreeOf` is true only for `remove_ads` or `founder_pass`; services.js:220 `hasThemeEntitlement()` has 0 call sites in game.js. Themes are never gated: game.js:1098 `for (const [v, name] of Object.entries(themes)) select.add(new Option(name, v));`, game.js:1100 `select.onchange = () => { book.prefs.theme = select.value; persist(); render(); };`. |
| **Ads** | adapter only | n/a | services.js:228 `function createAdAdapter({ cooldownMs = 180000, maxPerHour = 4 } = {}) {`; L232 `const impressions = [];` (in-memory); L247 only the `'level_complete'` boundary is valid; L249 `hourly_cap`; L250 `cooldown`. game.js:244 creates one adapter per page load. The only call is game.js:1215 `adAdapter.canShowInterstitial('level_complete')`, in the services status panel. `recordInterstitial` has **0** call sites and `requestRewarded` has **0** (`absent.*`). Production ad exposure is therefore **0 per hour**. |

**What does not exist** (zero-match counts in `result.inventory.absent`):

- No coin, gem or energy currency (`coin_or_gem_or_energy_words_in_game_js = 0`).
- No XP spending.
- No paid or limited hints.
- No streak.
- No global lives pool or lives regeneration timer.
- No rewarded-ad placement in use.
- No interstitial call site.
- No gate on themes.

The whole economy is earn-only: XP and achievements are monotone, and nothing in play can be bought or spent.

## Lockout proof (zero-credit dead end)

**Claim.** In the shipped code, no player state blocks ordinary play unless the player watches an ad or pays.

**Argument from code.**

1. *Nothing in play is gated by an ad or a purchase.* Ads are never requested (0 call sites for `recordInterstitial` and `requestRewarded`). Entitlements only set `adFree` (services.js:61) or `hasThemeEntitlement`, which nothing reads. Hints are unlimited (game.js:1490-1496). XP is never spent. No currency exists.
2. *Lives cannot run out globally.* Lives exist only inside one board state (engine.js:101, mechanics.js:305). They reset to 3 on `restart` (engine.js:141, mechanics.js:326). They are restored by `undo`, which `act` accepts even in the `lost` state (engine.js:146; mechanics.js:342). The Out-of-lives panel offers undo, retry and Zen, all free (game.js:1054-1057). Zen and Flow never decrement lives (engine.js:151, mechanics.js:369, game.js:322).
3. *Every rules-1 board is finishable from every reachable state, provided its blocker graph is acyclic.* An arrow is free when none of its live blockers remains. A finite DAG restricted to the live arrows always has a vertex with no live blocker. Removing an arrow only deletes edges, so acyclicity is preserved and a free arrow exists until the board is cleared.

**Exhaustive check.**

<!--GEN:lockout-->

**Simulation confirmation.**

- Every `lost` state in every simulated trajectory was tested for whether undo or restart is accepted by the real engine (`lockouts` counter).
- Every non-lost step was tested for whether a free arrow exists (rules-1) or the real rules-2 hint returns a move. If not, it was counted as a lockout or a dead end.
- Totals are in the invariants table below.

**Limit of the proof.** The exhaustive check covers the 1000 shipped classic boards (which Daily and Zen also use) and the 11 Adventure levels. It does not cover streamed modes (endless, expert, flow, timeattack, mastermind). Art boards are covered only by sampling: the 9 Workshop shapes appear in simulated play. Points 1 and 2 hold for every mode regardless of the board, because lives and restart do not depend on the board.

## Simulation results

All behaviour parameters are **ASSUMPTIONS**, not telemetry: BASE = <!--GEN:base-->. Reward constants, lives, hints, cadence rules and ledger keys come from the real code paths.

### Scenarios (30-day horizon)

<!--GEN:scenarios-->

"Lives-boards" are board loads in a lives mode (everything except Zen). "Hyp." columns assume `recordInterstitial` runs after every win. That call does not exist in production, where exposure is 0.

### XP accrual vs time (base)

<!--GEN:xpbyday-->

### Time to each achievement

<!--GEN:ach-->

### Deterministic probes (real sandboxed code)

<!--GEN:probes-->

## Sensitivity analysis

### One-at-a-time (7-day horizon, CRN, <!--GEN:oatn--> trajectories per point)

<!--GEN:oat-->

### Global: LHS + Saltelli S1 / Jansen ST

<!--GEN:sobolmeta-->

<!--GEN:sobol-->

<!--GEN:sensread-->

## Transaction invariants

These invariants come from the code. They are checked on every grant and in each weekly or final audit of every trajectory:

| # | Invariant | Code basis | Counter |
|---|---|---|---|
| I1 | A grant changes XP by exactly `xpAmount`; a rejected grant changes nothing | game.js:261-263 | `xpDeltaMismatch` |
| I2 | Each txnId is granted at most once | game.js:261 `book.ledger[txnId]` guard | `grantedTwice` (re-saves give `duplicateRejected`, which is expected) |
| I3 | `xp == Σ ledger[k].xp` | game.js:262-263, services.js:81 | `xpNeLedgerSum` |
| I4 | `ach:*` ledger keys == `book.achievements` keys | game.js:270-271 | `achNeLedger` |
| I5 | `win:*` ledger keys == `book.wins` keys | game.js:301-302 | `winsNeLedger` |
| I6 | `daily:*` keys == `dailyDates` (no duplicates) | game.js:305-306 | `dailyNeLedger` |
| I7 | `shape:*` keys == `silhouettes` keys | game.js:309-310 | `shapesNeLedger` |
| I8 | XP never decreases | no sink | `xpDecreased` |
| I9 | `mergeProfiles(book, {}).xp == xp` and `mergeProfiles(book, book)` is idempotent | services.js:63-90 | `mergeXpMismatch`, `mergeNotIdempotent` |
| I10 | lives ∈ {0..3}; Zen never loses a life | engine.js:101,151 | `livesOutOfRange`, `zenLifeLost` |
| I11 | No lockout: every lost state accepts undo or restart, and a playable state always has a legal move | engine.js:141-151 | `lockouts`, `rules2DeadEnds`, `actionCapHit` |
| I12 (expected to fail; measures F2) | the Daily date credited == the date of the Daily board that was won | game.js:230 vs 305 | `dailyCreditNotBoardDate` |

<!--GEN:inv-->

<!--GEN:perfect-->

## Failures / negative results

<!--GEN:negatives-->

## Verdict

<!--GEN:verdict-->

## Lifecycle stage

ANALYZED + BENCHMARKED (model-based). The findings are code-proven and reproduced by deterministic probes on sandboxed real code. Behavioural rates are model outputs under labelled assumptions and have no telemetry validation. No production change was made (production is read-only for this agent).

## Findings

| ID | Sev | File:line | Problem | Status | Test |
|---|---|---|---|---|---|
| E08-F1 | P2 | services.js:11, services.js:220-223, game.js:1098-1100 | The `theme_bundle` SKU ($1.99, "Premium Palette Bundle") grants nothing. All 6 themes are selectable without it, and `hasThemeEntitlement()` has 0 call sites. A buyer pays for something they already have. | Open (needs owner) | `probes.themeBundle` |
| E08-F2 | P3 | game.js:230 vs game.js:305-306 | A Daily board loaded before 00:00 UTC and won after it is credited to the **next** UTC date (`today()` at save time), while its `win:` key keeps the board's date. When the player later wins that next day's Daily, it gets no `daily:` grant (−40 XP) and `dailyDates` is one short, which delays `daily_3`. | Open (needs owner) | `probes.dailyAcrossUtcMidnight`; sim `daily.creditedToWrongDate` by timezone |
| E08-F3 | P3 | game.js:312, game.js:54-55, game.js:1127 | Turning off "Local mastery stats" (`prefs.analytics`) makes `deep_chain` and `bent_master` unreachable (125 XP) even after the player solves qualifying boards. A privacy toggle silently gates progression. | Open (needs owner) | `probes.analyticsOffAfter60ClassicWins`; sim scenario `analyticsOff` |
| E08-F4 | P3 (latent) | services.js:232, game.js:244 | If interstitials were wired as-is, the 4/hour cap and the 3-minute cooldown live in per-page-load memory. Every cold start resets them, so a player who reopens the app can see more than 4 ads in a rolling hour. Not reachable today (0 call sites). | Latent (needs owner before ads ship) | `probes.adCapAcrossProcessRestart`; sim `adsHypotheticalWiring.maxRollingHour` |
| E08-F5 | P3 (UX) | game.js:1057, game.js:323, game.js:345 | "Continue in Zen mode" runs `book.mode = 'zen'; load(index)`. Zen is not a `stream()` mode, so it loads classic `LEVELS[index]`. From Adventure, Art or Endless this switches to a **different** board instead of continuing the one that was lost. | Open (code-read only, not executed in a UI) | code read; modelled in the sim's Zen response |
| E08-I1 | Info | — | No zero-credit lockout exists. The proof is above, and the exhaustive plus simulated checks find 0 failures. | No change needed | `lockoutProof`, `lockouts` invariant |

## Needs other owner

These are production changes, which are outside E08-DES's file ownership. The proposed fixes are untested here.

- **E08-F1** (shop/services owner): either remove `theme_bundle` from CATALOG, or define real extra content for it. Do **not** gate the 6 existing free themes. That would take away something players already have.
- **E08-F2** (game.js owner): in `save()`, credit the Daily date from the session rather than the clock. For example `const d = sessionKey.startsWith('daily/') ? sessionKey.slice(6) : today();`, then use `d` in `dailyDates` and in the `daily:` txnId. Add a unit test that loads before UTC midnight and wins after it.
- **E08-F3** (game.js owner): count `bentSolved`/`deepSolved` (or derive them from `book.wins` plus board DNA) regardless of the analytics pref. The counters are local progression, not telemetry. Alternatively, relabel the toggle so it says it disables those achievements.
- **E08-F4** (ads owner, before wiring ads): persist impression timestamps (for example in the profile) so the cap and cooldown survive restarts. Add a cross-restart test. Ad placement must stay at `level_complete` only. Puzzle difficulty, lives or outcomes must **never** be changed to create ad demand.
- **E08-F5** (game.js owner): make "Continue in Zen mode" keep the current board, for example by running the current board unlimited, or relabel the button.

## Literature used

| Reference | Use | Status |
|---|---|---|
| A. Saltelli, P. Annoni, I. Azzini, F. Campolongo, M. Ratto, S. Tarantola (2010). *Variance based sensitivity analysis of model output. Design and estimator for the total sensitivity index.* Comput. Phys. Commun. 181:259-270. doi:10.1016/j.cpc.2009.09.018 | S1 estimator, A/B/AB matrix design | Bibliographic metadata checked on Crossref; full text not read in this run |
| M. J. W. Jansen (1999). *Analysis of variance designs for model output.* Comput. Phys. Commun. 117:35-43. doi:10.1016/S0010-4655(98)00154-4 | ST estimator | Bibliographic metadata checked on Crossref; full text not read |
| M. D. McKay, R. J. Beckman, W. J. Conover (1979). *A comparison of three methods for selecting values of input variables in the analysis of output from a computer code.* Technometrics 21:239. doi:10.2307/1268522 | Latin hypercube sampling | Bibliographic metadata checked on Crossref; full text not read |
| Renewal-reward theorem (long-run reward rate = E[R]/E[T]), standard textbook result, e.g. S. M. Ross, *Stochastic Processes* | Ratio estimator for XP, ads and out-of-lives per play-hour | Bibliographic only, not verified in this run |
