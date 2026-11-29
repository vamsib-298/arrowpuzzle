# G07-SOUND — Sound synthesis and psychoacoustics audit (R002)

## Question
Do Arrow Atlas's sounds behave as designed? This covers 5 one-shot WAVs, the `ambient_calm.wav` loop, the Web Audio oscillator fallback in `game.js`, and the chime in `celebration.js`. The audit asks:
- Are there clicks at sound starts, ends or the loop seam?
- Are SFX levels consistent with each other and with the ambient bed?
- Do sounds that play together mask each other or clip?
- Do the committed WAVs rebuild byte-for-byte from `tools\generate-audio-assets.py`?
- Does the Android audio-focus path leave the game in a correct state?

## Method
All measurement is in `research\r002\r002_07_sound.cjs`, which uses only Node built-ins and is deterministic (no RNG).

- **WAV parsing.** The script parses the RIFF/WAVE `fmt ` and `data` chunks itself. It checks format tag 1 (PCM), bit depth, channels, sample rate, `riffSize == fileSize-8` and `byteRate == sr*blockAlign`. Samples are read as `int16 / 32768`.
- **Level.**
  - Peak dBFS = 20·log10 max|x|.
  - RMS dBFS = 20·log10 sqrt(mean x²).
  - Crest factor = peak/RMS in dB.
  - DC offset = mean x.
  - True peak (approximate): 4× oversampling with a Hann-windowed sinc, 32 input taps per side. This is **not** the BS.1770-4 Annex 2 interpolation filter.
- **Loudness (ITU-R BS.1770-4).**
  - K-weighting is two biquads (pre-filter shelf, then RLB high-pass). The 48 kHz coefficients are taken from Tables 1/2 of the standard and were checked against the PDF.
  - For other sample rates, each 48 kHz biquad is mapped back to its analog prototype with an inverse bilinear transform. It is then re-discretised with a bilinear transform pre-warped at 1681.97 Hz (pre-filter) and 38.13 Hz (RLB).
  - Integrated loudness = −0.691 + 10·log10(mean of gated block powers), using 400 ms blocks with 75 % overlap, a −70 LKFS absolute gate and a −10 LU relative gate.
  - Every SFX is shorter than 400 ms, so integrated loudness is undefined for them. Two substitutes are reported instead:
    - "clip LUFS": ungated K-weighted mean power over the clip's own samples.
    - "M-max": maximum EBU momentary loudness (400 ms window, 1-sample hop, zero padding).
  - The ambient loop is measured as 10 concatenated copies. The first copy is dropped as filter warm-up, then the rest is gated.
- **Clicks.** The signal is passed through a 4 kHz 4th-order Butterworth high-pass (two RBJ biquads, Q 0.5412 and 1.3066). The audited tones contain nothing above about 1 kHz, so any energy above 4 kHz is a discontinuity. HF peaks are measured in three windows: onset (±3 ms), interior, and end (last 3 ms plus 30 ms of zero padding).
  - End-step limit: |last sample| ≤ 0.001. This is the −60 dBFS floor that game.js's own envelopes use.
  - HF limit: ≤ −60 dBFS.
- **Envelope.** 1 ms peak envelope; reports 10 %/90 % attack times and the peak of the last 2 ms relative to the overall peak.
- **Loop seam.**
  - The script concatenates three copies of the loop and high-passes them. It reports the HF peak at the wrap (±3 ms), the value jump `x[0]-x[N-1]`, the slopes on each side and the second difference.
  - It lists every HF local maximum above −60 dBFS inside one period, the maximum sample-to-sample step, and the 10 ms RMS frames below half the maximum RMS (the dip depth).
- **Spectrum.**
  - FFT (radix-2, zero-padded, Hann window); spectral centroid and peak.
  - Energy share per critical band, using the classic 24-band Zwicker edges (100, 200, 300, 400, 510, 630, 770, 920, 1080, … Hz).
- **Masking proxies** (measurement only; not a psychoacoustic masking model).
  - Spectral overlap = Σ_b min(pA_b, pB_b) over band energy shares. It ranges from 0 (disjoint) to 1 (identical spectra).
  - SFX-to-ambient ratio per band, at the in-game gains: WAV GainNode 0.75 (−2.50 dB) and ambient 0.25 (−12.04 dB).
  - Worst-case mix peak of 2–4 overlapping WAV voices, scanning start gaps from 0 to 150 ms in 1 ms steps.
- **Offline Web Audio render.**
  - A `Param` class implements the W3C Web Audio API (REC 2021-06-17) automation formulas:
    - `setValueAtTime`: step.
    - `linearRampToValueAtTime`: v0 + (v1−v0)·(t−T0)/(T1−T0).
    - `exponentialRampToValueAtTime`: v0·(v1/v0)^((t−T0)/(T1−T0)). The value is held if v0 = 0 or the signs differ.
  - Voices mirror game.js `playTone`: freq `set` then `exp` ramp; gain `set(0.001)`, then `lin` to the peak at +15 ms, then `exp` to 0.001 at `dur`; `stop` at `dur+0.02`.
  - They also mirror celebration.js `chime`: gain `set(0.0001)`, then `exp` to 0.11 at +9 ms, then `exp` to 0.0001 at the release.
  - Rendered at 48 kHz with masterGain = 1.
  - `triangle` is a band-limited odd-harmonic Fourier sum, which approximates the browser wavetable.
- **Complexity.** O(N log N) per FFT, O(N) per filter. Mix-peak scan: 151 gaps × 4 voices × N. The whole run takes about 4–6 s.

### Checks (failing-first test for the asset fix; `--check` exits 1 on any FAIL)

| Check | Applies to | Pass condition |
|---|---|---|
| C0-format | all 6 | PCM16 mono 22050 Hz, RIFF and byteRate consistent, peak < −0.17 dBFS (the generator's 0.98 clamp); for the loop only, \|DC\| < 1e-3 |
| C1-end-step | 5 SFX | \|last sample\| ≤ 0.001 |
| C2-end-click | 5 SFX | end HF peak ≤ −60 dBFS |
| C3-loop-seam | ambient | seam HF ≤ −60 dBFS and \|value jump\| ≤ 0.02 |
| C4-loop-interior | ambient | interior HF peak ≤ −60 dBFS |

## Commands run

| # | Command | Exit | Runtime |
|---|---|---|---|
| 1 | Reproducibility: the original generator was copied to `.work\g07-sound\regen\tools\` (so `parents[1]` is the temp root), then `python .work\g07-sound\regen\tools\generate-audio-assets.py` (Python 3.11.9) | 0 | ~14 s |
| 2 | `Get-FileHash` on regenerated vs committed WAVs | 0 | <1 s |
| 3 | `node .work\swarm\slot.cjs cpu --tag G07-SOUND -- ...` (baseline + after check; log `.work\swarm\logs\cpu-G07-SOUND-2026-11-28T13-14-40-556Z.log`) | slot exit=0 | 17.7 s |
| 4 | Fixed generator copied to `.work\g07-sound\after\tools\` and run twice (determinism) | 0, 0 | ~14 s each |
| 5 | `node research\r002\r002_07_sound.cjs --dir .work\g07-sound\regen\app\src\main\assets --out .work\g07-sound\baseline.json --check` (original bytes) | **1** | 5.5 s |
| 6 | `node research\r002\r002_07_sound.cjs --check` (fixed, committed assets) | **0** | 4.4 s |
| 7 | `node .work\swarm\slot.cjs browser --tag G07-SOUND --timeout 25 -- node tools\bench-render.cjs` (existing test; asserts WAVs decode in Chrome) | 0 | 73.8 s |

Caveat for row 3: the inner `cmd /c "... & echo %ERRORLEVEL%"` expands the variable when the line is parsed. The echoed `baseline_exit=0 after_exit=0` in that log is therefore meaningless. I re-measured the exit codes directly in rows 5 and 6.

## Key output (quoted exactly)

Reproducibility (row 1–2). The regenerated SHA-256 prefixes match the committed files and `docs\audio\ASSET_PROVENANCE.md`:
```
ambient_calm.wav 10561ab2aed1e939
sfx_blocked.wav a6aad8537f1886fb
sfx_breakthrough.wav 949785a661eaa8ef
sfx_escape.wav 325e18d720fc871b
sfx_tap.wav 4fb6cde40a56bde7
sfx_won.wav ef19c7622c6c6ebb
```

Baseline, original assets (row 5):
```
ambient_calm.wav      sr=22050 bits=16 ch=1 N=44100 peak=-16.906 TP~-16.21 rms=-22.501 crest=5.595 dc=-0.000001 clipLUFS=-23.304 Mmax=-22.82 I=-23.272 last=-InfinitydBFS hf[on/mid/end]=-Infinity/-25.884@100.045ms/-665.656 centroid=288.049Hz
loop {"hfEventsAboveMinus60":[{"atS":0.1,"dbfs":-25.884},{"atS":1.9,"dbfs":-43.934}],"seamValueJump":0,"slopeBefore":0,"slopeAfter":0,"seamSecondDiff":0,"seamHfPeakDbfs":-665.656,"interiorHfPeakDbfs":-25.884,"interiorHfAtS":0.1,"maxSampleStep":0.132,"maxSampleStepAtS":0.1,"rmsFrameMaxDbfs":-21.123,"rmsFrameMinDbfs":"-Infinity","msBelowHalfRms":190}
FAIL C1-end-step sfx_tap.wav last sample -0.02277 (-32.9 dBFS); limit 0.001 (-60 dBFS, the game.js envelope floor)
FAIL C2-end-click sfx_tap.wav HF(>4 kHz) peak at end -41.0 dBFS; limit -60
FAIL C1-end-step sfx_breakthrough.wav last sample 0.05496 (-25.2 dBFS); limit 0.001 (-60 dBFS, the game.js envelope floor)
FAIL C2-end-click sfx_breakthrough.wav HF(>4 kHz) peak at end -33.0 dBFS; limit -60
FAIL C4-loop-interior ambient_calm.wav interior HF peak -25.9 dBFS at 0.1000 s; max sample step 0.13202 at 0.1000 s
checks failed: 11/18; wrote .work\g07-sound\baseline.json in 4864 ms
```

After the fix, committed assets (row 6):
```
ambient_calm.wav      sr=22050 bits=16 ch=1 N=44100 peak=-16.48 TP~-16.479 rms=-22.043 crest=5.563 dc=0 clipLUFS=-22.846 Mmax=-22.818 I=-22.846 last=-37.721dBFS hf[on/mid/end]=-51.583/-90.235@908.299ms/-51.606 centroid=287.614Hz
loop {"hfEventsAboveMinus60":[],"seamValueJump":0.013,"slopeBefore":0.013,"slopeAfter":0.013,"seamSecondDiff":0.000092,"seamHfPeakDbfs":-93.712,"interiorHfPeakDbfs":-90.235,"interiorHfAtS":0.908,"maxSampleStep":0.013,"maxSampleStepAtS":0.023,"rmsFrameMaxDbfs":-21.125,"rmsFrameMinDbfs":-22.824,"msBelowHalfRms":0}
kweighting {"rt":2.220446049250313e-16,"dev":0.03085030065273875,"at":2628.5815125100744,"st48":-23.01027028934214,"st22":-23.03174552279115}
consistency {"clipLufsSpreadAll":2.811,"clipLufsSpreadPlayed":2.811,"momentaryMaxSpreadAll":9.471,"gameGainNodeDb":-2.499,"ambientGainNodeDb":-12.041}
pathGap {"tap":{"wavPathLufs":-20.903,"oscPathLufs":-45.622,"oscMinusWavDb":-24.719},"removed":{"wavPathLufs":-22.165,"oscPathLufs":-41.267,"oscMinusWavDb":-19.102},"blocked":{"wavPathLufs":-21.014,"oscPathLufs":-42.378,"oscMinusWavDb":-21.364},"breakthrough":{"wavPathLufs":-19.354,"oscPathLufs":-39.561,"oscMinusWavDb":-20.207},"won":{"wavPathLufs":-20.464,"oscPathLufs":-39.635,"oscMinusWavDb":-19.172}}
PASS C2-end-click sfx_breakthrough.wav HF(>4 kHz) peak at end -93.6 dBFS; limit -60
PASS C3-loop-seam ambient_calm.wav seam HF peak -93.7 dBFS, value jump 0.01300
PASS C4-loop-interior ambient_calm.wav interior HF peak -90.2 dBFS at 0.9083 s; max sample step 0.01303 at 0.0229 s
checks failed: 0/18; wrote research\r002\results_r002_07_sound.json in 3890 ms
```

Integration (row 7):
```
  "audioOk": {
    "loadedCount": 6,
    "quiet": false,
    "ambient": true
  }
PASS Stage 04: Render culling/cache benchmarks, animation lifecycle interruption, regional completion, & WAV/AudioFocus
[slot] browser released by G07-SOUND; exit=0; seconds=73.8; log .work\swarm\logs\browser-G07-SOUND-2026-11-28T13-17-33-671Z.log
```

## Results table

### K-weighting verification

| Item | Value |
|---|---|
| 48 kHz round-trip (inverse bilinear → bilinear) max coefficient error | 2.2e-16 |
| Derived 22050 Hz pre-filter | b = [1.47983, −2.17073, 0.86084], a = [−1.33831, 0.50824] |
| Derived 22050 Hz RLB | b = [0.99417, −1.98834, 0.99417], a = [−1.97840, 0.97851] |
| 22050 vs 48 kHz magnitude response, max deviation over 20 Hz–10 kHz | 0.031 dB at 2.63 kHz |
| Self-test: 997 Hz sine at −20 dBFS (expected −23.01 LUFS, i.e. −20 −3.01 + 0.69 −0.69) | −23.010 (48 kHz), −23.032 (22.05 kHz) |

### Per-file metrics

All 6 files are PCM16, mono, 22050 Hz, with consistent RIFF/byteRate. Sizes are unchanged by the fix. Before → after.

| File | Dur | Peak dBFS | TP~ dBTP | Clip LUFS | M-max LUFS | Crest dB | Centroid | Last sample dBFS | End HF dBFS | Last-2 ms vs peak |
|---|---|---|---|---|---|---|---|---|---|---|
| sfx_tap | 45 ms | −7.27 | −7.27 | −18.40 → −18.40 | −27.89 | 10.4 | 360 Hz | −32.9 → −∞ | −41.0 → −93.0 | −25.6 → −57.0 dB |
| sfx_escape | 140 ms | −9.58 | −9.58 | −19.66 → −19.67 | −24.22 | 9.5 | 563 Hz | −41.2 → −∞ | −55.0 → −89.5 | −20.1 → −43.8 dB |
| sfx_blocked | 130 ms | −4.64 | −4.64 | −18.51 → −18.52 | −23.39 | 12.6 | 153 Hz | −36.4 → −∞ | −44.8 → −94.0 | −26.5 → −50.7 dB |
| sfx_breakthrough | 220 ms | −5.71 | −5.71 | −16.85 → −16.86 | −19.45 | 10.6 | 650 Hz | −25.2 → −∞ | −33.0 → −93.6 | −18.2 → −42.3 dB |
| sfx_won | 360 ms | −7.99 | −7.96 | −17.96 → −17.97 | −18.42 | 9.4 | 652 Hz | −30.0 → −∞ | −36.3 → −91.2 | −14.6 → −33.2 dB |
| ambient_calm (loop) | 2.000 s | −16.91 → −16.48 | −16.21 → −16.48 | I = −23.27 → −22.85 | −22.82 | 5.6 | 288 Hz | seam HF −666 → −93.7 | interior HF −25.9 @0.1 s → −90.2 | dip 190 ms → 0 ms |

- **SFX loudness consistency.** Clip-LUFS spread is 2.81 LU (−19.67 to −16.86), unchanged by the fix. M-max spread is 9.47 LU, which is dominated by tap's 45 ms length.
- **In-game level gap.** Each SFX through GainNode 0.75 sits 12.7–16.0 LU above the ambient at 0.25.
- **Onsets (unchanged on purpose).**
  - tap, blocked, breakthrough and won start at full envelope amplitude. Their HF onset peaks are −39.3, −45.3, −38.8 and −41.5 dBFS.
  - The note onsets inside breakthrough (50 ms) and won (90/180 ms) have HF peaks of −36.6 dBFS and −38.0 dBFS.
  - escape has a 10 ms attack, so its onset HF is −82.9 dBFS.
- **DC.** tap has DC 3.8e-3 and blocked 5.3e-3. This is the inherent mean of a short decaying sine (≈ ω/(a²+ω²) per unit amplitude integrated; for blocked the analytic estimate is 5.3e-3), not a constant bias.

### Offline Web Audio render (48 kHz, masterGain 1)

| Voice | Peak dBFS | Clip LUFS | Gain at `stop()` | Floor vs peak | WAV path LUFS | Oscillator − WAV |
|---|---|---|---|---|---|---|
| tap | −33.98 | −45.62 | −60 dBFS | −26.0 dB | −20.90 | **−24.7 dB** |
| removed (escape) | −29.14 | −41.27 | −60 | −30.9 | −22.17 | −19.1 |
| blocked (triangle) | −28.03 | −42.38 | −60 | −32.0 | −21.01 | −21.4 |
| breakthrough | −28.14 | −39.56 | −60 | −32.0 / −29.5 | −19.35 | −20.2 |
| won | −27.95 | −39.64 | −60 | −30.9…−32.0 | −20.46 | −19.2 |
| hint (oscillator only; not in WAV_MAP) | −30.52 | −42.35 | −60 | −29.5 | n/a | about 20 dB below the other SFX |
| chime 1–4 (celebration.js) | −19.2 | −34.7 … −34.0 | −80 dBFS | −60.8 dB | — | 12–14 dB below the escape WAV it replaces |

- All rendered voices start at gain 0.001 (or 0.0001) with oscillator phase 0, so the first output sample is exactly 0.

### Masking and overlap (at in-game gains)

| Pair | Spectral overlap | Note |
|---|---|---|
| escape + breakthrough | 0.558 | Both in the 510–920 Hz bands. Can coincide on a chain removal. Mix peak −5.6 dBFS (gap 9 ms) |
| escape + tap | 0.204 | |
| tap + ambient | 0.322 | Lowest SFX/ambient band ratio is 5.8 dB (tap, 200–300 Hz). All other SFX are ≥ 38 dB above the ambient in their main bands |
| all other pairs | ≤ 0.025 | |

| Mix of WAV voices at 0.75 | Worst peak | Gap | Worst peak with gaps ≥ 100 ms |
|---|---|---|---|
| blocked + blocked | −1.12 dBFS | 0 ms | −6.53 |
| 4 × blocked | **+4.90 dBFS (1.758)** | 0 ms | −6.53 |
| 4 × breakthrough | **+3.83 dBFS (1.554)** | 0 ms | −6.08 |

- A coincident start (same render quantum) is needed to exceed 0 dBFS. Whether the WebView's output stage clips or limits was not tested.

## Failures / negative results
- **My DC check was reclassified after seeing data.** C0 first applied |DC| < 1e-3 to every file, and tap and blocked failed. Analysis showed the mean is inherent to a short decaying sinusoid, not a bias, so the limit now applies to the loop only. The 11/18 baseline count uses the final rule; with the first rule it would have been 13/18.
- **Onset corners were not fixed.** They are part of the percussive character (HF −36.6 to −45.3 dBFS) and the task said to keep the sounds' character. Whether they are audible as clicks is **untested with humans**.
- **The masking numbers are proxies.** They are band-energy overlap and level ratios, not a masking threshold model. All perceptual statements, such as "may be inaudible" or "may be masked", are **untested with humans**.
- **Approximations.**
  - True peak uses a 32-tap-per-side Hann sinc, not the Annex 2 filter.
  - SFX loudness is ungated clip loudness or momentary-max, because BS.1770 integrated loudness needs at least one 400 ms block.
  - Ambient integrated loudness uses 10 loop copies.
  - Triangle is a Fourier approximation.
  - The Zwicker band edges were not checked against the 1961 paper.
- **The ambient now starts at a non-zero slope.** On first playback, the sample-0 corner gives an onset HF of −51.6 dBFS (it was −∞ before, inside the old fade-in). In-game the ambient starts at GainNode 0.25 instantly with no fade-in (game.js:796). That code is outside my files; see Needs other owner, N3.
- **No device runs.** No Android device or emulator test was run. The audio-focus analysis is source-level only.
- **No `sound('won')` call exists, so `sfx_won.wav` is never played** (F6). Its fix only matters if it is wired up later.

## Verdict
**ACCEPT** for the asset fix in `tools\generate-audio-assets.py` and the 6 regenerated WAVs. Evidence:
- Failing-first: 11/18 checks FAIL on the original bytes and 0/18 after the fix.
- Regeneration is deterministic (two runs, identical bytes).
- File names, sizes, durations, sample format, peak levels (SFX identical; ambient +0.43 dB) and loudness (SFX within 0.01 LU; ambient +0.42 LU) are unchanged.
- The pitch change of the ambient partials is under 1 cent (261.625 → 261.5 Hz is −0.83 cent; 392.4375 → 392.5 Hz is +0.28 cent).
- The existing `tools\bench-render.cjs` still decodes all 6 WAVs (`loadedCount: 6`, PASS).

The code findings F3–F8 are in files I do not own and are listed under Needs other owner.

## Lifecycle stage reached
**INTEGRATION_VERIFIED.** The fix is implemented, the measured check passes, and the existing headless-Chrome integration test decodes and plays the new assets. It is not RUNTIME_VERIFIED: there was no device run and no listening test.

## Findings

| ID | Sev | File:line | Problem (input -> wrong outcome) | Status | Test |
|---|---|---|---|---|---|
| F1 | P2 | tools\generate-audio-assets.py (ambient spec, old L35) → app\src\main\assets\ambient_calm.wav | Looping ambient → the full-length Hann `0.5−0.5cos(2πt/d)` was applied only for t<0.1 s and t>1.9 s. At 0.1 s the window is 0.0245 and then jumps to 1, giving a 0.132 step (HF click −25.9 dBFS) at 0.1 s and a −43.9 dBFS click at 1.9 s. There is also a 190 ms near-silent dip every 2 s. The partials 261.625 and 392.4375 Hz are not periodic in 2 s (523.25 and 784.875 cycles). | FIXED: integer-cycle 261.5 and 392.5 Hz (523 and 785 cycles), no window. Seam HF −93.7, interior −90.2, dip 0 ms | C3/C4 in `r002_07_sound.cjs --check` |
| F2 | P3 | tools\generate-audio-assets.py `write_wav` → 5 sfx_*.wav | One-shot ends → the last sample is −25.2 to −41.2 dBFS and then steps to silence, an end click with HF −33.0 to −55.0 dBFS | FIXED: 8 ms raised-cosine tail fade. Last sample 0, end HF ≤ −89.5 dBFS | C1/C2 |
| F3 | P2 | MainActivity.java:49-55, :221, :234-239; game.js:804-816, :827 | Focus loss (−1/−2) → page mutes masterGain → `onPause` abandons focus → the later re-request returns GRANTED with no listener callback → the page would stay muted | **Now addressed by the MainActivity owner** (the file changed during this session): `hasAudioFocus=false` on LOSS, and `focusLossReported` posts `atlasAudioFocus(GAIN)` on a granted re-request. Source-verified only. Residual P3: the GAIN is posted asynchronously (`runOnUiThread` → `evaluateJavascript`), so the `sound()` call that re-requested focus starts while masterGain is still 0 and is faded in with τ = 30 ms (first sound may be quieter or cut; untested) | none (needs device) |
| F4 | P3 | game.js:784, :808, :1543 | Ambient stop (quiet toggle, focus loss, pause or hidden) → `ambientSrc.stop()` is immediate. At :808 it runs in the same tick as `masterGain.setTargetAtTime(0, …)`, so that fade never applies to the ambient. Cut from up to about 0.15 FS × 0.25 (about −28.5 dBFS) to 0 → possible click | OPEN (needs other owner) | none |
| F5 | P3 | game.js:845-857 (`playTone` fallback), :1510 (`hint`) | When WAVs are not loaded, or for `hint`, which is never in WAV_MAP → oscillator voices are 19.1–24.7 dB quieter than the WAV path, so `hint` is about 20 dB below the other SFX | OPEN (design / other owner) | `pathGap` in the JSON |
| F6 | P3 | game.js:754-761 (WAV_MAP), :831 | `sfx_won.wav` is preloaded but no `sound('won')` call exists; a win plays `celebrateQuarter(4)`'s chime → a 15,920-byte file is fetched and decoded but never played | OPEN | grep |
| F7 | P3 | celebration.js:37 | `stopChime()` (called from `cancelCelebration` game.js:200 and `celebrateQuarter` game.js:206) → `envelope.disconnect()` immediately, so a chime is cut mid-note (envelope up to 0.11 → 0 in one sample) | OPEN | none |
| F8 | P3 | game.js:826, :834, :847 | The voice-cap check `activeVoices >= 4` runs before multi-voice kinds add 2–3 oscillators → up to 6 voices. 4 coincident WAV voices sum to +3.8 to +4.9 dBFS (gap ≥ 100 ms: ≤ −6.1 dBFS) | OPEN | `mixPeaks` in the JSON |
| F9 | P3 | tools\generate-audio-assets.py ambient description, docs\audio\ASSET_PROVENANCE.md | Text says "C5/G5", but 261.5 Hz is C4 and 392.5 Hz is G4 | OPEN (description left unchanged so the provenance doc text does not change) | — |

The oscillator tails (game.js:854-856) hold at 0.001 (−60 dBFS absolute, 26–32 dB below each voice's peak) until `stop()` 20 ms later. The step to 0 is at −60 dBFS. I recorded it in N5 as an optional polish item, not a defect; audibility is untested with humans.

## Needs other owner
- **N1 — `docs\audio\ASSET_PROVENANCE.md`** (owner: docs). The SHA-256 column is now stale; sizes and durations are unchanged. Replace the 6 rows with the following, which are the generator's own output from `.work\g07-sound\after\docs\audio\ASSET_PROVENANCE.md`. Alternatively, run `python tools\generate-audio-assets.py` in the repo, which rewrites the doc and reproduces the same WAV bytes.
  ```
  | `sfx_tap.wav` | `0.045` | `2028` | `93a87deea6058b289db95087339fc46b43dd7a94cffa523f9f13bccfa9473827` | Soft percussive click |
  | `sfx_escape.wav` | `0.140` | `6218` | `ea28bcfc0b1cd2b8be6648a28643b6fd992286d3b5e049ffd4c320d9260a0314` | Clear ascending pluck |
  | `sfx_blocked.wav` | `0.130` | `5776` | `68d943badb5039cb327b290b8e92645c5fa88820e6ae68fcc1611fa76eb499d5` | Damped wooden recoil thud |
  | `sfx_breakthrough.wav` | `0.220` | `9746` | `5af16954689f7d42ecd9d2f3e7b7be970695e5367cadf107b189011e0c8ad6e7` | Two-note breakthrough interval |
  | `sfx_won.wav` | `0.360` | `15920` | `0055318176bce0792fd23fe550b9c8e22aaf41639ef1a48a67a5a89279117eb4` | Three-note major triad completion |
  | `ambient_calm.wav` | `2.000` | `88244` | `aabafd283f62c8c4000ad7f6dba6899f14c3a96ad0dc4fa1451113b66df20317` | Seamless warm C5/G5 pad loop |
  ```
  Any test that pins the old hashes must be updated. I grepped for the old prefixes; only the provenance doc has them. `tools\reconcile_audit002.py:121` cites 2,028 bytes for tap, which is still true.
- **N2 — game.js:784, :808, :1543 (F4).** Fade the ambient before stopping it.
  - The ambient GainNode is currently a local `const g` inside `updateAmbient` (:795-797). Keep it in a module variable, e.g. `ambientGain = g;` next to `ambientSrc = src;` at :799.
  - At each stop site, replace `if (ambientSrc) { try { ambientSrc.stop(); } catch {} ambientSrc = null; }` with:
    ```js
    if (ambientSrc) { try { const t = tone.currentTime; ambientGain?.gain.setTargetAtTime(0, t, 0.02); ambientSrc.stop(t + 0.12); } catch {} ambientSrc = null; ambientGain = null; }
    ```
  - 0.12 s is 6τ (−52 dB). At :808 masterGain is also ramping to 0 with τ = 0.02, which is consistent with this fade.
- **N3 — game.js:796 (`updateAmbient`).** Replace `g.gain.value = 0.25;` with `g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 0.05);`. This stops the new loop's sample-0 slope corner (onset HF −51.6 dBFS) from being exposed at full ambient gain.
- **N4 — celebration.js:37 (F7).** Replace `return () => { envelope.disconnect(); try { oscillator.stop(); } catch {} };` with:
  ```js
  return () => { const t = ctx.currentTime; envelope.gain.cancelScheduledValues(t); envelope.gain.setTargetAtTime(0, t, 0.01); try { oscillator.stop(t + 0.06); } catch {} };
  ```
  The existing `onended` already disconnects both nodes.
- **N5 — game.js:854-856 (optional polish).** After `g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);` add `g.gain.linearRampToValueAtTime(0, t + delay + dur + 0.015);`. This ends at exactly 0 before `o.stop(t + delay + dur + 0.02)`.
- **N6 — game.js:826 (F8).** Count the voices a kind will add before the check, e.g. `const need = WAV_MAP[kind] && wavBuf[kind] ? 1 : oscVoiceCount(kind); if (book.prefs.quiet || activeVoices + need > 4) return;`. Alternatively, insert a `DynamicsCompressorNode` or limiter between masterGain and the destination.
- **N7 — game.js:754-761, :831 (F6).** Either drop `won` from `WAV_MAP`, or call `sound('won')` where the win is handled. This is a product decision.
- **N8 — game.js (F5).** Either add a `hint` WAV or raise the oscillator fallback gains by about 20 dB, keeping peaks ≤ −6 dBFS, so the fallback path matches the WAV path. This is a product decision.
- **N9 — F3 residual (MainActivity owner).** Do **not** unmute in JS based on the boolean returned by `requestAudioFocus()`. During AUDIOFOCUS_LOSS_TRANSIENT (−2), `hasAudioFocus` stays true (MainActivity:49-52 only clears it on −1), so the call returns true while a phone call holds focus. The current asynchronous GAIN post is the correct design. To avoid the attenuated first sound, `requestAudioFocus` could return a tri-state (e.g. 2 = "granted after a reported loss") so `sound()` can call `atlasAudioFocus(1)` synchronously before scheduling.
- **N10 — F9.** Change "C5/G5" to "C4/G4" in the generator description and the provenance doc together (the generator is mine, the doc is not). Not done, to keep the doc consistent.

## Literature used
- ITU-R BS.1770-4 (10/2015), *Algorithms to measure audio programme loudness and true-peak audio level*. **Read.** Downloaded from `https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1770-4-201510-S!!PDF-E.pdf`. Table 1 (pre-filter) and Table 2 (RLB) coefficients were verified digit-for-digit; the negative values were decoded from glyph IDs: −1.69065929318241, −2.69169618940638, −1.99004745483398, −2.0. Also checked: 400 ms blocks with 75 % overlap, −70 LKFS absolute gate, −10 dB relative gate, and the −0.691 offset.
- W3C, *Web Audio API*, W3C Recommendation 17 June 2021. **Read**: the AudioParam automation formulas for setValueAtTime, linearRampToValueAtTime, and exponentialRampToValueAtTime ("exponential ramp to 0 is not possible").
- Android Developers, *Manage audio focus* (`https://developer.android.com/media/optimize/audio-focus`). **Read**: request result handling, automatic ducking on API 26+ with `setWillPauseWhenDucked(false)`, and the Android 12 note that players stay muted until the app requests focus again.
- E. Zwicker (1961), "Subdivision of the audible frequency range into critical bands (Frequenzgruppen)", JASA 33(2):248, doi:10.1121/1.1908630. **Bibliographic only** (checked via Crossref). The band edges were not verified against the paper.
- R. Bristow-Johnson, *Audio EQ Cookbook* (high-pass biquad). **Bibliographic only.**

## Reproduce
```
node research\r002\r002_07_sound.cjs --check
python tools\generate-audio-assets.py
node .work\swarm\slot.cjs browser --tag G07-SOUND --timeout 25 -- node tools\bench-render.cjs
```
- The first command runs on the committed assets: exit 0, 0/18, writes `research\r002\results_r002_07_sound.json`.
- The generator is deterministic and reproduces the committed WAV bytes. Note that it also rewrites `docs\audio\ASSET_PROVENANCE.md` (see N1).
- For the baseline, put the pre-fix generator (`git show HEAD:tools/generate-audio-assets.py`) at `<tmp>\tools\`, run it, then run `node research\r002\r002_07_sound.cjs --dir <tmp>\app\src\main\assets --out <tmp>\baseline.json --check`. Expected: exit 1, `checks failed: 11/18`.
