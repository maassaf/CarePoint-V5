"""Verify the user-approved 52-case artifact in a disposable Site SQLite workspace."""
import copy
import hashlib
import importlib.util
import json
import pathlib
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
APPROVED = HERE / "v4-uat52-canonical-approved-20261118.json"
RECEIPT = HERE / "v4-uat52-canonical-approval-receipt-20261118.json"
BACKEND = pathlib.Path("/srv/cpv4-closeout/cpv4_backend_canonical52_candidate.py")
SEED = pathlib.Path("/srv/cpv4-closeout/current/assets/seed.js")


class ApprovedCanonicalIsolatedTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="cpv4-canonical-approved-test-")
        self.addCleanup(self.temp.cleanup)
        spec = importlib.util.spec_from_file_location("cpv4_approved_isolation", BACKEND)
        self.backend = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.backend)
        self.backend.DATA = pathlib.Path(self.temp.name)
        self.backend.DB = self.backend.DATA / "closure.db"
        self.backend.FILES = self.backend.DATA / "evidence"
        raw = SEED.read_text()
        self.seed = json.loads(raw[len("window.CAREPOINT_SEED="):].strip().rstrip(";"))
        self.approved = json.loads(APPROVED.read_text())
        self.receipt = json.loads(RECEIPT.read_text())
        self.backend.init(seed_override=self.seed, bootstrap_hash="$6$synthetic$not-real-auth")

    def save(self, candidate, role="admin", revision=1):
        return self.backend.record_save(
            "synthetic-operator", role,
            {"collection": "canonical52", "id": "manifest", "revision": revision, "value": candidate}
        )

    def test_approval_record_is_bound_to_exact_definition(self):
        self.assertTrue(self.approved["approved"])
        self.assertEqual(self.receipt["reference"], self.approved["approvalReference"])
        self.assertEqual(self.receipt["canonicalDefinitionSha256"], self.approved["definitionSha"])
        digest = hashlib.sha256(json.dumps(self.approved["cases"], separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(digest, self.approved["definitionSha"])
        self.assertEqual(len(self.approved["cases"]), 52)
        self.assertEqual(sum(c["route"] == "environmentChecks" for c in self.approved["cases"]), 4)
        self.assertFalse(self.receipt["guardrails"]["releaseAuthorized"])
        self.assertFalse(self.receipt["guardrails"]["primaryReady"])

    def test_approved_import_is_audited_in_isolated_database(self):
        result = self.save(self.approved)
        self.assertEqual(result["revision"], 2)
        stored = self.backend.load_state()
        self.assertTrue(stored["state"]["canonical52"]["approved"])
        self.assertEqual(stored["state"]["canonical52"]["definitionSha"], self.approved["definitionSha"])
        self.assertEqual(sum(c["status"] == "PASS" for c in stored["state"]["uatCases"]), 0)
        self.assertEqual(sum(c["status"] == "PASS" for c in stored["state"]["environmentChecks"]), 0)
        self.assertNotEqual(stored["state"]["release"]["primaryReady"], "APPROVED")
        with self.backend.dbopen() as cx:
            self.assertTrue(self.backend.audit_verify(cx)["ok"])

    def test_nonadmin_cannot_import_approved_catalog(self):
        with self.assertRaises(self.backend.StoreError) as caught:
            self.save(self.approved, role="editor")
        self.assertEqual(caught.exception.status, 403)

    def test_tampered_approved_catalog_is_denied(self):
        bad = copy.deepcopy(self.approved)
        bad["cases"][0]["expected"] += " (tampered)"
        with self.assertRaises(self.backend.StoreError) as caught:
            self.save(bad)
        self.assertEqual(caught.exception.status, 422)

    def test_approved_definition_change_demands_fresh_reference(self):
        self.save(self.approved)
        changed = copy.deepcopy(self.approved)
        changed["cases"][0]["expected"] += " updated in isolated fixture"
        changed["definitionSha"] = hashlib.sha256(json.dumps(changed["cases"], separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        with self.assertRaises(self.backend.StoreError) as caught:
            self.save(changed, revision=2)
        self.assertEqual(caught.exception.status, 422)

    def test_unapproved_proposal_does_not_override_real_approval(self):
        self.save(self.approved)
        replaced = copy.deepcopy(self.approved)
        replaced["approved"] = False
        replaced["status"] = "PROPOSED_AWAITING_APPROVAL"
        # This reveals the current backend permits downgrading an approved definition.
        # A safe production fix must be reviewed before any live deployment.
        with self.assertRaises(self.backend.StoreError):
            self.save(replaced, revision=2)


if __name__ == "__main__":
    unittest.main()
