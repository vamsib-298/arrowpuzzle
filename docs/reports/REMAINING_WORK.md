# Arrow Atlas engineering checkpoint — Audit 001

28 November 2026 · version 0.1.0 · local working tree without Git history

| ID | Next acceptance target | State | Dependency or risk |
|---|---|---|---|
| P01-T02-M001 | Inspect reference-game onboarding. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M002 | Identify arrow movement rules. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M003 | Investigate straight and bent arrows. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M004 | Investigate blocked movement. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M005 | Investigate life deductions. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M006 | Investigate hint behavior. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M007 | Investigate level completion. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M008 | Investigate restart and recovery. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M009 | Investigate game modes. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T02-M010 | Investigate offline behavior. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M001 | Study tap sensitivity. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M002 | Study overlapping touch targets. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M003 | Study pinch zoom and pan behavior. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M004 | Study camera repositioning. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M005 | Study arrow movement animation. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M006 | Study collision feedback. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M007 | Study sound and haptics. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P01-T03-M008 | Study progression and rewards. | BLOCKED | Requires runtime access to reference Play Store binary. |
| P04-T02-M006 | Implement row and column occupancy indexes. | NOT_STARTED | Implementation or external validation pending. |
| P04-T02-M008 | Benchmark occupancy representations. | NOT_STARTED | Implementation or external validation pending. |
| P05-T01-M006 | Implement incremental graph updates. | NOT_STARTED | Implementation or external validation pending. |
| P05-T01-M007 | Compare graph updates with full reconstruction. | NOT_STARTED | Implementation or external validation pending. |
| P05-T04-M001 | Implement efficient queues. | NOT_STARTED | Implementation or external validation pending. |
| P05-T04-M002 | Reduce repeated allocations. | NOT_STARTED | Implementation or external validation pending. |
| P05-T04-M003 | Benchmark large graphs. | NOT_STARTED | Implementation or external validation pending. |
| P05-T04-M004 | Optimize incremental updates. | NOT_STARTED | Implementation or external validation pending. |
| P05-T04-M005 | Establish memory limits. | NOT_STARTED | Implementation or external validation pending. |
| P06-T04-M007 | Investigate constraint-solving alternatives. | NOT_STARTED | Implementation or external validation pending. |
| P06-T06-M003 | Identify expensive generation operations. | NOT_STARTED | Implementation or external validation pending. |
| P06-T06-M005 | Implement candidate caching. | NOT_STARTED | Implementation or external validation pending. |
| P06-T06-M008 | Compare CPU and memory usage. | NOT_STARTED | Implementation or external validation pending. |
| P08-T03-M008 | Identify candidate levels requiring human review. | NOT_STARTED | Implementation or external validation pending. |
| P08-T04-M001 | Define consent-based playtesting protocol. | SPECIFIED | Protocol documented in docs/testing/PLAYTEST.md. |
| P08-T04-M002 | Collect appropriate player feedback. | BLOCKED | No consented human playtesting dataset collected. |
| P08-T04-M003 | Compare predicted and observed difficulty. | BLOCKED | No consented human playtesting dataset collected. |
| P08-T04-M004 | Measure model errors. | BLOCKED | No consented human playtesting dataset collected. |
| P08-T04-M005 | Recalibrate simulation parameters. | BLOCKED | No consented human playtesting dataset collected. |
| P08-T04-M006 | Validate against held-out puzzles. | BLOCKED | No consented human playtesting dataset collected. |
| P09-T01-M007 | Calibrate using actual player data when available. | BLOCKED | Requires consented human playtest dataset for empirical calibration. |
| P09-T04-M007 | Investigate Bayesian modeling only if justified. | NOT_STARTED | Implementation or external validation pending. |
| P10-T04-M008 | Implement large-board overview. | NOT_STARTED | Implementation or external validation pending. |
| P11-T04-M002 | Pool temporary graphics objects. | NOT_STARTED | Implementation or external validation pending. |
| P11-T04-M003 | Avoid allocations during frame rendering. | NOT_STARTED | Implementation or external validation pending. |
| P11-T04-M005 | Optimize large-board rendering. | NOT_STARTED | Implementation or external validation pending. |
| P11-T04-M007 | Test graphics across device capabilities. | NOT_STARTED | Implementation or external validation pending. |
| P12-T03-M007 | Handle backgrounding during animation. | NOT_STARTED | Implementation or external validation pending. |
| P12-T04-M006 | Implement regional completion effects. | NOT_STARTED | Implementation or external validation pending. |
| P13-T02-M001 | Create or license original tap sound. | NOT_STARTED | Implementation or external validation pending. |
| P13-T02-M007 | Create optional ambient sound. | NOT_STARTED | Implementation or external validation pending. |
| P13-T04-M005 | Detect supported device capabilities. | NOT_STARTED | Implementation or external validation pending. |
| P14-T02-M013 | Optional purchase screen. | BLOCKED | Requires representative disability test participants or Play Billing. |
| P14-T04-M010 | Test accessibility with representative users where available. | BLOCKED | Requires representative disability test participants or Play Billing. |
| P16-T04-M002 | Implement background generation. | NOT_STARTED | Implementation or external validation pending. |
| P17-T11-M002 | Implement Expert mode. | NOT_STARTED | Implementation or external validation pending. |
| P17-T11-M006 | Implement custom name or text puzzles. | NOT_STARTED | Implementation or external validation pending. |
| P18-T03-M001 | Implement optional daily reminders. | NOT_STARTED | Implementation or external validation pending. |
| P19-T01-M001 | Define database schema. | NOT_STARTED | Implementation or external validation pending. |
| P19-T03-M002 | Test process death. | NOT_STARTED | Implementation or external validation pending. |
| P19-T03-M004 | Test screen locking. | NOT_STARTED | Implementation or external validation pending. |
| P19-T03-M005 | Test incoming interruptions. | NOT_STARTED | Implementation or external validation pending. |
| P19-T03-M006 | Test low-memory conditions. | NOT_STARTED | Implementation or external validation pending. |
| P19-T03-M007 | Test app updates. | NOT_STARTED | Implementation or external validation pending. |
| P19-T04-M004 | Preserve purchase entitlements. | NOT_STARTED | Implementation or external validation pending. |
| P20-T01-M001 | Define minimal backend requirements. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M002 | Define API contracts. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M003 | Define optional account behavior. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M004 | Define authentication. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M005 | Define cloud-save synchronization. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M006 | Define conflict-resolution rules. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T01-M007 | Define offline fallback. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M001 | Implement identical seeded challenges. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M002 | Define transparent scoring. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M003 | Implement replay submission. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M004 | Implement server-side score validation. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M005 | Detect invalid or duplicate submissions. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M006 | Implement leaderboard pagination. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M007 | Implement friend challenges. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M008 | Implement tournament rules. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T02-M009 | Define assisted versus unassisted rankings. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M001 | Implement advertisement abstraction. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M002 | Implement consent handling. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M003 | Implement appropriate interstitial boundaries. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M004 | Implement frequency caps. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M005 | Implement optional rewarded advertisements. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M006 | Handle no-fill and load errors. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M007 | Prevent duplicate advertisement rewards. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T03-M008 | Verify advertising never blocks offline gameplay. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M001 | Define product catalog. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M002 | Implement billing integration. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M003 | Implement pending purchase handling. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M004 | Implement purchase verification. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M005 | Implement entitlement restoration. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M006 | Implement permanent ad removal. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M007 | Implement optional premium themes. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P20-T04-M008 | Test cancellations, refunds and interrupted transactions. | BLOCKED | Requires production backend, AdMob IDs, and Play Console billing credentials. |
| P21-T04-M006 | Identify first divergent state. | NOT_STARTED | Implementation or external validation pending. |
| P22-T02-M002 | Identify misleading visual layouts. | NOT_STARTED | Implementation or external validation pending. |
| P22-T02-M003 | Identify high touch-error regions. | NOT_STARTED | Implementation or external validation pending. |
| P22-T02-M006 | Identify problematic tutorials. | NOT_STARTED | Implementation or external validation pending. |
| P22-T02-M007 | Identify performance-related abandonment. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M001 | Identify limitations of rule-based approaches. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M002 | Evaluate available training data. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M003 | Establish baseline prediction accuracy. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M004 | Investigate interpretable prediction models. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M005 | Prevent training and evaluation data leakage. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M006 | Evaluate held-out performance. | NOT_STARTED | Implementation or external validation pending. |
| P22-T04-M007 | Reject unnecessary complexity. | NOT_STARTED | Implementation or external validation pending. |
| P23-T04-M016 | Purchase sandbox flow. | BLOCKED | Requires real Play Billing sandbox & authoritative competitive backend. |
| P23-T05-M002 | Measure warm startup. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M004 | Measure rendering frame times. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M008 | Measure long-session memory growth. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M009 | Measure storage usage. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M010 | Measure battery and thermal behavior where hardware is available. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M011 | Optimize identified bottlenecks. | NOT_STARTED | Implementation or external validation pending. |
| P23-T05-M012 | Repeat benchmarks after optimization. | NOT_STARTED | Implementation or external validation pending. |
| P23-T06-M009 | Audit competitive replay validation. | BLOCKED | Requires real Play Billing sandbox & authoritative competitive backend. |
| P24-T01-M005 | Verify signing readiness. | BLOCKED | Requires production release keystore credentials. |
| P24-T01-M007 | Verify release build installation where possible. | NOT_STARTED | Implementation or external validation pending. |
| P24-T01-M008 | Execute release-build smoke tests. | NOT_STARTED | Implementation or external validation pending. |
| P24-T02-M002 | Create original feature graphic. | NOT_STARTED | Implementation or external validation pending. |
| P24-T02-M004 | Prepare accurate store description. | NOT_STARTED | Implementation or external validation pending. |
| P24-T02-M005 | Prepare privacy policy. | NOT_STARTED | Implementation or external validation pending. |
| P24-T02-M006 | Prepare Data Safety declarations. | NOT_STARTED | Implementation or external validation pending. |
| P24-T02-M008 | Verify applicable Google Play policies using current official documentation. | NOT_STARTED | Implementation or external validation pending. |
