#!/usr/bin/env python3
"""Apply two explicitly approved owner choices to the nonclinical Site ledger.

This is a deliberately minimal and idempotent governance-only reconciliation:
1-B retains public Admin V4 access during isolated security patch preparation;
2-A uses dual-target, separately reviewed evidence for two environment UAT cases.

It cannot approve clinical UAT PASS, production release, PRIMARY_READY,
the existing D-002 deployed release identity verification, or the D-003 cutover.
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
BACKUPS=Path("/var/backups/cpv4-closeout")
BACKEND=SITE/"cpv4_backend.py"
TARGETS={
 "D-002": {
  "reference":"CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A",
  "expectedStatus":"PENDING_VERIFICATION",
  "expectedTitle":"Select actual deployed V4 release SHA for revalidation",
  "recommendation":(
   "Owner choice 2-A authorized: preserve all 52 approved definitions and "
   "collect separate, exact-SHA evidence for public V4 and selected private F3. "
   "For UAT-0001 require observations on public API :4400 and private F3 :18780; "
   "for UAT-0003 require six public HTTPS domains independently from private "
   "F3 served-frontend/authenticated client proofs. Bind by run ID and origin, "
   "reviewer independent of tester. This is scope binding only: D-002 remains "
   "PENDING_VERIFICATION, no clinical PASS or deploy authorization."
  ),
 },
 "D-003": {
  "reference":"CAREPOINT-V4-OWNER-20261118-PUBLIC-ADMIN-SECURITY-OPTION-B",
  "expectedStatus":"PENDING_MANUAL",
  "expectedTitle":"Formal PRIMARY_READY and production cutover",
  "recommendation":(
   "Owner choice 1-B authorized: leave public V4 Admin access/routes unchanged "
   "while preparing and validating an isolated patched Next.js Admin candidate. "
   "The current public Next.js 16.3.8 exposure remains an OPEN security risk, "
   "not an approved safe posture, permanent acceptance or approval to deploy. "
   "Do not change firewall/routing, merge to main, replace F3, or approve "
   "PRIMARY_READY without separate applicable checks and authorization."
  ),
 },
}
REPORT_DIR=Path("/opt/carepoint-v4/worktrees/v4-owner-decisions-20261118/ops/test-v4")
SOURCE_SHA={
 "f3UatWorksheet":"eb9ef819a9348ea65afc4ca861d6250ac5a685861a87f39f15f4cf67b9a620fe",
 "publicAdminRisk":"83f19511aa5e6edddfc8779dd4b2455e6c8299a12d708668ee37f7c06a18cbbe",
}
ACTOR="OWNER_CPV4_OPTIONS_1B_2A_20261118"
BACKEND_SHA="957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe"
EXPECTED_CANONICAL="49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6"

def sha(raw:bytes)->str:return hashlib.sha256(raw).hexdigest()

def receipt_bytes():
    path=REPORT_DIR/"V4_OWNER_CHOICE_1B_2A_20261118.json"
    raw=path.read_bytes()
    report=json.loads(raw)
    assert report["schema"]=="carepoint-v4-owner-choice-1b-2a-v1"
    assert report["choices"]=={"publicAdminSecurity":"B","dualEnvironmentUat":"A"}
    assert report["acceptedClinicalUatPass"]==0
    assert report["primaryReady"] is False
    assert report["publicAccessChangeAuthorized"] is False
    assert report["productionPatchDeploymentAuthorized"] is False
    assert report["sourceSha256"]==SOURCE_SHA
    return raw

def read():
    with sqlite3.connect("file:"+str(DB)+"?mode=ro",uri=True,timeout=5) as cx:
        rev,data=cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        state=json.loads(data)
        audit=cx.execute("SELECT count(*) FROM audit_events").fetchone()[0]
        files=cx.execute("SELECT id,target,sha256 FROM evidence_files").fetchall()
        assert cx.execute("PRAGMA quick_check").fetchone()[0]=="ok"
    return rev,state,audit,[tuple(r) for r in files]

def find(state,id):
    return next(row for row in state["decisions"] if row["id"]==id)

def preflight(state):
    assert state["canonical52"]["approved"] and len(state["canonical52"]["cases"])==52
    assert state["canonical52"]["definitionSha"]==EXPECTED_CANONICAL
    assert state["release"]["primaryReady"]=="BLOCKED"
    assert not any(x["status"]=="PASS" for x in state["uatCases"]+state["environmentChecks"])
    for k,v in TARGETS.items():
        row=find(state,k)
        assert row["title"]==v["expectedTitle"]
        assert row["status"]==v["expectedStatus"]
        assert row.get("reference","") in ("",v["reference"])
        assert row.get("recommendation","") in (v["recommendation"],"Bind all tests to served 40-char SHA","No cutover until signed approval")
    assert next(x for x in state["decisions"] if x["id"]=="D-001")["status"]=="APPROVED"

def backend():
    spec=importlib.util.spec_from_file_location("cpv4_owner_options_ledger",str(BACKEND))
    b=importlib.util.module_from_spec(spec)
    assert spec.loader
    spec.loader.exec_module(b)
    return b

def guarded_backup():
    backups=sorted(BACKUPS.glob("cpv4-closure-*.tar.gz"),key=lambda p:p.stat().st_mtime)
    assert backups
    with tarfile.open(backups[-1],"r:gz") as arc:
        m=json.load(arc.extractfile("manifest.json"))
        assert m["db_revision"]>=5 and m["audit_events"]>=8
    return backups[-1].name

def apply(commit:bool):
    raw=receipt_bytes()
    assert sha(BACKEND.read_bytes())==BACKEND_SHA
    assert os.readlink(SITE/"current")=="releases/20261118-canonical52-preview-v20"
    assert guarded_backup()
    rev,state,events,evidence=read()
    preflight(state)
    complete=set()
    for did,v in TARGETS.items():
        row=find(state,did)
        if row.get("reference")==v["reference"]:
            assert row["recommendation"]==v["recommendation"]
            assert len(row.get("evidenceIds",[]))==1
            eid=row["evidenceIds"][0]
            assert any(x[0]==eid and x[1]=="decisions|"+did and x[2]==sha(raw) for x in evidence)
            complete.add(did)
        else:
            assert not row.get("evidenceIds")
            assert not any(x[1]=="decisions|"+did for x in evidence)
    if len(complete)==2:
        print(json.dumps({"status":"ALREADY_RECORDED","revision":rev,"auditEvents":events,"clinicalUatPass":0}))
        return
    missing=[did for did in TARGETS if did not in complete]
    if not commit:
        print(json.dumps({"status":"DRY_RUN_PASS","revision":rev,
                          "decisionsToRecord":missing,"receiptSha256":sha(raw),
                          "publicAccessChanged":False,"clinicalUatPass":0}))
        return
    assert os.geteuid()==pwd.getpwnam("cpv4site").pw_uid
    b=backend()
    for did in missing:
        current_revision,current,before_audit,before_files=read()
        preflight(current)
        row=find(current,did)
        assert row.get("reference","")==""
        meta=b.add_evidence(ACTOR,"decisions|"+did,"Owner-choices-CarePoint-V4-1B-2A.json.txt",
                             "text/plain",raw,sha(raw),"admin")
        updated={**row,"reference":TARGETS[did]["reference"],
                 "recommendation":TARGETS[did]["recommendation"],
                 "evidenceIds":[meta["id"]]}
        result=b.record_save(ACTOR,"admin",{
            "collection":"decisions","id":did,
            "revision":current_revision,"value":updated})
        assert result["revision"]==current_revision+1
        nr,ns,na,nf=read()
        preflight(ns)
        assert nr==current_revision+1 and na==before_audit+2 and len(nf)==len(before_files)+1
        after=find(ns,did)
        assert after["status"]==row["status"]
        for collection in ("release","canonical52","uatCases","environmentChecks",
                           "areas","tasks","subtasks","risks","featureChecklist","deployments"):
            assert current[collection]==ns[collection],"Unexpected state mutation: "+collection
        with b.dbopen() as db:
            verification=b.audit_verify(db)
            assert verification["ok"] and verification["events"]==na
        print(json.dumps({"status":"CHOICE_DOCUMENTED",
                          "decision":did,"revision":nr,"evidenceSha256":sha(raw),
                          "evidenceId":meta["id"],"clinicalUatPass":0}))
    final_rev,final,final_audit,final_evidence=read()
    assert all(find(final,did)["reference"]==v["reference"] for did,v in TARGETS.items())
    print(json.dumps({"status":"OWNER_CHOICES_LOGGED_WITHOUT_RELEASE_PROMOTION",
                      "revision":final_rev,"auditEvents":final_audit,
                      "evidenceFiles":len(final_evidence),
                      "clinicalUatPass":0,"primaryReady":False}))

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--commit-live",action="store_true")
    apply(p.parse_args().commit_live)
