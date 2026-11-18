# CarePoint-V4 Closeout Site — Controlled V20 Deployment Report

Date: 2026-11-18 UTC
Scope: **Only the standalone CarePoint-V4 technical/UAT closeout Site**, not clinical V3 or V4.

## Authorization and result

The project owner approved **Option A** to deploy the closeout Site changes, protect the existing state with a consistent backup, preserve rollback capability, register the already approved 52-case canonical definitions, and verify integrity and audit records.

**Result: DEPLOYED_AND_CATALOG_APPROVAL_AUDITED.** The public Site is now served from the existing HTTPS entry point at https://cpv4.167.86.92.207.nip.io using the isolated V20 release. This authorization did not approve any live clinical UAT PASS, clinical production cutover, selected-F3 candidate replacement, or PRIMARY_READY.

## Before / after

| Control | Before | After |
| --- | --- | --- |
| Site frontend | 20261118-integrated-review-v19 | 20261118-canonical52-preview-v20 |
| Backend SHA-256 | 16b00697ebfbfa64cc9322f6cba2b16a72558d6efddaaeefba2126afa7190e9f | 957f578600e754075cf301c5acd445c46428606ac70d91ac522525d720357efe |
| SQLite revision | 1 | 2 |
| Canonical definitions | NOT_APPROVED | APPROVED_LOCAL_ATTESTATION, 52 unique cases |
| Canonical approved definition SHA-256 | — | 49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6 |
| Audit events | 2 | 3 |
| New evidence objects | 0 | 0 |
| Current clinical UAT PASS | 0/52 | 0/52 |
| PRIMARY_READY | BLOCKED | BLOCKED |

Canonical approval reference: CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c.

The approved set contains 48 application cases and 4 environment cases. The 38 excluded backlog cases remain out of the scope of the canonical 52 campaign; their residual risks were not waived.

The approval is bound to the user's explicit in-chat decision. It is **not** independently digitally signed. The maintenance import uses the clearly named audit actor D001_OWNER_AUTHORIZED_GATEWAY_MAINTENANCE_20261118; it does not pretend to be an authenticated browser session.

The backend stores JSON keys in a canonical sorted order. SHA-256 validation must normalize each case into the specified field order: id, label, mappedCaseIds, route, expected. That normalized digest matches the approved reference exactly. Hashing the stored JSON objects without this normalization produces a different digest even though the values are identical.

## Backups and recovery

Before the code change, an isolated, consistent SQLite-plus-evidence backup was generated with the existing nonclinical Site backup unit. The SHA-256 and restore-integrity checks passed, and the backup contained revision 1 with two audit events.

After successful import, a second backup was generated and verified by extraction to an isolated temporary SQLite file, SHA-256 comparison and SQLite PRAGMA quick_check. The second backup contains revision 2 and three audit events. Both archives are stored under root/restricted Site backup storage at /var/backups/cpv4-closeout, with mode 0600. Existing backups were not deleted.

An additional root-restricted copy of the previous Site backend and release symlink target was saved under the same backup root before activation. The runtime cutover used an atomic backend file replace and an atomic release symlink swap. The systemd closeout Site service was restarted and verified healthy. In case of failure before acceptance, an automatic code rollback was prepared.

**Do not restore only the old backend after the catalog has been registered without an approved coordination plan:** the live database now legitimately contains a new approved definition and audit event. Full rollback/recovery should preserve the audit trail and avoid discarding concurrent updates.

No independent encrypted off-VPS backup was established by this operation; that remains a separate open reliability requirement.

## Tests executed

- 25/25 JavaScript tests for selected/canonical mapping, environment counting and evidence gating.
- 10/10 Python tests of the isolated candidate backend's validation, permissions, integrity, concurrency and audit.
- 6/6 Python tests for the approved manifest imported into a disposable SQLite workspace.
- 21/21 synthetic authenticated HTTP integration tests using the deployed backend and current V20 frontend assets (login, secure cookies, admin/viewer role checks, CSRF header and revision conflicts, protected assets, audit).
- 23/23 role-aware SQLite backend regression checks executed using a **separate adapted copy** of the older test-backend.py. The previous historical script lacked the newly required add_evidence role argument; it was not modified in place. The corrected test fixture is versioned as cpv4-backend-regression-modernized.test.py.
- Public Site HTTPS health 200; login 200; anonymous root 303; anonymous state and audit APIs 401; TLS certificates verified.
- Live SQLite PRAGMA quick_check and backend audit hash chain PASS after the owner-authorized import.
- A repeat import reports ALREADY_APPROVED without incrementing the revision or appending duplicate audit events.
- Current API/V3 endpoints and private D002 F3 identity checked read-only; no changes made to those services.

**Limitation:** actual interactive browser acceptance in the public Site under a real user session has not yet been performed after the restart. A signed-out browser may need to log in again. Synthetic tests do not replace clinical UAT acceptance.

## Current progress semantics

The dashboard's historical estimate remains approximately **57.07%** (shown as 57.1%) because no engineering task progress has been independently reviewed and linked to new evidence. The Site's current evidence-accredited progress remains **0.0%** and clinical UAT is **0/52 PASS**. Canonical catalog approval is a separate completed governance milestone.

## Audit artifact and next gates

- Machine-readable verified result: SITE_CLOSEOUT_V20_DEPLOYMENT_20261118.json.
- One-time import script: v4-closeout-apply-owner-approved-52.py. The script requires an explicit --commit-live flag, the exact backend/Site identities, verified backup, approved definition SHA, service account and revision guard. Repeat execution is idempotent.
- Other original reconciliation evidence and safety regression tests remain in this focused Forgejo branch; main and protected clinical environments were not merged or changed.

Next independent gates: authenticated browser UAT of the closeout Site; independent code review for a possible merge into main; 52 real clinical UAT runs on the approved isolated F3 test candidate using synthetic data and separate tester/reviewer evidence; release-risk and security acceptance; additional independent off-host backup and restoration drill; and separate owner authorization before clinical release/cutover.
