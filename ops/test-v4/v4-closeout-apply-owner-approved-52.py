#!/usr/bin/env python3
"""Controlled one-time import of the owner-approved canonical UAT-52 definitions.

This maintenance operation affects only the CarePoint-V4 closure workspace SQLite
database. It does not authenticate a browser user; the actor is explicitly
recorded as an owner-authorized maintenance operation in the server audit chain.
No clinical database, identity provider, V3 or V4 services are used.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import pwd
import sqlite3
import tarfile

APPROVAL_ROOT = pathlib.Path(__file__).resolve().parent
APPROVED_PATH = APPROVAL_ROOT / "v4-uat52-canonical-approved-20261118.json"
RECEIPT_PATH = APPROVAL_ROOT / "v4-uat52-canonical-approval-receipt-20261118.json"
BACKEND_PATH = pathlib.Path("/srv/cpv4-closeout/cpv4_backend.py")
DB_PATH = pathlib.Path("/var/lib/cpv4-closeout/closure.db")
SITE_SYMLINK = pathlib.Path("/srv/cpv4-closeout/current")
PREDEPLOY_BACKUP = pathlib.Path("/var/backups/cpv4-closeout/cpv4-closure-20261118T012420Z-c122cc72.tar.gz")
APPROVAL_SHA = "49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6"
BACKEND_SHA = "957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe"
BACKUP_SHA = "9a2c5ad0c7b24e6767d2b3cee45e775d16c96a339cd7c5b66f9084a531381b8a"
APPROVAL_REF = "CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c"
AUDIT_ACTOR = "D001_OWNER_AUTHORIZED_GATEWAY_MAINTENANCE_20261118"
EXPECTED_RELEASE = "releases/20261118-canonical52-preview-v20"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_state() -> tuple[int, dict]:
    with sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=4) as cx:
        revision, raw = cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        assert cx.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    return revision, json.loads(raw)


def validate_approval() -> dict:
    approved = json.loads(APPROVED_PATH.read_text(encoding="utf8"))
    receipt = json.loads(RECEIPT_PATH.read_text(encoding="utf8"))
    assert approved["approved"] is True
    assert approved["approvalReference"] == APPROVAL_REF
    assert approved["definitionSha"] == APPROVAL_SHA
    assert receipt["canonicalDefinitionSha256"] == APPROVAL_SHA
    assert receipt["reference"] == APPROVAL_REF
    assert receipt["status"] == "APPROVED_DEFINITIONS_ONLY"
    assert receipt["guardrails"]["clinicalUatPassAccepted"] == 0
    assert receipt["guardrails"]["primaryReady"] is False
    assert receipt["guardrails"]["productionDeploymentAuthorized"] is False
    cases = approved["cases"]
    assert len(cases) == 52 and len({c["id"] for c in cases}) == 52
    assert sum(c["route"] == "environmentChecks" for c in cases) == 4
    assert sum(c["route"] == "uatCases" for c in cases) == 48
    assert sha256(json.dumps(cases, separators=(",", ":"), ensure_ascii=False).encode()) == APPROVAL_SHA
    assert sha256(BACKEND_PATH.read_bytes()) == BACKEND_SHA
    assert SITE_SYMLINK.is_symlink() and os.readlink(SITE_SYMLINK) == EXPECTED_RELEASE
    assert sha256(PREDEPLOY_BACKUP.read_bytes()) == BACKUP_SHA
    with tarfile.open(PREDEPLOY_BACKUP, "r:gz") as archive:
        manifest = json.load(archive.extractfile("manifest.json"))
        assert manifest["db_revision"] == 1 and manifest["audit_events"] == 2
    return approved


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--commit-live", action="store_true", help="Apply the explicit owner-approved catalog once")
    args = parser.parse_args()
    approved = validate_approval()
    revision, before = read_state()
    assert not any(c["status"] == "PASS" for c in before["uatCases"] + before["environmentChecks"])
    if before["canonical52"].get("approved"):
        assert before["canonical52"]["definitionSha"] == APPROVAL_SHA
        assert before["canonical52"]["approvalReference"] == APPROVAL_REF
        print(json.dumps({"status": "ALREADY_APPROVED", "revision": revision, "cases": 52, "uat_pass": 0}))
        return
    assert revision == 1, "Concurrent workspace change: do not overwrite"
    assert before["canonical52"]["approved"] is False
    if not args.commit_live:
        print(json.dumps({"status": "DRY_RUN_PASS", "revision": revision, "cases": len(approved["cases"]), "clinical_uat_pass": 0}))
        return
    assert os.geteuid() == pwd.getpwnam("cpv4site").pw_uid, "Run only as the restricted Site service account"
    spec = importlib.util.spec_from_file_location("cpv4_approved_maintenance_backend", str(BACKEND_PATH))
    backend = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(backend)
    result = backend.record_save(
        AUDIT_ACTOR, "admin",
        {"collection": "canonical52", "id": "manifest", "revision": revision, "value": approved},
    )
    assert result["revision"] == 2
    after_revision, after = read_state()
    assert after_revision == 2
    assert after["canonical52"]["approved"] is True
    assert after["canonical52"]["definitionSha"] == APPROVAL_SHA
    assert after["canonical52"]["approvalReference"] == APPROVAL_REF
    for collection in ("areas", "tasks", "subtasks", "uatCases", "environmentChecks", "featureChecklist",
                       "risks", "decisions", "release", "deployments", "evidence"):
        assert before[collection] == after[collection], "Unexpected modification in " + collection
    assert all(c["status"] != "PASS" for c in after["uatCases"] + after["environmentChecks"])
    assert after["release"]["primaryReady"] == "BLOCKED"
    with backend.dbopen() as cx:
        verified = backend.audit_verify(cx)
        assert verified["ok"]
        count = cx.execute("SELECT count(*) FROM evidence_files").fetchone()[0]
        latest = cx.execute("SELECT action,actor,target FROM audit_events ORDER BY seq DESC LIMIT 1").fetchone()
        assert latest["actor"] == AUDIT_ACTOR
        assert latest["target"] == "canonical52|manifest"
        assert count == 0
    print(json.dumps({"status": "APPLIED_AND_AUDITED", "revision": after_revision, "cases": 52,
                      "definitionSha": APPROVAL_SHA, "audit_events": verified["events"],
                      "actor": AUDIT_ACTOR, "clinical_uat_pass": 0, "primary_ready": False}))


if __name__ == "__main__":
    main()
