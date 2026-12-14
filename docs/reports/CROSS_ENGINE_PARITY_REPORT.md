# Cross-engine parity recheck

14 December 2026 · source baseline 123449a with UI and isolation changes at 675ca42

The Gradle report for `CrossEngineParityTest.differentialParityRules1AndRules2AndInvalidPayloads` recorded one pass with no skips, errors or failures in 6.538 seconds.

| Engine comparison | Boards | Commands |
|---|---:|---:|
| Classic | 200 | 3,600 |
| Advanced | 24 | 480 |

The run reported no mismatch. These are JVM and Node comparisons. [Systems recheck](SYSTEMS_RECHECK.md) describes the fields compared and the limits of the bridge evidence. See [Android build recheck](ANDROID_RECHECK.md) for exact commands. The XML is at `engine/build/test-results/test/TEST-studio.arrowpuzzle.engine.CrossEngineParityTest.xml`.

The [test source](../../engine/src/test/kotlin/studio/arrowpuzzle/engine/CrossEngineParityTest.kt) and [JS oracle](../../tools/js-oracle.cjs) supersede the November summary. Its claims about static obstacles, multicolor keys, hit-count layers, redo and timer parity lacked corresponding evidence. Treat them as unverified. The separate JavaScript mechanics probe reported 11 chapters and 36 explored states with two dead-end branches, without establishing 1,200 cross-runtime steps.
