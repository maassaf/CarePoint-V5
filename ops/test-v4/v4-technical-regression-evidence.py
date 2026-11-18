#!/usr/bin/env python3
"""Capture bounded, reproducible engineering regression evidence for CarePoint-V4.

Read-only with respect to clinical databases and the public Site workspace.
Every integration test uses a temporary synthetic Site database. This runner
does not and cannot award clinical UAT PASS or reviewer verification.
"""
from __future__ import annotations

import concurrent.futures
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SITE = Path("/srv/cpv4-closeout")
LIVE_DB = Path("/var/lib/cpv4-closeout/closure.db")
TARGET = HERE / "SITE_ENGINEERING_REGRESSION_20261118.json"
EXPECTED_COUNTS = {
    "node_canonical_and_site": 25,
    "backend_canonical_rules": 10,
    "approved_import_isolated": 6,
    "http_auth_synthetic": 21,
    "backend_role_regression": 23,
}
EXPECTED_REVISION = 4
EXPECTED_AUDIT = 6
EXPECTED_EVIDENCE = 1
TARGET_SUBTASK = "backend:BAC-07.02"

def sha_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()

def snapshot_state() -> dict:
    with sqlite3.connect(f"file:{LIVE_DB}?mode=ro", uri=True, timeout=4) as cx:
        rev, raw = cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        obj=json.loads(raw)
        return {
            "revision":rev,
            "auditEvents":cx.execute("SELECT count(*) FROM audit_events").fetchone()[0],
            "evidenceFiles":cx.execute("SELECT count(*) FROM evidence_files").fetchone()[0],
            "canonicalApproved":obj["canonical52"]["approved"],
            "acceptedClinicalUatPass":sum(c["status"]=="PASS" for c in obj["uatCases"]+obj["environmentChecks"]),
            "primaryReady":obj["release"]["primaryReady"],
            "workspaceDigest":sha_bytes(raw.encode()),
            "sqliteQuickCheck":cx.execute("PRAGMA quick_check").fetchone()[0],
        }

def require_state(state: dict):
    assert state["revision"]==EXPECTED_REVISION
    assert state["auditEvents"]==EXPECTED_AUDIT
    assert state["evidenceFiles"]==EXPECTED_EVIDENCE
    assert state["canonicalApproved"] is True
    assert state["acceptedClinicalUatPass"]==0
    assert state["primaryReady"]=="BLOCKED"
    assert state["sqliteQuickCheck"]=="ok"

def execute_check(name: str, command: list[str], expected: int, source_paths: list[Path],
                  env: dict[str,str]) -> dict:
    started=datetime.now(timezone.utc)
    result=subprocess.run(
        ["nice","-n","10",*command],
        cwd=str(HERE),env=env,capture_output=True,timeout=70,check=False,
    )
    raw=result.stdout+b"\n"+result.stderr
    if len(raw)>512*1024:
        raise RuntimeError(name+" generated excessive test output")
    text=raw.decode("utf-8","replace")
    if name=="node_canonical_and_site":
        matches=re.findall(r"(?m)^# (tests|pass|fail) (\d+)\s*$",text)
        tally={k:int(v) for k,v in matches}
        tests,passed,failed=tally.get("tests"),tally.get("pass"),tally.get("fail")
    elif name in {"backend_canonical_rules","approved_import_isolated"}:
        counts=re.findall(r"Ran (\d+) tests? in",text)
        tests=int(counts[-1]) if counts else None
        passed=tests if re.search(r"(?m)^OK\s*$",text) else None
        failed=None if passed is not None else -1
    else:
        expression=r"HTTP INTEGRATION PASS: (\d+)" if name=="http_auth_synthetic" else r"TESTS PASSED: (\d+)"
        counts=re.findall(expression,text)
        tests=passed=int(counts[-1]) if counts else None
        failed=0 if passed is not None else -1
    if result.returncode!=0 or tests!=expected or passed!=expected or failed not in (None,0):
        raise RuntimeError(f"{name} regression failed rc={result.returncode}, tests={tests}, passed={passed}, failed={failed}")
    return {
        "name":name,"result":"PASS","testCount":tests,"passCount":passed,"exitCode":result.returncode,
        "durationSeconds":round((datetime.now(timezone.utc)-started).total_seconds(),3),
        "outputSha256":sha_bytes(raw),
        "sourceSha256":{str(p):sha_bytes(p.read_bytes()) for p in source_paths},
        "commandArgv":command,
        "logExcerpt":[line.strip()[:200] for line in text.splitlines()[-8:]
                      if re.match(r"^(# (tests|pass|fail|duration_ms) \d+|Ran \d+ tests?|OK|TESTS PASSED: \d+)",line.strip())],
    }

def main():
    if len(sys.argv)!=2 or sys.argv[1]!="--record":
        raise SystemExit("Usage: python3 v4-technical-regression-evidence.py --record")
    assert not TARGET.exists(), "Refuse overwrite of technical evidence"
    before=snapshot_state();require_state(before)
    now=datetime.now(timezone.utc).isoformat()
    p=HERE
    node_sources=[
        p/"v4-uat52-canonical-draft.test.mjs",
        p/"v4-uat52-site-crosswalk.test.mjs",
        p/"v4-uat52-site-metrics-preview.test.mjs",
    ]
    tasks=[
        ("node_canonical_and_site",
         ["node","--test",*[str(x) for x in node_sources]],25,node_sources),
        ("backend_canonical_rules",
         [sys.executable,"-B",str(p/"v4-uat52-backend-canonical-preview.test.py"),"-q"],10,
         [p/"v4-uat52-backend-canonical-preview.test.py"]),
        ("approved_import_isolated",
         [sys.executable,"-B",str(p/"v4-uat52-approved-isolated.test.py"),"-q"],6,
         [p/"v4-uat52-approved-isolated.test.py"]),
        ("backend_role_regression",
         [sys.executable,"-B",str(p/"cpv4-backend-regression-modernized.test.py")],23,
         [p/"cpv4-backend-regression-modernized.test.py"]),
    ]
    with tempfile.TemporaryDirectory(prefix="cpv4-synthetic-auth-test-") as temp:
        src=SITE/"collab-staging/test-central-http.py"
        body=src.read_text()
        old="/srv/cpv4-closeout/releases/20261117-central-v1"
        assert body.count(old)>0
        generated=Path(temp)/"synthetic_auth.py"
        generated.write_text(body.replace(old,"/srv/cpv4-closeout/current"))
        tasks.append((
            "http_auth_synthetic",
            [sys.executable,"-B",str(generated)],21,[src,SITE/"auth-server.py",SITE/"cpv4_backend.py"],
        ))
        env=dict(os.environ,PYTHONDONTWRITEBYTECODE="1",PYTHONPATH=str(SITE))
        # Two test workers cap CPU/memory impact on an already active VPS.
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            futures=[pool.submit(execute_check,*t,env) for t in tasks]
            reports=[future.result() for future in futures]
    after=snapshot_state();require_state(after)
    assert before==after, "Engineering test runner must not alter live Site state"
    assert sum(x["testCount"] for x in reports)==85
    result={
        "schema":"carepoint-v4-engineering-regression-evidence-v1",
        "status":"ENGINEERING_TESTS_PASS_PENDING_INDEPENDENT_REVIEW",
        "observedAtUtc":now,
        "targetSubtask":TARGET_SUBTASK,
        "testFamilies":len(reports),
        "testsPassed":85,
        "testsFailed":0,
        "tests":reports,
        "siteRelease":"20261118-canonical52-preview-v20",
        "siteBackendSha256":sha_bytes((SITE/"cpv4_backend.py").read_bytes()),
        "siteAppSha256":sha_bytes((SITE/"current/assets/app.js").read_bytes()),
        "sourceWorktree":"work/v4-canonical52-focused-20261118",
        "runnerSha256":sha_bytes(Path(__file__).read_bytes()),
        "workspaceState":after,
        "limitations":{
            "independentReviewer":None,
            "siteSubtaskVerification":"NOT_VERIFIED",
            "clinicalUatPassCredited":0,
            "productionCutoverAuthorized":False,
            "primaryReady":False,
            "autoProgressIncrement":False,
        },
    }
    TARGET.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({"result":result["status"],"testFamilies":5,"testsPassed":85,
                      "clinicalUatPass":0,"file":TARGET.name,"sha256":sha_bytes(TARGET.read_bytes())}))

if __name__=="__main__":
    main()
