# G07-HAPTIC: haptics and multi-sensory synchronisation audit (R002)

Agent: G07-HAPTIC. Date: 2026-11-28, about 17:51 to 18:50 IST.
Owned files changed: `app\src\main\java\studio\arrowpuzzle\game\MainActivity.java` (haptic and audio-focus code only).
Created: `research\r002\r002_07_haptics.cjs`, `research\r002\results_r002_07_haptics.json`, and this report.
`PuzzleBridge.java` is unchanged: all of its bridge methods are `synchronized` solver calls and none touch haptics or audio.
`game.js` was read-only for me. Other agents are editing it, so game.js line numbers are approximate (taken from the 18:40 IST run).

## Question
When a player taps an arrow, do the three feedback channels (picture, sound, vibration) say the same thing at the same moment?
In particular:
- Does a blocked tap feel different from a successful one?
- Is the vibration API used correctly for minSdk 26 / targetSdk 36 (API-30-only constants, the system touch-feedback setting, threading, rate limits)?
- Does the in-app Haptics toggle work and persist?
- Does game audio come back after another app takes audio focus?

## Method
1. **Code reading**:
   - Java: `MainActivity.java` in full (`detectVibrator` L138, `Feedback.requestAudioFocus` L219, `Feedback.haptic` L317, the listener at L48-55, `addJavascriptInterface` L101).
   - JS: `game.js` haptic sites (L42, L213, L819-823, ~L1617), `atlasAudioFocus` (L804-817), `act()` and the long-press code.
   - `celebration.js` (chime L18-38).
2. **Primary sources**: `web_fetch` failed (proxy error), so I fetched pages with Node `fetch`:
   - developer.android.com reference and guide pages.
   - AOSP sources from android.googlesource.com (`?format=TEXT`, base64): oreo-release and android10-release `PhoneWindowManager`, android11-release `PhoneWindowManager`, and android14-qpr3-release `HapticFeedbackVibrationProvider`.
   The quotes below are copied from those responses.
3. **Script `r002_07_haptics.cjs`**: deterministic, no randomness, no device. It has five parts:
   - **Static checks** H1-H5, S1, A1, A2 and O1 on the real source text.
   - **A small Java if/else interpreter.** It pulls the real `haptic(String kind)` conditions out of MainActivity.java and evaluates them for SDK 26..36 and every kind that game.js sends (found by parsing the call arguments).
   - **AOSP effect tables** transcribed from the fetched sources, giving constant -> `VibrationEffect` for each release.
   - **An audio-focus protocol model.** It runs the real `window.atlasAudioFocus` handler from game.js in `node:vm` with stand-in Web Audio objects. The Java side is driven by features found in MainActivity.java (`clearsHeldOnPermanentLoss`, `listenerRecordsLoss`, `notifiesPageAfterRegrant`, `earlyReturnWhenHeld`, `focusFlagVolatile`). The system side follows the Android guide: no GAIN callback after `AUDIOFOCUS_LOSS`, and no callback when a request is granted.
   - **Timing analysis**:
     - Order of feedback calls by line number in `act()`, `sound()`, `celebrateQuarter()`, hint and long-press.
     - WAV onset (10% / 50% of peak) of every `sfx_*.wav`.
     - Oscillator and chime envelope onsets computed from their time constants.
     - Flight-onset time for **all 1,000 LEVELS (16,930 arrows)**. Model: `s(t) = D*u^3*(2-u)`, `u = t/360 ms`, `D = 2*((n-1)*28+30) + 28*cells`.
   - **Complexity**: O(levels x arrows) for the flight part; everything else is linear in source size.
   - **Options**: `--label`, `--out`, `--java-rev REV --dry`. The last one reads MainActivity.java with a read-only `git show REV:path` and writes nothing, so the pre-fix source can be re-checked without touching the tree.
4. **Limits**:
   - Everything is static or modelled. No device or browser timing was measured, so there are no on-phone latency numbers.
   - The OEM (Samsung One UI) haptic mapping was not verified; only AOSP was.

## Commands run
| Command | Exit | Runtime | Result |
|---|---|---|---|
| `node research\r002\r002_07_haptics.cjs --label baseline` (before the Java edit; run twice because of parser fixes in my own script) | 1 | ~3.8 s | 5/9 passed. Failed: H1, H5, A1, A2 |
| Node `fetch` scripts against developer.android.com, android.googlesource.com, api.crossref.org and api.openalex.org (inline `node -`, not saved) | 0 | a few s each | quotes below |
| `node research\r002\r002_07_haptics.cjs --label after-fix` (first after-fix run) | 1 | 5.9 s | 7/9. A2 still FAILED because of **my script's** detector (it looked for `atlasAudioFocus` inside `requestAudioFocus()`, but the fix calls the new helper). Detector fixed; Java unchanged |
| `node .work\swarm\slot.cjs gradle --tag G07-HAPTIC --timeout 20 -- .\gradlew.bat :app:compileDebugJavaWithJavac --offline` (1 of max 2) | **0** | 108.2 s slot (113 s wall) | `BUILD SUCCESSFUL in 1m 22s` |
| `node research\r002\r002_07_haptics.cjs --java-rev HEAD --dry --label head-recheck` (current script against the committed, pre-fix Java) | 1 | 3.4 s | 5/9. Failed: H1, H5, A1, A2. Reproduces the baseline |
| `node research\r002\r002_07_haptics.cjs --label after-fix` (final; JSON written, `beforeFix` embedded) | 1 | 2.7 s | **8/9**. Only H5 fails (game.js owner) |

## Key output
Gradle (log `.work\swarm\logs\gradle-G07-HAPTIC-2026-11-28T13-03-57-771Z.log`):
```
> Task :app:compileDebugJavaWithJavac
Note: C:\Users\91961\Gopi\arrowpuzzle\app\src\main\java\studio\arrowpuzzle\game\MainActivity.java uses or overrides a deprecated API.
BUILD SUCCESSFUL
 in 1m 22s
[slot] gradle released by G07-HAPTIC; exit=0; seconds=108.2
```
The deprecation note was not investigated. My edits add no deprecated API; the file already has `@SuppressWarnings("deprecation")` blocks.

Pre-fix source (`--java-rev HEAD --dry`):
```
FAIL H1 [G07-HAPTIC] Collision event 'blocked' reaches the error branch (REJECT on API>=30, LONG_PRESS below) instead of the success tap constant
FAIL H5 [game.js owner] Every JS haptic call site is gated by the in-app Haptics setting (book.prefs.haptic)
FAIL A1 [G07-HAPTIC] Audio-focus listener forgets the request after a permanent AUDIOFOCUS_LOSS so the next requestAudioFocus() asks the system again
FAIL A2 [G07-HAPTIC] After a loss, a later granted request restores the page gain (no GAIN callback follows a fresh grant)
sentKinds=blocked,breakthrough,hint,light,removed,tap,won | blocked@26,29,30,34=VIRTUAL_KEY,VIRTUAL_KEY,VIRTUAL_KEY,VIRTUAL_KEY
distinct effects android11-release: EFFECT_CLICK
distinct effects android14-qpr3-release: EFFECT_CLICK
MUTE A: permanent loss while playing (music app starts), then user taps an arrow -> finalGain=0
MUTE B: transient loss (incoming call), app paused by call screen, resumed, user taps -> finalGain=0
MUTE C: permanent loss, leave app and return, user taps -> finalGain=0
ok   D (control): transient loss then AUDIOFOCUS_GAIN while in foreground -> finalGain=1
dry run (not written) research\r002\results_r002_07_haptics.json passed 5/9 javaRev=HEAD
```
After the fix:
```
PASS H1 ... PASS A1 ... PASS A2 ...
FAIL H5 [game.js owner] Every JS haptic call site is gated by the in-app Haptics setting (book.prefs.haptic)
sentKinds=blocked,breakthrough,hint,light,removed,tap,won | blocked@26,29,30,34=LONG_PRESS,LONG_PRESS,REJECT,REJECT
distinct effects android10-release: EFFECT_HEAVY_CLICK, EFFECT_TICK, EFFECT_CLICK
distinct effects android11-release: EFFECT_DOUBLE_CLICK, EFFECT_CLICK
distinct effects android14-qpr3-release: EFFECT_DOUBLE_CLICK, EFFECT_CLICK
ok   A: ... -> finalGain=1
ok   B: ... -> finalGain=1
ok   C: ... -> finalGain=1
flight ms to move 1 unit {"n":16930,"min":28.59,"p50":31.4,"p95":35.17,"max":41.76} quarter cell {"n":16930,"min":55.41,"p50":60.95,"p95":68.39,"max":81.51}
wrote research\r002\results_r002_07_haptics.json passed 8/9
```

### Primary-source quotes (Android docs and AOSP)
- **HapticFeedbackConstants reference**:
  - `CONFIRM` (16) and `REJECT` (17): "Added in API level 30".
  - `CONTEXT_CLICK`: API 23. `VIRTUAL_KEY`: API 5. `LONG_PRESS`: API 3.
  - `FLAG_IGNORE_GLOBAL_SETTING`: "deprecated in API level 33. Starting from TIRAMISU only privileged apps can ignore user settings".
- **View.performHapticFeedback**: "The feedback will only be performed if isHapticFeedbackEnabled() is true."
- **Haptics guide**: "All haptic feedback methods respect the user's touch feedback settings by default." and "The performHapticFeedback method also honors the system setting HAPTIC_FEEDBACK_ENABLED".
- **WebView.addJavascriptInterface**: "JavaScript interacts with Java object on a private, background thread of this WebView. Care is therefore required to maintain thread safety."
- **Audio focus guide**:
  - "If the audio focus loss is permanent (AUDIOFOCUS_LOSS) ... Your app should pause playback immediately, as it won't ever receive an AUDIOFOCUS_GAIN callback. To restart playback, the user must take an explicit action".
  - "If you do not specify a handler, the handler associated with the main Looper is used."
- **AOSP oreo-release (API 26) `PhoneWindowManager.getVibrationEffect` L7711-7737**:
  - VIRTUAL_KEY -> `EFFECT_CLICK`; LONG_PRESS -> `mLongPressVibePattern`; CONTEXT_CLICK -> `mContextClickVibePattern`.
  - `default: return null`: an unknown constant such as CONFIRM or REJECT gives no vibration.
  - It also returns early when `HAPTIC_FEEDBACK_ENABLED` is 0 and the call is not "always".
- **android10-release (API 29) L5307-5345, android11-release (API 30) L5244-5272, android14-qpr3 `HapticFeedbackVibrationProvider` L101-146**: CONTEXT_CLICK -> `EFFECT_TICK`; VIRTUAL_KEY and CONFIRM -> `EFFECT_CLICK`; LONG_PRESS -> `EFFECT_HEAVY_CLICK`; REJECT -> `EFFECT_DOUBLE_CLICK`.

## Results table
### Event -> haptic constant -> AOSP effect (after the fix; `*` = changed by this fix)
| Game event (game.js) | kind | API 26-29 constant | API 26 effect | API 29 effect | API 30+ constant | API 30 / 34 effect |
|---|---|---|---|---|---|---|
| tap to select (L927), rotate (L986) | tap | VIRTUAL_KEY | CLICK | CLICK | VIRTUAL_KEY | CLICK |
| arrow escapes (L980) | removed | VIRTUAL_KEY | CLICK | CLICK | VIRTUAL_KEY | CLICK |
| **collision (L991)** | blocked | **LONG_PRESS\*** (was VIRTUAL_KEY) | long-press pattern | **HEAVY_CLICK\*** | **REJECT\*** (was VIRTUAL_KEY) | **DOUBLE_CLICK\*** (was CLICK) |
| quarter cleared (L213) | breakthrough | CONTEXT_CLICK | context-click pattern | TICK | CONFIRM | CLICK |
| level won (L213, step 4) | won | CONTEXT_CLICK | context-click pattern | TICK | CONFIRM | CLICK |
| hint (L1510) | hint | VIRTUAL_KEY | CLICK | CLICK | VIRTUAL_KEY | CLICK |
| long-press preview (~L1617) | light | VIRTUAL_KEY | CLICK | CLICK | VIRTUAL_KEY | CLICK |

- No API-30 constant is ever sent on API 26-29 (H2 PASS), so the oreo `default: return null` path is never reached.
- `performHapticFeedback(code)` is called with no flags (H3 PASS), so it honours the system touch-feedback setting.
- The Java bridge call runs on the JavaBridge thread, and the `View` call is posted with `runOnUiThread` (H4 PASS).

### Threading
| Item | Thread | Evidence |
|---|---|---|
| `Feedback.haptic` / `requestAudioFocus` | WebView JavaBridge background thread | addJavascriptInterface quote |
| `performHapticFeedback` | UI thread via `runOnUiThread` (MainActivity L331-333) | code |
| focus listener | main Looper (no handler is set at L227-230) | audio focus guide quote |
| `hasAudioFocus` | written on the bridge thread and the main thread, read in `onPause` (L187). It was a plain `boolean`, now `volatile`. | code |

### Order and timing inside one JS task (line numbers from the 18:40 run)
| Event | Order of calls | Offsets estimated from code (dispatch, not perceived) |
|---|---|---|
| escape | command L931 -> `sound('removed')` L980 [haptic L822 -> WAV start L842] -> save L989 -> render L990 -> startFlight L994 | Haptic and WAV are dispatched before the DOM update; everything happens in the same task, before the next paint. `sfx_escape.wav` reaches 10% of peak at 1.41 ms (peak 10.34 ms). Visible flight motion of 1 SVG unit takes 28.59 / 31.4 / 35.17 / 41.76 ms (min / p50 / p95 / max over 16,930 arrows) **after** the first frame, and a quarter cell takes p50 60.95 ms (max 81.51). |
| blocked | command L931 -> save L989 -> render L990 -> `sound('blocked')` L991 [haptic first, then WAV] | Same task. `sfx_blocked.wav` reaches 10% at 0.14 ms (peak 1.59 ms). The visual recoil is a CSS animation that starts with the paint. |
| quarter / win | `celebrateQuarter` L979: confetti L212 -> haptic L213 -> chime L219, then `sound('breakthrough')` L980 when step < 4 | The chime is scheduled at `currentTime + 8 ms` and reaches 10% of peak about 14.04 ms after scheduling. For 'won', the haptic and chime fire at the tap, while the win panel and finale confetti follow after the 360 ms flight (immediately under reduced motion). |
| hint | render L1509 -> `sound('hint')` L1510 (oscillator only, no WAV) | Oscillator reaches 10% of peak in 0.79-1.15 ms. |
| long-press | 380 ms timer -> haptic ~L1617 -> render ~L1618 | Same task. |
| sound() guard | haptic L822 comes **before** the `quiet`/4-voice-cap return at L826 (O1 PASS) | Haptics are never dropped by the voice cap or by Sound off. |

- **Rate limiting**: there is no explicit haptic rate limit.
  - `act()` returns if `flights.has(id)` (~L923).
  - A tap within 300 ms and 8 px of the previous one is ignored (~L1673).
  - Rapid taps on different arrows each send one haptic.
- **Cross-modal tolerance**: only the sources under Literature apply. Their numbers come from lab tasks and are **not validated for this app**.
- **End-to-end latencies are not measured**: bridge -> vibrator service, WebAudio output latency on the A54, and touch-to-photon.

### Haptics setting (S1 PASS, static only)
- The default is `haptic: false` (game.js L42). This is a product decision; I did not change it.
- The settings row `['haptic', 'Haptics']` (~L1122) sets `book.prefs[v] = el.checked; persist();`.
- `migrateBook` copies a pref only when `typeof` matches, so a boolean survives a reload.
- Turning the toggle on gives no confirming vibration (no preview). That is a UX suggestion only.

## Failures / negative results
- **H5 still fails.** The long-press haptic at game.js ~L1617 is not gated by `book.prefs.haptic`. game.js is not my file (see Needs other owner).
- **My first after-fix run reported A2 FAIL.** This was a detector bug in my script, not in the Java. The detector now accepts the helper path only when `requestAudioFocus()` contains `if (hasAudioFocus && focusLossReported) ... notifyPageAudioFocus(AudioManager.AUDIOFOCUS_GAIN)`. The `--java-rev HEAD` re-check shows that the current detector still fails on the pre-fix Java.
- **Residual issue after the audio fix (not measured).** `notifyPageAudioFocus` is asynchronous (`runOnUiThread` -> `evaluateJavascript`). The `sound()` call that triggered the re-grant therefore starts while `masterGain` is still 0, and the gain rises with time constant 0.03 s afterwards. The first sound after a loss may be silent or attenuated at its start. Only later sounds are fully restored.
- **Small race window, not fixed.** If a focus callback arrives between `requestAudioFocus(...)` returning and the `focusLossReported` check, the page can get one extra GAIN. That is harmless, because a later loss callback mutes again.
- **No device, browser or OEM evidence.** Samsung One UI may map constants differently from AOSP. Not verified.
- **Unchanged observation.** Focus is requested as `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` (L227) and held until `onPause` or `atlasPause`. It is not released between sounds.

## Findings
| ID | Sev | File:line | Problem (input -> wrong outcome) | Status | Test |
|---|---|---|---|---|---|
| F1 | P3 | MainActivity.java L317-329 (`haptic`) | A blocked tap sends `'blocked'`, but only `'error'` (never sent by any JS caller) mapped to REJECT. Collision -> VIRTUAL_KEY = `EFFECT_CLICK`, the **same** feel as a successful tap on every API level. This contradicts the MASTER_PLAN P13-T04 error-feedback intent. | FIXED: `'blocked'` is now an alias of `'error'` (REJECT -> DOUBLE_CLICK on API 30+, LONG_PRESS -> HEAVY_CLICK on API 29) | r002_07 H1: FAIL on HEAD, PASS now. Compile exit 0 |
| F2 | P2 | MainActivity.java L48-55 and L219-240 (listener, `requestAudioFocus`) | After `AUDIOFOCUS_LOSS` (another app starts music), or after a transient loss followed by pause/resume, `hasAudioFocus` stayed true or the page had already set gain to 0. No GAIN callback ever follows, so **all game audio stays muted until reload**, even after toggling Sound off and on. | FIXED: the listener clears `hasAudioFocus` on permanent loss and records `focusLossReported`; a granted request after a reported loss sends `atlasAudioFocus(1)` to the page; both flags are `volatile` | r002_07 A1/A2: scenarios A, B, C finalGain 0 -> 1; controls D, E, F stay 1. Compile exit 0. Device test pending |
| F3 | P3 | game.js ~L1617 | With in-app Haptics **off**, a 380 ms long-press on an arrow still vibrates (`haptic('light')`). The setting is not honoured. | OPEN, needs game.js owner | r002_07 H5 (fails now, will pass after the fix) |
| F4 | P3 | MainActivity.java L322-327 plus AOSP tables | On AOSP API 30+ every success event (tap, removed, hint, light, breakthrough, **won**) is the same `EFFECT_CLICK`. On API 29 the win and breakthrough fallback (`CONTEXT_CLICK` -> `EFFECT_TICK`) is **lighter** than a normal tap. | OPEN, design proposal (not a correctness bug, so not changed) | r002_07 `distinctEffectsPerRelease` |
| F5 | P3 | game.js WAV_MAP (~L754) and sound call sites | `sfx_won.wav` is mapped and preloaded (`Object.keys(WAV_MAP).forEach(preloadWav)` ~L831), but no `sound('won')` call exists. The asset is never played. | OPEN, needs game.js owner (or delete the asset) | r002_07 `wavNeverPlayedViaSound: ["won"]` |

## Verdict
**ACCEPT** the two MainActivity.java fixes (F1, F2).
- Evidence: failing-first static and model checks (H1, A1, A2 fail on HEAD and pass now), an unchanged contract for the JS caller, and a compile with exit 0.
- Runtime behaviour on the phone is still unverified.
- **NO-CHANGE-NEEDED** for: API-level safety (H2), the system-setting honour (H3), UI-thread dispatch (H4), toggle persistence (S1), and haptic-before-voice-cap ordering (O1).

## Lifecycle stage reached
**IMPLEMENTED (compile-verified)** for F1 and F2. **ANALYZED** for F3-F5. Not INTEGRATION_VERIFIED or RUNTIME_VERIFIED; the device plan is below.

## Needs other owner
1. **game.js ~L1617 (F3)**: change `if (window.DeviceFeedback?.haptic) DeviceFeedback.haptic('light');` to `if (book.prefs.haptic && window.DeviceFeedback?.haptic) DeviceFeedback.haptic('light');`. Then re-run `node research\r002\r002_07_haptics.cjs`; H5 should pass and the exit code should be 0.
2. **game.js `sound()` ~L826-827 (optional, fixes the residual first-sound attenuation)**: when `DeviceFeedback.requestAudioFocus()` returns true and `duckScale === 0`, set `masterGain.gain.value = duckScale = 1` synchronously before starting the WAV. Caveat: `requestAudioFocus()` also returns true while focus is held during a transient loss (`earlyReturnWhenHeld`). This therefore needs a Java signal (for example a `consumeRegrant()` bridge method) before it is safe. Coordinate with the MainActivity owner (me, this round).
3. **game.js and design (F4/F5, optional)**: give 'won' a stronger, distinct effect and play `sfx_won.wav` at the win (or remove it). For example, Java could map 'won' to `LONG_PRESS` (`EFFECT_HEAVY_CLICK` on 29+), or use a `VibrationEffect` composition behind `hasVibrator`. This is a product call and was not changed.
4. **Device / Android agents, test plan (one script through the `device` slot, phone RZCW41A3NVZ; commands not run by me)**:
   - Settings: `adb shell settings get system haptic_feedback_enabled`. Turn system touch feedback off and confirm no haptic for tap, blocked or win; turn it on again.
   - Blocked vs success: with in-app Haptics on, tap a blocked arrow and then a free arrow. `adb shell dumpsys vibrator_manager` (Android 12+) should list the recent vibrations. Expect a DOUBLE_CLICK-type (REJECT) effect for the blocked tap and a CLICK for the free one. The OEM mapping may differ; record it.
   - F3: with in-app Haptics **off**, long-press an arrow for 0.5 s. Today it vibrates. After the game.js fix it must not.
   - Audio focus (F2):
     - (a) In game with Sound on, start music in another app (permanent loss). Stop that music, return and tap arrows. Sound must come back by the 2nd tap at the latest; record whether the 1st tap is audible.
     - (b) Simulate a call or alarm (transient loss), let the app pause and resume, then tap.
     - (c) Background the app during music, resume, then tap.
     - Use `adb shell dumpsys audio` (the "Audio Focus stack entries" section) to confirm that the app re-requests focus.
   - Rapid taps: 10 taps per second on different arrows, checking for vibration queueing or lag (no rate limit exists).
   - Optional timing: 240 fps camera, measuring tap -> vibration, tap -> sound and tap -> first motion. Compare with the code-order estimates above.

## Literature used
- Kaaresoja, T., Brewster, S., Lantz, V. (2014). "Towards the Temporally Perfect Virtual Button: Touch-Feedback Simultaneity and Perceived Quality in Mobile Touchscreen Press Interactions." ACM Transactions on Applied Perception 11(2), 1-25. DOI 10.1145/2611387 (Crossref metadata re-checked at 18:50 IST).
  - **Read (abstract via OpenAlex)**. Point of subjective simultaneity: 5 ms tactile, 19 ms audio, 32 ms visual. Recommended feedback latency ranges: tactile 5-50 ms, audio 20-70 ms, visual 30-85 ms. Perceived quality dropped between 70 and 100 ms (tactile and audio) and 100-150 ms (visual).
  - Not validated for this app.
- Adelstein, B. D., Begault, D. R., Anderson, M. R., Wenzel, E. M. (2003). "Sensitivity to haptic-audio asynchrony." Proc. 5th ICMI 2003, pp. 73-76. DOI 10.1145/958432.958448.
  - **Read (abstract)**. A JND of about 24 ms for haptic-audio asynchrony.
  - Not validated for this app.
- Android Developers: HapticFeedbackConstants, View.performHapticFeedback, Haptics design and implementation guide, WebView.addJavascriptInterface, and "Manage audio focus". **Read** (quoted above).
- AOSP `PhoneWindowManager.java` (oreo-release, android10-release, android11-release) and `HapticFeedbackVibrationProvider.java` (android14-qpr3-release). **Read** (the code lines cited above).
- **Bibliographic only** (metadata checked via Crossref/OpenAlex; text and abstract not read; no numbers used):
  - Fujisaki & Nishida 2009, Exp Brain Res 198:245-259, 10.1007/s00221-009-1870-x.
  - Harrar & Harris 2008, Exp Brain Res 186:517-524, 10.1007/s00221-007-1253-0.
  - Zampini et al. 2005, Acta Psychologica 118:277-291, 10.1016/j.actpsy.2004.10.017.
  - Kaaresoja, Hoggan & Anttila 2011, LNCS pp. 554-571, 10.1007/978-3-642-23771-3_42.
  - Vroomen & Keetels 2010, Atten Percept Psychophys 72:871-884, 10.3758/app.72.4.871.

Reproduce: `node research\r002\r002_07_haptics.cjs --label after-fix` (writes the JSON) and `node research\r002\r002_07_haptics.cjs --java-rev HEAD --dry` (pre-fix re-check, no write).
