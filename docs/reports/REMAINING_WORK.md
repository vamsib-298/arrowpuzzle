# Arrow Atlas engineering checkpoint — Audit 002 Stage 01 Recovery

28 November 2026 · version 0.1.0

| ID | Next acceptance target | State | Dependency or risk |
|---|---|---|---|
| P01-T02-M001 | Inspect reference-game onboarding. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M002 | Identify arrow movement rules. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M003 | Investigate straight and bent arrows. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M004 | Investigate blocked movement. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M005 | Investigate life deductions. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M006 | Investigate hint behavior. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M007 | Investigate level completion. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M008 | Investigate restart and recovery. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M009 | Investigate game modes. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T02-M010 | Investigate offline behavior. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M001 | Study tap sensitivity. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M002 | Study overlapping touch targets. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M003 | Study pinch zoom and pan behavior. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M004 | Study camera repositioning. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M005 | Study arrow movement animation. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M006 | Study collision feedback. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M007 | Study sound and haptics. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P01-T03-M008 | Study progression and rewards. | BLOCKED | Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game). |
| P04-T02-M006 | Implement row and column occupancy indexes. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P04-T02-M008 | Benchmark occupancy representations. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T01-M006 | Implement incremental graph updates. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T01-M007 | Compare graph updates with full reconstruction. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T04-M001 | Implement efficient queues. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T04-M002 | Reduce repeated allocations. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T04-M003 | Benchmark large graphs. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T04-M004 | Optimize incremental updates. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P05-T04-M005 | Establish memory limits. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P06-T04-M007 | Investigate constraint-solving alternatives. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P06-T06-M003 | Identify expensive generation operations. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P06-T06-M005 | Implement candidate caching. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P06-T06-M008 | Compare CPU and memory usage. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P08-T03-M008 | Identify candidate levels requiring human review. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P08-T04-M001 | Define consent-based playtesting protocol. | SPECIFIED | Consent protocol defined in docs/testing/PLAYTEST.md. |
| P08-T04-M002 | Collect appropriate player feedback. | BLOCKED | Requires consented external human playtesting dataset. |
| P08-T04-M003 | Compare predicted and observed difficulty. | BLOCKED | Requires consented external human playtesting dataset. |
| P08-T04-M004 | Measure model errors. | BLOCKED | Requires consented external human playtesting dataset. |
| P08-T04-M005 | Recalibrate simulation parameters. | BLOCKED | Requires consented external human playtesting dataset. |
| P08-T04-M006 | Validate against held-out puzzles. | BLOCKED | Requires consented external human playtesting dataset. |
| P09-T01-M007 | Calibrate using actual player data when available. | BLOCKED | Requires consented external human playtesting dataset. |
| P09-T04-M001 | Simulate beginner progression. | IMPLEMENTED_UNVERIFIED | Adaptive simulation helpers exist, but multi-tier beginner simulation lacked dedicated assertions. |
| P09-T04-M002 | Simulate expert progression. | IMPLEMENTED_UNVERIFIED | Adaptive simulation helpers exist, but multi-tier expert simulation lacked dedicated assertions. |
| P09-T04-M003 | Simulate players with inconsistent performance. | IMPLEMENTED_UNVERIFIED | No inconsistent-performance simulation trace executed yet. |
| P09-T04-M004 | Detect extreme difficulty jumps. | IMPLEMENTED_UNVERIFIED | Difficulty jump detector across sequential catalog lacked dedicated test gate. |
| P09-T04-M005 | Detect repetitive scheduling. | IMPLEMENTED_UNVERIFIED | Consecutive-family repetition test not yet asserted separately. |
| P09-T04-M007 | Investigate Bayesian modeling only if justified. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P10-T04-M008 | Implement large-board overview. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P11-T03-M009 | Synchronize Android system status-bar light/dark icon appearance with active UI theme. | NOT_STARTED | Paper theme light status icons lacked dark foreground flag under API 36 edge-to-edge. |
| P11-T04-M002 | Pool temporary graphics objects. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P11-T04-M003 | Avoid allocations during frame rendering. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P11-T04-M005 | Optimize large-board rendering. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P11-T04-M007 | Test graphics across device capabilities. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P12-T03-M007 | Handle backgrounding during animation. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P12-T04-M006 | Implement regional completion effects. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P13-T01-M004 | Handle audio focus. | NOT_STARTED | Browser-only Web Audio lacked native Android AudioManager audio-focus handling. |
| P13-T02-M001 | Create or license original tap sound. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P13-T02-M007 | Create optional ambient sound. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P13-T02-M008 | Maintain asset licensing records. | NOT_STARTED | No audio asset provenance/licensing record checked in docs/audio. |
| P13-T04-M005 | Detect supported device capabilities. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P14-T02-M013 | Optional purchase screen. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P14-T02-M015 | Verify live Play Billing pricing and purchase sheet in production console. | BLOCKED | Requires Google Play Console billing account and active SKUs. |
| P14-T04-M010 | Test accessibility with representative users where available. | BLOCKED | Requires representative human assistive-technology participants. |
| P16-T04-M002 | Implement background generation. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P17-T11-M002 | Implement Expert mode. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P17-T11-M006 | Implement custom name or text puzzles. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P18-T03-M001 | Implement optional daily reminders. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T01-M001 | Define database schema. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T03-M002 | Test process death. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T03-M004 | Test screen locking. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T03-M005 | Test incoming interruptions. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T03-M006 | Test low-memory conditions. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T03-M007 | Test app updates. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P19-T04-M004 | Preserve purchase entitlements. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M001 | Define minimal backend requirements. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M002 | Define API contracts. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M003 | Define optional account behavior. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M004 | Define authentication. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M005 | Define cloud-save synchronization. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M006 | Define conflict-resolution rules. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M007 | Define offline fallback. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T01-M008 | Deploy hosted production backend & live cloud-save sync service. | BLOCKED | Requires production cloud backend hosting, TLS endpoint, and database credentials. |
| P20-T02-M001 | Implement identical seeded challenges. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M002 | Define transparent scoring. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M003 | Implement replay submission. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M004 | Implement server-side score validation. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M005 | Detect invalid or duplicate submissions. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M006 | Implement leaderboard pagination. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M007 | Implement friend challenges. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M008 | Implement tournament rules. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M009 | Define assisted versus unassisted rankings. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T02-M010 | Connect live authoritative production competitive leaderboard service. | BLOCKED | Requires hosted competitive backend and anti-cheat production signing keys. |
| P20-T03-M001 | Implement advertisement abstraction. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M002 | Implement consent handling. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M003 | Implement appropriate interstitial boundaries. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M004 | Implement frequency caps. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M005 | Implement optional rewarded advertisements. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M006 | Handle no-fill and load errors. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M007 | Prevent duplicate advertisement rewards. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M008 | Verify advertising never blocks offline gameplay. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T03-M009 | Connect live Google AdMob production Publisher/Ad Unit IDs and UMP SDK. | BLOCKED | Requires AdMob app/unit credentials and Play Console ad declarations. |
| P20-T04-M001 | Define product catalog. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M002 | Implement billing integration. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M003 | Implement pending purchase handling. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M004 | Implement purchase verification. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M005 | Implement entitlement restoration. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M006 | Implement permanent ad removal. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M007 | Implement optional premium themes. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M008 | Test cancellations, refunds and interrupted transactions. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P20-T04-M009 | Verify live Google Play Billing Library SKUs against Play Console. | BLOCKED | Requires Play Console merchant account, signed app upload, and real SKUs. |
| P21-T04-M006 | Identify first divergent state. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T02-M002 | Identify misleading visual layouts. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T02-M003 | Identify high touch-error regions. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T02-M006 | Identify problematic tutorials. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T02-M007 | Identify performance-related abandonment. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M001 | Identify limitations of rule-based approaches. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M002 | Evaluate available training data. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M003 | Establish baseline prediction accuracy. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M004 | Investigate interpretable prediction models. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M005 | Prevent training and evaluation data leakage. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M006 | Evaluate held-out performance. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P22-T04-M007 | Reject unnecessary complexity. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T04-M001 | Fresh installation. | IMPLEMENTED_UNVERIFIED | Claimed solely via Chromium; native fresh APK install test needed separately. |
| P23-T04-M002 | First launch. | IMPLEMENTED_UNVERIFIED | Claimed solely via Chromium; native cold first-launch APK verification needed separately. |
| P23-T04-M012 | Offline restart. | IMPLEMENTED_UNVERIFIED | Claimed solely via Chromium; native offline APK force-stop restart needed separately. |
| P23-T04-M016 | Purchase sandbox flow. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T04-M017 | Execute Google Play Console license-tester purchase verification flow. | BLOCKED | Requires Play Console internal track upload and tester Google account. |
| P23-T05-M002 | Measure warm startup. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M004 | Measure rendering frame times. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M008 | Measure long-session memory growth. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M009 | Measure storage usage. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M010 | Measure battery and thermal behavior where hardware is available. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M011 | Optimize identified bottlenecks. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T05-M012 | Repeat benchmarks after optimization. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T06-M009 | Audit competitive replay validation. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P23-T06-M011 | Audit live production server receipt & competitive replay anti-tamper endpoints. | BLOCKED | Requires deployed production backend endpoint. |
| P23-T07-M009 | Inspect animation recordings. | IMPLEMENTED_UNVERIFIED | Audit 001 Android recording captured a System UI ANR dialog rather than clean playback. |
| P23-T07-M010 | Fix clipping, overlap and interaction defects. | IMPLEMENTED_UNVERIFIED | Android 16 screenshot showed light status bar icons contrasting poorly on paper background. |
| P24-T01-M005 | Verify signing readiness. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T01-M007 | Verify release build installation where possible. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T01-M008 | Execute release-build smoke tests. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T01-M009 | Sign release APK/AAB with owner private Play upload keystore and verify Play App Signing. | BLOCKED | Requires private release keystore kept outside Git. |
| P24-T02-M002 | Create original feature graphic. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T02-M004 | Prepare accurate store description. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T02-M005 | Prepare privacy policy. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T02-M006 | Prepare Data Safety declarations. | NOT_STARTED | Local specification, implementation, or test verification pending. |
| P24-T02-M008 | Verify applicable Google Play policies using current official documentation. | NOT_STARTED | Local specification, implementation, or test verification pending. |
