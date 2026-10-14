# Remaining V4 integration completion

Approved bounded design, 2026-10-14. Base: development `83b84987`.

This independent workflow closes the execution gap between the historical 44-script integration catalog and the 22 scripts explicitly invoked by the successful primary CI. It does not alter the historical workflows or their workflow integrity manifest. The source catalog and execution matrix retain their historical statuses; only the hashes of the two compatibility fixes described below are updated.

## Disposable CI boundary

- The workflow runs only on `ci/v4-remaining-integration-20261014` (push/manual) or reviewed `v4/development` (manual).
- PostgreSQL and Redis are created by the job, with no published host ports. The database has the unique name `carepoint_v4_integration_remaining`; no application secrets or live database configuration are imported.
- API and Admin run inside the same disposable job. The runner refuses deployed V3/V4 URLs, different database/Redis destinations, unapproved refs, missing explicit CI confirmation, external provider credentials, mismatched source SHA, or an enabled scheduled financial gate.
- Payment, insurer, claims, notifications, telehealth and document scanning use mocks. SMART keys are independently generated within this job and never printed. They are not reused from the deployed applications.
- FHIR ImagingStudy needs the structured `dicomweb` reference normalizer. Only the reserved `https://pacs.carepoint.test/dicomweb/` reference base is allowed; this local normalizer does not fetch PACS content. Other groups use the mock DICOM profile. The test API is restarted with the appropriate profile between groups.

## Execution and acceptance

The existing CI setup establishes the synthetic baseline required by later scripts. Its composite Slice 5 wrapper is expanded into the document and clinical-workspace scripts so retention is not imported during setup. The new runner then executes nine application scripts, twelve FHIR scripts and the data-retention script last. All scripts are hash-checked against the source catalog; this workflow never rewrites assertions at runtime. The Slice 10.11 and 10.12 source checks accept their minimum version or a later version in the same Slice 10 family, matching the earlier FHIR smoke convention. Their capability and functional assertions remain intact; incompatible families, older versions, malformed versions and non-200 responses remain rejected.

Per-group steps retain failures and continue only to collect the remaining results. The final aggregator independently requires all 22 expected scripts, matching source/script hashes and 22 PASS results. A missing group, timeout, failed script or upload failure cannot yield an accepted run.

Data-retention runs last in the disposable database, after all other groups have finished. There is no live clone, real patient account or production cleanup operation in this workflow. These legacy integrations do not replace the separate exact-SHA clinic-start/refund/concurrency/recovery activation gate.

The artifact contains JSON case outcomes and hashes only. Raw script output is restricted to private files in the ephemeral CI workspace and is excluded from artifact upload. Do not mark the historical catalog PASS merely because the new workflow exists: record actual Forgejo run, source SHA and result artifact first.

Local isolation regression:

```sh
node --test .ci/v4-remaining-integration.test.mjs
```

Workflow: `.github/workflows/v4-remaining-integration.yml`.
Runner: `.ci/v4-remaining-integration.mjs`.
