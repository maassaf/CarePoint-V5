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

## 2026-10-09 — lightweight Forgejo CI and UAT lineage

- New manual + narrow-branch workflow: `.github/workflows/forgejo-v4-lightweight-gates.yml`. This uses the Forgejo runner's existing Node.js runtime, a Forgejo-native checkout action and read-only local contract scripts. No npm installation, database, external provider, remote deployment or change to container ports.
- Offline preflight on the VPS passed the tracked repository security scan (1,766 tracked text files), canonical npm dependency graph verification (489 packages) and the fail-closed UAT contract self-test.
- The immutable V4 UAT ledger lives outside the Git checkout at `/opt/carepoint-v4/uat-ledger`, verified by `sha256sum -c UAT_PAGE_BY_PAGE.sha256`. It contains **90 PASS rows**: 6 environment/identity checks plus **84 functional page/flow checks**, matching the summary of 84/84 functional UAT.
- Important release distinction: that historical UAT named runtime SHA `901d9355d40ab7467a6467c0fae515a1f6db473a`; the runtime symlink currently points to `d312f4daadabc20edd412410f4df5ff874801b65`. The earlier UAT must **not** be interpreted as fresh page-by-page acceptance of the current release. Perform targeted regression (at minimum authentication and affected functional areas) before closing current-release acceptance.
- Avoid copying the live ledger's sensitive fixture/identity evidence into CI logs or version control. The lightweight workflow validates evidence contracts using synthetic/non-approved templates only.
- Existing 42 workflows are not broadly enabled for every bootstrap branch; keep heavyweight build/integration/deployment workflows gated until validated with isolated execution resources and explicit deployment approvals.
