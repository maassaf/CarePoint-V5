# D002 — Selected F3 Private UAT Execution Target Reconciliation

Date: 2026-11-18 UTC
Status: **PRIVATE CANDIDATE SHA VERIFIED / CLINICAL UAT NOT EXECUTED**

## Previously authorized scope

The project owner explicitly approved **D002 Option A** on 2026-11-17: select candidate F3 and deploy/test it **exclusively in a separate private UAT environment**, without changing the existing V3 or public V4 installations. This authorization is not a production cutover approval.

User-selected, privately served F3 SHA:

    f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e

The earlier Option B UAT execution plan was generated against a separate **planning baseline** (36e92aff1e63195c8146eeabd7abab5c784ee774). That SHA is not the user's later selected D002 execution target. The public V4 API currently serves e8f29e5effe125c8304f76b2cb67858e4c8e0cdd; a newer integrated private candidate afb3c8fac2b21a2c766f6de000c9de77a8fa7d8c is technically reviewed but is not approved to replace selected F3.

## Relationship to the approved D001 definitions

The independently approved canonical 52 definitions remain at SHA-256:

    49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6

Approval reference:

    CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c

Definition provenance: branch work/v4-canonical52-focused-20261118 in Forgejo. The execution target addendum **does not mutate, rehash, reorder, renumber or silently reapprove those case definitions**. It matches all 52 selected IDs, including 48 application and four environment cases, and excludes the 38 retained backlog cases.

The included D002_SELECTED_F3_TARGET_20261118.json records each immutable selected case, expected behavior, exact private execution target, zero current accepted results and immutable SHA-256 digests for all five sources. It is a planning/verification artifact, not proof that cases were actually run.

## Read-only technical evidence observed

- F3 private API on loopback port 18780 returned HTTP 200 with exactly the selected F3 runtime SHA.
- A secondary private F3 API on port 18786 also returned HTTP 200 with the exact selected F3 SHA.
- Admin 18781 (/login): HTTP 200.
- Flutter frontends: Patient 18782, Doctor 18783, Provider 18784 and Transport Provider 18785 — HTTP 200 on their root paths.
- Private integrated non-selected API on 18788 returned HTTP 200 with integrated SHA afb3c8fa; it has not replaced selected F3.
- Public V4 API on 4400 continues serving e8f29e5e.
- Existing source attestation records 37/37 synthetic/private HTTP integration checks as passed. These historical engineering checks are not relabeled clinical UAT PASS here.
- The correct public V4 domains apiv4, adminv4, patientv4, doctorv4, providerv4 and transportproviderv4 responded over valid HTTPS in separate read-only checks; legacy api-test/admin-test routes are V2 Nginx configuration and cannot be used as V4 availability evidence.

## Fail-closed independent gates

Current accepted clinical UAT cases: **0/52**. Not yet satisfied:

1. Authenticated, actual browser-based clinical UAT with independent tester and reviewer, exact served component identities, synthetic datasets and linked integrity-checked evidence.
2. Independent code review and security acceptance (the selected F3 report records security as BLOCKED and code review PENDING).
3. Correct handling of the 38 retained backlog cases and 15 high-risk residual cases.
4. Full release checks and separately authorized promotion/cutover to public V4; V3 must remain untouched.
5. D001-approved Site catalog import via the corrected nonclinical Site backend and frontend, followed by audit verification.

The private target may support additional bounded *nonclinical technical checks* immediately without changing public services. No UAT PASS, PRIMARY_READY, automatic candidate substitution or production deployment is authorized by this document.

## Regeneration and tests

After merging the prerequisite D001 approval branch, the new Node test can find the approved catalog in ops/test-v4. During isolated branch development, provide the path explicitly as CPV4_APPROVED_MANIFEST; this test-only variable is not a secret, is not required for production, and must not be placed in a .env file.

Run:

    node --test ops/test-v4/v4-d002-f3-target-reconcile.test.mjs

Regenerate D002_SELECTED_F3_TARGET_20261118.json using v4-d002-f3-target-reconcile.mjs with the exact approved catalog, original Option B plan, selected F3 attestation, private-rich F3 attestation and integrated-review snapshot. The generator refuses output overwrites, rejects altered case IDs or unexpected served SHAs, and leaves the live Site/database untouched.
