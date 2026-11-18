# CarePoint-V4 — Owner Choices 1-B / 2-A and Dual-Target Technical Preflight

Date: 2026-11-18 UTC
Governance status: **OWNER_CHOICES_RECORDED, RELEASE_NOT_APPROVED**

## Owner decision 1-B — Public Admin security access

Keep the current public V4 Admin HTTPS access in place while a patched Next.js
candidate is prepared and validated separately. Do not change Nginx, firewall,
ports, public routes, V3, running V4 clinical containers, deploy credentials,
or production deployments under this authorization.

Important: public V4 Admin uses Next.js 16.3.8, within the vulnerable package
range, and a production-dependencies npm audit returned one critical, three
high and one moderate findings. The owner did **not** assert that the system is
secure, grant indefinite acceptance of the risk, waive verification, or
authorize rollout of an unreviewed integrated candidate.

Reference: CAREPOINT-V4-OWNER-20261118-PUBLIC-ADMIN-SECURITY-OPTION-B.
The decision was recorded as supporting evidence to the existing D-003 release
governance record. **D-003 remains PENDING_MANUAL**.

Source report SHA-256:
83f19511aa5e6edddfc8779dd4b2455e6c8299a12d708668ee37f7c06a18cbbe.

## Owner decision 2-A — Canonical UAT environment binding

Preserve the owner-approved canonical 52-case manifest and its definition
SHA-256 49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6.

For UAT-0001, collect separate, timestamped local health/readiness and exact
API SHA evidence for the existing public V4 port 4400 and private F3 port
18780. These are distinct runtime identities.

For UAT-0003, check the six public V4 HTTPS names independently of the private
F3 application entry points. The private F3 ports use loopback HTTP, not
public TLS. The private Next.js BUILD_ID is a build identifier, **not** proof of
a 40-character commit SHA.

Reference: CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A.
The decision was attached to existing D-002. **D-002 remains
PENDING_VERIFICATION** until the runtime evidence receives independent review.

The approved canonical definitions were **not altered**. The 38 residual
backlog cases are still tracked separately.

## Evidence captured (read-only)

Machine-readable report:
V4_DUAL_TARGET_EVIDENCE_PREFLIGHT_20261118.json

SHA-256:
5e4e845158f4fdfa8eab4a774f520ba4b52436f195d5fa86b2f6cfc5021387b9.

| Target | Checked | Observation |
| --- | --- | --- |
| V4 public API port 4400 | Health + readiness | 200; expected served SHA e8f29e5e... |
| Selected F3 private API port 18780 | Health + readiness | 200; expected served SHA f3c91943... |
| Public HTTPS | apiv4/adminv4/patientv4/doctorv4/providerv4/transportproviderv4 | 6 TLS-verified responses, HTTP 200/307/404 on root |
| Private F3 entry points | Admin/Patient/Doctor/Provider/Transport | 5 loopback HTTP responses |
| Private F3 Next.js build | Running Admin BUILD_ID | Build ID captured; not an accepted commit SHA |

Important: HTTPS was checked from the **same VPS using Nginx loopback
resolution**, not from independent networks. HTTP 404 at the API domain root
does not invalidate its functioning health endpoint, but it is not equivalent
to the six applications' end-to-end availability.

Evidence has been linked to environmentChecks UAT-0001 and UAT-0003 as
**NOT_VERIFIED**, with a separate immutable upload for each. No independent
tester or reviewer has signed the two observations; neither case has PASS.

## Site governance and data safety

D-002 and D-003 were updated using their original record IDs, preserving their
existing pending statuses. The separate option receipt was linked as immutable
evidence to each decision and verified through the append-only audit chain.

UAT-0001 and UAT-0003 now have technical observation evidence IDs, while
retaining their original statuses, labels, tester/reviewer/run fields and
canonical expected behavior. The operation was tested against an isolated
SQLite copy, and repeated executions were verified to be idempotent.

- Site SQLite workspace revision: **9**
- Chain-verified audit events: **16**
- Evidence files: **6**
- Clinical UAT accepted: **0/52**
- PRIMARY_READY: **BLOCKED**
- V3, public V4 Admin, V4 API, private F3 containers: unchanged by the choices
- Backup archive: cpv4-closure-20261118T041837Z-70c2803e.tar.gz, revision 9,
  six evidence records, verified by independent SQLite extraction and quick_check

## Reproduce / resume

Run the two scripts only under the protected, owner-authorized Site maintenance
procedure. Both default to **dry run**, and refuse changed backend releases,
unexpected evidence, changed canonical definitions or missing backups:

    python3 ops/test-v4/v4-apply-owner-options-20261118.py
    python3 ops/test-v4/v4-link-dual-target-evidence-20261118.py

The read-only preflight is:

    python3 ops/test-v4/v4-dual-target-preflight-20261118.py

The preflight intentionally refuses to overwrite an existing evidence run.

## Remaining gates

1. Produce a consistent, patched Next.js monorepo lockfile and validate with
   an isolated Node 22 npm ci, audit, typecheck, regression suite and browser
   verification. Current public exposure remains under 1-B, not mitigated.
2. Repeat external HTTPS checks from a separate network and obtain an
   independent review of both environment-target associations.
3. Perform authentic but synthetic clinical/role UAT journeys, preserving
   tester and reviewer separation, served SHA, run ID and evidence digests.
4. Keep all 52 clinical PASS cases and PRIMARY_READY blocked until all
   associated mandatory acceptance gates are satisfied.
