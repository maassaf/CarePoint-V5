# Disposable clinical release acceptance

Bounded design approved by the user's continue instruction on 2026-10-14. Base development: 289a5d86283a6e67b59cda75d76eb9c15ecee57c.

The new independent CI workflow creates fresh PostgreSQL/Redis services, with no published ports, no live clone and no imported application credentials. The previous one-shot private HTTP runner remains untouched and is not invoked. Historical workflows, application deployments and release branches remain unchanged. Runtime evidence exposed a concurrent refund claim error; the branch now also includes the narrow production correction documented below.

The guard requires the exact repository, reviewed CI/development refs, full source identity, literal disposable database/Redis/API endpoints, all mock external providers and explicit confirmation. The scheduled financial gate and enforced privileged MFA are enabled only inside this job. Historical repository regression runs with its legacy gate OFF; the dedicated clinical tests run with it ON.

The runtime creates one synthetic patient, assigned and unrelated doctors with synthetic verified licenses, and four separate clinic visits. PostgreSQL booking triggers create real test invoices: zero-charge, unpaid, mock-payment, and concurrent-start fixtures. No receipts or settlement states are fabricated. Doctor tokens require enrollment plus TOTP; raw credentials/tokens are never printed or uploaded.

Acceptance has 27 mandatory named outcomes:22 exercise cases (authorization, MFA, financial clearance, idempotency, four simultaneous starts, one audit event, mock payment, concurrent refund and denial of post-refund start/write/finalize);4 recovery cases after API restart;1 restore case. Restore requires the API to be stopped, a private dump into a second literal disposable database, and equality of every public table's row count and SHA-256 of ordered canonical JSON rows, including audit and encrypted clinical rows.

Reports contain case names, outcome, source SHA and bounded error codes only. The artifact path includes only ci-results/clinical/*.json. Raw API/error logs, database dump and table snapshot are private temporary files outside that path. Any missing stage, case, source identity, failed assertion or upload prevents acceptance. Passing this harness does not approve UI wiring, emergency deferment, scheduled transport billing, deployment or activation on Entorno V4.

## Execution ledger

- Baseline: existing isolation/parser19/19 PASS on clean289a5d86.
- New boundary regression: red16 rejection assertions failed with empty policy; green17/17 PASS after implementation.
- Workflow YAML and all shell blocks parse correctly.
- Whole-branch independent review: one Important test-contract finding fixed. Actual refund response predicate RED rejected a valid pending duplicate; GREEN accepts PENDING/SUCCEEDED while retaining final settled retry, exact identity, one-row and refunded-invoice requirements. HTTP500/FAILED/UNKNOWN remain rejected.
- PostgreSQL clients pinned to16 to match disposable server16.
- Ruling: recovery claims persisted billing status and record/audit counts, not decrypted clinical readability — matches this bounded recovery scope; if that scope is insufficient, a separate authenticated read/decryption probe is still required.
- Runtime, backup/restore and artifact: pending actual execution; no functional PASS claimed yet.

- First run1079:17 clinical exercise cases PASS, stopped on the too-strict concurrent refund expectation. API log did not contain P2002. Corrected run1084 still stopped in the concurrent-refund case; it is not accepted. Added bounded per-case HTTP status/known state observations and a unique-constraint boolean to diagnose the exact boundary. No request/response body, URL identifiers, tokens or raw API logs enter the artifact. Sanitizer regression:3 RED ->3 GREEN.

- Build scope ruling: this backend-only lane builds contracts/identity/security/API and still runs the complete root npm test command with the legacy gate OFF. Admin/Flutter are outside this clinical lane and retain their separate release checks. This avoids rebuilding an unused Admin server on every diagnostic run.

## Refund claim race correction

The diagnostic run on2d230088 recorded one concurrent refund HTTP500 and one201SUCCEEDED. The actual refundPayment method's unique-key race was then reproduced deterministically: two creators both miss the initial lookup; the losing create raises P2002 before the PSP call. Five method-level boundary tests initially had2 failures/3 passes. The fix catches only P2002 at that create, reloads the winning key, validates the same payment intent, and returns that existing row. A different intent stays409; a missing winner or unrelated database error is rethrown. The winning call alone continues to PSP and settlement. No payment/refund amounts, permissions, settlement rules or financial-gate rollout flags changed.

After the fix, five race tests plus20 policy/sanitizer tests and five existing settlement contracts passed30/30. Full repository regression, live PostgreSQL HTTP concurrency and all recovery/restore outcomes remain pending a new exact-SHA CI run.
