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

## Administrative follow-up: repository-scoped isolated runner

After the operator installed the explicitly authorized temporary sudo grant,
`mcpobserver` was verified with noninteractive `sudo` and Docker access.
This supersedes the earlier read-only permissions snapshot above; it does not
supersede the main-PR fanout blocker.

An independent, repository-scoped runner was registered for
`netctc/CarePoint-V4` using a token generated inside the Forgejo server.
No token is stored in Git or emitted in this document. Server-local files
are kept in `/opt/carepoint-v4-ci-isolated-20261112` with restrictive modes.

- Runner: `cpv4-ci-runner-20261112`, label `v4-ci-isolated`, one job.
- Dedicated Docker-in-Docker daemon: `cpv4-ci-dind-20261112` on
  `cpv4-ci-isolated-net`; 2 CPU, 5 GiB hard memory+swap maximum, 900 PIDs.
- Runner control container: 0.5 CPU, 512 MiB RAM, 128 PIDs, read-only root,
  dropped capabilities, no-new-privileges, and a 64 MiB temporary directory.
- Job container: 2 CPU, 4 GiB memory, 600 PIDs. Its nested database
  sidecars execute inside the bounded daemon and cannot use the host Docker
  socket. No network ports are published to the host by these two containers.
- The main V3/V4 services, shared runners, Forgejo server and `main` branch
  were neither restarted nor modified.

The four jobs in `.github/workflows/v4-test.yml` use the `v4-ci-isolated`
label only for Forgejo, retaining `ubuntu-24.04` on GitHub. A new mandatory
regression in `.ci/v4-source-regression-workflow.test.mjs` rejects unscoped
runner fallback and wrong labels; **347/347 source/synthetic tests passed**.

**Important:** The new runner does not make a PR to `main` safe by itself.
Other `pull_request` workflows still use shared instance runners. Trigger
only the controlled `workflow_dispatch` lane for the candidate until other
PR-triggered workflows are also gated or otherwise fully isolated; do not
merge, deploy or label this work `PRIMARY_READY` from CI results alone.


## CI run 1213 diagnosis and bounded runner network correction

The manually dispatched `v4-test.yml` on commit
`590622eb4d45a58e2a0d83591634852f0317cfa9` completed **six successful
jobs and one failed job**: `rich-data-runtime` failed with Prisma **P1001**
while trying to connect to the synthetic `postgres:5432` service during
migration. This is a runner network incident, **not** a successful 7/7 run.

The runner was initially configured with `container.network: host`, carried
over from a Docker-builder configuration. Forgejo's documented requirements
for Actions services specify an empty `container.network` so each job and its
service containers join one temporary network. After the failed job ended,
**only** the repository-scoped `cpv4-ci-runner-20261112` was restarted with
`container.network: ''`, without modifying Docker on the host or other
runners. Resource caps, privileges, volumes and label remained unchanged.

A disposable two-container DNS/SQL probe on the dedicated Docker-in-Docker
daemon then resolved hostname `postgres` and queried its PostgreSQL 16
sidecar successfully. The probe service and network were removed. This proves
synthetic intra-network connectivity; it is **not** an Actions job PASS or
clinical UAT. A new exact-commit `v4-test.yml` run remains mandatory.
