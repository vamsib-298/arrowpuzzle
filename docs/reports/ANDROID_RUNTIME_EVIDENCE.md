# V5 physical Android evidence

## V5-03: Classic continuation on a Galaxy A54

**Passed: 1 instrumentation test, 0 failures, 11.062 s.** The offline-built, test-suffixed debug APK ran on a physical Samsung SM-A546E. This was not the existing player's package. The APK's campaign, game and workshop assets matched the frozen source hashes. The temporary packages were removed after the run.

| Player flow | Evidence |
|---|---|
| Win and continue | 26 legal native-kernel moves cleared packaged puzzle 1,000. Its numeric save index `999` and `classic/999` win key survived; **Next puzzle** opened Classic 1,001. |
| Lose and retry | Three blocked moves on 1,001 caused a loss. **Retry puzzle** restored three lives and the same 22 arrows. Full board signature SHA-256: `f597a59b56fd3fb9af02dbed6c31214af9988fac2098b95e348ff3a5a0c2e9cf`. |
| Leave and resume | Activity recreation after a legal move restored the same remaining SVG paths, arrow count and next legal move. On library puzzle `9007199254740993`, a second recreation preserved the exact title, string index `"9007199254740992"` and partially played geometry. |

[Commands, test isolation and artifact hashes](../testing/evidence/v5/campaign-device/measurement.md) · [Raw output](../testing/evidence/v5/campaign-device/instrumentation.txt) · [Instrumentation test](../../app/src/androidTest/java/studio/arrowpuzzle/game/CampaignProgressionTest.java)

Target APK SHA-256: `7c30a65bfed2fd77233ab5fab8f51cf103f0474a6aacce1b4774396cf60d3471`. Git parent `c7cf9c8e739b774da5fc6bd8522dff5015f93fa4`, with uncommitted changes. Rebuilding with a fresh package suffix changes the APK hash.

**Not established by this run:** process death, upgrade from a distributed package, Android worker utilization, long-run frame times or input latency, audio/haptics, screen-reader use, human difficulty, store services, or release readiness. The [full V5-14 release sweep](./V5_RELEASE_READINESS.md) remains open.
