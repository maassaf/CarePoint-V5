#!/usr/bin/env python3
"""Synchronize an already owner-approved D001 decision with the Site governance ledger.

This tool does not grant any clinical UAT PASS, evidence acceptance, PRIMARY_READY,
deployment authorization, or release readiness. It is idempotent, audit-logged,
and restricted to the nonclinical closeout SQLite workspace.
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

ROOT = Path(__file__).resolve().parent
APPROVED_FILE = ROOT / "v4-uat52-canonical-approved-20261118.json"
RECEIPT_FILE = ROOT / "v4-uat52-canonical-approval-receipt-20261118.json"
BACKEND = Path("/srv/cpv4-closeout/cpv4_backend.py")
DB = Path("/var/lib/cpv4-closeout/closure.db")
BACKUP_DIR = Path("/var/backups/cpv4-closeout")
REF = "CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c"
DEFINITION = "49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6"
ACTOR = "D001_OWNER_AUTHORIZED_GATEWAY_GOVERNANCE_SYNC_20261118"
EVIDENCE_NAME = "D001-canonical52-owner-approval-receipt.txt"
EXPECTED_BACKEND_SHA256 = "957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe"

DECISION_RECOMMENDATION = (
    "D001 approved by owner; canonical 52 definitions and four environment mappings "
    "registered under " + REF + ". The old 84/65/36 wording is a historical title, "
    "not a current test count. New clinical UAT remains 0/52, with independent "
    "tester/reviewer evidence and F3 runtime validation required before release."
)
RISK_MITIGATION = (
    "D001 non-approval condition resolved: the 52-case catalog was owner-approved "
    "and persisted with SHA-256 " + DEFINITION + ". This mitigation concerns only "
    "the definition governance gap; live UAT, 38 retained backlog cases, residual "
    "security risks, independent code review and release approvals remain open."
)

def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()

def state_ro():
    with sqlite3.connect("file:" + str(DB) + "?mode=ro", uri=True, timeout=4) as db:
        rev, raw = db.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        assert db.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        audit = db.execute("SELECT count(*) FROM audit_events").fetchone()[0]
        evidence = [dict(row) for row in db.execute(
            "SELECT id,sha256,name,target FROM evidence_files WHERE target='decisions|D-001'"
        )] if db.row_factory else [tuple(row) for row in db.execute(
            "SELECT id,sha256,name,target FROM evidence_files WHERE target='decisions|D-001'"
        )]
    return rev,json.loads(raw),audit,evidence

def find(rows,identifier):
    return next(x for x in rows if x["id"] == identifier)

def validate_static():
    approved = json.loads(APPROVED_FILE.read_text())
    receipt_raw = RECEIPT_FILE.read_bytes()
    receipt = json.loads(receipt_raw)
    assert approved["approved"] is True
    assert approved["definitionSha"] == DEFINITION
    assert receipt["reference"] == approved["approvalReference"] == REF
    assert receipt["canonicalDefinitionSha256"] == DEFINITION
    assert receipt["guardrails"]["clinicalUatPassAccepted"] == 0
    assert receipt["guardrails"]["primaryReady"] is False
    assert receipt["guardrails"]["productionDeploymentAuthorized"] is False
    assert sha(json.dumps(approved["cases"],ensure_ascii=False,separators=(",",":")).encode()) == DEFINITION
    assert len(approved["cases"]) == 52
    assert sha(BACKEND.read_bytes()) == EXPECTED_BACKEND_SHA256
    assert os.readlink("/srv/cpv4-closeout/current") == "releases/20261118-canonical52-preview-v20"
    backups = sorted(BACKUP_DIR.glob("cpv4-closure-*.tar.gz"),key=lambda p:p.stat().st_mtime)
    assert backups
    with tarfile.open(backups[-1], "r:gz") as archive:
        manifest=json.load(archive.extractfile("manifest.json"))
        assert manifest["db_revision"] in (2,3,4,5)
    return receipt_raw

def validate_current(rev, state):
    canonical=state["canonical52"]
    assert canonical["approved"] and canonical["definitionSha"]==DEFINITION
    assert canonical["approvalReference"] == REF
    assert len(canonical["cases"]) == 52
    assert state["release"]["primaryReady"] == "BLOCKED"
    assert not any(x["status"] == "PASS" for x in state["uatCases"] + state["environmentChecks"])
    decision=find(state["decisions"],"D-001")
    risk=find(state["risks"],"R-001")
    assert decision["status"] in ("PENDING_MANUAL","APPROVED")
    assert risk["status"] in ("OPEN","MITIGATED")
    assert decision.get("reference","") in ("",REF)
    assert rev >= 2
    return decision,risk

def backend_module():
    spec=importlib.util.spec_from_file_location("cpv4_live_d001_governance",str(BACKEND))
    assert spec and spec.loader
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def run(commit:bool):
    raw=validate_static()
    revision,state,audit_before,evidence_before=state_ro()
    decision,risk=validate_current(revision,state)
    complete=(decision["status"] == "APPROVED" and decision.get("reference") == REF
              and risk["status"] == "MITIGATED"
              and decision.get("evidenceIds"))
    if complete:
        print(json.dumps({"status":"ALREADY_RECONCILED","revision":revision,"auditEvents":audit_before,
                          "evidenceLinked":len(decision["evidenceIds"]),"clinicalUatPass":0}))
        return
    assert decision["status"] == "PENDING_MANUAL" and risk["status"] == "OPEN"
    assert decision.get("evidenceIds",[]) == []
    assert not evidence_before, "unexpected prior evidence upload requires operator review"
    if not commit:
        print(json.dumps({"status":"DRY_RUN_PASS","revision":revision,"approvalReference":REF,
                          "decisionStatusTarget":"APPROVED","riskStatusTarget":"MITIGATED",
                          "clinicalUatPass":0,"primaryReady":False}))
        return
    assert os.geteuid()==pwd.getpwnam("cpv4site").pw_uid,"run only as nonclinical Site service user"
    b=backend_module()
    metadata=b.add_evidence(ACTOR,"decisions|D-001",EVIDENCE_NAME,"text/plain",raw,sha(raw),"admin")
    decision_new={**decision,"status":"APPROVED","reference":REF,
                  "recommendation":DECISION_RECOMMENDATION,"evidenceIds":[metadata["id"]]}
    updated=b.record_save(ACTOR,"admin",{"collection":"decisions","id":"D-001",
                                            "revision":revision,"value":decision_new})
    assert updated["revision"] == revision+1
    risk_new={**risk,"status":"MITIGATED","mitigation":RISK_MITIGATION}
    updated=b.record_save(ACTOR,"admin",{"collection":"risks","id":"R-001",
                                            "revision":revision+1,"value":risk_new})
    assert updated["revision"] == revision+2
    after_rev,after,audit_after,evidence_after=state_ro()
    after_d,after_r=validate_current(after_rev,after)
    assert after_d["status"]=="APPROVED" and after_d["reference"]==REF
    assert after_r["status"]=="MITIGATED"
    assert after_d["evidenceIds"] == [metadata["id"]]
    assert len(evidence_after)==1 and len(raw)>0
    assert audit_after==audit_before+3
    for key in ("uatCases","environmentChecks","subtasks","tasks","areas","release",
                "canonical52","featureChecklist","deployments"):
        assert after[key]==state[key], "Unexpected mutation in "+key
    with b.dbopen() as cx:
        verified=b.audit_verify(cx)
        assert verified["ok"] and verified["events"]==audit_after
    print(json.dumps({"status":"RECONCILED_AND_AUDITED","revision":after_rev,
                      "decision":"D-001:APPROVED","risk":"R-001:MITIGATED",
                      "evidenceSha256":sha(raw),"evidenceId":metadata["id"],
                      "auditEvents":audit_after,"clinicalUatPass":0,"primaryReady":False}))

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--commit-live",action="store_true")
    args=p.parse_args()
    run(args.commit_live)
