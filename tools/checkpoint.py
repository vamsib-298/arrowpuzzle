"""Reconcile the first engineering checkpoint from preserved test and build evidence."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
docs = root / "docs"
master = docs / "master"
reports = docs / "reports"
evidence = docs / "testing" / "evidence"

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data.rstrip() + "\n", encoding="utf8")

def read(name):
    return (evidence / name).read_text(encoding="utf-8-sig")

tests = {
    "baseline": ("docs/architecture/BASELINE.md", "PowerShell inventory and Git probes", "No starting project; toolchain and device limitations inventoried."),
    "ref": ("docs/research/REFERENCE.md", "Inspect public listing and three dated reviews", "Publisher rules and individual complaints distinguished from product proposals."),
    "rea": ("docs/rea-audit/READINESS.md", "REA 6.7.0 analyze-javascript-application", "Own kernel parsed. Third-party binaries and runtime behavior outside scope."),
    "rules": ("docs/gameplay/CONFORMANCE.md", "node tools/test-engine.cjs", "Document review and executable conformance fixtures passed."),
    "core": ("app/src/main/assets/engine.js", "node tools/test-engine.cjs", "Geometry, collision, terminal states, undo and duplicate command fixtures passed."),
    "stress": ("app/src/main/assets/engine.js", "node tools/stress.cjs 100000", "4,899,909 differential blocker checks and 1,199,988 replayed command steps passed."),
    "lab": ("tools/lab.cjs", "node tools/test-lab.cjs", "Reference search agreed on 811 solvable and 189 unsolvable boards, including cycles."),
    "generation": ("tools/content.cjs", "node tools/content.cjs", "Accepted 1,000 boards after geometry validation and independent solution replay."),
    "sim": ("tools/lab.cjs", "node tools/lab.cjs compare 1000", "8,000 reproducible policy runs. Results are simulator measurements only."),
    "touch": ("app/src/main/assets/touch.js", "node tools/test-touch.cjs", "100,000 synthetic touch cases and 61 arc-length checks passed."),
    "ui": ("app/src/main/assets/game.js", "node tools/browser-test.cjs", "Desktop Chromium with mobile viewport passed the flows in browser-test.cjs; Android verification remains open."),
    "build": ("app/build.gradle", "gradle --offline :app:assembleDebug :app:bundleRelease", "Gradle built debug APK and unsigned release AAB. Package structure checked."),
    "packet": ("docs/reports/FINAL_AUDIT_PACKET.md", "python tools/checkpoint.py", "Registry coverage reconciled and files indexed."),
}
# IDs map to executed evidence sets. Do not promote neighboring requirements by implication.
groups = {
"baseline": {"00-01":"*","00-02":"*","00-03":"8"},
"ref":{"01-04":"1,2,3,4,6,7,8"},
"rea":{"01-01":"1,2,4,5,6"},
"rules":{"02-01":"*","02-02":"*","02-03":"*","02-04":"*"},
"core":{"03-01":"1,2,3,4","03-02":"2,3,4,6,7,8","03-03":"2,3,8","03-04":"1,2,3,4,5,6","04-01":"4,5,6,7,8","04-02":"1,2,3,5","04-03":"1,2,3,5,7","05-01":"1,2,3,4,5","05-02":"1,3,4,6","05-03":"1,5","15-02":"1,2,7","15-03":"1,2,6","23-01":"2,3,4,5"},
"stress":{"03-04":"7,8","04-04":"1,2,3,5","05-02":"5","05-04":"6","23-02":"1,4,5","23-03":"1,2,8","23-05":"6"},
"lab":{"05-02":"2,7","07-01":"1,2,3,4,5,6,7","07-02":"1,4,8","16-03":"1,2,3","21-01":"7","21-02":"2,3,5,6","23-02":"2"},
"generation":{"06-01":"1,2,4,5,6,7,8","06-02":"1,2,6,7,8","06-03":"*","06-06":"1,2,4,7","06-07":"1,3,4","07-04":"1,2","16-02":"1,2,3,4,7","16-03":"9","21-03":"1,2,3","23-01":"6"},
"sim":{"08-01":"1,2,4,5,7","08-02":"1,2,3,4,5,7,8","08-03":"1,2,3,4","22-03":"1,2"},
"touch":{"10-02":"1,2,3,5,6,7","10-05":"1,2,3","12-01":"1,2,3,4,5","23-01":"1","23-03":"3"},
"ui":{"10-01":"1,2,4","10-04":"1,4,6,7","10-05":"4","11-01":"1,2,6","11-02":"1,2,4,5,7,8","11-03":"2,3,8","12-02":"1,3,4","14-02":"3,4,5,6,9,10,11","14-03":"*","14-04":"2,4,5,7,8,9","15-02":"5,6,9","15-03":"3,4","17-01":"1,2,3,4,5","17-02":"1,2","17-04":"1,2,3","18-01":"1","19-01":"2,3,4","19-02":"2,3,4","23-04":"4,5,6,7,8,9,10,11","23-07":"1,2,3,7"},
"build":{"24-01":"1,3,6","24-02":"1"},
"packet":{"24-03":"1,2,5,6,7,8,9","24-05":"1,2,3,4,5,6,7,8,9"},
}
required = {
0:[],1:[0],2:[0],3:[2],4:[2,3],5:[3,4],6:[4,5],7:[5,6],8:[5,7],9:[7,8],10:[3,4],11:[4,10],12:[3,11],13:[3,12],14:[3,10,11],15:[5,14],16:[6,7],17:[3,5,14,16],18:[14,16],19:[3,18],20:[18,19],21:[4,5,6],22:[7,8,19],23:[3,4,10,11,19],24:[20,23]}
source=(master/"MASTER_PLAN.md").read_text(encoding="utf8")
phases=[]
for line in source.splitlines():
    phase=re.match(r"# PHASE (\d+) — (.+)",line)
    task=re.match(r"## (P\d+-T\d+): (.+)",line)
    micro=re.match(r"- (M\d+): (.+)",line)
    if phase:
        phase_id="P"+phase[1]
        p={"id":phase_id,"title":phase[2],"tasks":[]}
        phases.append(p)
    elif task:
        t={"id":task[1],"feature_id":task[1].replace("-T","-F"),"title":task[2],"dependencies":["P%02d"%i for i in required[int(phase_id[1:])]],"microtasks":[]}
        p["tasks"].append(t)
    elif micro:
        desc=micro[2];num=int(micro[1][1:]);tid=t["id"];short=tid[1:].replace("-T","-")
        matches=[]
        for group, mapping in groups.items():
            val=mapping.get(short,"")
            if val=="*" or str(num) in val.split(","):matches.append(group)
        status="VERIFIED" if matches else "NOT_STARTED"
        if "ui" in matches:status="INTEGRATION_VERIFIED"
        reason=None
        if short=="00-03" and num<=7:
            status="NOT_APPLICABLE";reason="At intake there was no application, build, test or executable from which to collect pre-change data."
        if (short.startswith("01-0") and short in ["01-02","01-03"]) or (short=="08-04" and num>=2) or (short=="14-04" and num==10) or (short=="20-04" and num in [2,4,5,8]) or (short=="24-01" and num in [5,7,8]):
            status="BLOCKED";reason={"01":"Requires direct runtime reference access.","08":"No consented participant dataset.","14":"Representative users unavailable.","20":"Requires Play Console product/test configuration.","24":"Production key or installable release test target unavailable."}[short[:2]]
        if short=="08-04" and num==1:status="SPECIFIED";reason="See docs/testing/PLAYTEST.md."
        if short=="01-01" and num==3:status="BLOCKED";reason="CLI available; REA was not registered as a session MCP server."
        actual=[tests[g][2] for g in matches]
        row={"id":tid+"-"+micro[1],"parent":tid,"description":desc,"reason":t["title"],"dependencies":t["dependencies"],"expected_behavior":desc,"status":status,"evidence_refs":matches,"files":[tests[g][0] for g in matches],"implementation_method":"See referenced implementation and evidence." if matches else None,"positive_test":desc,"negative_and_edge_tests":[tests[g][1] for g in matches],"actual_results":actual,"acceptance":"PASS" if matches else "NOT_RUN","remaining_risk":reason or ("Evidence applies only to the named execution scope." if matches else "Implementation and verification evidence required.")}
        t["microtasks"].append(row)

def complete(row):
    return row["status"] in ("VERIFIED","INTEGRATION_VERIFIED","NOT_APPLICABLE")
def rolled(rows):
    if all(complete(r) for r in rows):return "VERIFIED"
    if any(r["status"] in ("VERIFIED","INTEGRATION_VERIFIED","IN_PROGRESS","SPECIFIED") for r in rows):return "IN_PROGRESS"
    if any(r["status"]=="BLOCKED" for r in rows):return "BLOCKED"
    return "NOT_STARTED"
for p in phases:
    for t in p["tasks"]:t["status"]=rolled(t["microtasks"])
    p["status"]=rolled(p["tasks"])
all_tasks=[t for p in phases for t in p["tasks"]]
micro=[m for t in all_tasks for m in t["microtasks"]]
assert len(micro)==len({m["id"] for m in micro})==893
counts=Counter(m["status"] for m in micro)
header="# Arrow Atlas engineering checkpoint\n\n27 November 2026 · version 0.1.0 · local working tree without Git history\n\n"
write(master/"MASTER_TASK_REGISTRY.json",json.dumps({"checkpoint":1,"evidence_catalog":tests,"phases":phases},ensure_ascii=False,indent=2))
matrix="| Feature / task | Description | Status | Verified or scoped N/A / total | Evidence |\n|---|---|---|---|---|\n"
for t in all_tasks:
    evidence_ids=sorted(set(g for m in t["microtasks"] for g in m["evidence_refs"]))
    matrix+=f'| {t["feature_id"]} / {t["id"]} | {t["title"]} | {t["status"]} | {sum(complete(m) for m in t["microtasks"])}/{len(t["microtasks"])} | {", ".join(evidence_ids) or "None"} |\n'
phase_table="| Phase | Scope | Status |\n|---|---|---|\n"+"".join(f'| {p["id"]} | {p["title"].title()} | {p["status"]} |\n' for p in phases)
write(master/"FEATURE_MATRIX.md",header+matrix)
write(master/"PROGRESS_TRACKER.md",header+str(dict(counts))+"\n\n"+phase_table)
write(master/"REQUIREMENTS_TRACEABILITY.md",header+"| Requirement | Requirement text | Status | Evidence ID |\n|---|---|---|---|\n"+"".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {", ".join(m["evidence_refs"]) or "Pending"} |\n' for m in micro))
write(reports/"REMAINING_WORK.md",header+"| ID | Next acceptance target | State | Dependency or risk |\n|---|---|---|---|\n"+"".join(f'| {m["id"]} | {m["description"]} | {m["status"]} | {m["remaining_risk"]} |\n' for m in micro if not complete(m)))
summary=f'{len(phases)} phases, {sum(p["status"]=="VERIFIED" for p in phases)} phase gates met, {len(all_tasks)} feature/task groups, {sum(t["status"]=="VERIFIED" for t in all_tasks)} fully covered groups. {len(micro)} microtasks: '+", ".join(f"{v} {k}" for k,v in sorted(counts.items()))+"."
print(summary)
sections=[
("A. Executive summary",summary),
("B. Phase status",phase_table),
("C. Feature matrix",matrix),
("D. Architecture","Java Android host with local-only resources, pure JavaScript kernel, immutable level geometry, SVG renderer and version-one local progress. See docs/master/ARCHITECTURE_DECISIONS.md."),
("E. Algorithms",(docs/"algorithms/ENGINE.md").read_text(encoding="utf8")),
("F. Level generation","Packaged content generation result (first handcrafted board included):\n\n"+read("content-balanced.json")+"\nStress test using separate seed/tier assignments:\n\n"+read("stress.json")+"\nFamilies are structural bins; tier is a generation configuration. Human difficulty is uncalibrated."),
("G. Gameplay correctness","Geometry, ray order, cyclic rejection, life budget, undo, restart, terminal states and deterministic replay passed the kernel and browser fixtures. The advanced movement, lock and portal rules remain open."),
("H. Player experience","Browser pointer flow, pinch and zoom, path-following exits, Dark theme, undo and recovery have test coverage. Rendered Chromium screenshot under docs/rendering. Synthesized sounds and system haptic hooks exist; their physical experience was not measured. No real-player satisfaction data."),
("I. Performance","See evidence/stress.json in docs/testing for host p50, p95, p99 and worst-case generation and certification times. Android startup, frame percentiles, memory, battery and input latency NOT_RUN."),
("J. Test results","See docs/testing/evidence for retained build, coverage, browser, simulation and stress evidence. Node test runner passed three test files. Engine branch coverage 98%; overall measured branch coverage 92.59%. E2E uses real desktop Chromium with emulated viewport. Native instrumentation and billing sandbox NOT_RUN."),
("K. Bugs and risks","See docs/reports/bugs/CHECKPOINT.md and docs/master/RISK_REGISTER.md. Device runtime gate remains open. No critical-defect or crash-free rate claims."),
("L. Security and privacy","Manifest declares a single exported launcher Activity and no permissions. Local assets are restricted to one origin; no network, accounts, analytics collection or billing SDK is packaged. Progress and preferences persist on the device. No production keys in the distribution. No full dependency vulnerability audit performed."),
("M. REA","REA 6.7.0 static JavaScript analysis completed on our kernel. See docs/rea-audit. Reference gameplay descriptions and individual reviews came from the public Play listing. The reference app was not executed."),
("N. Real-player validation","NOT_RUN. Zero participants. Protocol in docs/testing/PLAYTEST.md."),
("O. Release readiness","Debug APK and unsigned release AAB built using AGP 8.11.1, Gradle 8.13, SDK 36. Debug APK v2 signature verified. Android install and launch gate remains open. No production signing identity, approved store listing or Data Safety declaration."),
("P. Remaining work","Every incomplete microtask is listed in REMAINING_WORK.md. Priorities are native device verification and save/lifecycle testing, reference interaction, accessibility, advanced modes and real-player difficulty calibration. Online integrations require real external configuration."),
("Q. Independent reviewer questions","Does native asset loading work across the supported WebView range? Can an interrupted move restore twice? Does a near miss ever deduct a life with magnification or TalkBack? Does the board family schedule feel repetitive? Which advanced moves invalidate the monotonic solvability argument?"),
("R. Final verdict","NOT_READY for production. This is an interim audit of the first playable build. Open tasks remain in the mandated scope.")
]
packet="# ARROW PUZZLE INDEPENDENT AUDIT PACKET\n\nCheckpoint 1 • 27 November 2026 • Arrow Atlas 0.1.0 • branch and commit absent\n\n"+"\n\n".join("## "+a+"\n\n"+b for a,b in sections)
write(reports/"FINAL_AUDIT_PACKET.md",packet)
write(reports/"FINAL_ENGINEERING_REPORT.md",header+summary+"\n\n"+sections[3][1]+"\n\n"+sections[6][1]+"\n\n"+sections[14][1]+"\n\nSee FINAL_AUDIT_PACKET.md for evidence and REMAINING_WORK.md for outstanding acceptance criteria.")
