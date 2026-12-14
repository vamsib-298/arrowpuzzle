# Release readiness · 1.0.10 (11)

> See [the simplified release recheck](MINIMAL_ANDROID.md) for the latest package hashes and player-facing changes. The results below describe the earlier build.

**READY_FOR_INTERNAL_TESTING** for offline evaluation only. No external distribution or Play upload was performed. See [signed artifacts and checksums](ANDROID_RECHECK.md), [audit](INDEPENDENT_AUDIT_003.md), [systems](SYSTEMS_RECHECK.md) and [quality](QUALITY_RECHECK.md).

| Priority | Scope and blocker | Owner and acceptance check |
|---|---|---|
| Critical for paid release | Sandbox code ships. Fuzzing reported one raw-value law violation, 122 stale pending states and ignored expiry | Commerce engineering must strip fixtures from paid builds, reconcile stale and expired records and verify real receipts before enabling purchases |
| High | Upload signing trust, timestamp and archive warnings. No Play acceptance | Release owner must compare registered certificate, validate the AAB in Play Console and review the merged permissions, policy and Data Safety answers |
| High | No phone connected. Physical audio, haptics, touch, WebView rendering, pause and performance remain unverified | Android QA must run a signed handset session, interrupt each milestone, verify mute and touch targets, and compare frame times, memory and battery on a fixed workload |
| High | Content revision and process interruption | Storage owner must replay prior profiles across changed boards and terminate during saves, then confirm one reward and valid restored progress |
| High | Registry cohort test and player comfort | Design and research must retest difficulty progression with opted-in players, measure errors and fatigue on dense levels and validate assistive settings |
| Medium | Incomplete aggregate and historic evidence | QA must rerun the combined suite in a clean environment, audit the open rows in the [registry](../master/MASTER_TASK_REGISTRY.json), and attach fresh per-row results before promotion |
