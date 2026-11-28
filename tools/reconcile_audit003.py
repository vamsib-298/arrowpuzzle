"""Reconcile MASTER_TASK_REGISTRY.json and trackers for INDEPENDENT AUDIT 003."""
import json
import sys
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
master = docs / "master"
reports = docs / "reports"
reg_path = master / "MASTER_TASK_REGISTRY.json"

BASELINE_DOWNGRADES = {
    "P09-T04-M003": ("TEST_FAILED", "Audit 002 evaluation showed inconsistent cohort meanDiff 71.89 > expert 70.00 (finalTier 4)."),
    "P09-T03-M002": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-04: game.js tier step lacks confidence/hysteresis and hints/retry weighting."),
    "P09-T03-M003": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-04: recovery demotion requires multi-mistake collapse without retry boost."),
    "P09-T03-M004": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-04: verify diversity scheduling under smooth EMA tier transitions."),
    "P09-T03-M005": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-04: verify deliberate playstyle shift adaptation speed."),
    "P09-T03-M007": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-04: verify non-repetition across tier shifts."),
    "P10-T02-M003": ("NOT_STARTED", "Audit 003 A003-02: touch.js checks segment polylines only; arrowhead triangle geometry is absent."),
    "P10-T02-M004": ("NOT_STARTED", "Audit 003 A003-02: touch.js scans all traces linearly; spatial candidate index is absent."),
    "P10-T02-M005": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: touch tolerance is fixed SVG units without screen-space density/zoom normalization."),
    "P10-T02-M007": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: ambiguity detection lacks live spacing/zoom context."),
    "P10-T02-M008": ("NOT_STARTED", "Audit 003 A003-02: live pointerdown candidate selection preview is not implemented in game.js/touch.js."),
    "P10-T03-M004": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: long-press inspect vs tap/pan distinction lacks dedicated runtime verification."),
    "P10-T05-M001": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: test-touch.cjs tested synthetic 2-segment fixture, not noisy finger heatmaps on real boards."),
    "P10-T05-M002": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: dense adjacent-arrow selection accuracy not measured across levels."),
    "P10-T05-M003": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: overlapping hit regions in compact 14x14-16x16 grids unverified."),
    "P10-T05-M007": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: small-screen (320-390px) cramped boards unverified (559 high-risk, 275 requiring zoom)."),
    "P10-T05-M008": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-02: false-selection vs rejected-touch tradeoff not measured on 1,000-level corpus."),
    "P12-T03-M003": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-07: concurrent multi-flight scheduling & frame capture require upgraded visual proof."),
    "P12-T03-M004": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-07: non-intersection flight reservation during rapid taps requires stricter proof."),
    "P16-T01-M001": ("IN_PROGRESS", "Audit 003 A003-02/03: beginner slots 1-100 must guarantee zero mandatory zoom & clean first-session spacing."),
    "P16-T01-M002": ("IN_PROGRESS", "Audit 003 A003-02/03: geometry spacing and difficulty scores missing/unbalanced across early/mid ranges."),
    "P16-T02-M002": ("IN_PROGRESS", "Audit 003 A003-02/03: beginner candidate layouts need spacing/tip-clearance optimization."),
    "P16-T02-M003": ("IN_PROGRESS", "Audit 003 A003-02/03: intermediate candidate layouts suffer excess clutter/cramped pitch at 390px."),
    "P16-T02-M004": ("IN_PROGRESS", "Audit 003 A003-02/03: expert layouts need multi-objective pacing & touchability optimization."),
    "P16-T02-M008": ("IN_PROGRESS", "Audit 003 A003-02/03: full 1,000-level curriculum must be re-certified after layout & difficulty 2.0 optimization."),
    "P17-T10-M007": ("IN_PROGRESS", "Audit 003 A003-05/06: cross-engine parity for Flow/Rules 2 omitted unlimited flag in PuzzleBridge.startAdvanced."),
    "P17-T11-M001": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-06: Time Attack edge timing, timer pause/resume, and Kotlin parity need focused audit."),
    "P17-T11-M004": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-06: Mastermind strategic mode rules & dead-end recovery need focused audit."),
    "P19-T04-M002": ("TEST_FAILED", "Audit 003 A003-09: game.js discards active in-progress saves on boardSig mismatch when packaged levels change."),
    "P19-T04-M003": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-08/09: save payload lacks contentRevision & boardSnapshot fallback for modified catalog levels."),
    "P19-T04-M005": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-09: upgrade compatibility test across all 71 Audit 002 modified levels missing."),
    "P14-T02-M013": ("IN_PROGRESS", "Audit 003 A003-14: Settings UI exposes sandbox mock purchase buttons even in release builds."),
    "P20-T04-M002": ("IN_PROGRESS", "Audit 003 A003-14: Billing integration UI needs build-flavor isolation between debug sandbox and production release."),
    "P20-T04-M008": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-14: sandbox refund/test controls must be hidden/disabled in production release mode."),
    "P23-T02-M001": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-05: cross-engine randomized Kotlin vs JS command/state/replay differential parity missing."),
    "P23-T05-M008": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-10: extended cache-pressure / Worker churn / pan-zoom memory soak required."),
    "P23-T06-M003": ("IN_PROGRESS", "Audit 003 A003-13/14: add explicit WebView debugging release guard & strict PuzzleBridge bounds checks."),
    "P23-T07-M001": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-12: only partial theme screenshots inspected; full screen matrix sweep required."),
    "P23-T07-M002": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-12: compact 320px/360px/390px device visual capture audit required."),
    "P23-T07-M003": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-12: large tablet layout screenshot verification required."),
    "P23-T07-M005": ("IMPLEMENTED_UNVERIFIED", "Audit 003 A003-12: Android status-bar/backdrop contrast across contrast/neon/night themes requires live verification."),
    "P24-T01-M006": ("IN_PROGRESS", "Audit 003 A003-16: release APK/AAB must be rebuilt & verified after Audit 003 fixes."),
    "P24-T01-M007": ("IN_PROGRESS", "Audit 003 A003-16: release APK install verification pending post-Audit-003 rebuild."),
    "P24-T01-M008": ("IN_PROGRESS", "Audit 003 A003-16: release APK E2E smoke test pending post-Audit-003 rebuild."),
    "P24-T03-M001": ("IN_PROGRESS", "Audit 003 A003-01/16: final requirements reconciliation reopened for Checkpoint 5."),
    "P24-T04-M001": ("IN_PROGRESS", "Audit 003 A003-16: independent engineering audit reopened for Audit 003."),
    "P24-T05-M001": ("IN_PROGRESS", "Audit 003 A003-16: final audit packet reopened for Audit 003 deliverables."),
}

# Preserve full P24-T03..T05 status accurately at baseline when passed --stage baseline
for tid, cnt in [("P24-T03", 9), ("P24-T04", 14), ("P24-T05", 10)]:
    for i in range(1, cnt + 1):
        mid = f"{tid}-M{i:03d}"
        BASELINE_DOWNGRADES.setdefault(mid, ("IN_PROGRESS", "Audit 003 A003-16: final reconciliation/audit/deliverable packet reopened for Checkpoint 5."))


def write(path: Path, data: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data.rstrip() + "\n", encoding="utf8")


def complete(row: dict) -> bool:
    return row["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "NOT_APPLICABLE")


def rolled(rows: list) -> str:
    if all(complete(r) for r in rows):
        return "VERIFIED"
    if any(r["status"] == "TEST_FAILED" for r in rows):
        return "IN_PROGRESS"
    if any(r["status"] in ("VERIFIED", "INTEGRATION_VERIFIED", "IN_PROGRESS", "SPECIFIED", "IMPLEMENTED_UNVERIFIED") for r in rows):
        return "IN_PROGRESS"
    if any(r["status"] == "BLOCKED" for r in rows):
        return "BLOCKED"
    return "NOT_STARTED"


def main() -> None:
    stage = "baseline"
    if "--stage" in sys.argv:
        stage = sys.argv[sys.argv.index("--stage") + 1]

    reg = json.loads(reg_path.read_text(encoding="utf8"))
    evidence_catalog = reg.get("evidence_catalog", {})

    if stage == "baseline":
        reg["checkpoint"] = 5
        reg["audit"] = "INDEPENDENT_AUDIT_003_BASELINE"
        for p in reg["phases"]:
            for t in p["tasks"]:
                for m in t["microtasks"]:
                    if m["id"] in BASELINE_DOWNGRADES and m["status"] != "BLOCKED":
                        new_status, note = BASELINE_DOWNGRADES[m["id"]]
                        m["status"] = new_status
                        m["acceptance"] = "FAIL" if new_status == "TEST_FAILED" else "REOPENED_AUDIT_003"
                        m["remaining_risk"] = note
    else:
        raise SystemExit(f"Unsupported stage cleanly yet: {stage}")

    phases = reg["phases"]
    for p in phases:
        for t in p["tasks"]:
            t["status"] = rolled(t["microtasks"])
        p["status"] = rolled(p["tasks"])

    all_tasks = [t for p in phases for t in p["tasks"]]
    micro = [m for t in all_tasks for m in t["microtasks"]]
    counts = Counter(m["status"] for m in micro)

    header = f"# Arrow Atlas engineering checkpoint — Independent Audit 003 ({stage.upper()})\n\n28 November 2026 · version 0.1.0\n\n"
    write(reg_path, json.dumps({"checkpoint": reg["checkpoint"], "audit": reg["audit"], "evidence_catalog": evidence_catalog, "phases": phases}, ensure_ascii=False, indent=2))

    matrix = "| Feature / task | Description | Status | Verified or N/A / total | Evidence |\n|---|---|---|---|---|\n"
    for t in all_tasks:
        evidence_ids = sorted(set(g for m in t["microtasks"] for g in m["evidence_refs"]))
        matrix += f'| {t["feature_id"]} / {t["id"]} | {t["title"]} | {t["status"]} | {sum(complete(m) for m in t["microtasks"])}/{len(t["microtasks"])} | {", ".join(evidence_ids) or "None"} |\n'
    phase_table = "| Phase | Scope | Status |\n|---|---|---|\n" + "".join(f'| {p["id"]} | {p["title"].title()} | {p["status"]} |\n' for p in phases)
    write(master / "FEATURE_MATRIX.md", header + matrix)
    write(master / "PROGRESS_TRACKER.md", header + str(dict(counts)) + "\n\n" + phase_table)
    write(master / "REQUIREMENTS_TRACEABILITY.md", header + "| Requirement | Requirement text | Status | Evidence ID |\n|---|---|---|---|\n" + "".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {", ".join(m["evidence_refs"]) or "Pending"} |\n' for m in micro))
    write(reports / "REMAINING_WORK.md", header + "| ID | Next acceptance target | State | Dependency or risk |\n|---|---|---|---|\n" + "".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {m["remaining_risk"]} |\n' for m in micro if not complete(m)))

    for p in phases:
        pm = [m for t in p["tasks"] for m in t["microtasks"]]
        pc = Counter(m["status"] for m in pm)
        lines = [
            f'# {p["id"]} — {p["title"].title()}',
            "",
            f'- **Status**: `{p["status"]}`',
            f'- **Microtasks**: `{len(pm)}` total — ' + ", ".join(f'`{v} {k}`' for k, v in sorted(pc.items())),
            "",
            "| Task | Title | Status | Completed / Total |",
            "|---|---|---|---|",
        ]
        for t in p["tasks"]:
            tm = t["microtasks"]
            lines.append(f'| {t["id"]} | {t["title"]} | `{t["status"]}` | {sum(complete(m) for m in tm)}/{len(tm)} |')
        open_items = [m for m in pm if not complete(m)]
        lines.append("")
        if open_items:
            lines.append("## Non-Complete Items & Remaining Risks")
            lines.append("")
            for m in open_items:
                lines.append(f'- `{m["id"]}` (`{m["status"]}`): {m["description"]} — {m["remaining_risk"]}')
        else:
            lines.append("## Gate Outcome")
            lines.append("")
            lines.append(f'All `{len(pm)}` microtasks in `{p["id"]}` met acceptance criteria.')
        write(reports / "phases" / f'{p["id"]}.md', "\n".join(lines))

    summary = f'{len(phases)} phases, {sum(p["status"] == "VERIFIED" for p in phases)} phase gates met, {len(all_tasks)} feature/task groups, {sum(t["status"] == "VERIFIED" for t in all_tasks)} fully covered groups. {len(micro)} microtasks: ' + ", ".join(f"{v} {k}" for k, v in sorted(counts.items())) + "."
    print("DOWNGRADED_COUNT:", sum(1 for k in BASELINE_DOWNGRADES))
    print(summary)


if __name__ == "__main__":
    main()
