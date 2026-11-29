# Classic after puzzle 1,000

**Player contract:** Clear puzzle 1,000 and choose **Next puzzle**. Puzzle 1,001 opens in Classic, with the usual three lives. Further wins use the same action. Zen uses the same layouts with its own session and no life penalty. No network, purchase, ad, new mode, or hint is involved.

Before this change the actual victory actions at 1,000 were `["Puzzle library","Play again"]`; see the [baseline capture](../testing/evidence/v5/classic-1000-win.png). This is a continuation of P06 deterministic generation, P16 curriculum/certification, and P19 recovery/versioning, not a second generator or an extension of the optional Endless mode.

## What identifies a puzzle

| Item | Contract |
|---|---|
| Packaged 1–1,000 | Use the stored paths, not a regenerated approximation. The original level ID, content revision, solution and every other field except the corrected generator label are preserved. SHA-256 of `JSON.stringify(levels.map(({generatorVersion,...rest}) => rest))`: `10f28188aa1f7fd8e9b04cc77a0fdb7fece4c012068cdee93793b9d3a9e0f66a`, both at Git `c7cf9c8` and after the change. |
| Generated position | `campaign:1:g2:r1:<level>` where `level` is the canonical one-based decimal number. `1` versions the *selection recipe*, `g2` the implemented board generator, `r1` the removal-only rules. Changes to seed derivation, structural schedule, fallback choices or generation geometry that alter this mapping need an explicit version decision. |
| Generator input | FNV-1a over **all** ASCII characters of that ID, using unsigned 32-bit multiplication. For `campaign:1:g2:r1:1001`, the seed is `1820669884`. A seed is **not** a unique identity or a security token. For example, levels `951579239` and `3972092464` both hash to `4174078576` but have different position and reward keys. |
| Save and reward keys | Index is zero-based: puzzle 1,001 saves index `1000`, win `classic/1000`, and reward `win:classic/1000`. Safe indexes remain JSON numbers, so old saves/keys need no rewrite. Beyond `Number.MAX_SAFE_INTEGER` the index is a canonical decimal string. Arithmetic uses `BigInt` transiently; no `BigInt` enters JSON. |
| Active geometry | The existing two-slot journal stores the exact `r1:<side>:<paths>` plus attempts. Generated sessions also record `campaignId`. Reloading an intact generated session validates/recompiles that snapshot **before** trying any candidate, then replays attempts. Retry retains the loaded board. Continuing a lost Classic board in Zen carries that actual geometry, even if it is from an earlier revision. |

Example at the numeric boundary: level `9007199254740992` has numeric index `9007199254740991`. Its successor has string index `"9007199254740992"` and displays `9007199254740993`. Library input stays text until parsed, including on mobile numeric keyboards. Daily, Adventure, Workshop and the existing optional stream limits have not been redefined.

## How Next chooses content

1. [Campaign](../../app/src/main/assets/campaign.js) derives the recipe from the position alone. The common path is one bounded generation call; no skill, mistakes, play time, spending, ad consent, or wall clock enters the recipe.
2. The v2 constructor gets a 15-by-15 grid, at most 26 arrows, a maximum path length of five and a 600-attempt budget. Its existing dense-fill completion uses at most four additional scans of the playable grid; the recursive retry for 30+ arrows is unreachable here. The budget counts construction attempts, **not** milliseconds.
3. Compile the board, topologically solve its blocker graph, then verify every removal in the proposed order against live geometry. If construction is exhausted or the candidate lacks a valid witness, use zero-based catalog slot `984 + seed % 16` and verify its *stored* witness. A corrupt backup is an error, not a board served as valid.
4. On puzzle 1,000 and later, [the game](../../app/src/main/assets/game.js) may prefetch **one successor**. Its result is held under the complete campaign ID, never installed into the currently playing session. The [worker](../../app/src/main/assets/worker.js) sends geometry and a witness; [the receiver](../../app/src/main/assets/workshop.js) recompiles and checks the witness. Switching positions/modes invalidates the slot and aborts unfinished work. A late reply/error must not revive it.
5. On Next, an already certified matching result may be used. Otherwise run the *same* recipe locally. A timeout, missing worker, interrupted prefetch or fast tap is a **cache miss**, never a reason to choose different content. If no other job needs the worker, abort/timeout terminates it; shared synchronous work already executing is not preempted, but its cancelled result is discarded. Completion, error and cancellation drain pending entries. Detached victory buttons cannot advance or dismiss a later dialog.

For board side `N`, arrows `A`, blocker edges `E`, and occupied cells `C`, solving is `O(A+E)` and the separate geometry witness replay is at most `O(A*C)`. With fixed board/work limits these costs do not grow with the level number. Parsing, hashing, displaying and storing the decimal identifier still depend on its length. Generator cache limits are 128 entries / 16,384 path cells; the asynchronous cache holds at most three certified boards. Keys include the effective dimensions, seed, versions, length/count bounds, mask contents and order, template, bend policy, budget and dense-fallback flags.

## Reproduce and interpret

Run in PowerShell from the repository root, against a disposable test profile:

```powershell
node --test tools\test-campaign.cjs tools\test-generator-identity.cjs tools\test-stage02.cjs
$env:CHROME_BIN='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node --test tools\test-stage05-persistence.cjs
node tools\browser-test.cjs
node tools\test-campaign-browser.cjs
node tools\measure-campaign.cjs --check
```

- Campaign/generator/Stage 02: **9 passed, 0 failed, 0 skipped**, exit 0. Includes the original catalog hash, 80-digit carry, a real seed collision, a golden geometry hash for 1,001, deliberate generator exhaustion, refusal of a corrupt fallback witness, equal-length custom masks, budgets, cancellation, timeout, invalid worker witness and a late error from a terminated worker. Before fixing the worker ownership guard, the last case failed: `'error' !== 'timeout'`.
- Stage 05: **2 passed, 0 failed, 0 skipped**, exit 0, using Edge. Covers checksum/previous-slot recovery and migration; these are not phone measurements.
- [Six browser scenarios plus geometry parity](../testing/evidence/v5/campaign-browser.json) passed. The visible controls took Classic 1,000 → 1,001 → 1,002 with the worker ready, disabled or cancelled; both resulting layouts matched. Replaying a win did not pay again, and a detached old Next did not close the new victory dialog. Reload, Retry and Zen used an injected earlier valid snapshot even with generation unavailable. Consecutive Next actions reached `9007199254740994` with distinct keys. Delayed worker delivery and the old-revision fixture were simulated; the controls, journal and worker computations were real.
- [Physical Galaxy A54](../reports/ANDROID_RUNTIME_EVIDENCE.md): **1 passed, 0 failures, 11.062 s**. The test-suffixed APK crossed 1,000 to 1,001, retried the same 22-arrow layout after loss, and preserved partial boards at 1,001 and `9007199254740993` through activity recreation. This is not a process-death test.
- The [full TAP output for this regression group](../testing/evidence/v5/campaign-regressions.tap) adds the engine, lab and research-adoption suites to the 9 above: **17 passed in total**, not 17 additional tests. Command: `node --test --test-reporter=tap --test-reporter-destination=docs\testing\evidence\v5\campaign-regressions.tap tools\test-campaign.cjs tools\test-generator-identity.cjs tools\test-stage02.cjs tools\test-engine.cjs tools\test-lab.cjs tools\test-research-adoptions.cjs`. The existing browser gameplay suite also exited 0, including mode switching, Zen, Daily, adaptive Endless, replay, loss/retry and prior-slot recovery.
- [Generation certification](./PUZZLE_GENERATION_CERTIFICATION.md): **3,067/3,067 witnesses** cleared in an independent cell-by-cell replay; **2,067/2,067** continuation positions regenerated identically from a cold cache. One reused catalog level 998 as its certified fallback. See the [difficulty measurements](./DIFFICULTY_GROWTH_MODEL.md) for the sampling frame and the 1,000 → 1,001 drop in arrow count and chain depth. Neither result measures human difficulty.
- Parent revision: `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`, **with working-tree changes**, not a new release commit. Final source SHA-256: `campaign.js` `744792235ab08d211efb30fcdc72d8c37b69eb590a16be2f368994eb43581e00`; `game.js` `108376aaa758232ba9759d55d0e63c5560b44a585c0ca133a081a94f4c4177e6`; `workshop.js` `9c4b4e6e11b87d3c85405008dd688e8f80e2995871c0639c308afb6c8cf4993e`.

**Limits:** There is no designed final campaign number, but bounded boards and a 32-bit seed cannot yield infinitely many unique layouts. This version pins the active board, not every board ever visited across future app upgrades. Be explicit before shipping a new recipe or changing Android application IDs. A device has finite storage: the win/XP ledger still grows with unique completions; storage failure is reported, not evidence of durable unlimited history. Six pre-existing multi-writer, inconsistent-XP and local-profile integrity cases still fail in the broader 40-case reward audit (34 pass); single-session replay is not a fix for those cases. Full lifecycle, human difficulty and release verification are separate gates.
