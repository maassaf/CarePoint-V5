#!/usr/bin/env python3
"""Attach an immutable engineering test report to a Site subtask without UAT credit.

One-time owner-authorized maintenance action. It links evidence to the backend
CI regression task while keeping NOT_VERIFIED / HISTORICAL_ONLY and existing
progress intact. No clinical database or application is changed.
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

HERE=Path(__file__).resolve().parent
REPORT=HERE/"SITE_ENGINEERING_REGRESSION_20261118.json"
BACKEND=Path("/srv/cpv4-closeout/cpv4_backend.py")
DB=Path("/var/lib/cpv4-closeout/closure.db")
BACKUPS=Path("/var/backups/cpv4-closeout")
TARGET_ID="backend:BAC-07.02"
TARGET="subtasks|"+TARGET_ID
ACTOR="ENGINEERING_EVIDENCE_OWNER_AUTHORIZED_MAINTENANCE_20261118"
NAME="CarePoint-V4-technical-regression-85of85.txt"
EXPECTED_SHA="61e6b99fe20f424bc489d9bff10a2d715bfefffeec1bed3d1f0c8c17d8b6c731"
EXPECTED_BACKEND_SHA="957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe"
REF="CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c"

def sha(raw:bytes)->str:
 return hashlib.sha256(raw).hexdigest()

def snapshot():
 with sqlite3.connect("file:"+str(DB)+"?mode=ro",uri=True,timeout=4) as cx:
  r,body=cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
  state=json.loads(body)
  assert cx.execute("PRAGMA quick_check").fetchone()[0]=="ok"
  count=cx.execute("SELECT count(*) FROM audit_events").fetchone()[0]
  evidence=[dict(x) for x in cx.execute(
    "SELECT id,sha256,name FROM evidence_files WHERE target=?",(TARGET,)
  )] if cx.row_factory else [tuple(x) for x in cx.execute(
    "SELECT id,sha256,name FROM evidence_files WHERE target=?",(TARGET,)
  )]
  evidence_count=cx.execute("SELECT count(*) FROM evidence_files").fetchone()[0]
 return r,state,count,evidence,evidence_count

def assert_report():
 raw=REPORT.read_bytes()
 assert sha(raw)==EXPECTED_SHA
 report=json.loads(raw)
 assert report["status"]=="ENGINEERING_TESTS_PASS_PENDING_INDEPENDENT_REVIEW"
 assert report["targetSubtask"]==TARGET_ID
 assert report["testsPassed"]==85 and report["testsFailed"]==0
 assert sum(test["passCount"] for test in report["tests"])==85
 assert all(test["result"]=="PASS" and test["passCount"]==test["testCount"] for test in report["tests"])
 assert report["limitations"]["independentReviewer"] is None
 assert report["limitations"]["siteSubtaskVerification"]=="NOT_VERIFIED"
 assert report["limitations"]["clinicalUatPassCredited"]==0
 assert report["limitations"]["autoProgressIncrement"] is False
 assert report["siteBackendSha256"]==sha(BACKEND.read_bytes())==EXPECTED_BACKEND_SHA
 assert report["siteAppSha256"]==sha(Path("/srv/cpv4-closeout/current/assets/app.js").read_bytes())
 assert os.readlink("/srv/cpv4-closeout/current")=="releases/20261118-canonical52-preview-v20"
 return raw

def assert_state(revision,state):
 assert revision>=4
 assert state["canonical52"]["approved"]
 assert state["canonical52"]["approvalReference"]==REF
 assert state["release"]["primaryReady"]=="BLOCKED"
 assert not any(case["status"]=="PASS" for case in state["uatCases"]+state["environmentChecks"])
 d=next(row for row in state["subtasks"] if row["id"]==TARGET_ID)
 assert d["status"]=="IN_PROGRESS"
 assert d["verification"] in ("HISTORICAL_ONLY","NOT_VERIFIED")
 return d

def assert_backup():
 p=sorted(BACKUPS.glob("cpv4-closure-*.tar.gz"),key=lambda x:x.stat().st_mtime)[-1]
 assert p.stat().st_mode&0o077==0
 with tarfile.open(p,"r:gz") as arc:
  metadata=json.load(arc.extractfile("manifest.json"))
  assert metadata["db_revision"]>=4 and metadata["audit_events"]>=6
 return p.name

def module():
 spec=importlib.util.spec_from_file_location("cpv4_engineering_evidence_backend",str(BACKEND))
 b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
 return b

def run(commit):
 raw=assert_report()
 backup=assert_backup()
 revision,before,events,found,total=snapshot()
 item=assert_state(revision,before)
 if item["evidenceIds"]:
  assert len(item["evidenceIds"])==1
  assert len(found)==1 and found[0][1]==EXPECTED_SHA and found[0][0]==item["evidenceIds"][0]
  print(json.dumps({"status":"ALREADY_LINKED","revision":revision,
                    "evidenceId":item["evidenceIds"][0],"clinicalUatPass":0}))
  return
 assert revision==4,"Concurrent review or edit: do not overwrite"
 assert events==6 and total==1 and not found
 if not commit:
  print(json.dumps({"status":"DRY_RUN_PASS","subtask":TARGET_ID,
                    "reportSha256":EXPECTED_SHA,"snapshot":backup,
                    "verificationPreserved":item["verification"],
                    "clinicalUatPass":0}))
  return
 assert os.geteuid()==pwd.getpwnam("cpv4site").pw_uid,"Site service account required"
 b=module()
 meta=b.add_evidence(ACTOR,TARGET,NAME,"text/plain",raw,EXPECTED_SHA,"admin")
 proposed={**item,"evidenceIds":[meta["id"]]}
 result=b.record_save(ACTOR,"admin",{
   "collection":"subtasks","id":TARGET_ID,"revision":revision,"value":proposed,
 })
 assert result["revision"]==revision+1
 after_revision,after,after_events,after_found,after_total=snapshot()
 linked=assert_state(after_revision,after)
 assert linked["evidenceIds"]==[meta["id"]]
 assert after_revision==revision+1 and after_events==events+2 and after_total==total+1
 assert linked["verification"]==item["verification"]
 assert linked["progress"]==item["progress"]
 assert linked["status"]==item["status"]
 assert after["canonical52"]==before["canonical52"]
 for key in ("uatCases","environmentChecks","release","areas","tasks","decisions","risks","featureChecklist"):
  assert after[key]==before[key],"Unexpected mutation in "+key
 with b.dbopen() as cx:
  verified=b.audit_verify(cx)
  assert verified["ok"] and verified["events"]==after_events
 print(json.dumps({"status":"TECHNICAL_EVIDENCE_LINKED_PENDING_REVIEW",
                  "revision":after_revision,"subtask":TARGET_ID,
                  "evidenceId":meta["id"],"sha256":meta["sha256"],
                  "reviewState":linked["verification"],"clinicalUatPass":0,
                  "auditEvents":after_events,"progressUnchanged":True}))

if __name__=="__main__":
 parser=argparse.ArgumentParser()
 parser.add_argument("--commit-live",action="store_true")
 args=parser.parse_args()
 run(args.commit_live)
