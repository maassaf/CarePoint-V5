# CarePoint V4 — Forgejo cutover and CI bootstrap

## Repository authority

- Canonical repository: `ssh://git@forgejo.167.86.92.207.nip.io:2222/netctc/CarePoint-V4.git`
- Source control checkout: `/opt/carepoint-v4/control/CarePoint-V4`
- Validated Forgejo `main` baseline: `c0cbd542882038e17be2cd075f92df1b515450a2`
- The deployed V4 release stays pinned to `d312f4daadabc20edd412410f4df5ff874801b65` until a separate deployment gate.
- Do not change/restart V3, V2, or the active V4 runtime for CI bootstrap.

## Runner registration

- Register a new Forgejo Actions runner identity scoped **only** to `netctc/CarePoint-V4`.
- Labels: `ubuntu-24.04` and `ubuntu-latest`.
- Reuse the existing capacity-1 CarePoint runner process by adding a separate V4 connection when credentials are available through the Gateway secret vault.
- Preserve the existing CarePoint-New runner connection, logs and configurations.
- Do not paste runner tokens into the conversation or commit them to Git.
- Do not activate the large build/service-container CI suite on the shared application VPS as a bootstrap test.

## First acceptance test

Run the manual-only `Forgejo CarePoint V4 Runner Bootstrap` workflow using Forgejo Actions.

Acceptance:
1. The V4-specific runner is online and is scoped to V4 only.
2. Its job executes inside the configured resource-limited job image.
3. `FORGEJO_REPOSITORY` and server URL identify Forgejo's V4 repo.
4. Checkout fetches exact `FORGEJO_SHA` from Forgejo.
5. No GitHub remote appears in the checked-out job worktree.
6. All existing V3/V4 HTTP health checks remain 200.

The smoke workflow is intentionally in `.github/workflows`: creating `.forgejo/workflows` would take precedence and could mask the repository's existing workflows in Forgejo.
