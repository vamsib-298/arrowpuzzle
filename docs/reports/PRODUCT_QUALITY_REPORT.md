# Product quality report

The [registry and viewport recheck](QUALITY_RECHECK.md) details the current 1,000-board sample, 10,000 generated boards, touch tests and outstanding audit failures. Compare like-for-like legacy high-risk counts of 559 and 250. The alternative model measures different properties. Its zero high-risk result cannot establish that every puzzle feels comfortable.

## Visual review

At 390 × 800 CSS pixels the [Cube start](../testing/evidence/audit003/celebrations/cube.png) shows mode, level selection, settings and play controls. Cube styles and help are in settings. In [Classic 481](../testing/evidence/audit003/celebrations/classic-481.png) and [Classic 961](../testing/evidence/audit003/celebrations/classic-961.png), the counter and toolbar stay outside the board. [Expert 13](../testing/evidence/audit003/celebrations/expert-13.png) packs 96 arrows into a 24 × 24 field. Players will still need zoom for precise taps. The CSS preserves a minimum stage height on short screens and allows scrolling. Test larger accessibility fonts and gesture insets on hardware.

The [midpoint](../testing/evidence/audit003/celebrations/cleared-50.png) and [victory](../testing/evidence/audit003/celebrations/cleared-100.png) captures pause particles at 440 ms. The [video](../testing/evidence/audit003/celebrations/milestones.mp4) samples 60 Chrome frames in 7.638 seconds with the game's Web Audio notes rendered offline at observed event times. The output cadence cannot serve as a device frame benchmark.

## Sensory checks

The four existing ascending motifs rendered through OfflineAudioContext at 44.1 kHz. Measured audible tails above 0.001 lasted 341, 460, 580 and 698 ms from buffer start. Absolute peaks stayed below 0.074. See [render results](../testing/evidence/audit003/celebrations/audio-render.json). Sound starts enabled on new profiles. Existing mute settings are retained. The player can enable Sound in settings. Reduced motion suppresses bursts and the medal entrance. The numeric display remains available.

A fresh run announced each threshold once in both Classic and Cube. Undo and replay of a previously reached threshold and restoring a completed Classic save remained silent. A linked removal that clears several thresholds only signals the highest. Replaying a puzzle resets the threshold. No physical speaker, haptic, player fatigue or disability claim follows from these tests.
