# CarePoint V4 — integrated A1 + B1 + C1 + D1 verification

**Approval:** explicit project-user decision on 2026-11-14. **Status:** isolated source, synthetic tests and typechecks **PASS**; official Forgejo CI and authenticated clinical/financial UAT **NOT_RUN**. **No deployment.**

## Scope and immutable source lineage

Integration branch: `integration/v4-approved-policies-a1-b1-c1-d1-20261114`. Its parent is the reviewed test-control base `e63f4747430955167dcb4e3f790e2c87842e550d`. It carries the four separately pushed and independently validated branches:

| Policy | Independently published Forgejo branch | Commit |
| --- | --- | --- |
| A1 | `policy/v4-a1-transport-privacy-20261114` | `cf4c4c946229cd7bf1a1288af95f0aa896524f54` |
| B1 | `policy/v4-b1-dependent-refresh-20261114` | `f16b8ba04c1b459b51415a0203fe8ea096c60b50` |
| C1 | `policy/v4-c1-questionnaire-dependent-20261114` | `9578c8323b84ed66f4b96e58d67a1baccf165064` plus the legacy-contract follow-up `4db489a17452b9836dd939ba96e8cdcdefe42f0b` |
| D1 | `policy/v4-d1-refund-capacity-20261114` | `1d5fddd1ec5c2971ccec6a6f2edcc6aecc4fff41` |

The integration uses non-force, isolated cherry-picks; its integrated commit IDs are distinct. B1/C1 touched the same Flutter widget and CI source inventory. Both tests were preserved; the combined widget inventory requires **eight**, not six or seven. A1 and D1 functionality remained in the merged source. The independently CI-validated Patient Home chronological next-visit fix (`6e8119b0ec8e8dc21943927b9bc0d03d52997be0`, Forgejo run #1381 7/7 jobs PASS) was also cherry-picked, preserving the D1 and Home gates together. No edits to `main` or `entorno-v4`.

## Verified checks (2026-11-14)

| Check | Confirmed result | VPS evidence path |
| --- | --- | --- |
| Mandatory isolated Node.js 22 source regression, 39 test files | **537 PASS / 0 FAIL / 0 SKIP** | `/opt/carepoint-v4/validation/v4-approved-policies-plus-home-source39-20261114.log` |
| Real Flutter mobile-core API tests | **9 PASS**, including notification on rotation and no automatic mutation replay | `/opt/carepoint-v4/validation/v4-approved-policies-plus-home-flutter-all-20261114.log` |
| Real Flutter Patient tests | **16 PASS**: 8 context/widget, 7 timezone ordering unit and 1 actual Home reminder widget | same log |
| Flutter Patient static analyzer | **No issues found** on the integrated policies + Home source | same log |
| TypeScript full API and Admin no-emit compilation | **Both PASS** from an isolated source copy using preinstalled, offline dependencies | `/opt/carepoint-v4/validation/v4-approved-policies-combined-tsc-20261114.log` |
| C10 repository security scan, including scanner self-test | **2019 tracked text files scanned / PASS** | `/opt/carepoint-v4/validation/v4-approved-policies-plus-home-security-20261114.log` |
| Full API contract chain | **128 npm script stages PASS**, after compiling the integrated API in a disposable offline source copy; the earlier missing `dist` and outdated legacy C1 UI contract were corrected | `/opt/carepoint-v4/validation/v4-approved-policies-plus-home-full-api-20261114.log` |
| Git conflict/identity checks | Conflict-free integrated tree, exactly eight Patient context widget tests, no added `.env` or changes to the UAT ledger | isolated integration worktree |

The Flutter `pub get --offline` operation in the **disposable source copy only** resolved a cached `vm_service` version. The Git worktree and committed `pubspec.lock` files were not changed. Source-only tests, offline compilations, synthetic fixtures and static review must **never** be reported as authenticated UAT.

## Policy-specific final behavior

**A1:** the provider discovery board verifies active account/provider/category and required current licenses before reading any available scheduled transport; preassignment DTO is strictly minimized and only the atomic single-winner, mode-compatible assigned provider receives necessary operational details.

**B1:** session S1→S2 rotation does not transfer dependent authority. S2 contains an explicit denial tombstone, not a silent SELF fallback. The Flutter shell invalidates prior clinical widgets; a dependent context requires renewed deliberate selection. A patient mutation that receives an expired-token response is never transparently replayed while the Patient UI rotation listener is active.

**C1:** a dependent-selected patient cannot edit health questionnaires: the API rejects the dependent context, the Health entry is guarded, and the Account questionnaire entry is disabled with localized explanation. No delegated authoring was activated.

**D1:** a serializable captured-payment refund reservation commits `PENDING` capacity **before** PSP egress, including concurrent issuers and strict key binding. Unknown external refund outcomes remain reserved and require manual verification; no automatic release or reissue. Only the synthetic `MOCK_PSP` can claim synchronous internal settlement. Partial refunds preserve paid invoice history. Finance Admin subtracts both PENDING and SUCCEEDED refund reservations and exposes a PHI-neutral, read-only manual review queue.

**D2 remains disabled**. Enabling it later requires verified PSP-specific authenticated lookup/webhook semantics, signed event authenticity, amount/currency/reference binding, retention/idempotency guarantees, out-of-order events, retry ceilings and authorized commercial controls; D1 must remain its fallback.

## Release/UAT gates **not cleared**

- Official Forgejo `CarePoint V4 Validation Lane` must be run on the **final integrated SHA** with an authorized session; previous green CI #1381 covered a *different* Patient Home commit and does not validate this branch.
- No integrated exact-SHA candidate was deployed to an isolated authenticated API. The selected clinical ledger remains **0/52 PASS**, and the 38 negative cases retain their prior states (**23 NOT_RUN, 15 BLOCKED_POLICY**) until valid independently verified HTTP/browser/PostgreSQL/PSP evidence.
- A disposable synthetic PostgreSQL integration for the D1 refund race and ledger needs to run before financial UAT; these Node mocks do not establish real database isolation.
- The earlier exact-SHA candidate `36e92aff1e63195c8146eeabd7abab5c784ee774` is *not* the new integrated branch; do not accidentally claim candidate UAT against a different deployed source.
- Protected V3, active V4, user data, live payment accounts, VPS secrets, mainline protected branches and production traffic were **not modified**. `PRIMARY_READY=false`.

The policy approval authorizes this source implementation and test work, not a merge, cutover, production deployment, live PSP transactions or promotion of any UAT case.

## Patient Home fix and CI caveat

The Patient Home reminder now selects the earliest actual ISO-8601 instant, rather than lexicographically comparing timestamps with different UTC offsets. Integration includes the mandatory Patient-only Flutter unit + widget CI gate and a 39-test source registry. An authenticated future Forgejo run must verify these **together** with policies A1/B1/C1/D1 at the new integrated commit. Run #1381 only validated the previously separate Patient Home branch.

## Artifact provenance note

The previous Patient web release bundle was attested at pre-integration SHA `2c2a4a1f2488b890aad787d532a2e65d49a245cc`. It is **not** the final integrated SHA after the C1 legacy-contract and Patient Home commits. Generate and attest a **fresh** offline-canvas staging bundle after the final documentation commit, with exact SHA and safe API test endpoint; do not deploy it or reuse the earlier artifact as final evidence.
