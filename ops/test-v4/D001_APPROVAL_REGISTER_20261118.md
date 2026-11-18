# D001 — Approved Canonical UAT-52 Definition Register

Recorded: 2026-11-18 UTC
Decision: **Option A approved by the project owner in the current conversation ("A aprobado")**

## Authorization and traceability

This record reflects a user-authorized approval of the *definitions and one-to-one mappings* for the selected 52-case UAT campaign, following the user's earlier approval of Option A for preparing the canonical definitions and eight source/Site label reconciliations. The second explicit "A aprobado" approves the final content identified below.

- Approval reference: CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c
- Definition SHA-256: 49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6
- Source candidate API SHA: 36e92aff1e63195c8146eeabd7abab5c784ee774 (**not** a verified live served SHA)
- Recorded decision provenance: user's explicit in-chat statement, not a signed external certificate or independently authenticated signer
- Prior Option B scope decision remains effective: 52 selected cases, 38 retained backlog cases
- 52 selected definitions: 48 application cases and 4 environmental checks
- Eight label differences reconciled in the review: three selected and five retained; source expected outcomes preserved
- Retained high-risk backlog: 15 cases, with separate residual-risk governance

## Artifact separation

- v4-uat52-canonical-proposal-20261118.json remains the original immutable review proposal.
- v4-uat52-label-review-20261118.json records the source/Site label differences.
- v4-uat52-canonical-approved-20261118.json holds the Site-compatible approved canonical52 object with approver text, reference, timestamp, definition hash and 52 definitions.
- v4-uat52-canonical-approval-receipt-20261118.json records the approval provenance, fixed scope, source hashes and explicit non-authorizations.
- v4-uat52-register-chat-approval.mjs validates all three pinned source files before creating the approved artifacts and refuses to overwrite existing files.
- v4-uat52-approved-isolated.test.py uses only disposable SQLite and synthetic fixtures to test importing an approved catalog.

The approved artifact does **not** directly mutate the shared Site database. The live Site backend currently lacks acceptance of the new definitionSha attribute. The independent backend patch, with a new fail-closed guard blocking silent demotion of an approved catalog, has to be reviewed and deployed to the nonclinical Site through an authorized release process before its admin API can persist this artifact.

## Approval does not grant clinical/release permissions

The following remain **unapproved/unverified** and must not be inferred from canonical catalog approval:

1. No current 52/52 clinical UAT PASS: all selected cases require real runs, exact served identities and independently verified evidence.
2. No D002 candidate replacement: the selected candidate, the currently served version and the privately integrated candidate have distinct identifiers.
3. No automatic PRIMARY_READY, deployment cutover, production promotion, firewall/security reconfiguration or bypass of environment gates.
4. No automatic downgrade, revocation or content change of this approved catalog. Such an operation requires a separately governed decision and a fresh approval reference.
5. No removal of the 38 retained backlog items or of the 15 high-risk residual concerns.
6. No modification of V3 or clinical data.

## Independent 2026-11-18 technical observations (not clinical UAT)

Read-only checks through the existing Nginx HTTPS entry point, resolving each hostname to localhost only for the network connection, reported correctly verified TLS certificates and the following results:

| Correct V4 hostname | Request | HTTP |
| --- | --- | --- |
| apiv4.167.86.92.207.nip.io | /api/v1/health | 200 |
| adminv4.167.86.92.207.nip.io | / | 307 |
| patientv4.167.86.92.207.nip.io | / | 200 |
| doctorv4.167.86.92.207.nip.io | / | 200 |
| providerv4.167.86.92.207.nip.io | / | 200 |
| transportproviderv4.167.86.92.207.nip.io | / | 200 |

The similarly named api-test/admin-test/patient-test/doctor-test/provider-test routes belong to a legacy Nginx configuration named carepoint-v2-test and must not be interpreted as V4 health checks. V3 local API and Admin entry endpoints also responded without any V3 change, but that is not a complete protected-snapshot SHA attestation.

Actual V4 public API release identity from local /api/v1/health and /api/v1/health/ready:

- Selected UAT candidate: 36e92aff1e63195c8146eeabd7abab5c784ee774
- Served release SHA: e8f29e5effe125c8304f76b2cb67858e4c8e0cdd
- Separately integrated technical candidate: afb3c8fac2b21a2c766f6de000c9de77a8fa7d8c (not approved as selected live replacement)

Therefore D002 still fails the exact-candidate identity gate even though the V4 HTTP/TLS availability checks were successful. None of these read-only probes is credited as a current accepted UAT PASS.

## Engineering verification and remaining acceptance

Synthetic tests verify the backend accepts the exact approved artifact through the authorization layer in an isolated SQLite workspace, creates an auditable record, rejects unauthorized/tampered updates, and preserves zero clinical UAT results. The candidate frontend also supports canonical references to both application cases and environment checks.

Remaining tasks: independent review/merge of the focused change branch, authorized deployment of the isolated nonclinical Site backend/frontend patch with rollback checks, browser acceptance with an authenticated administrator, import of the approved artifact through the proper API and audit verification, exact candidate release identity selection, and real UAT case evidence collection.

Do not represent a proposed or simulated 52/52 result as clinical acceptance.
