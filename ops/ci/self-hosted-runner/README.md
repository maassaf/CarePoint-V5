# GitHub Actions recovery — isolated self-hosted fallback

This directory documents the fallback path for CarePoint V4 issue #19.

## Preferred recovery

Restore GitHub-hosted Actions first by checking the repository owner's **Settings → Billing and licensing → Metered usage → Actions** and any spending/payment controls. The current failure happens before a job executes any step, so product-code changes are not an appropriate workaround.

## When to use this fallback

Use a self-hosted runner only if GitHub-hosted runners cannot be restored promptly.

The runner must be installed on a **dedicated CI host**, not on a VPS that is currently serving CarePoint V2, V3, V4, SuperAgent, apiWhatsApp, or other production/test applications.

Reason: CarePoint workflows build Node/Next.js and Flutter applications, run PostgreSQL/Redis service containers, Playwright/Chromium and Docker-based validation. Giving a GitHub Actions runner access to the application VPS or its Docker daemon would materially expand blast radius.

## Minimum host profile

- Ubuntu 22.04/24.04 x64 or equivalent supported Linux
- 4 vCPU minimum; 8 vCPU recommended
- 8 GiB RAM minimum; 16 GiB recommended
- 40 GiB free disk minimum; 80 GiB recommended
- Docker Engine + Compose plugin
- outbound HTTPS access to GitHub
- no CarePoint application containers
- dedicated non-root runner account
- no passwordless sudo for the runner account

Run:

```bash
bash ops/ci/self-hosted-runner/preflight.sh
```

The preflight is intentionally fail-closed if it detects CarePoint application containers.

## Registration

In GitHub:

1. Open **CarePoint-V4 → Settings → Actions → Runners → New self-hosted runner**.
2. Choose Linux / x64.
3. Follow the GitHub-generated commands on the dedicated CI host.
4. Add the custom label `carepoint-v4-ci`.
5. Do not paste the registration token into chat, source control, shell history, or logs.
6. Install the runner as a service using GitHub's generated `svc.sh` instructions.

Recommended workflow selector:

```yaml
runs-on: [self-hosted, linux, x64, carepoint-v4-ci]
```

## Security boundaries

- Do not add the runner user to a Docker group on a shared application VPS.
- Do not mount application secrets, V3/V4 data directories, or deployment SSH keys into the runner workspace.
- Do not reuse the V4 deploy key as runner registration/authentication.
- Keep repository permissions at the workflow minimum.
- Prefer ephemeral or disposable runners if this lane becomes permanent.
- Preserve GitHub-hosted workflows as the canonical lane once account-level Actions service is restored.

## Acceptance gate

Do not migrate the main CI matrix to self-hosted until all of these are true:

- preflight PASS
- runner appears Online in GitHub
- a lightweight checkout/security-contract job executes actual steps
- no application VPS health regression
- resource saturation test passes
- runner workspace contains no deployment secrets
