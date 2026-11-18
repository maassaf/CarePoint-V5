"""Isolated acceptance tests for the CarePoint-V4 canonical 52 backend candidate.

No clinical services, live SQLite database, user secrets or production ports are used.
"""
import copy
import importlib.util
import json
import pathlib
import sqlite3
import tempfile
import unittest

TEST_ROOT = pathlib.Path(__file__).resolve().parent
CANDIDATE = pathlib.Path("/srv/cpv4-closeout/cpv4_backend_canonical52_candidate.py")
SEED = pathlib.Path("/srv/cpv4-closeout/current/assets/seed.js")
MANIFEST = TEST_ROOT / "v4-uat52-canonical-proposal-20261118.json"


def load_candidate():
    spec = importlib.util.spec_from_file_location("cpv4_backend_canonical52_candidate_test", CANDIDATE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Canonical52BackendTest(unittest.TestCase):
    def setUp(self):
        self.sandbox = tempfile.TemporaryDirectory(prefix="cpv4-canonical52-backend-test-")
        self.addCleanup(self.sandbox.cleanup)
        self.backend = load_candidate()
        self.backend.DATA = pathlib.Path(self.sandbox.name)
        self.backend.DB = self.backend.DATA / "closure.db"
        self.backend.FILES = self.backend.DATA / "evidence"
        raw = SEED.read_text(encoding="utf-8")
        self.seed = json.loads(raw[len("window.CAREPOINT_SEED="):].strip().rstrip(";"))
        self.manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        # Synthetic hash satisfies bootstrap fixture format only; no real credential.
        self.backend.init(seed_override=self.seed, bootstrap_hash="$6$synthetic$not-a-real-password-hash")

    def proposal(self):
        return {
            "status": "PROPOSED_AWAITING_APPROVAL",
            "approved": False,
            "approvedBy": "",
            "approvedAt": "",
            "definitionSha": self.manifest["definitionSha"],
            "cases": copy.deepcopy(self.manifest["cases"]),
        }

    def save(self, proposal, role="admin", revision=1):
        return self.backend.record_save(
            actor="synthetic-reviewer",
            role=role,
            request={"collection": "canonical52", "id": "manifest", "revision": revision, "value": proposal},
        )

    def assert_rejected(self, proposal, expected_status=422, role="admin"):
        with self.assertRaises(self.backend.StoreError) as ctx:
            self.save(proposal, role)
        self.assertEqual(ctx.exception.status, expected_status)
        with self.backend.dbopen() as cx:
            self.assertEqual(cx.execute("SELECT revision FROM workspace WHERE id=1").fetchone()[0], 1)

    def test_01_unapproved_52_proposal_roundtrip(self):
        updated = self.save(self.proposal())
        self.assertEqual(updated["revision"], 2)
        self.assertFalse(updated["record"]["approved"])
        with self.backend.dbopen() as cx:
            saved = json.loads(cx.execute("SELECT body FROM workspace WHERE id=1").fetchone()["body"])
            self.assertEqual(len(saved["canonical52"]["cases"]), 52)
            audit = self.backend.audit_verify(cx)
            self.assertTrue(audit["ok"])

    def test_02_unknown_mapped_case_rejected(self):
        candidate = self.proposal()
        candidate["cases"][0]["mappedCaseIds"] = ["DOES-NOT-EXIST"]
        self.assert_rejected(candidate)

    def test_03_duplicate_mapped_case_rejected(self):
        candidate = self.proposal()
        candidate["cases"][1]["mappedCaseIds"] = candidate["cases"][0]["mappedCaseIds"][:]
        self.assert_rejected(candidate)

    def test_04_tampered_hash_rejected(self):
        candidate = self.proposal()
        candidate["definitionSha"] = "f" * 64
        self.assert_rejected(candidate)

    def test_05_unapproved_manifest_requires_52_definitions(self):
        candidate = self.proposal()
        candidate["cases"].pop()
        self.assert_rejected(candidate)

    def test_06_editor_cannot_import_canonical_definitions(self):
        self.assert_rejected(self.proposal(), expected_status=403, role="editor")

    def test_07_manual_approval_requires_separate_reference(self):
        candidate = self.proposal()
        candidate["approved"] = True
        candidate["approvedBy"] = "synthetic-human-reviewer"
        self.assert_rejected(candidate)

    def test_08_synthetic_manual_approval_is_audited_but_not_live(self):
        self.save(self.proposal())
        approved = self.proposal()
        approved.update({"approved": True, "approvedBy": "synthetic-human-reviewer",
                         "approvalReference": "SYNTHETIC-NOT-ACTUAL-APPROVAL",
                         "approvedAt": "2026-11-18T01:00:00Z",
                         "status": "APPROVED_LOCAL_ATTESTATION"})
        updated = self.save(approved, revision=2)
        self.assertEqual(updated["revision"], 3)
        self.assertEqual(updated["record"]["approvedBy"], "synthetic-human-reviewer")
        with self.backend.dbopen() as cx:
            self.assertTrue(self.backend.audit_verify(cx)["ok"])

    def test_09_stale_revision_rejected_without_mutation(self):
        self.save(self.proposal())
        with self.assertRaises(self.backend.StoreError) as ctx:
            self.save(self.proposal(), revision=1)
        self.assertEqual(ctx.exception.status, 409)

    def test_10_invalid_expected_behavior_rejected(self):
        candidate = self.proposal()
        candidate["cases"][0]["expected"] = ""
        self.assert_rejected(candidate)


if __name__ == "__main__":
    unittest.main()
