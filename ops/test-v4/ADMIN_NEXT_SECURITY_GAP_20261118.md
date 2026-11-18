# CarePoint-V4 F3 Admin Next.js — Security Version Gate

Observed: 2026-11-18 UTC
Status: SECURITY_SOURCE_GATE_BLOCKED

## Source and current private runtime

- Application: @carepoint/admin in the CarePoint-V4 monorepo.
- Admin source dependency: next@16.3.8.
- Root npm lockfile version: 3.
- Admin nested lockfile package resolution: next@16.3.8.
- Host Node.js: 18.19.1; selected F3 private Admin container Node.js: 22.23.3.
- User-selected D002 F3 API SHA: f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e.
- No clinical applications, existing containers, ports, databases, secret files or production releases were updated.

## Security motivation and limitation

The GitHub-reviewed advisory GHSA-mfr8-8qww-v76h (CVE-2026-119790) covers Next.js 16.3.0 through 16.4.4 and indicates a fixed version of 16.4.5 in the 16.x series. Next.js 16.4.6 is a subsequently released stable candidate for an isolated validation attempt.

Authoritative advisory:
https://github.com/advisories/GHSA-mfr8-8qww-v76h

Vendor November security release:
https://nextjs.org/blog/november-2026-security-release

Important: identifying an affected dependency range is not proof that the vulnerability's exact usage pattern is exploitable in this application. This gate is a package-version safety prerequisite, not a complete vulnerability assessment, npm audit, runtime attestation or independent code review.

## Isolated upgrade attempt and rejection

A new worktree was created at work/v4-f3-next-security-20261118 based on protected main. Attempts to change the Admin dependency to next@16.4.6 and regenerate the root lockfile were executed using bounded, disposable Node.js 22 containers with no live service interruption.

The npm commands did not yield an acceptable resolved dependency graph:

- Admin manifest requested next@16.4.6.
- Root lockfile workspace requested next@16.4.6.
- Nested resolved lockfile entry still pinned next@16.3.8.

This mismatch is NOT an upgrade. The incomplete package changes were discarded from that isolated worktree, and only the dependency directories created by these test commands were deleted. The worktree's tracked manifest and root lockfile were verified restored to matching next@16.3.8. No candidate build, full npm audit, or authenticated private F3 browser test was claimed successful.

## Delivered fail-closed version gate

- v4-admin-next-security-gate.mjs: validates exactly pinned Next.js 16.x version, source manifest, root workspace lock and nested installed lock version, and checks the minimum documented 16.4.5 patch floor.
- v4-admin-next-security-gate.test.mjs: positive/negative unit tests, including mismatched lockfile, unsupported next-major versions and forged release readiness.
- NEXT_ADMIN_SECURITY_GAP_20261118.json: machine-readable observed source status with SHA-256 digests.

The result for current sources is SECURITY_SOURCE_GATE_BLOCKED, reason BELOW_NOV_2026_PATCH_FLOOR. Even when the source version floor is satisfied, the gate never claims that npm audit, isolated compilation, frontend compatibility, independent security review or release authorization has passed.

Reproduce:

    node --test ops/test-v4/v4-admin-next-security-gate.test.mjs
    node ops/test-v4/v4-admin-next-security-gate.mjs apps/admin/package.json package-lock.json OUTPUT.json

Generate a fresh output path; the CLI refuses overwriting an existing report.

## Follow-up required

Prepare a coherent monorepo lockfile under Node.js 22 in an isolated build environment, verify the exact nested next version, run npm ci (not just a package-lock-only operation), npm audit, the Admin typecheck, security and functional regression suites, and a browser smoke test against a disposable service. Only then request independent review and separate authorization for any candidate replacement, which must remain separate from the already selected D002 private F3 SHA.

No secrets, tokens or .env files are added to the repository.
