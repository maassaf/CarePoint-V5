# CarePoint-V4 — Canonical UAT 52 Definition Review (Option A)

Date: 2026-11-18
Status: **PREPARED FOR DEFINITION REVIEW — NOT APPROVED / NOT EXECUTED**

## Authorization boundary

The project owner approved Option A: prepare the 52-case canonical definitions, reconcile eight label discrepancies and retain independent test/release acceptance gates. This authorizes a reviewable proposal only, not automatic approval of test results, a live release, or PRIMARY_READY.

No CarePoint V3 installation, clinical database, privileged account, .env file or existing live Site state was changed.

## Source identity

- D001 crosswalk: /srv/cpv4-closeout/analysis/20261117/D001-crosswalk-52-vs-90-PROPOSED.json
- Option B execution plan: /srv/cpv4-closeout/analysis/20261117/OPTION-B-UAT52-EXECUTION-PLAN.json
- Source Site inventory: /srv/cpv4-closeout/current/assets/seed.js at generation time
- Original selected candidate API SHA: 36e92aff1e63195c8146eeabd7abab5c784ee774
- Definition SHA-256 of ordered cases JSON: 49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6
- SHA-256 input file digests are embedded in both generated artifacts

Runtime identities must be rechecked before real UAT. A proposed candidate SHA is not served-SHA attestation.

## Generated deliverables

- v4-uat52-canonical-proposal-20261118.json — 52 one-to-one definitions, original expected behavior and originating collection
- v4-uat52-label-review-20261118.json — all eight label differences, source labels, Site labels and approval-independent gates
- v4-uat52-canonical-draft.mjs — deterministic crosswalk/manifest generator
- v4-uat52-canonical-draft.test.mjs — eight positive and negative unit tests
- v4-uat52-site-metrics-preview.test.mjs — seven synthetic 52/52 metric tests

## Scope and discrepancies

Exactly 52 selected and 38 retained cases reconcile with the Site inventory of 84 application plus 6 environment cases. Selected scope contains 48 application cases and 4 environment checks. No clinical UAT case has a new accepted PASS.

Selected label recommendations:

| ID | Original source | Existing Site | Canonical proposal |
| --- | --- | --- | --- |
| UAT-0002 | V4 release identity | Release identity | V4 release identity |
| UAT-0003 | V4 public HTTPS | Public HTTPS | V4 public HTTPS |
| TRN-UAT-016 | Lifecycle skip attempt | Lifecycle skip rejection | Lifecycle skip attempt — server rejection required |

Five retained differences (UAT-0006 and TRN-UAT-012 through TRN-UAT-015) have suggested descriptions in the separate review JSON. Their backlog classification is unchanged.

The source-expected outcomes are preserved exactly. All former source and Site labels remain in the audit review. The 15 high-risk retained cases remain residual-risk records outside the 52-case campaign, without waiving independent security or release gates.

## Site bug and isolated remedy

The live Site currently allows canonical mappings from application UAT records only, despite four selected environment checks. The same problem makes its canonical PASS counter exclude environmental cases.

An **unpublished**, independent Site candidate at /srv/cpv4-closeout/releases/20261118-canonical52-preview-v20 fixes both mapping and counting, preserving matching runtime SHA, run, reviewer, tester and evidence requirements.

It also distinguishes CONNECTING, CONNECTED, FAILED and STALE, supports retry, disables editing while stale, and limits optional read-only endpoint requests to four concurrent operations. The public Site symlink remains on release 20261118-integrated-review-v19.

## Backend import integrity correction (isolated)

A separate, reproducible blocker was demonstrated in the active backend: importing a new proposal through the Site would produce HTTP 403 (Read-only field: definitionSha). The production whitelist excludes the definition digest even though the browser importer must submit it.

An **unpublished** backend candidate at /srv/cpv4-closeout/cpv4_backend_canonical52_candidate.py includes:

- Editable definitionSha for the administrator-only canonical52 collection
- Server-side SHA-256 recomputation over the five canonical case fields in a stable order
- Exactly 52 definitions, unique case IDs, valid source mappings across application and environment collections, and nonempty expected outcomes
- Duplicate mappings and tampered digests rejected with 422, non-admin edits rejected with 403, and stale revisions rejected with 409
- Mandatory separate approver and external reference for approving the definitions
- An external approval reference must change if already-approved definitions are modified

The changes are supplied as cpv4-backend-canonical52-definition.patch and verified using an isolated, synthetic SQLite fixture and hash-chain audit checks. **The running backend has not been restarted or replaced.**

## Reproduction

Run from the repository root:

    node --test ops/test-v4/v4-uat52-canonical-draft.test.mjs ops/test-v4/v4-uat52-site-crosswalk.test.mjs ops/test-v4/v4-uat52-site-metrics-preview.test.mjs

Run the isolated backend acceptance suite with: python3 ops/test-v4/v4-uat52-backend-canonical-preview.test.py -v

CPV4_SITE_PREVIEW_DIR is an optional test-only environment variable to override the candidate path. No .env file is needed, created or committed.

To regenerate proposal JSON files, execute v4-uat52-canonical-draft.mjs with the three pinned source paths and new distinct output paths. The generator refuses to overwrite existing outputs. Compare source hashes and definition SHA with this review; if they change, do not silently substitute a new proposal.

## Independent acceptance gates

1. Final canonical definitions and mappings require a recorded human approval reference; Option A authorizes preparation, not final UAT acceptance.
2. D002 candidate served-SHA mismatch must be resolved and the exact selected components independently verified.
3. Execute 52 selected UAT cases using synthetic records, run identity, reviewer, tester, served SHA, timestamp and hashed evidence.
4. Confirm all six environment prerequisites and retain independent security, regression, residual-risk and release gates.
5. Obtain separate release authorization before public cutover or PRIMARY_READY.
6. Validate preview with actual authenticated browser sessions, reconnect, stale display, evidence import and two-browser revision collisions before publication.

**Current accepted live UAT remains 0.** Engineering test PASS does not automatically modify the 57.1% historical estimate or the 0.0% current evidence-accredited progress.
