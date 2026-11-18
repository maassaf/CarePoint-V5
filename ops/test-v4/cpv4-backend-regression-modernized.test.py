"""Isolated functional, authorization, concurrency and audit tests (synthetic data only)."""
# Adapted for add_evidence(..., role) introduced in the deployed closeout Site backend.

import hashlib
import json
import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory(prefix="cpv4test-") as root:
    os.environ["CPV4_DATA_DIR"] = root
    import cpv4_backend as b

    checks = []
    def ok(name, yes):
        assert yes, name
        checks.append(name)

    def reject(name, run, status=None):
        try:
            run()
        except b.StoreError as error:
            assert status is None or error.status == status, (name,error.status,error)
            checks.append(name)
        else:
            raise AssertionError(name+" did not reject")

    b.init(bootstrap_hash="$6$not-used$fixture-hash")
    snap = b.load_state()
    state = snap["state"]
    ok("Seed 11/58/172/84", (len(state["areas"]),len(state["tasks"]),len(state["subtasks"]),len(state["uatCases"])) == (11,58,172,84))
    ok("Empty current UAT remains unverified", all(c["status"]=="NOT_VERIFIED" for c in state["uatCases"]))
    ok("Canonical 52 remains not approved", not state["canonical52"]["approved"])
    ok("Initial revision", snap["revision"]==1)
    user = b.users_change("cpv4-admin","create",{"username":"synthetic-editor","password":"generatedsyntheticpassphrase-1234","role":"editor"})
    ok("Create editor", user["role"]=="editor")
    ok("PBKDF2 authentication", b.check_password("synthetic-editor","generatedsyntheticpassphrase-1234"))
    ok("Reject bad password", not b.check_password("synthetic-editor","not-correct"))
    reject("Reject viewer modification", lambda: b.record_save("synthetic-editor","viewer",{
        "collection":"subtasks","id":state["subtasks"][0]["id"],
        "revision":snap["revision"],"value":state["subtasks"][0]
    }),403)
    item = dict(state["subtasks"][0])
    item["progress"] = min(99, float(item["progress"])+1)
    result=b.record_save("synthetic-editor","editor",{
        "collection":"subtasks","id":item["id"],"revision":snap["revision"],"value":item
    })
    ok("Editor patch persisted", b.load_state()["state"]["subtasks"][0]["progress"]==item["progress"])
    ok("Revision increased", result["revision"]==2)
    reject("Concurrent modification rejected", lambda: b.record_save("synthetic-editor","editor",{
        "collection":"subtasks","id":item["id"],"revision":1,"value":item
    }),409)
    forged = dict(item)
    forged["title"] = "FORGED"
    reject("Immutable title rejected", lambda: b.record_save("synthetic-editor","editor",{
        "collection":"subtasks","id":item["id"],"revision":2,"value":forged
    }),403)
    reject("Editor cannot change release", lambda:b.record_save("synthetic-editor","editor",{
        "collection":"release","id":"settings","revision":2,"value":state["release"]
    }),403)
    case = dict(b.load_state()["state"]["uatCases"][0])
    case["status"] = "PASS"
    reject("UAT PASS cannot be forged", lambda:b.record_save("synthetic-editor","reviewer",{
        "collection":"uatCases","id":case["id"],"revision":2,"value":case
    }),422)
    raw=b"%PDF-1.4\nsynthetic-evidence\n%%EOF\n"
    digest=hashlib.sha256(raw).hexdigest()
    meta=b.add_evidence("synthetic-editor","subtasks|"+item["id"],"fixture.pdf","application/pdf",raw,digest,"editor")
    ok("Uploaded digest verified", meta["sha256"]==digest)
    received, name, mime = b.get_evidence(meta["id"])
    ok("Evidence download verified", received==raw and name=="fixture.pdf")
    reject("Reject checksum mismatch",lambda:b.add_evidence("synthetic-editor","subtasks|"+item["id"],"bad.pdf","application/pdf",raw,"0"*64,"editor"),422)
    reject("Reject dangerous extension",lambda:b.add_evidence("synthetic-editor","subtasks|"+item["id"],"secret.env","text/plain",b"safe",hashlib.sha256(b"safe").hexdigest(),"editor"),415)
    wrong = dict(b.load_state()["state"]["subtasks"][0])
    wrong["evidenceIds"]=[meta["id"]]
    wrong["verification"]="VERIFIED"
    wrong["reviewer"]="independent-reviewer"
    saved=b.record_save("synthetic-editor","editor",{
        "collection":"subtasks","id":item["id"],"revision":2,"value":wrong
    })
    ok("Evidence link + review stored", saved["revision"]==3)
    found=b.load_state()["state"]["subtasks"][0]
    ok("Evidence link remains",meta["id"] in found["evidenceIds"])
    reject("Cannot disable last admin",lambda:b.users_change("cpv4-admin","update",{
        "username":"cpv4-admin","role":"viewer","enabled":False
    }),409)
    with b.dbopen() as cx:
        verification=b.audit_verify(cx)
        ok("Audit chain verifies",verification["ok"] and verification["events"]>=5)
        try:
            cx.execute("UPDATE audit_events SET action='TAMPER' WHERE seq=1")
            raise AssertionError("Append-only trigger missing")
        except Exception as e:
            ok("Audit update rejected", "audit append-only" in str(e))
    print("TESTS PASSED:",len(checks))
    for check in checks:
        print("PASS:",check)
