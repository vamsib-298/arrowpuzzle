# Host and Android measurements · 27 November 2026

| Measurement | Workload | Median | p95 | Maximum |
|---|---|---:|---:|---:|
| Host generation | 100,000 deterministic seed/tier pairs | 0.057 ms | 0.180 ms | 29.164 ms |
| Host certification | 99,999 constructed boards, including graph solve and two geometric replays | 0.041 ms | 0.116 ms | 34.152 ms |
| Android animation callback interval | 325 sampled intervals during 13 animated escapes on puzzle 481 | 16.7 ms | 16.8 ms | 33.5 ms |
| Android pointer-up to next animation callback | 13 Android MotionEvent taps routed through the WebView, Kotlin rules and DOM update | 26.1 ms | 44.2 ms | 44.2 ms |

Host measurements use Node 24.12.0 on Windows. Seed 1 through 100,000 uses tier `seed % 5`. The stress command includes scheduler and allocation effects. [Raw host data](../testing/evidence/slice-seeds.json)

The physical test used one V2321 on API 35 and a debug APK. Device memory after the sampled board was 252,749 KiB app-process proportional set size, approximately 247 MiB. This is a point sample and excludes separate renderer processes. One of 325 animation intervals exceeded 20 ms. The phone's median callback cadence was approximately 60 Hz. Browser callbacks precede display presentation, and synthetic MotionEvents begin inside Android. Optical input latency, long-session memory growth and sustained performance across hardware tiers remain open. [Successful Android runner output](../testing/evidence/slice-device.log)

The timing probe lives in `app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java`. It injects real WebView touch events at solved arrowhead positions, waits for each committed escape to finish, then records the statistics. ActivityScenario requires a foreground-capable test phone for recreation. Two intermediate runs timed out with the device asleep or locked. Repeating on the unlocked device passed. [Locked-device failure](../testing/evidence/slice-device-locked.log)
