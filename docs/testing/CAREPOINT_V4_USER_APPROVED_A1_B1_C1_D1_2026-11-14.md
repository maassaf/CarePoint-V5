# CarePoint V4 — User-authorized policy decisions (A1 / B1 / C1 / D1)

**Approval recorded:** 2026-11-14.
**Source:** explicit user instruction in the CarePoint-V4 project conversation.
**Authority scope:** develop and validate isolated code changes and synthetic tests. This does **not** approve clinical/financial UAT, release promotion, production deployment, or PSP-specific settlement claims.

| Decision | User-selected policy | Policy-negative cases |
| --- | --- | --- |
| A1 — medical transport | Eligible GROUND/AIR self-accept and minimal preassignment allowlisted discovery DTO. Strict current role, licence, modality and atomic assignment. | TR-NEG-01/03/04/05 |
| B1 — dependent session refresh | Clear dependent context on token rotation; no silent SELF replay; require explicit newly validated dependent/SELF selection. | PAT-NEG-01/02 |
| C1 — dependent questionnaires | Restricted/read-only in dependent context; do not expose status/no-change/submission mutations before delegated-authority model. | PAT-NEG-06 |
| D1 — refunds | Durable capture-wide PENDING reservation before PSP request, strict idempotency, unknown provider status retained pending and manually verified. | FIN-NEG-01/02/03/04/08/09/13/14 |

**Not selected:** A2, B2, C2. **D2 not enabled:** provider-specific automated reconciliation is prohibited until an authenticated PSP refund lookup and webhook contract, status and idempotency semantics, signatures, amount/currency binding, rate limits, and terminal-state behavior have been verified. D1 remains the fallback if D2 is ever separately approved.

**Implementation branches:** `policy/v4-a1-transport-privacy-20261114`, `policy/v4-b1-dependent-refresh-20261114`, `policy/v4-c1-questionnaire-dependent-20261114`, `policy/v4-d1-refund-capacity-20261114`. Each branch is independently validated. The reference candidate `36e92aff1e63195c8146eeabd7abab5c784ee774` remains the exact-SHA clinical-UAT target until an authorized release review supersedes it.

**UAT guard:** approval removes the need to re-ask the business decision, **not** the requirement for authenticated role/HTTP/PostgreSQL/visual/PSP clinical evidence. The original 52 selected NOT_RUN and 38 negative cases (23 NOT_RUN; 15 BLOCKED_POLICY) retain their evidence-gated state until verified. No clinical case shall be automatically promoted to PASS by source tests or approvals. `PRIMARY_READY=false`.

**Environment boundary:** no mutation of V3, active V4, other services, production data, credentials, payment accounts, DNS or deployment configuration is authorized by this policy approval. No `.env` or secret values are included.
