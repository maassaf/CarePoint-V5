# CarePoint-V4 Admin — Isolated Next.js 16.4.6 Patch Candidate

Date: 2026-11-18 UTC
Status: **PATCH_BUILT_AND_TESTED_IN_ISOLATION — INDEPENDENT REVIEW REQUIRED**

## Approved operating constraint (owner option 1-B)

Keep the currently accessible public V4 Admin portal unchanged while a security
patch candidate is prepared and validated in isolated worktrees. The owner
has **not** authorized changes to public Nginx, TLS, firewall, live containers,
running F3 SHA, production clinical cutover or release promotion.

The public Admin and the previously selected F3 private Admin remain on
Next.js 16.3.8. The candidate described here is not deployed.

## Technical change

- Admin manifest Next dependency: **16.3.8 → 16.4.6** (exact pinned version).
- Regenerated full monorepo npm lockfile: 492 package entries, with Next.js
  resolved once at the hoisted node_modules/next path.
- Existing core API/package manifests and production environment untouched.
- A fail-closed source gate was adapted to recognize either a single hoisted
  or a single nested Next.js lock entry, but reject ambiguous, missing, ranged
  or inconsistent resolutions.
- The lockfile regeneration changed additional transitive resolutions; these
  require an independent diff and compatibility review before any merge.

## Evidence from bounded, isolated Node.js 22 containers

| Gate | Result |
| --- | --- |
| Exact manifest/workspace/lock consistency | PASS |
| npm ci | PASS — 459 packages |
| Shared library builds | PASS — contracts, identity, security |
| Admin typecheck | PASS |
| Existing Admin functional regressions | PASS — 11 suites |
| Next.js production build | PASS |
| Isolated HTTP smoke (no external network) | PASS — root 307, login 200, asset 200 |
| Patched-source security gate | PASS — 10 tests |
| npm audit of production lock dependencies | **PARTIAL — 1 high vulnerability** |

The patched dependency audit no longer includes a Next.js advisory. It still
includes **Multer 2.4.0** as a high-severity finding under
GHSA-q7qp-rjg7-q26m, with a fix available in Multer 2.5.0.

The initial 16.3.8 baseline had one critical, three high and one moderate
production-dependency findings; do not interpret the patched Next.js result as
a whole-project security clearance.

Machine-readable proof:
NEXT_ADMIN1646_ISOLATED_PATCH_ATTESTATION_20261118.json

Separate dependency audit:
ADMIN_NEXT1646_PRODUCTION_AUDIT_20261118.json

Source version gate:
NEXT_ADMIN_PATCHED_SOURCE_GATE_20261118.json

A reusable private HTTP smoke script and ten gate regression tests are
included in the same branch. No credentials, tokens, or .env files are used.

## Acceptance still required

1. Independently review the changed root lockfile and the exact Next.js
   dependency provenance.
2. Address the separate Multer high-severity dependency advisory in an
   isolated backend security worktree with its own API regression tests.
3. Run browser automation and authenticated workflows on a disposable patched
   deployment; no clinical UAT PASS may be inferred from static/Admin smoke.
4. Obtain approval before replacing public Admin, changing V4/V3 routes,
   switching F3 candidates, merging to protected main or performing cutover.

Do not automatically mark SOURCE_VERSION_FLOOR_MET_PENDING_AUDIT as
release-eligible. PRIMARY_READY remains BLOCKED and canonical clinical UAT
remains 0/52 PASS.
