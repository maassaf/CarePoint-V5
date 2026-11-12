# CarePoint-V4 — exact served API SHA preflight before 52-case UAT

**Date:** 2026-11-13. **State:** REAL DEPLOYMENT MISMATCH / UAT BLOCKED.

## Verified read-only evidence

The existing V4 API on V4 loopback (127.0.0.1:4400) reports runtime SHA
e8f29e5effe125c8304f76b2cb67858e4c8e0cdd.
The risk-prioritized 52-case revalidation manifest was selected at candidate
57b5b667109e2972e59be18657b5996edf639ea4.
They differ. A real read-only preflight exited 1 and returned
V4_UAT52_PRECHECK_BLOCKED CANDIDATE_SHA_MISMATCH with only safe hexadecimal SHAs.
This is the required fail-closed behavior, not a UAT failure.

## Controls

- Each run needs a new explicit full 40-character expected candidate SHA.
  The manifest SHA is the selection snapshot, NOT a self-attested future SHA.
- Explicit opt-in CAREPOINT_V4_UAT52_PREFLIGHT=1 is mandatory.
- Only local V4 on 127.0.0.1:4400, never V3 or external services.
- GET /api/v1/health first; exact SHA required before GET /api/v1/health/ready.
  No mutation, authentication, redirects or sensitive-response body reads.
- The script rejects missing/malformed SHA, wrong endpoint or port, non-200,
  stale served SHA, and any failure.
- Passing this gate would attest API identity/readiness only. Frontend SHA,
  clinical roles, consent, UAT, screenshots and all 52 case evidences remain
  separate unperformed requirements.
- Seven Node contract tests passed: strict opt-in and target, SHA matching,
  mismatch denial, missing identity and failure status handling.

Read-only invocation using Node 22, after verifying the intended candidate:

    CAREPOINT_V4_UAT52_PREFLIGHT=1 node ops/test-v4/v4-uat52-exact-sha-preflight.mjs FULL40CHARCANDIDATESHA

**Current outcome:** BLOCKED due to the old served SHA. Do not replace the
existing V4 deployment as a shortcut. Use an independently isolated synthetic
V4 environment for the exact selected candidate before running UAT.

Historical 90-case PASS records remain preserved; 52 new candidate PASS=0,
separate negative acceptance=NOT_RUN/BLOCKED_POLICY; PRIMARY_READY=NOT_ESTABLISHED.
The protected refs, V3 and running V4 services remain unchanged.

## Read-only deployed container revision labels (2026-11-13 checkpoint)

These revision labels and running-state flags were retrieved without reading
container environment variables, credentials or application databases:

| Deployed V4 container(s) | Revision label |
| --- | --- |
| carepoint-v4-test-api-1 | e8f29e5effe125c8304f76b2cb67858e4c8e0cdd |
| carepoint-v4-test-admin-1 | 953dc805d97d67510a9759d2ad9410497ff08124 |
| carepoint-v4-test-patient-web-1 | 2a3e0e9dd90f8c96684d3de4487f8e87b0a09228 |
| carepoint-v4-test-doctor-web-1 | 2a3e0e9dd90f8c96684d3de4487f8e87b0a09228 |
| carepoint-v4-test-provider-web-1 | 953dc805d97d67510a9759d2ad9410497ff08124 |
| carepoint-v4-test-transport-provider-web-1 | 953dc805d97d67510a9759d2ad9410497ff08124 |

All were running when checked. These are container build-provenance labels,
not proof of an exact JavaScript bundle returned over HTTPS or a user session.
A candidate-aligned UAT must attest each served frontend and backend build,
not merely the API health endpoint. Existing V3/V4 deployments remain unchanged.
