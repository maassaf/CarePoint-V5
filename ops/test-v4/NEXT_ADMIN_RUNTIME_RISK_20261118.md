# CarePoint-V4 Admin — Confirmed Vulnerable Dependency Exposure

Date: 2026-11-18 UTC
Status: PUBLIC_ADMIN_SECURITY_GATE_BLOCKED_NO_CUTOVER

## Runtime inventory, verified read-only

| Admin deployment | Scope | Installed Next.js |
| --- | --- | --- |
| carepoint-v4-test-admin-1 | Public V4 Admin behind adminv4 HTTPS | 16.3.8 |
| cpv4uatf3private20261117-admin-1 | D002 selected F3 loopback | 16.3.8 |
| cpv4uatf3private20261117-admin-integrated-1 | Unapproved private integrated technical candidate | 16.4.6 |

Versions were checked using the installed package manifests inside the running containers, not inferred from source code alone. Immutable Docker image IDs are recorded in NEXT_ADMIN_RUNTIME_RISK_20261118.json.

The public V4 Admin HTTPS endpoint returned HTTP 307 (redirect to login), with valid TLS. Being unused by legitimate testers does **not** mean an Internet-facing public endpoint cannot be reached by an external actor.

## Current vulnerability assessment

A read-only npm audit against the source root lockfile, limited to production dependencies and performed using a disposable resource-capped Node.js 22 container, reported:

- Critical: 1
- High: 3
- Moderate: 1
- Low: 0
- Total: 5

The direct Next.js dependency was rated critical, with a suggested patched version of 16.4.6. The dependency audit included several security advisories. For example, the reviewed GitHub advisory GHSA-mfr8-8qww-v76h (CVE-2026-119790) affects Next.js 16.3.0 through 16.4.4, and a fix is available from 16.4.5.

References:

- https://github.com/advisories/GHSA-mfr8-8qww-v76h
- https://nextjs.org/blog/november-2026-security-release

These are **dependency-based vulnerability findings**. No exploit, tenant-data exposure or real attack against CarePoint-V4 was demonstrated. Whether a particular code path is reachable must be evaluated by an independent security review, without assuming affected package versions are safe.

## Upgrade attempt did not pass

An isolated main-based worktree attempted to resolve next@16.4.6 using npm under Node.js 22. The lockfile remained inconsistent with the requested version or missing a usable nested next package resolution, even after a fresh package-only regeneration attempt. The invalid changes and generated dependencies were removed from the temporary worktree; original source and installed services remain at 16.3.8.

Separately, the private *integrated* candidate already contains Next.js 16.4.6. This does **not** imply that its whole application code is approved, identical to F3, or independently regression-tested.

## Release blockers and remediation choices

The provided fail-closed gate script blocks the current source dependency. In addition:

- No authorized replacement of public Admin or the selected private F3 candidate.
- No isolated build plus npm ci, complete npm audit, typed tests, authenticated browser regressions, code review and release-readiness attestation for a patched public Admin.
- No permission to alter firewall or public routing without explicit owner authorization.
- Clinical UAT remains 0/52 accepted, PRIMARY_READY false.

**Option A — Recommended:** approve emergency patch preparation and a controlled isolated verification pipeline for the Admin; separately approve any actual public Admin deployment after test evidence and rollback readiness. A brief temporary reduction of public exposure can be considered as an additional explicitly authorized security measure.

**Option B:** temporarily restrict public Admin access while compatibility, build and UAT evidence is gathered. This is a security/access change requiring explicit approval, and does not itself patch vulnerable code.

**Option C:** retain existing exposure under a documented owner risk acceptance. Not recommended given the confirmed affected dependency and critical npm audit finding.

Do not confuse deploying the existing unapproved integrated candidate with a validated, minimal-diff security patch.
