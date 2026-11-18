#!/usr/bin/env python3
"""Attach private/public engineering observations to two unverified UAT checks.

This does not perform clinical UAT acceptance and must never set PASS, SHA,
reviewer, run ID or PRIMARY_READY; one receipt per case, audit-logged and
idempotent. The original canonical definitions remain unchanged.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import sqlite3
import tarfile

SITE=Path("/srv/cpv4-closeout")
DB=Path("/var/lib/cpv4-closeout/closure.db")
HERE=Path(__file__).resolve().parent
REPORT=HERE/"V4_DUAL_TARGET_EVIDENCE_PREFLIGHT_20261118.json"
EXPECTED_REPORT_SHA="5e4e845158f4fdfa8eab4a774f520ba4b52436f195d5fa86b2f6cfc5021387b9"
EXPECTED_CANONICAL="49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6"
EXPECTED_BACKEND_SHA="957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe"
EXPECTED_PUBLIC_SHA="e8f29e5effe125c8304f76b2cb67858e4c8e0cdd"
EXPECTED_F3_SHA="f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e"
CASES=("UAT-0001","UAT-0003")
ACTOR="V4_OWNER_2A_DUAL_ENV_TECHNICAL_EVIDENCE_20261118"

def sha(raw:bytes)->str:return hashlib.sha256(raw).hexdigest()

def read_state():
    with sqlite3.connect("file:"+str(DB)+"?mode=ro",uri=True,timeout=5) as cx:
        revision,raw=cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        data=json.loads(raw)
        aud=cx.execute("SELECT count(*) FROM audit_events").fetchone()[0]
        evidence=[tuple(row) for row in cx.execute("SELECT id,target,sha256 FROM evidence_files")]
        assert cx.execute("PRAGMA quick_check").fetchone()[0]=="ok"
    return revision,data,aud,evidence

def find_case(state,id):
    return next(x for x in state["environmentChecks"] if x["id"]==id)

def assert_state(state):
    assert state["canonical52"]["approved"]
    assert len(state["canonical52"]["cases"])==52
    assert state["canonical52"]["definitionSha"]==EXPECTED_CANONICAL
    assert state["release"]["primaryReady"]=="BLOCKED"
    assert not any(x["status"]=="PASS" for x in state["uatCases"]+state["environmentChecks"])
    assert next(x for x in state["decisions"] if x["id"]=="D-002")["reference"]=="CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A"
    for id in CASES:
        case=find_case(state,id)
        assert case["status"]=="NOT_VERIFIED"
        assert not case.get("tester") and not case.get("reviewer")
        assert not case.get("runId")
        assert len(case.get("evidenceIds",[]))<=1

def check_receipt():
    raw=REPORT.read_bytes()
    assert sha(raw)==EXPECTED_REPORT_SHA
    doc=json.loads(raw)
    assert doc["status"]=="ENGINEERING_OBSERVATIONS_ONLY_AWAITING_INDEPENDENT_REVIEW"
    assert doc["canonicalDefinitionSha256"]==EXPECTED_CANONICAL
    assert doc["environmentCheckBinding"]["UAT-0001"]["publicApi"]["checks"]["/api/v1/health"]["servedApiSha"]==EXPECTED_PUBLIC_SHA
    assert doc["environmentCheckBinding"]["UAT-0001"]["selectedPrivateF3Api"]["checks"]["/api/v1/health"]["servedApiSha"]==EXPECTED_F3_SHA
    assert len(doc["environmentCheckBinding"]["UAT-0003"]["publicHttps"])==6
    assert len(doc["environmentCheckBinding"]["UAT-0003"]["selectedPrivateF3Frontends"])==5
    flags=doc["observationalLimitations"]
    assert flags["vpsLocalOnly"]
    assert flags["independentTester"] is None and flags["independentReviewer"] is None
    assert flags["clinicalUatPassAccepted"]==0 and flags["primaryReady"] is False
    assert sha((SITE/"cpv4_backend.py").read_bytes())==EXPECTED_BACKEND_SHA
    assert os.readlink(SITE/"current")=="releases/20261118-canonical52-preview-v20"
    recent=sorted(Path("/var/backups/cpv4-closeout").glob("cpv4-closure-*.tar.gz"),key=lambda x:x.stat().st_mtime)
    assert recent
    with tarfile.open(recent[-1],"r:gz") as arc:
        manifest=json.load(arc.extractfile("manifest.json"))
        assert manifest["db_revision"]>=5 and manifest["audit_events"]>=8
    return raw

def backend():
    spec=importlib.util.spec_from_file_location("cpv4_dual_target_link_backend",str(SITE/"cpv4_backend.py"))
    assert spec and spec.loader
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod

def apply(do_commit):
    raw=check_receipt()
    revision,state,audit,evidence=read_state()
    assert_state(state)
    completed=set()
    for case_id in CASES:
        case=find_case(state,case_id)
        linked=case.get("evidenceIds",[])
        if linked:
            assert any(x[0]==linked[0] and x[1]=="environmentChecks|"+case_id and x[2]==EXPECTED_REPORT_SHA for x in evidence)
            completed.add(case_id)
        else:
            assert not any(x[1]=="environmentChecks|"+case_id for x in evidence)
    pending=[case_id for case_id in CASES if case_id not in completed]
    if not pending:
        print(json.dumps({"status":"ALREADY_LINKED","revision":revision,"auditEvents":audit,
                          "evidenceFiles":len(evidence),"clinicalUatPass":0}))
        return
    if not do_commit:
        print(json.dumps({"status":"DRY_RUN_PASS","revision":revision,
                          "notYetLinked":pending,"reportSha256":EXPECTED_REPORT_SHA,
                          "clinicalUatPass":0}))
        return
    assert os.geteuid()==pwd.getpwnam("cpv4site").pw_uid
    b=backend()
    for case_id in pending:
        before_rev,before,before_audit,before_evidence=read_state()
        assert_state(before)
        case=find_case(before,case_id)
        assert not case.get("evidenceIds")
        meta=b.add_evidence(ACTOR,"environmentChecks|"+case_id,
             "V4-public-private-F3-technical-preflight-pending-review.txt",
             "text/plain",raw,EXPECTED_REPORT_SHA,"admin")
        proposal={**case,"evidenceIds":[meta["id"]]}
        result=b.record_save(ACTOR,"admin",{
          "collection":"environmentChecks","id":case_id,
          "revision":before_rev,"value":proposal})
        assert result["revision"]==before_rev+1
        after_rev,after,after_audit,after_evidence=read_state()
        assert_state(after)
        updated=find_case(after,case_id)
        assert updated==proposal
        assert len(after_evidence)==len(before_evidence)+1 and after_audit==before_audit+2
        assert after["canonical52"]==before["canonical52"]
        for name in ("release","uatCases","areas","subtasks","tasks","risks","decisions","featureChecklist"):
            assert after[name]==before[name]
        with b.dbopen() as cx:
            assert b.audit_verify(cx)["ok"]
        print(json.dumps({"status":"UNVERIFIED_TECHNICAL_OBSERVATION_ATTACHED",
            "caseId":case_id,"evidenceId":meta["id"],"revision":after_rev,
            "status":updated["status"],"clinicalUatPass":0}))
    newrev,newstate,newaud,newfiles=read_state()
    assert_state(newstate)
    print(json.dumps({"status":"TWO_ENVIRONMENT_CHECKS_LINKED_PENDING_REVIEW",
                      "revision":newrev,"auditEvents":newaud,"evidenceFiles":len(newfiles),
                      "clinicalUatPass":0,"primaryReady":False}))

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--commit-live",action="store_true")
    apply(ap.parse_args().commit_live)
