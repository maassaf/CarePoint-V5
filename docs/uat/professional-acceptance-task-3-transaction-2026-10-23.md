# CarePoint V4 — Task 3: atomic professional decision evidence

**Date:** 2026-10-23 (Asia/Beirut)
**Scope:** isolated `feature/v4-professional-acceptance` worktree, derived from `v4/development`.
**Do not deploy:** this is not the V4 production/test rollout; no V3, `main`, or deployed V4 files are changed.

## Implemented in the isolated branch

- Serializable transaction core: row locks, assigned active provider validation and service-provider binding, conditional update, unique immutable decision event, audit inside the same transaction.
- `ACCEPTED` preserves clinical appointment status; `DECLINED` immediately cancels the booking and releases positive slot inventory exactly once.
- Retry identity is checked against the original event before any new mutation; replays return the original event, status and number of compensation jobs.
- Finance-specific outbox legs are created only for succeeded card captures still outstanding and approved insurer authorizations. A fully refunded charge does not create a new job. The 100% insurance/zero-copay case creates no card charge.
- Unmatched captured invoice funds are not marked as refunded: they create an explicit `UNMATCHED_FINANCIAL_EXPOSURE` exception job in `FAILED` state with `UNMATCHED_CAPTURED_FUNDS`.
- Approved insurance with unknown amount records a `FAILED` authorization job (`AUTH_AMOUNT_UNKNOWN`) rather than fabricating an amount.
- Transaction wrapper retries `P2034` at most three times (a new serializable transaction per attempt), maps `P2002` to HTTP `409`, and maps invalid input/foreign actor/missing appointment to domain-appropriate HTTP errors.
- No remote refund or insurer call occurs in the decision transaction. Actual compensation worker is Tasks 8–9; the API route is Task 4.

## TDD and checks observed

| Evidence | Result | Notes |
| --- | --- | --- |
| Transaction suite (new) | **17 PASS** | Initial module absent (RED), then 17 GREEN; replay counter, service-currency and malformed-request regressions reproduced RED→GREEN |
| Nest wrapper contract (new) | **3 PASS** | Missing service RED→GREEN |
| Prior policy, migration, baseline and finance regressions | **46 PASS** | Combined with the 20 new cases: 66 total |
| Combined Node 22 Docker runner (`--network none`, `--read-only`, repo bind `readonly`) | **66 PASS, 0 FAIL** | Final rerun after malformed-payload fix; existing MODULE_TYPELESS_PACKAGE_JSON warnings only |
| Prisma Client generate + API TypeScript `tsc --noEmit` | **PASS, exit 0** | Ephemeral network-disabled Docker runner; Prisma Client 6.19.3, generated only inside disposable container |
| SQL migration in disposable PostgreSQL 16 (no network, host port, persistent volume) | **PASS, exit 0** | `legacy-null-pass`, `reconciliation-enum-pass`, `immutability-pass`; PostgreSQL emitted a non-fatal locale warning |
| Real Prisma transaction integration against disposable PostgreSQL 16 | **4 subtests PASS, 0 FAIL** | `professional-decision-postgres.integration.mjs`: exact acceptance replay, decline with card/insurance 70/30 and 5100 copay, atomic rollback on injected audit failure, concurrent opposite decisions with exactly one winner; guarded to synthetic `profacc_synthetic` database |
| Synthetic integration cleanup | **PASS** | Isolated internal Docker network removed successfully; temporary PostgreSQL container was auto-removed (`--rm`), no published ports or persistent volumes; active V3/V4 databases untouched |
| `git diff --check` | **PASS** | No whitespace errors |

## Rulings and outstanding gates

1. **Ruling:** an invoice reporting captured funds without any traceable succeeded PaymentIntent produces an explicit FAILED reconciliation leg. This avoids a fictitious successful refund; Task 9 must provide an operations escalation path. If a source is actually external or migrated, manual source reconciliation will be necessary.
2. **Ruling:** an approved insurer authorization without a positive known amount is FAILED, never a guessed 0-value reversal. Task 8 must implement the gateway-specific lookup/release or declare it blocked, and Task 9 must surface it.
3. The transactional domain operation has now been independently exercised against **real disposable PostgreSQL 16**, including concurrent opposite decisions, injected audit rollback, and mixed synthetic financial-ledger fixtures. This is **not** evidence of the full audit hash-chain integration, a real refund-gateway worker, HTTP route, or deployment; these remain gated. The integration test requires the guarded disposable database and is intentionally separate from the network-disabled unit runner.
4. The endpoint and scheduling provider wiring (Task 4), shared start gate (Task 5), clinical modalities (Tasks 6–7), refund processing (Tasks 8–9), Flutter (Tasks 10–11), visual UAT (Task 12), and V4 activation (Task 13) are **not complete**.
5. Forgejo protected-tag policy enforcement remains **unverified**; all three existing tag targets and original branch SHAs must be independently checked again at the release gate. Do not force-change original tags.
6. A speculative attempt to run `node --test services/api/test` as a single directory operand exited nonzero without diagnostic output; this **is not** a successful full-project regression result. The actual `npm test` command was then executed in a read-only container, where the pre-existing `v2:refill-workflow` smoke stopped because compiled `dist/modules/refill/refill.engine.js` was not present. The follow-up isolated `npm run build` exhausted the capped Node heap (1.8 GiB container; exit 134) before the regression could be rerun. This is a **build/runner resource blocker**, not evidence of either a passing or a failing full regression suite. Do not increase the container memory limit aggressively on the shared 11-GiB VPS (5.1 GiB available at check); move that gate to a suitable dedicated CI worker or a carefully capacity-checked isolated build runner.

### Isolation invariant

All code modifications are in the feature worktree only. No migration has been run on any active database. The existing V3 deployment and protected `main` branch remain outside the change target.
