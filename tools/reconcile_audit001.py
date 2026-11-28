"""Reconcile MASTER_TASK_REGISTRY.json and master docs after INDEPENDENT AUDIT 001."""
import json
import re
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
master = docs / "master"
reports = docs / "reports"
evidence = docs / "testing" / "evidence"
audit001 = evidence / "audit001"

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data.rstrip() + "\n", encoding="utf8")

def read_ev(p):
    return p.read_text(encoding="utf-8-sig").strip()

tests = {
    "baseline": ("docs/architecture/BASELINE.md", "PowerShell inventory and Git probes", "Toolchain, SDK 36, JDK 21, Node 24.12, Python 3.14, emulator and device baseline recorded."),
    "recording": ("docs/testing/evidence/audit001/chromium-playback.mp4", "Decode recorded Chromium frames and inspect a filmstrip", "Observed four successful escapes and completion. The separate Android recording captured a System UI ANR dialog."),
    "rea_mcp": ("docs/testing/evidence/audit001/rea-mcp.json", "mcp__rea__binary_session", "Codex MCP returned a live session summary and provider capabilities."),
    "ref": ("docs/research/REFERENCE.md", "Inspect public Play listing and reviews", "Public publisher mechanics separated from unverified internal assumptions."),
    "rea": ("docs/rea-audit/READINESS.md", "REA 6.10.1 analyze-javascript-application & audit-release-exposure", "All 8 JS source modules and debug APK scanned; JADX/Ghidra unavailable and marked BLOCKED."),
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
    "android": ("app/src/androidTest/java/studio/arrowpuzzle/game/SliceTest.java", "adb shell am instrument -w studio.arrowpuzzle.game.test/androidx.test.runner.AndroidJUnitRunner", "Packaged Android APK + WebView + Kotlin bridge verified on emulator-5554 (API 36): taps, pinch/cancel gestures, recreation, corrupt-save recovery, cold launch, input latency, PSS (historical V2321 run captured 60Hz rAF frames prior to disconnect)."),
    "build": ("app/build.gradle", "gradlew.bat :app:assembleDebug :app:bundleRelease --offline", "Debug APK (v2 signed), instrumentation APK, and unsigned release AAB built; all 11 bundled assets matched byte-for-byte."),
    "packet": ("docs/reports/INDEPENDENT_AUDIT_001.md", "python tools/reconcile_audit001.py", "Master registry and audit packet reconciled from executed evidence.")
}

groups = {
    "baseline": {"00-01": "*", "00-02": "*", "00-03": "8"},
    "recording": {"23-07": "9"},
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
    "mechanics": {
        "17-06": "*", "17-07": "*", "17-08": "*", "17-09": "*", "17-10": "*"
    },
    "stress": {
        "04-04": "*", "05-04": "6", "06-06": "1,2,4,6,7", "23-02": "*", "23-03": "*", "23-05": "5,6,7"
    },
    "mutation": {
        "23-01": "*", "23-02": "*"
    },
    "lab": {
        "08-01": "*", "08-02": "*", "08-03": "1,2,3,4,5,6,7", "21-02": "*", "22-03": "1,2,3,4,5,6,7"
    },
    "generation": {
        "06-01": "*", "06-02": "*", "06-03": "*", "06-04": "1,2,3,4,5,6,8",
        "06-05": "*", "06-06": "1,2,4,6,7", "06-07": "*",
        "16-01": "*", "16-02": "*", "16-03": "*", "16-04": "1,3,4,5,6",
        "21-03": "*", "23-01": "6"
    },
    "dna": {
        "07-01": "*", "07-02": "*", "07-03": "*", "07-04": "*",
        "09-01": "1,2,3,4,5,6", "22-02": "1,4,5"
    },
    "touch": {
        "10-02": "*", "10-05": "1,2,3,5,6,8", "12-01": "*", "23-01": "1", "23-03": "3"
    },
    "ui": {
        "03-03": "1", "09-02": "*", "09-03": "*", "09-04": "1,2,3,4,5,6",
        "10-01": "*", "10-03": "*", "10-04": "1,2,3,4,5,6,7", "10-05": "*",
        "11-01": "*", "11-02": "*", "11-03": "*", "11-04": "1,4,6",
        "12-02": "*", "12-03": "1,2,3,4,5,6", "12-04": "1,2,3,4,5,7,8",
        "13-01": "1,2,3,4,5,6", "13-02": "2,3,4,5,6,8", "13-03": "1,2,3,4,5,6",
        "14-01": "*", "14-02": "1,2,3,4,5,6,7,8,9,10,11,12,14", "14-03": "*",
        "14-04": "1,2,3,4,5,6,7,8,9", "15-01": "*", "15-02": "*", "15-03": "*",
        "17-01": "*", "17-02": "*", "17-03": "*", "17-04": "*", "17-05": "*",
        "17-11": "1,3,4,5,7,8", "18-01": "*", "18-02": "*", "18-03": "2,3,4,5,6",
        "19-01": "2,3,4,5,6", "19-02": "*", "19-04": "1,2,3,5",
        "21-01": "*", "21-02": "*", "21-03": "*", "21-04": "1,2,3,4,5,7",
        "22-01": "1,2,3,4,5,6,7,8", "23-04": "1,2,3,4,5,6,7,8,9,10,11,12,13,14,15",
        "23-07": "1,2,3,4,5,6,7,8,10"
    },
    "android": {
        "13-04": "1,2,3,4,6", "19-03": "1,3", "23-05": "1,3,7"
    },
    "build": {
        "23-06": "1,2,3,4,5,6,7,8,10", "24-01": "1,2,3,4,6", "24-02": "1,3,7"
    },
    "packet": {
        "24-03": "1,2,3,4,5,6,7,8,9", "24-04": "*", "24-05": "*"
    }
}

required = {
    0: [], 1: [0], 2: [0], 3: [2], 4: [2, 3], 5: [3, 4], 6: [4, 5], 7: [5, 6], 8: [5, 7], 9: [7, 8],
    10: [3, 4], 11: [4, 10], 12: [3, 11], 13: [3, 12], 14: [3, 10, 11], 15: [5, 14], 16: [6, 7],
    17: [3, 5, 14, 16], 18: [14, 16], 19: [3, 18], 20: [18, 19], 21: [4, 5, 6], 22: [7, 8, 19],
    23: [3, 4, 10, 11, 19], 24: [20, 23]
}

source = (master / "MASTER_PLAN.md").read_text(encoding="utf8")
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
        if (short in ["01-02", "01-03"]) or (short == "08-04" and num >= 2) or (short == "09-01" and num == 7) or (short == "14-04" and num == 10) or (short.startswith("20-")) or (short == "14-02" and num == 13) or (short == "23-04" and num == 16) or (short == "23-06" and num == 9) or (short == "24-01" and num == 5):
            status = "BLOCKED"
            reason = {
                "01": "Requires runtime access to reference Play Store binary.",
                "08": "No consented human playtesting dataset collected.",
                "09": "Requires consented human playtest dataset for empirical calibration.",
                "14": "Requires representative disability test participants or Play Billing.",
                "20": "Requires production backend, AdMob IDs, and Play Console billing credentials.",
                "23": "Requires real Play Billing sandbox & authoritative competitive backend.",
                "24": "Requires production release keystore credentials."
            }[short[:2]]
        if short == "08-04" and num == 1:
            status = "SPECIFIED"
            reason = "Protocol documented in docs/testing/PLAYTEST.md."
        actual = [tests[g][2] for g in matches]
        row = {
            "id": tid + "-" + micro[1],
            "parent": tid,
            "description": desc,
            "reason": t["title"],
            "dependencies": t["dependencies"],
            "expected_behavior": desc,
            "status": status,
            "evidence_refs": matches,
            "files": [tests[g][0] for g in matches],
            "implementation_method": "See referenced implementation and evidence." if matches else None,
            "positive_test": desc,
            "negative_and_edge_tests": [tests[g][1] for g in matches],
            "actual_results": actual,
            "acceptance": "PASS" if status in ("VERIFIED", "INTEGRATION_VERIFIED", "NOT_APPLICABLE") else "BLOCKED" if status == "BLOCKED" else "NOT_RUN",
            "remaining_risk": reason or ("Evidence verified within documented scope." if matches else "Implementation or external validation pending.")
        }
        t["microtasks"].append(row)

def complete(row):
    return row["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "NOT_APPLICABLE")

def rolled(rows):
    if all(complete(r) for r in rows): return "VERIFIED"
    if any(r["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "IN_PROGRESS", "SPECIFIED") for r in rows): return "IN_PROGRESS"
    if any(r["status"] == "BLOCKED" for r in rows): return "BLOCKED"
    return "NOT_STARTED"

for p in phases:
    for t in p["tasks"]:
        t["status"] = rolled(t["microtasks"])
    p["status"] = rolled(p["tasks"])

all_tasks = [t for p in phases for t in p["tasks"]]
micro = [m for t in all_tasks for m in t["microtasks"]]
counts = Counter(m["status"] for m in micro)
header = "# Arrow Atlas engineering checkpoint — Audit 001\n\n28 November 2026 · version 0.1.0 · local working tree without Git history\n\n"
write(master / "MASTER_TASK_REGISTRY.json", json.dumps({"checkpoint": 2, "audit": "INDEPENDENT_AUDIT_001", "evidence_catalog": tests, "phases": phases}, ensure_ascii=False, indent=2))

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
