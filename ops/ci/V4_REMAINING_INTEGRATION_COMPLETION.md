# Remaining V4 integration completion

Approved bounded design, 2026-10-14. Base: development `83b84987`.

This independent workflow records individual evidence for the 22 catalog scripts not directly invoked by primary CI. Source tracing shows ten already run through native composite imports (B1, B9 and Slice 5), so the successful primary CI covers 32 of 44 catalog scripts transitively; the twelve FHIR scripts are the actual execution gap. It does not alter the historical workflows or their workflow integrity manifest. The source catalog and execution matrix retain their historical statuses; only the hashes of the two compatibility fixes described below are updated.

## Disposable CI boundary

- The workflow runs only on `ci/v4-remaining-integration-20261014` (push/manual) or reviewed `v4/development` (manual).
- PostgreSQL and Redis are created by the job, with no published host ports. The database has the unique name `carepoint_v4_integration_remaining`; no application secrets or live database configuration are imported.
- API and Admin run inside the same disposable job. The runner refuses deployed V3/V4 URLs, different database/Redis destinations, unapproved refs, missing explicit CI confirmation, external provider credentials, mismatched source SHA, or an enabled scheduled financial gate.
- Payment, insurer, claims, notifications, telehealth and document scanning use mocks. SMART keys are independently generated within this job and never printed. They are not reused from the deployed applications.
- FHIR ImagingStudy needs the structured `dicomweb` reference normalizer. Only the reserved `https://pacs.carepoint.test/dicomweb/` reference base is allowed; this local normalizer does not fetch PACS content. Other groups use the mock DICOM profile. The test API is restarted with the appropriate profile between groups.

## Execution and acceptance

The existing CI setup establishes the synthetic baseline required by later scripts. B1 is invoked once through the guarded runner; its native B2–B5 imports are accepted only if the complete process exits zero and exactly one ordered, complete JSON success summary exists for each phase B1–B5. The four cases identify the shared B1 invocation and retain each imported script's source hash. They are not rerun, because their historical cleanup leaves related fixtures. The composite Slice 5 wrapper is expanded into a guarded document group (Slice 5.1 then WEB05), which records both outcomes during preparation and never reruns them. Slice 5.1 retains a diagnostic report and a future relationship appointment; these prerequisite cases are not designed to be repeated against the same baseline and must run once. Retention is not imported during setup.

The other groups execute three application scripts, twelve FHIR scripts and the data-retention script last, for 22 individually recorded outcomes including the four Admin and two document prerequisite cases. Slice 5.1 precedes its clinical-workspace consumer. Rate-limit keys (`carepoint:rl:*`) are cleared only between cases in the guarded disposable Redis DB; limits remain active within every security test. Sessions and other Redis state are preserved.

All scripts are hash-checked against the source catalog; this workflow never rewrites assertions at runtime. The Slice 10.11 and 10.12 source checks accept their minimum version or a later version in the same Slice 10 family, matching the earlier FHIR smoke convention. Their capability and functional assertions remain intact; incompatible families, older versions, malformed versions and non-200 responses remain rejected.

Per-group steps retain failures and continue only to collect the remaining results. The final aggregator independently requires all 22 expected scripts, matching source/script hashes and 22 PASS results. A missing group, timeout, failed script or upload failure cannot yield an accepted run.

Data-retention runs last in the disposable database, after all other groups have finished. There is no live clone, real patient account or production cleanup operation in this workflow. These legacy integrations do not replace the separate exact-SHA clinic-start/refund/concurrency/recovery activation gate.

The artifact contains JSON case outcomes and hashes only. Raw script output is restricted to private files in the ephemeral CI workspace and is excluded from artifact upload. Do not mark the historical catalog PASS merely because the new workflow exists: record actual Forgejo run, source SHA and result artifact first.

Local isolation regression:

```sh
node --test .ci/v4-remaining-integration.test.mjs .ci/v4-composite-results.test.mjs
```

Workflow: `.github/workflows/v4-remaining-integration.yml`.
Runner: `.ci/v4-remaining-integration.mjs`.
