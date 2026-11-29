# V5 readiness: investigation checkpoint, not a release

**Decision: not ready to release.** The V5-01/02 investigation below is the
**pre-change** baseline. The [V5-03 continuation](../research/INFINITE_PROGRESSION_ARCHITECTURE.md)
subsequently removed the Classic catalog limit without changing its 1,000 layouts.
It does not replace [Audit 003](./AUDIT003_EVIDENCE_RECONCILIATION.md)
or certify all V5 work. The 15 V5 task IDs, dependencies
and scoped statuses are in the [master registry](../master/MASTER_TASK_REGISTRY.json),
separate from its 902 historical microtasks.

**V5-03 result:** [3,067 boards cleared under independent replay](../research/PUZZLE_GENERATION_CERTIFICATION.md), [six browser scenarios and geometry parity passed](../testing/evidence/v5/campaign-browser.json), and [one physical A54 test passed](./ANDROID_RUNTIME_EVIDENCE.md). That verifies Classic continuation in this build. Puzzle uniqueness, human difficulty, store transactions and the other release gates remain separate.

| Question | Answer at the V5-01/02 baseline |
|---|---|
| What can we keep? | [Product inventory and dispositions](../research/PRODUCT_SIMPLIFICATION_REPORT.md): direct-to-board startup, the packaged corpus, accessible input and offline retry. Keep existing alternate-mode saves readable. |
| What do other games actually do? | [17-reference evidence register](../research/COMPETITOR_BLACKBOX_RESEARCH.md#8-follow-up-evidence), including two inspected arrow-game stills and one directly exercised web tutorial. Publisher descriptions and individual reviews are not native runtime evidence. |
| What prevented the core promise? | A real Classic win on level 1,000 had no Next action. That boundary is fixed in V5-03. Separately, Back could dismiss victory and leave no visible Next. A move without Hint identified a newly clear arrow; Undo could leave it highlighted after it became blocked. On short screens the toolbar was below the fold. Keep those V5-05/06/07 findings open. |
| What was measured? | [Raw browser observations and asset hashes](../testing/evidence/v5/product-surface.json), [screenshots and reproduction commands](../research/PRODUCT_SIMPLIFICATION_REPORT.md#measured-baseline). Fresh JVM tests: 9 passed. Four Node test files and two migration tests passed; the browser gameplay suite passed. Both solution orders replayed on all 1,000 packaged boards. |
| What was *not* measured? | No new physical-device run, competitor installation, consented human study, store transaction, subscription lifecycle, or V5 long-run progression test. Prior Android measurements are not measurements of this APK. |

## Artifact identity

The [later V5-03 physical A54 run](./ANDROID_RUNTIME_EVIDENCE.md) used a different, isolated debug APK. It verified campaign continuation, retry and activity recreation; it does not replace the V5-14 release test matrix.

The Git parent is `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`. This was a
dirty, shared working tree, two commits behind its local remote-tracking ref.
**No V5 release commit or signing claim.** The **debug** baseline APK from
`:app:assembleDebug` was 1,418,920 bytes, SHA-256
`a0cc56a1b8d49fcc0b6795ec03a112e7319396e8ade6b5caa82ab9eaf5518abb`.
All 15 fingerprinted HTML/CSS/JS asset entries in that ZIP match the browser
capture. Other work subsequently changed source assets; do not assume a later
build at the same path or Git HEAD is identical.

| Browser evidence | SHA-256 |
|---|---|
| [Surface inventory](../testing/evidence/v5/product-surface.json) | `5517b64b6d70662eb296512426c7da7fb7fed45d6c9afd37e7ba97a899b2e45b` |
| [Four secondary transitions](../testing/evidence/v5/secondary-transitions.json) | `086f9bd5ba62e83d6bf903d8b34ca57fea1b8717c5bc87b5bb8137c8067eec05` |
| [320 x 568](../testing/evidence/v5/classic-320x568.png) | `c13dcaa6b19504a7a84e4fa81b4e9848138b8cc029f17e3427c2247d1cee852f` |
| [390 x 800](../testing/evidence/v5/classic-390x800.png) | `df006b24f6f3241b132d2d51851d19a2572c498156a55f5e8642141d87255a31` |
| [800 x 390](../testing/evidence/v5/classic-800x390.png) | `7a68a241d8b0a3fb5742b46cda32697cb4c007f6a8b9a17a521d7c3bd01e69bf` |
| [800 x 1280](../testing/evidence/v5/classic-800x1280.png) | `0123d3ed7a70bab68987b5662c99f1e1eae9236fa137737198c34832d46f03a3` |
| [Failure](../testing/evidence/v5/classic-loss.png) | `10ed37ba60e17b6eed566fe60c2f794989d279c713aea501b411fdb2d7899484` |
| [Level 1,000 victory](../testing/evidence/v5/classic-1000-win.png) | `510171b3a9a2274912cb137b28d005397a29a0b7bf06abcfe9219bb879003639` |

## Next acceptance gates

1. **V5-03/04:** Preserve the [verified continuation contracts](../research/INFINITE_PROGRESSION_ARCHITECTURE.md).
   Settle Android application-ID compatibility before promising cross-package upgrades.
   Evaluate structural variation and actual touch/difficulty separately before extending board limits.
   Do not promise infinitely many unique boards.
2. **V5-05/06/11:** Bind commands, terminal transitions and credits to a
   board/attempt identity. Preserve a legal free retry; reject ambiguous inputs
   without charging. Test idempotent rewards, no unsolicited guidance
   (including after Undo), repeated Hint, failed delivery, and restart.
   Sandbox receipts are not real purchases.
3. **V5-07/08/09/10/12:** Compare the same captured layouts before/after,
   including large text and short viewports. Preserve non-colour cues and
   feedback preferences. Measure structural challenge independently of small
   targets; leave player difficulty and satisfaction unverified until consented tests.
4. **V5-13/14/15:** Run stratified long-term simulations and a new physical
   Android lifecycle/performance/visual sweep against the exact release candidate.
   Record production-service and signing evidence separately. Until then, the
   baseline debug APK is suitable for investigation only.
