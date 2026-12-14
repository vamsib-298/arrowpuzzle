# Audit 003 systems recheck

Baseline 123449a. The working tree uses version 1.0.10 and package com.arrowpuzzlee.app. Older package names and zero-permission conclusions are obsolete.

## Parity and mechanics

The authoritative scope is [CrossEngineParityTest.kt](../../engine/src/test/kotlin/studio/arrowpuzzle/engine/CrossEngineParityTest.kt). Its minimums are 200 Classic boards and 3,000 commands plus 24 advanced sessions and 400 commands. It compares events, serial, lives, paused state, active arrows, history length and hint. Classic adds solution order, depth and blocker. Advanced adds A* status, turns, reversal and hint type. This is a source check. Use current Gradle test XML for execution status.

The eight advanced fixtures cover locks, linked removal, rotating and reversible arrows, portals, gates, silhouette masks and a deadlocked portal loop. The older parity report's colored keys, layered arrows and obstacles are unsupported by these fixtures. JS-only solver success cannot establish cross-runtime parity or verify touch handling.

## Save recovery

[Stage 05](../../tools/test-stage05-persistence.cjs) exercises the web save journal in Chrome including checksum recovery, migration and entitlement retention. FNV detects accidental corruption. It does not authenticate a purchase. Device process death, storage eviction and interrupted Android updates require their own evidence. Keep a pre-update profile and confirm progress, journal fallback, content revision and single reward after relaunch.

## Release boundary

MainActivity blocks network, file and content loads for WebView. The source manifest declares POST_NOTIFICATIONS and a private reminder receiver. Check merged artifacts separately for transitive permissions and exported components. Play In-App Review is a native dependency.

Previously a missing debug method enabled test controls. The new gate requires strict boolean true from native debug builds or a loopback browser without a native bridge. It gates construction of purchase and ad adapters, exposure of their runtime handle and shop entry. The service definitions still ship as JS. Release packaging should remove test implementations before any paid features are enabled. Verify with a signed release install, confirm all test controls are absent and use independently verified purchase receipts before granting real entitlements.

## Reproduction

Run from the project root. The broad sequential check was launched before the sandbox patch. The dedicated test isolates the new gate.

```powershell
node --test --test-concurrency=1 tools/test-engine.cjs tools/test-mechanics.cjs tools/test-mechanics-exhaustive.cjs tools/test-stage05-persistence.cjs tools/test-stage06.cjs tools/test-economy-crdt-fuzz.cjs tools/test-cube3d.cjs tools/test-campaign.cjs tools/test-v6-fixes.cjs
node --test tools/test-sandbox-gate.cjs
```
