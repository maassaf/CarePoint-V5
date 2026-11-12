# CarePoint V4 - Forgejo PR and runner isolation

Date: 2026-11-12. Protected checkpoint: candidate-12112026, commit
3948a0cd1471ddac43f532a1d1a1e5c419e7fb57.
No merge, deployment, production action or live UAT is authorized by this document.

## Verified resource/permission boundaries

- The production VPS is shared (6 CPUs, 11 GiB RAM) by V3, V4 and other projects.
- The repository has 34 PR-triggered Forgejo workflow files. At least
  17 are eligible for a PR to main without any path filter. A single PR
  may trigger far more than the intended v4-test.yml.
- Several general Forgejo runners have cgroup cpu.max=max and memory.max=max.
- The limited SSH identity mcpobserver cannot use sudo without a password
  or Docker admin, cannot administer Forgejo runners and has no authenticated
  Forgejo REST session. It CAN use rootless Podman and systemd-run --user.
- SSH Git push permission does not permit assuming Forgejo PR-creation rights.
  A draft PR is not a safe substitute for controlling Actions triggers.

## Mandatory safety gate

Run after npm ci:

    node .ci/v4-forgejo-pr-preflight.mjs main

This is a read-only conservative trigger inventory. It always exits with
status 2 (PR_PREFLIGHT_BLOCKED) without independent administrator evidence
about runner and child job quotas. File-level filters are reported as
potential matches and never falsely certified skipped. The executable
negative tests are in .ci/v4-forgejo-pr-preflight.test.mjs.

Before opening a main-targeted PR, an administrator must isolate all
matching PR workflows, not merely v4-test.yml. Configure a V4-specific
runner/label and enforce CPU, RAM, PID, wall-clock time and concurrency
limits over executed child containers and database sidecars, without
altering other repositories or V3. Validate one controlled synthetic
job, record the runner and child cgroup limits, and prevent production
database, credentials or patient data access. If those boundaries
cannot be enforced on this shared host, use a dedicated VM instead.

After securing that environment, create a PR with base main and compare
candidate/v4-isolated-runtime-lab-20261112, but DO NOT merge or deploy.
Check the actual PR head SHA, Actions statuses, runner limits, test logs
and negative/clinical UAT separately. Do not declare PRIMARY_READY from
source-only, isolated runtime or PR workflow tests.

The restricted observer cannot complete those host-admin or Forgejo
API steps with the currently delegated credentials. Do not paste runner
registration tokens into chat, commit secrets, or modify any .env file.


## Bounded verification evidence, 2026-11-12

- New PR-preflight negative unit tests: 9/9 PASS (no Forgejo Actions
  jobs were started); 50% CPU, 512 MiB memory, 150-second runtime cap.
- Mandatory source/synthetic regression suite: 25 files, 343/343 PASS,
  zero failed; 100% CPU, 1.5 GB memory, 300-second runtime cap.
- Repository security scanner: self-test PASS, tracked scan PASS
  (1,962 text files in the precommit checkout); 75% CPU, 768 MiB memory,
  180-second runtime cap. New files must be included in a later scan.
- Existing V4 staging read-only probes: API health HTTP 200, five
  frontend entrypoints HTTP 200; eight unauthenticated GET routes
  returned HTTP 401. The deployed V4 image digest has not been tied
  to the candidate SHA: these are **not** candidate live UAT results.
- The PR trigger inventory reported 34 possibly eligible workflows,
  17 without file filters, and 41 potential jobs before applying
  path filters. Its blocked state is **expected and correct**.

This evidence remains source/synthetic verification only. The PR,
full 38-case negative UAT, 52-case visual/clinical UAT and
PRIMARY_READY are not established.
