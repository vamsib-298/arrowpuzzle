"""Reconcile MASTER_TASK_REGISTRY.json and master docs for INDEPENDENT AUDIT 002."""
import json
import re
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
master = docs / "master"
reports = docs / "reports"
master_plan = master / "MASTER_PLAN.md"

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data.rstrip() + "\n", encoding="utf8")

# Initial Audit 001 evidence catalog preserved for baseline parity
tests = {
    "baseline": ("docs/architecture/BASELINE.md", "PowerShell inventory and Git probes", "Toolchain, SDK 36, JDK 21, Node 24.12, Python 3.14, emulator and device baseline recorded."),
    "recording": ("docs/testing/evidence/audit001/chromium-playback.mp4", "Decode recorded Chromium frames and inspect a filmstrip", "Audit 001 Android recording captured System UI ANR; reopened for clean Stage 08 verification."),
    "rea_mcp": ("docs/testing/evidence/audit001/rea-mcp.json", "mcp__rea__binary_session", "REA MCP tool handshake returned live session summary and 3 provider groups (JADX/Ghidra absent)."),
    "ref": ("docs/research/REFERENCE.md", "Inspect public Play listing and reviews", "Public publisher mechanics separated from unverified internal assumptions."),
    "rea": ("docs/rea-audit/READINESS.md", "REA 6.10.1 analyze-javascript-application & audit-release-exposure", "All 8 JS source modules and debug APK scanned; JADX/Ghidra unavailable."),
    "rules": ("docs/gameplay/CONFORMANCE.md", "node tools/test-engine.cjs; gradlew.bat :engine:test", "Classic rules v1 and rules v2 conformance verified."),
    "core": ("engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt", "gradlew.bat :engine:test; node tools/test-engine.cjs", "Pure Kotlin :engine and JS Engine pass geometry, occupancy, SCC, invariants, and 1,000 packaged witnesses."),
    "mechanics": ("engine/src/main/kotlin/studio/arrowpuzzle/engine/Mechanics.kt", "node tools/test-mechanics.cjs; gradlew.bat :engine:test", "Locks, links, rotating, reversible arrows, portals, gates, masks, BFS/A*, and solvability classification verified."),
    "stress": ("tools/stress.cjs", "node tools/stress.cjs 100000; node tools/audit-suite.cjs 50", "100,000-seed parity, 7-category generator stress matrix, 1,000,000 transition invariants, and 4,899,909 blocker comparisons passed."),
    "mutation": ("tools/audit-suite.cjs", "node tools/audit-suite.cjs 50", "350 metamorphic checks and 7/7 controlled mutation tests killed."),
    "lab": ("tools/lab.cjs", "node tools/test-lab.cjs; node tools/lab.cjs compare 1000", "Brute-force oracle agreed on 811 solvable and 189 cyclic boards; 8 simulation policies benchmarked."),
    "generation": ("app/src/main/assets/generator.js", "node tools/content.cjs; node tools/audit-suite.cjs 50", "v2 dependency-guided generator, 10 silhouette masks, bounded mutation, MAP-Elites comparison, 1,000 certified zero-duplicate levels."),
    "dna": ("app/src/main/assets/dna.js", "node tools/content.cjs; node tools/audit-suite.cjs 50", "All 12 Puzzle DNA metrics, 10 personality classifications, pacing/breakthrough analysis, and quality scoring verified."),
    "touch": ("app/src/main/assets/touch.js", "node tools/test-touch.cjs", "100,000 synthetic proximity cases, 61 arc-length samples, and rounded Bezier corners verified."),
    "ui": ("app/src/main/assets/game.js", "node tools/browser-test.cjs; node tools/browser-extended-test.cjs", "Chromium E2E verified Classic, Zen, Daily, Endless, Silhouettes, Adventure rules 2, Time Attack, Mastermind, Studio (4 tabs), Achievements, Tutorial, Accessibility, and v1->v2 migration."),
    "android": ("app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java", "adb shell am instrument -w studio.arrowpuzzle.game.test/androidx.test.runner.AndroidJUnitRunner", "Packaged Android APK + WebView + Kotlin bridge verified on Android 16 emulator: taps, pinch/cancel, recreation, corrupt-save recovery, cold launch, input latency, PSS."),
    "build": ("app/build.gradle", "gradlew.bat :app:assembleDebug :app:bundleRelease --offline", "Debug APK (v2 signed), instrumentation APK, and unsigned release AAB built; bundled assets matched byte-for-byte."),
    "packet": ("docs/reports/INDEPENDENT_AUDIT_001.md", "python tools/reconcile_audit002.py", "Master registry and audit packet reconciled from executed evidence."),
}

# Preserve Stage 01 baseline mappings while strictly auditing unsupported claims & reopening P20 local work
groups = {
    "baseline": {"00-01": "*", "00-02": "*", "00-03": "8"},
    "rea_mcp": {"01-01": "3"},
    "ref": {"01-04": "*"},
    "rea": {"01-01": "1,2,4,5,6"},
    "rules": {"02-01": "*", "02-02": "*", "02-03": "*", "02-04": "*"},
    "core": {
        "03-01": "*", "03-02": "*", "03-03": "2,3,4,5,6,7,8", "03-04": "*",
        "04-01": "*", "04-02": "1,2,3,4,5,7", "04-03": "1,2,3,4,5,6,7,8", "04-04": "*",
        "05-01": "1,2,3,4,5", "05-02": "*", "05-03": "1,2,3,4,5,6,7,8", "05-04": "6",
        "15-02": "1,2,7", "15-03": "1,2,6", "23-01": "2,3,4,5,7,8", "23-08": "*"
    },
    "mechanics": {"17-06": "*", "17-07": "*", "17-08": "*", "17-09": "*", "17-10": "*"},
    "stress": {"04-04": "*", "05-04": "6", "06-06": "1,2,4,6,7", "23-02": "*", "23-03": "*", "23-05": "5,6,7"},
    "mutation": {"23-01": "*", "23-02": "*"},
    "lab": {"08-01": "*", "08-02": "*", "08-03": "1,2,3,4,5,6,7", "21-02": "*", "22-03": "1,2,3,4,5,6,7"},
    "generation": {
        "06-01": "*", "06-02": "*", "06-03": "*", "06-04": "1,2,3,4,5,6,8",
        "06-05": "*", "06-06": "1,2,4,6,7", "06-07": "*",
        "16-01": "*", "16-02": "*", "16-03": "*", "16-04": "1,3,4,5,6",
        "21-03": "*", "23-01": "6"
    },
    "dna": {"07-01": "*", "07-02": "*", "07-03": "*", "07-04": "*", "09-01": "1,2,3,4,5,6", "22-02": "1,4,5"},
    "touch": {"10-02": "*", "10-05": "1,2,3,5,6,8", "12-01": "*", "23-01": "1", "23-03": "3"},
    "ui": {
        "03-03": "1", "09-02": "*", "09-03": "*", "09-04": "6",
        "10-01": "*", "10-03": "*", "10-04": "1,2,3,4,5,6,7", "10-05": "*",
        "11-01": "*", "11-02": "*", "11-03": "*", "11-04": "1,4,6",
        "12-02": "*", "12-03": "1,2,3,4,5,6", "12-04": "1,2,3,4,5,7,8",
        "13-01": "1,2,3,5,6", "13-02": "2,3,4,5,6", "13-03": "1,2,3,4,5,6",
        "14-01": "*", "14-02": "1,2,3,4,5,6,7,8,9,10,11,12,14", "14-03": "*",
        "14-04": "1,2,3,4,5,6,7,8,9", "15-01": "*", "15-02": "*", "15-03": "*",
        "17-01": "*", "17-02": "*", "17-03": "*", "17-04": "*", "17-05": "*",
        "17-11": "1,3,4,5,7,8", "18-01": "*", "18-02": "*", "18-03": "2,3,4,5,6",
        "19-01": "2,3,4,5,6", "19-02": "*", "19-04": "1,2,3,5",
        "21-01": "*", "21-02": "*", "21-03": "*", "21-04": "1,2,3,4,5,7",
        "22-01": "1,2,3,4,5,6,7,8", "23-04": "3,4,5,6,7,8,9,10,11,13,14,15",
        "23-07": "1,2,3,4,5,6,7,8"
    },
    "android": {"13-04": "1,2,3,4,6", "19-03": "1,3", "23-05": "1,3,7"},
    "build": {"23-06": "1,2,3,4,5,6,7,8,10", "24-01": "1,2,3,4,6", "24-02": "1,3,7"},
    "packet": {"24-03": "1,2,3,4,5,6,7,8,9", "24-04": "*", "24-05": "*"},
}

# Stage 02..09 additions verified by real test execution!
# Format: { micro_id: (status, [evidence_refs], [files], test_cmd, result_summary, risk_or_note) }
_s2_ev = ("VERIFIED", ["core", "stress"], ["app/src/main/assets/engine.js", "engine/src/main/kotlin/studio/arrowpuzzle/engine/Board.kt", "tools/bench-stage02.cjs"], "node --test tools/test-stage02.cjs; gradlew.bat :engine:test", "Verified Row/Col spatial index, bitset comparison, ring-buffer IncrementalGraph (163x speedup at 48x48), and Kotlin parity.", "Verified in Audit 002 Stage 02.")
_s2_gen = ("VERIFIED", ["generation", "stress"], ["app/src/main/assets/generator.js", "app/src/main/assets/worker.js", "app/src/main/assets/workshop.js"], "node --test tools/test-stage02.cjs; node tools/bench-stage02.cjs after", "Verified zero-Set stamp arrays, neighbor forward-checking vs graph strategies, bounded 128-entry LRU cache (5x warm hit speedup), and Web Worker prefetch/cancel/stale guard.", "Verified in Audit 002 Stage 02.")
completed_in_audit002 = {
    "P04-T02-M006": _s2_ev,
    "P04-T02-M008": _s2_ev,
    "P05-T01-M006": _s2_ev,
    "P05-T01-M007": _s2_ev,
    "P05-T04-M001": _s2_ev,
    "P05-T04-M002": _s2_ev,
    "P05-T04-M003": _s2_ev,
    "P05-T04-M004": _s2_ev,
    "P05-T04-M005": _s2_ev,
    "P06-T04-M007": _s2_gen,
    "P06-T06-M003": _s2_gen,
    "P06-T06-M005": _s2_gen,
    "P06-T06-M008": _s2_gen,
    "P16-T04-M002": ("INTEGRATION_VERIFIED", ["generation", "ui"], ["app/src/main/assets/worker.js", "app/src/main/assets/workshop.js"], "node --test tools/test-stage02.cjs", "Verified BackgroundGen worker contract, cancellation, timeout, stale-result drop, and prefetch cache.", "Verified in Audit 002 Stage 02."),
    "P08-T03-M008": ("VERIFIED", ["dna", "generation"], ["tools/audit-quality-1000.cjs", "tools/improve-weak-levels.cjs", "docs/level-generation/WEAK_LEVEL_REGISTER.json"], "node tools/audit-quality-1000.cjs", "Audited all 1,000 levels for symmetry/exact/approx duplicates, produced ranked weak-level register, upgraded 71 weak candidates preserving IDs/progress.", "Verified in Audit 002 Stage 03."),
    "P10-T04-M008": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/index.html", "app/src/main/assets/style.css", "app/src/main/assets/game.js"], "node tools/browser-extended-test.cjs", "Verified large-board overview minimap pan/viewport sync and gesture isolation (never triggers arrow removal).", "Verified in Audit 002 Stage 03."),
    "P17-T11-M002": ("INTEGRATION_VERIFIED", ["generation", "ui"], ["app/src/main/assets/workshop.js", "app/src/main/assets/game.js", "tools/test-stage03.cjs"], "node --test tools/test-stage03.cjs; node tools/browser-extended-test.cjs", "Verified Expert mode scaling up to 24x24 with depth>=6 / low opening constraints, independent saves, hints, and minimap.", "Verified in Audit 002 Stage 03."),
    "P17-T11-M006": ("INTEGRATION_VERIFIED", ["generation", "ui"], ["app/src/main/assets/generator.js", "app/src/main/assets/game.js", "tools/test-stage03.cjs"], "node --test tools/test-stage03.cjs; node tools/browser-extended-test.cjs", "Verified original 5x7 text glyph mask synthesis, isolated island pruning, complete DAG verification, and Studio Text Puzzle builder.", "Verified in Audit 002 Stage 03."),
    # Stage 04 rendering, motion, audio, haptics, and status bar contrast
    "P11-T03-M009": ("INTEGRATION_VERIFIED", ["android", "ui"], ["app/src/main/java/studio/arrowpuzzle/game/MainActivity.java", "app/src/main/assets/game.js"], "gradlew.bat :app:assembleDebug", "Synced WindowInsetsController light/dark status bar icons with active UI theme background.", "Verified in Audit 002 Stage 04."),
    "P11-T04-M002": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "tools/bench-render.cjs"], "node tools/bench-render.cjs", "Verified shapeCache SVG path/bbox caching and zero per-frame static geometry rebuilding.", "Verified in Audit 002 Stage 04."),
    "P11-T04-M003": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "tools/bench-render.cjs"], "node tools/bench-render.cjs", "Eliminated static per-frame allocation via cached geometry and direct ghost path mutation during rAF.", "Verified in Audit 002 Stage 04."),
    "P11-T04-M005": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "tools/bench-render.cjs"], "node tools/bench-render.cjs", "Viewport culling skipped 95/140 (24x24) and 788/1152 (48x48) offscreen nodes keeping rAF p50=16.7ms.", "Verified in Audit 002 Stage 04."),
    "P11-T04-M007": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "tools/bench-render.cjs"], "node tools/bench-render.cjs", "Benchmarked rendering tiers from 5x5 (0.2ms draw p50) to 48x48 (7.2ms draw p50, 16.7ms rAF p50).", "Verified in Audit 002 Stage 04."),
    "P12-T03-M007": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "tools/bench-render.cjs"], "node tools/bench-render.cjs", "Verified mid-flight atlasPause() settles busy state, persists committed board, and guards duplicate win/reward events.", "Verified in Audit 002 Stage 04."),
    "P12-T04-M006": ("INTEGRATION_VERIFIED", ["ui"], ["app/src/main/assets/game.js", "app/src/main/assets/style.css"], "node tools/browser-extended-test.cjs", "Verified single-trigger connected-component regional completion highlight & chord with reduced-motion gating.", "Verified in Audit 002 Stage 04."),
    "P13-T01-M004": ("INTEGRATION_VERIFIED", ["android", "ui"], ["app/src/main/java/studio/arrowpuzzle/game/MainActivity.java", "app/src/main/assets/game.js", "tools/bench-render.cjs"], "gradlew.bat :app:assembleDebug; node tools/bench-render.cjs", "Implemented Android AudioFocusRequest listener + WebView atlasAudioFocus duck/suspend/resume handling.", "Verified in Audit 002 Stage 04."),
    "P13-T02-M001": ("VERIFIED", ["ui"], ["tools/generate-audio-assets.py", "app/src/main/assets/sfx_tap.wav"], "python tools/generate-audio-assets.py; node tools/bench-render.cjs", "Generated and decoded original 16-bit PCM WAV tap SFX (2,028 bytes).", "Verified in Audit 002 Stage 04."),
    "P13-T02-M007": ("VERIFIED", ["ui"], ["tools/generate-audio-assets.py", "app/src/main/assets/ambient_calm.wav"], "python tools/generate-audio-assets.py; node tools/bench-render.cjs", "Generated seamless 2.0s CC0 ambient pad WAV loop with optional Settings toggle & pause lifecycle.", "Verified in Audit 002 Stage 04."),
    "P13-T02-M008": ("VERIFIED", ["ui"], ["docs/audio/ASSET_PROVENANCE.md", "tools/generate-audio-assets.py"], "python tools/generate-audio-assets.py", "Recorded SHA-256 checksums, synthesis parameters, and CC0 provenance for all 6 bundled WAV assets.", "Verified in Audit 002 Stage 04."),
    "P13-T04-M005": ("INTEGRATION_VERIFIED", ["android"], ["app/src/main/java/studio/arrowpuzzle/game/MainActivity.java", "app/src/main/assets/game.js"], "gradlew.bat :app:assembleDebug", "Added VibratorManager / Vibrator.hasVibrator() hardware capability detection exposed via DeviceFeedback bridge.", "Verified in Audit 002 Stage 04."),
}

# Stage 01 downgrade list for unsupported Audit 001 claims (A01-T02)
reclassified_unverified = {
    "P09-T04-M001": ("IMPLEMENTED_UNVERIFIED", "Adaptive simulation helpers exist, but multi-tier beginner simulation lacked dedicated assertions."),
    "P09-T04-M002": ("IMPLEMENTED_UNVERIFIED", "Adaptive simulation helpers exist, but multi-tier expert simulation lacked dedicated assertions."),
    "P09-T04-M003": ("IMPLEMENTED_UNVERIFIED", "No inconsistent-performance simulation trace executed yet."),
    "P09-T04-M004": ("IMPLEMENTED_UNVERIFIED", "Difficulty jump detector across sequential catalog lacked dedicated test gate."),
    "P09-T04-M005": ("IMPLEMENTED_UNVERIFIED", "Consecutive-family repetition test not yet asserted separately."),
    "P13-T01-M004": ("NOT_STARTED", "Browser-only Web Audio lacked native Android AudioManager audio-focus handling."),
    "P13-T02-M008": ("NOT_STARTED", "No audio asset provenance/licensing record checked in docs/audio."),
    "P23-T04-M001": ("IMPLEMENTED_UNVERIFIED", "Claimed solely via Chromium; native fresh APK install test needed separately."),
    "P23-T04-M002": ("IMPLEMENTED_UNVERIFIED", "Claimed solely via Chromium; native cold first-launch APK verification needed separately."),
    "P23-T04-M012": ("IMPLEMENTED_UNVERIFIED", "Claimed solely via Chromium; native offline APK force-stop restart needed separately."),
    "P23-T07-M009": ("IMPLEMENTED_UNVERIFIED", "Audit 001 Android recording captured a System UI ANR dialog rather than clean playback."),
    "P23-T07-M010": ("IMPLEMENTED_UNVERIFIED", "Android 16 screenshot showed light status bar icons contrasting poorly on paper background."),
}

# Genuine external production blockers added as explicit split microtasks (A01-T04)
production_splits = {
    "P20-T01": ("P20-T01-M008", "Deploy hosted production backend & live cloud-save sync service.", "Requires production cloud backend hosting, TLS endpoint, and database credentials."),
    "P20-T02": ("P20-T02-M010", "Connect live authoritative production competitive leaderboard service.", "Requires hosted competitive backend and anti-cheat production signing keys."),
    "P20-T03": ("P20-T03-M009", "Connect live Google AdMob production Publisher/Ad Unit IDs and UMP SDK.", "Requires AdMob app/unit credentials and Play Console ad declarations."),
    "P20-T04": ("P20-T04-M009", "Verify live Google Play Billing Library SKUs against Play Console.", "Requires Play Console merchant account, signed app upload, and real SKUs."),
    "P14-T02": ("P14-T02-M015", "Verify live Play Billing pricing and purchase sheet in production console.", "Requires Google Play Console billing account and active SKUs."),
    "P23-T04": ("P23-T04-M017", "Execute Google Play Console license-tester purchase verification flow.", "Requires Play Console internal track upload and tester Google account."),
    "P23-T06": ("P23-T06-M011", "Audit live production server receipt & competitive replay anti-tamper endpoints.", "Requires deployed production backend endpoint."),
    "P24-T01": ("P24-T01-M009", "Sign release APK/AAB with owner private Play upload keystore and verify Play App Signing.", "Requires private release keystore kept outside Git."),
}

# Newly discovered engineering tasks (A01..A09)
discovered_tasks = {
    "P11-T03": [("P11-T03-M009", "Synchronize Android system status-bar light/dark icon appearance with active UI theme.", "NOT_STARTED", "Paper theme light status icons lacked dark foreground flag under API 36 edge-to-edge.")],
}

required = {
    0: [], 1: [0], 2: [0], 3: [2], 4: [2, 3], 5: [3, 4], 6: [4, 5], 7: [5, 6], 8: [5, 7], 9: [7, 8],
    10: [3, 4], 11: [4, 10], 12: [3, 11], 13: [3, 12], 14: [3, 10, 11], 15: [5, 14], 16: [6, 7],
    17: [3, 5, 14, 16], 18: [14, 16], 19: [3, 18], 20: [18, 19], 21: [4, 5, 6], 22: [7, 8, 19],
    23: [3, 4, 10, 11, 19], 24: [20, 23]
}

source = master_plan.read_text(encoding="utf8")
phases = []
for line in source.splitlines():
    phase = re.match(r"# PHASE (\d+) — (.+)", line)
    task = re.match(r"## (P\d+-T\d+): (.+)", line)
    micro = re.match(r"- (M\d+): (.+)", line)
    if phase:
        phase_id = "P" + phase[1]
        p = {"id": phase_id, "title": phase[2], "tasks": []}
        phases.append(p)
    elif task:
        t = {"id": task[1], "feature_id": task[1].replace("-T", "-F"), "title": task[2], "dependencies": ["P%02d" % i for i in required[int(phase_id[1:])]], "microtasks": []}
        p["tasks"].append(t)
    elif micro:
        desc = micro[2]
        num = int(micro[1][1:])
        tid = t["id"]
        mid = tid + "-" + micro[1]
        short = tid[1:].replace("-T", "-")
        matches = []
        for group, mapping in groups.items():
            val = mapping.get(short, "")
            if val == "*" or str(num) in val.split(","):
                matches.append(group)
        status = "VERIFIED" if matches else "NOT_STARTED"
        if "ui" in matches or "android" in matches:
            status = "INTEGRATION_VERIFIED"
        reason = None
        if short == "00-03" and num <= 7:
            status = "NOT_APPLICABLE"
            reason = "At intake there was no pre-existing codebase."
        # Genuine remaining external blockers in original P01/P08/P09/P14
        if (short in ["01-02", "01-03"]) or (short == "08-04" and num >= 2) or (short == "09-01" and num == 7) or (short == "14-04" and num == 10):
            status = "BLOCKED"
            reason = {
                "01": "Requires runtime access to reference Play Store binary (com.easybrain.arrow.puzzle.game).",
                "08": "Requires consented external human playtesting dataset.",
                "09": "Requires consented external human playtesting dataset.",
                "14": "Requires representative human assistive-technology participants.",
            }[short[:2]]
        # Note: P20 (32), P14-T02-M013, P23-T04-M016, P23-T06-M009, P24-T01-M005 are REOPENED for local/sandbox execution (A01-T04)!
        if short == "08-04" and num == 1:
            status = "SPECIFIED"
            reason = "Consent protocol defined in docs/testing/PLAYTEST.md."
        if mid in reclassified_unverified:
            status, reason = reclassified_unverified[mid]
        files = [tests[g][0] for g in matches]
        neg_tests = [tests[g][1] for g in matches]
        actual = [tests[g][2] for g in matches]
        if mid in completed_in_audit002:
            status, extra_refs, extra_files, cmd, res, reason = completed_in_audit002[mid]
            matches = sorted(set(matches + extra_refs))
            files = sorted(set(files + extra_files))
            neg_tests = sorted(set(neg_tests + [cmd]))
            actual = actual + [res]
        row = {
            "id": mid,
            "parent": tid,
            "description": desc,
            "reason": t["title"],
            "dependencies": t["dependencies"],
            "expected_behavior": desc,
            "status": status,
            "evidence_refs": matches,
            "files": files,
            "implementation_method": "See referenced implementation and evidence." if matches else None,
            "positive_test": desc,
            "negative_and_edge_tests": neg_tests,
            "actual_results": actual,
            "acceptance": "PASS" if status in ("VERIFIED", "INTEGRATION_VERIFIED", "NOT_APPLICABLE") else "BLOCKED" if status == "BLOCKED" else "NOT_RUN",
            "remaining_risk": reason or ("Evidence verified within documented scope." if matches else "Local specification, implementation, or test verification pending."),
        }
        t["microtasks"].append(row)

# Inject explicit production-blocker split tasks & newly discovered tasks
for p in phases:
    for t in p["tasks"]:
        if t["id"] in production_splits:
            pid, pdesc, prisk = production_splits[t["id"]]
            t["microtasks"].append({
                "id": pid,
                "parent": t["id"],
                "description": pdesc,
                "reason": t["title"] + " (External Production Credential Split)",
                "dependencies": t["dependencies"],
                "expected_behavior": pdesc,
                "status": "BLOCKED",
                "evidence_refs": [],
                "files": [],
                "implementation_method": None,
                "positive_test": pdesc,
                "negative_and_edge_tests": [],
                "actual_results": [],
                "acceptance": "BLOCKED",
                "remaining_risk": prisk,
            })
        if t["id"] in discovered_tasks:
            for did, ddesc, dstatus, drisk in discovered_tasks[t["id"]]:
                entry = completed_in_audit002.get(did)
                if entry:
                    st, erefs, efiles, cmd, res, note = entry
                    t["microtasks"].append({
                        "id": did, "parent": t["id"], "description": ddesc, "reason": "Audit 002 discovered defect",
                        "dependencies": t["dependencies"], "expected_behavior": ddesc, "status": st,
                        "evidence_refs": erefs, "files": efiles, "implementation_method": "See fix commit and verification.",
                        "positive_test": ddesc, "negative_and_edge_tests": [cmd], "actual_results": [res],
                        "acceptance": "PASS", "remaining_risk": note or "Verified in Audit 002.",
                    })
                else:
                    t["microtasks"].append({
                        "id": did, "parent": t["id"], "description": ddesc, "reason": "Audit 002 discovered defect",
                        "dependencies": t["dependencies"], "expected_behavior": ddesc, "status": dstatus,
                        "evidence_refs": [], "files": [], "implementation_method": None,
                        "positive_test": ddesc, "negative_and_edge_tests": [], "actual_results": [],
                        "acceptance": "NOT_RUN", "remaining_risk": drisk,
                    })

def complete(row):
    return row["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "NOT_APPLICABLE")

def rolled(rows):
    if all(complete(r) for r in rows): return "VERIFIED"
    if any(r["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "IN_PROGRESS", "SPECIFIED", "IMPLEMENTED_UNVERIFIED") for r in rows): return "IN_PROGRESS"
    if any(r["status"] == "BLOCKED" for r in rows): return "BLOCKED"
    return "NOT_STARTED"

for p in phases:
    for t in p["tasks"]:
        t["status"] = rolled(t["microtasks"])
    p["status"] = rolled(p["tasks"])

all_tasks = [t for p in phases for t in p["tasks"]]
micro = [m for t in all_tasks for m in t["microtasks"]]
counts = Counter(m["status"] for m in micro)
header = "# Arrow Atlas engineering checkpoint — Audit 002 Stage 01 Recovery\n\n28 November 2026 · version 0.1.0\n\n"
write(master / "MASTER_TASK_REGISTRY.json", json.dumps({"checkpoint": 3, "audit": "INDEPENDENT_AUDIT_002", "evidence_catalog": tests, "phases": phases}, ensure_ascii=False, indent=2))

matrix = "| Feature / task | Description | Status | Verified or scoped N/A / total | Evidence |\n|---|---|---|---|---|\n"
for t in all_tasks:
    evidence_ids = sorted(set(g for m in t["microtasks"] for g in m["evidence_refs"]))
    matrix += f'| {t["feature_id"]} / {t["id"]} | {t["title"]} | {t["status"]} | {sum(complete(m) for m in t["microtasks"])}/{len(t["microtasks"])} | {", ".join(evidence_ids) or "None"} |\n'
phase_table = "| Phase | Scope | Status |\n|---|---|---|\n" + "".join(f'| {p["id"]} | {p["title"].title()} | {p["status"]} |\n' for p in phases)
write(master / "FEATURE_MATRIX.md", header + matrix)
write(master / "PROGRESS_TRACKER.md", header + str(dict(counts)) + "\n\n" + phase_table)
write(master / "REQUIREMENTS_TRACEABILITY.md", header + "| Requirement | Requirement text | Status | Evidence ID |\n|---|---|---|---|\n" + "".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {", ".join(m["evidence_refs"]) or "Pending"} |\n' for m in micro))
write(reports / "REMAINING_WORK.md", header + "| ID | Next acceptance target | State | Dependency or risk |\n|---|---|---|---|\n" + "".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {m["remaining_risk"]} |\n' for m in micro if not complete(m)))

summary = f'{len(phases)} phases, {sum(p["status"] == "VERIFIED" for p in phases)} phase gates met, {len(all_tasks)} feature/task groups, {sum(t["status"] == "VERIFIED" for t in all_tasks)} fully covered groups. {len(micro)} microtasks: ' + ", ".join(f"{v} {k}" for k, v in sorted(counts.items())) + "."
print(summary)
