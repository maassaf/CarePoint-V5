# CarePoint V4 PR #49 — Ambiguous Refund Recovery Evidence (2026-10-27)

## Scope and rollback
- Branch: `uat/v4-refund-reservation-cap-20261026` in isolated worktree `/opt/carepoint-v4/refund-uat-candidate-20261026`.
- PR: https://forgejo.167.86.92.207.nip.io/netctc/CarePoint-V4/pulls/49 (base: `entorno-v4`).
- Pre-change annotated recovery tag verified on remote: `recovery/v4-20261027-uat-pr49-d11de9b7` → `d11de9b76561f1d7ace789f4c21e5919dc2997e7`.
- No main/V3/entorno-v4 branch mutation, database migration, Docker restart, LIVE enablement or shared dependency upgrade.

## Implemented and verified
- Existing PENDING refund, aged at least 60 seconds: one Serializable CAS claimant can replay identical key and persisted PSP payload.
- Immediate PENDING retry returns the row without a new PSP call.
- MOCK_PSP replay is allowed for testing; EXTERNAL_PSP replay requires explicit `PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED=true` and non-production environment. Production external replay stays disabled.
- Terminal SUCCEEDED and FAILED retries do not call the PSP.
- A late PSP PENDING/FAILED reply cannot overwrite an already SUCCEEDED record; non-success updates are conditional on database status PENDING.
- Original P0 cap counts all non-FAILED reservations, and no ambiguous reservation is automatically released.

## Evidence from the isolated worktree
| Check | Result |
| --- | --- |
| Baseline pre-fix tests | 6/6 PASS |
| First TDD RED | 4 new recovery scenarios FAILED as expected, 6 existing PASS |
| Recovery TDD GREEN | 12/12 PASS |
| Provider-policy coverage | 14/14 PASS |
| Late-response TDD RED | 1 new late-downgrade test FAILED as expected |
| Final source refund tests | 15/15 PASS |
| API Prisma generation and TypeScript typecheck | PASS |
| `npm audit --audit-level=low` | PASS, 0 vulnerabilities |
| Isolated payment simulator `refund-cap.test.cjs` | PASS: over-limit, same-key idempotency, currency, partial sums and restart persistence |
| `git diff --cached --check` | PASS, no whitespace errors |
| Additional API/Admin/Flutter repository CI | PENDING new PR head CI |
| Deployed UAT/LIVE integration | NOT RUN; no deployment authorized in this phase |

## Remaining handoff gates
1. Review the completed diff, ensure no unrelated changes, and commit only billing source, refund tests and these design/evidence documents.
2. Push existing PR #49 without force, allow CI to finish and verify all required gates.
3. Independent review of stale-retry PSP guarantees and overlap race handling; external production integration remains explicitly blocked.
4. Decide integration/deployment only after CI and review; do not auto-merge or deploy from these evidence steps.

**Note:** Passing simulated idempotency behavior does not establish a third-party PSP's real-world idempotency window.
