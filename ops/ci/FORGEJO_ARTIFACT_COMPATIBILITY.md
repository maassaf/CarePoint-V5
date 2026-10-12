# Forgejo Actions artifact upload compatibility

CarePoint-V4's primary CI runs on the private Forgejo instance in the VPS.
The unmodified GitHub `actions/upload-artifact` v7/v4 action fails in that
environment with `GHESNotSupportedError`, **even when earlier tests pass**.
This is a transport/protocol mismatch, not permission to ignore missing CI
artifacts or mark failing jobs as green.

The active Forgejo workflows use this fixed upstream Forgejo patched v4 commit:

`https://code.forgejo.org/forgejo/upload-artifact@16871d9e8cfcf27ff31822cac382bbb5450f1e1e`

The commit was checked against the `v4` tag via `git ls-remote` on
2026-10-12; the workflows pin the full commit, not a mutable tag. Workflow
steps, artifact names, paths, retention requirements, and CI job conditions
remain in place.

The original workflows have SHA-256 evidence in
`ops/ci/forgejo-pr-gate-manifest.json`. The gate
`.ci/forgejo-pr-gate-contract.mjs` permits **only the exact pinned upload
transport substitution** when reconstructing original bytes for hashing.
It continues to fail on removed jobs, changed scripts or conditions,
unexpected action versions or additional substitutions.

The manual-only iOS macOS job remains byte-for-byte protected and uses
its original action reference. That lane needs its own release/runner review
before becoming an active Forgejo macOS pipeline.

Evidence for final acceptance must include:
- Successful actual Forgejo artifact upload in the run logs and downloadable
  artifact in the Forgejo UI.
- Green mandatory build/test/security checks (not merely skipped jobs).
- No changes to the live Entorno-V4 deployment unless separately approved.
- Retained source branches until consolidated PR, E2E and UAT approvals.
