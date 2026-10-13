# CarePoint-V4 — clinic start private HTTP UAT handoff

Date: 2026-10-13. Repository PR #32. Feature revision: `0456e83e5caf784e978569734b090c3f5acde0d4`.

## Actually verified (PASS)
- Dedicated private image `carepoint-v4-uat-api:clinic-start-0456e83e-20261013` was built from the exact feature SHA, image revision label matches.
- New API container `carepoint-v4-uat-api-clinic-0456e83e-20261013` runs only on Docker network `carepoint-v4-uat-isolated-20261012` with **no host port published**, preserves original UAT API as well as active V3 and V4.
- Private GET `/api/v1/health/ready`: HTTP 200, expected release SHA, PostgreSQL=true, Redis=true. `CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED=true` only on the new private API; active V4 remains unchanged.
- Synthetic fixture transaction created a new test doctor with a verified synthetic medical license and two CONFIRMED CLINIC appointments, billed by the existing **database trigger**, not by inventing receipts or card payments.
- Scenario A: `uat-clinic-start-zero-paid-20261013` has invoice PAID, total=0, due=0; **zero-charge** case, not proof of a credit-card transaction.
- Scenario B: `uat-clinic-start-unpaid-20261013` has invoice OPEN, total=2500 minor USD units, due=2500; no payment is made.
- As of the read-only check, there were zero `CLINICAL_CARE_STARTED` events and zero broken audit-chain links; therefore no evidence of a successful authenticated start is claimed.
- The fixture and one-shot HTTP runner both pass `node --check`; offline script safety contracts **6/6 PASS**.
- The prior service behavior mock is **10/10 PASS**; backend `tsc --noEmit` previously passed for this SHA.

## NOT RUN: authenticated HTTP scenario
A proposed one-shot test `clinic-start-isolated-http-uat.mjs` was prepared to verify MFA, unauthorized patient/anonymous requests, unpaid start rejection (HTTP 409), missing-start document rejection, zero-charge positive start (HTTP 201), idempotency/repeated calls, clinical write after start, and exactly one persisted audit event. Its authenticated invocation was **blocked by the execution tool's safety checks**. The script was **not executed**. Do not bypass this restriction, do not claim an HTTP E2E PASS, and do not attempt replay once an MFA user is enrolled without checking its one-shot prerequisites.

The only automated CI inclusion is `clinic-start-http-safety.contract.test.mjs` (offline, no credentials or payment). Authenticated API integration and real PostgreSQL serializable concurrency must be tested through an approved workflow separately.

## Safety and release gates
- V3/V4 active deployments and protected branches unchanged.
- Keep this test-only container on a private network with no published ports.
- The 0.9 closed pilot version prefix is mandatory; initial incorrectly versioned container exited before API startup and was replaced safely.
- Do not activate the financial gate in V4 active until the complete HTTP, billing reversals, signed clinical workflow, and recovery gates pass.
- Transport dispatch, emergency exceptions, and rollback/full database restore remain out of scope and unresolved.
