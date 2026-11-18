# CarePoint-V4 — F3 UAT-52 Execution Worksheet and Target Review

Date: 2026-11-18 UTC
Status: **PREPARED / NOT EXECUTED / CROSS-ENVIRONMENT REVIEW REQUIRED**

## Existing approvals preserved

- D001 canonical 52 definition approval reference:
  CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c
- Canonical definition SHA-256:
  49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6
- D002 private selected F3 execution API SHA:
  f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e
- Original option B planning SHA:
  36e92aff1e63195c8146eeabd7abab5c784ee774
- Public V4 API SHA:
  e8f29e5effe125c8304f76b2cb67858e4c8e0cdd

No canonical case text, selected ID, approved scope, historical status or runtime
identity was changed by generating the worksheet. The 38 backlog cases remain
excluded from the 52-case campaign.

## Generated, reviewable execution matrix

- F3_UAT52_EXECUTION_WORKSHEET_20261118.json: 52 cases, original expected
  behavior, source collections, proposed dependencies, test lanes, run/reviewer
  placeholders, explicit runtime and environmental scope flags, immutable
  source-file hashes and per-case evidence requirements.
- F3_UAT52_EXECUTION_WORKSHEET_20261118.csv: spreadsheet-friendly export
  with CSV formula-injection protection.
- v4-f3-uat52-execution-worksheet.mjs: deterministic generator; never overwrites
  an existing output.
- v4-f3-uat52-execution-worksheet.test.mjs: 10 positive and negative tests,
  including corrupt approval, wrong runtime SHA, fake PASS, changed case IDs,
  planned dependency approval and spreadsheet formula injection.

All 52 cases start as NOT_RUN. Independent tester/reviewer, run ID, timestamps,
actual result, served API/frontend identities and evidence references are
required before any case can be accepted.

## Two cross-environment prerequisites for separate reviewer sign-off

### UAT-0001 — V4 API local health

The owner-approved expected text names **port 4400** for API health and
readiness, which is the public V4 API. The authorized F3 private API is on
**port 18780**. Health checks on one cannot attest the other's runtime identity.

**Recommended binding:** preserve the exact approved expected text and require
two independent, timestamped observations: the public API availability
(port 4400, SHA e8f29e5e...) and the selected F3 private API availability
(port 18780, SHA f3c91943...). Do not count public availability alone as a
selected-candidate UAT PASS.

### UAT-0003 — V4 public HTTPS

The approved expected text requires six public V4 HTTPS domains. The selected
private F3 environment is bound to loopback ports and **has no public HTTPS
hostname**. Consequently these checks are important public-environment
prerequisites, but cannot serve as proof of F3 HTTPS exposure or exact F3
frontend identity.

**Recommended binding:** treat the six-domain HTTPS check as a separately
reviewed public perimeter prerequisite, and require private F3 served-bundle
identity and authenticated-client acceptance as independent test evidence.
Do not claim a public production cutover or TLS exposure for F3.

If the project owner requires *all* 52 prerequisites to execute on the
identical F3 TLS endpoint, the private environment must instead be equipped
with a separate, isolated TLS route and the exact approved criteria must be
reviewed for applicability before acceptance. That is not authorized by this
worksheet.

## Decision required before actual acceptance

- **Option A (recommended):** retain all approved definitions unchanged;
  formally record dual-target evidence for UAT-0001 and distinguish public
  HTTPS evidence from F3 private bundle/client evidence for UAT-0003.
  Require independent reviewer sign-off of the environmental binding.
  This changes no production routing or clinical UAT result.
- **Option B:** configure a separate TLS-capable private F3 entry point and
  revisit environmental acceptance against the new isolated endpoint. This
  increases integration work and introduces new deployment/security checks.
- **Option C:** amend the canonical case definitions and initiate a fresh
  D001 approval with new definition hash, instead of reinterpreting the
  already-approved source text.

No option here is silently selected. The generated worksheet is planning
material pending this cross-environment scope decision and real UAT execution.

## Reproduction

Generate files only after checking the source SHAs:

    node ops/test-v4/v4-f3-uat52-execution-worksheet.mjs \
      APPROVED_D001.json D002_SELECTED_F3_TARGET.json \
      OPTION_B_UAT52_EXECUTION_PLAN.json OUTPUT.json OUTPUT.csv

Test the generator with the exact approved manifest file supplied through the
optional local-only CPV4_APPROVED_MANIFEST environment variable:

    node --test ops/test-v4/v4-f3-uat52-execution-worksheet.test.mjs

No real login credentials, patient records, environment files or tokens are
required. Nothing changes the live Site, public V4, private F3 or V3.
