# CarePoint V4 — isolated runtime integration and negative-test checkpoint

**Date:** 2026-11-12
**Base candidate:** `3b420509460ed54af9a84437698e00f092745687`
**Isolated integration branch:** `candidate/v4-isolated-runtime-lab-20261112`
**Environment:** existing Ubuntu VPS, `mcpobserver`, **VPS SSH Gateway only**, isolated Git worktree and rootless Podman. No protected-branch writes.

## Isolation and resource limits

- Node 22.23.5, npm 10.9.9 downloaded from the official distribution and checked against the release SHASUMS256 list. The VPS system Node remains 18.19.1.
- Flutter 3.47.2, Dart 3.13.2 downloaded independently; release tarball SHA-256 `447878859d01ca9bfdb99a85f245af07ed8a15fedcd9d189c4749e8e92d1f185` verified before extraction. Flutter installed only under the private laboratory home.
- Rootless Podman PostgreSQL 16 Alpine used **only** with randomly published `127.0.0.1` port, memory limit 512 MiB, CPU quota 0.35, process limit 85, private temporary cluster storage and synthetic-only credentials. It was set to stop on a 45-minute lease and is confirmed stopped afterward.
- Each installation, compile and test process ran in its own systemd user scope/service with CPU, RAM, process and wall-clock limits; CPU quotas were lowered or extraction paused when the host load rose. No production Docker daemon, system packages, V3 services, existing databases, live external gateways, .env or project ports were modified.
- All disposable PostgreSQL transaction fixtures were explicitly dropped; external artifact-file sentinels were left unchanged.

## Verified integration evidence

| Area | Observed test and outcome | Limits |
| --- | --- | --- |
| Node environment | Node 22.23.5 / npm 10.9.9 verified; `npm ci` completed (456 packages) in isolated workspace | First download hit `ECONNRESET`; local-cache retry passed |
| API type system | Prisma Client 6.19.3 generated; packages/contracts, identity, security built; API `tsc --noEmit` **PASS** | This confirms types, not authenticated clinical behavior |
| API build | `npm --workspace @carepoint/api run build` (`nest build`) **PASS** | Not a deployed API/HTTP acceptance |
| Entire Node production build | Explicit shared-package `contracts → identity → security` build, then root `npm run build` across all five declared workspaces **PASS**, then all six compiled API domain smokes **PASS** | Isolated source candidate `4168a20f`, not an installed release or live HTTP UAT |
| Node package tests | contracts **3/3**, identity **32/32**, security **1/1**; **36/36 PASS** | Unit tests, not UAT |
| Mandatory source regressions | **24 named files, 334/334 PASS** on Node 22.23.5; includes mandatory transport artifact phase 16/19/21 and Node shared-package build-order guards | Source/synthetic checks, not clinical UAT |
| Admin workspace | `npm --workspace @carepoint/admin run test` **PASS** and full `npm --workspace @carepoint/admin run build` Next.js 16.3.8 production build **PASS** | No logged-in browser UAT; generated `next-env.d.ts` returned to clean baseline |
| Admin HTTP loopback | Start compiled Next.js under 34% CPU/1550 MiB, bind random `127.0.0.1` port: `GET /login` **200**, `GET /security` **307**, `GET /` **307**; server stopped and temporary response removed | HTTP startup/redirect smoke only; no OTP/login session or RBAC acceptance |
| PostgreSQL schema | **132/132 Prisma migrations applied**, 264 public tables in isolated PostgreSQL 16 | No existing tenant database touched |
| PostgreSQL/Prisma behavior | **5/5 synthetic real DB tests PASS**: migration ledger, serializable assignment race, once-only financial uniqueness, atomic refresh rollback, dependent-context transfer | These are simplified synthetic DB objects, **not** actual CarePoint service HTTP calls |
| Transport report ART-01 | **10/10 real isolated filesystem negatives PASS** for malicious root/leaf symlinks, hardlinks and post-open directory replacement | Not a production object-storage or authenticated download UAT |
| Flutter 4 mobile applications | `flutter pub get` **PASS** on Patient, Doctor, Provider and Transport Provider; `flutter analyze --no-pub` **PASS / no issues** for all four apps; Patient `pubspec.lock` regenerated and SHA manifest verified | Web release bundles and live device UAT are separate |
| Patient context Flutter widgets | **6/6 runtime Flutter widget scenarios PASS** | Mocked requests, not end-to-end backend UAT |
| Compiled API domain smokes | Six compiled Node 22 service scripts **PASS**: dependent authority, questionnaire engine, provider capabilities, clinical profile, clinical audit metadata, health profile | Compiled module contract tests, not authenticated clinical HTTP UAT |
| Four Flutter Web staging JavaScript bundles | `flutter build web --release --no-pub --no-wasm-dry-run` **PASS for 4/4**: Patient 43 MB; Doctor 42 MB; Provider 43 MB; Transport Provider 41 MB. The exact compiled SHA and staging API appear in every bundle | Nonblocking WebAssembly dry-run omitted *only* in isolated local release builds; default CI retains it. Bundles not deployed |
| Workflow regression | Mandatory Patient widget CI, isolated PostgreSQL serializable-invariant stage, ordered `contracts` → `identity` → `security` bootstrap, six compiled API domain engine tests, and post-build exact-SHA Flutter bundle evidence, all with source anti-bypass tests PASS | Forgejo Actions exact-candidate execution not independently confirmed |

### Patient widget-test correction

The initial native Flutter run failed **0/6** because test code attempted to override `CarePointApi` **extension methods** (Dart extensions are statically resolved). This bypassed the test overrides, so the generic HTTP stub returned no patient identity and the patient shell correctly failed closed. The test harness now mocks actual `GET /patient/context`, `GET /patient/dependents` and `POST /patient/context/switch` HTTP routes using `MockClient`. It also unmounts its widget tree before disposing its session UI controller. After the correction, **6/6 PASS** without weakening or modifying the production patient-context gate.

The six scenarios cover SELF/DEPENDENT remounting, hiding prior clinical state during pending switch, rejecting a mismatched patient response, initial verification gating, replacement of authenticated account session, and explicit SELF recovery after revoked dependent authority.

### Native lockfile and CI reproducibility

The patient `pubspec.lock` now records the Flutter test SDK and the direct test HTTP dependency. The tracked `.ci/flutter-pubspec-locks.sha256` manifest was regenerated and verified against all five tracked Flutter/pub lockfiles. The CI `flutter-web` matrix has a mandatory Patient-only `flutter test --no-pub --concurrency=1 test/patient_context_switch_test.dart` step after analyze and before build. New negative source checks reject removal, bypasses, duplication, wrong filter, and skipped patient matrix.

### Second independent PostgreSQL rehearsal and legacy transport contracts

After the first laboratory expired, a second independent rootless PostgreSQL 16
container (0.28 CPU, 520 MiB memory, 78 processes, randomly published loopback
port, private cluster storage) was created. It replayed **all 132 repository
Prisma migrations** and executed the version-controlled
`services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs` against
synthetic fixtures: **5/5 PASS**. All ephemeral scenario schemas were dropped.
The container was explicitly stopped, its Podman secret removed and the private
password file deleted after verification. The same script has been installed as
a mandatory step in the `rich-data-runtime` CI job, after migrations and before
rich synthetic fixture reset, with an explicit synthetic-database opt-in guard.
**No claim is made that the Forgejo Actions runner already executed it.**

ART-01 hardening replaced vulnerable local file reads/writes/unlinks. The older
transport phase 16, 19 and 21 source smoke tests still looked for exact,
now-insecure `readFile`, `writeFile` and `unlink` snippets. These three
source-only tests were updated to instead require private owned descriptors,
`O_NOFOLLOW`, exclusive writes and checked local leaf removal. Each of these
three historical scripts passed independently on Node 22 and all three are
included in the **24-file, 334/334-PASS** mandatory source regression suite
executed again after the final ART-01 contract updates.

### Ordered Node workspaces and bounded Flutter Web release

A further review found that the generic `npm run build --workspaces` traverses
the declared workspaces in manifest order, without explicitly building shared
`contracts`, `identity` and `security` before consuming application
workspaces. CI now requires these three shared builds in dependency order
after source gates and before the unchanged full build step. The anti-bypass
tests reject omission, reordering, skipped errors, duplicate gate and removal
of the complete final application build. The expanded **24-file 334/334-PASS**
source suite was rerun after adding this CI step.

The first Patient Web **release** compile exceeded a 820-second bounded
wall-time due to low CPU quotas and simultaneous Dart WebAssembly dry-run.
The retry with Flutter's documented `--no-wasm-dry-run` flag compiled
the real staging JavaScript release bundle successfully in 274 seconds,
with `main.dart.js` and `flutter_bootstrap.js` verified as nonempty.
This flag suppresses a *nonblocking* WebAssembly dry-run during the local
JavaScript build; the release CI remains configured with the default
WASM diagnostic enabled. No bundle was deployed.

### Four Flutter staging bundles and exact-SHA artifact validation

Patient (43 MB), Doctor (42 MB), Provider (43 MB) and Transport Provider
(41 MB) finished local Flutter staging **JavaScript release** builds with
`--no-wasm-dry-run`. These bundles were compiled against source SHA
`791d970e96b7c4314f331058fc450703436ec365` with
`https://api-v4-validation.invalid/api/v1` and have not been deployed.

The `.ci/v4-flutter-web-release-evidence.mjs` check verified every bundle
has a nonempty JS main, Flutter bootstrap and noindex HTML entrypoint,
and embeds exactly the compiled 40-character Git SHA and API endpoint.
Runtime synthetic tests reject wrong SHA/URL, invalid files, symbolic
links, unsupported app identifiers and malformed configuration. The
Flutter matrix CI now runs this mandatory check **after its default
`flutter build web --release`** (including the nonblocking WASM dry-run).
Native widget/browser and actual clinical API behavior are separate.

Six compiled API domain smoke scripts passed under Node 22 and were added
as a mandatory final step of the Node build job; source tests prevent
their omission, bypass or execution before building the API. This does
not substitute for runtime API endpoints or clinical UAT.

### Exact workspace compilation and Admin HTTP transport smoke

On Node 22.23.5 the complete CI-style Node sequence was run in an isolated
worktree: build `@carepoint/contracts`, `@carepoint/identity` and
`@carepoint/security`; execute the unchanged root
`npm run build --workspaces --if-present` (Admin, shared packages, API);
then run the **six compiled API domain smoke scripts**. Every step finished
with exit status 0. A Next.js-generated `apps/admin/next-env.d.ts` local
difference was inspected and restored; no application source was modified.

The compiled Admin app was started on an ephemeral **127.0.0.1-only** port
with cgroup limits, and tested by HTTP without valid account credentials or
backend mutation: `GET /login → 200`, `GET /security → 307`,
`GET / → 307`. The isolated server was stopped immediately afterward.
**This is neither a verified OTP login nor clinical/browser UAT.**
No existing VPS port or active server was altered.

The local Flutter and Node builds were performed against earlier commits
that differ from the final branch only by CI/tests/documentation. Revalidate
on the exact selected release SHA before recording any release gate as PASS.

### Existing V4 deployment: read-only localhost verification

On 2026-11-12 the **already running** V4 test stack was inspected
without a restart, write, new session, synthetic user or change of port:

- `GET http://127.0.0.1:4400/api/v1/health` returned **200** and the
  public status `ok` for `carepoint-api`.
- Existing Admin login `127.0.0.1:3400/login` and Patient/Doctor/Provider/
  Transport Provider sites on `127.0.0.1:8480..8483/` all returned **200**.
  These Flutter pages were explicitly labelled as browser test clients,
  with a `noindex,nofollow,noarchive` robots policy.
- Eight permissioned API GET routes — patient context and dependents,
  administrative patients, provider jobs and work queue, clinical timeline
  and clinical roster, and Admin transport report runs — returned **401**
  with no authentication token or response bodies inspected: **8/8
  unauthorized-access denials**. No state-changing request was sent.
- Read-only Git metadata at `/opt/carepoint-v4/control/CarePoint-V4`
  identified checkout commit
  `c0cbd542882038e17be2cd075f92df1b515450a2` (`main`). This does
  **not by itself establish the commit inside each running container**.

Separately, the published development candidate
`75e630043b8a6bda89e0e0c56ed75f8c4b3a7786` was tested again:
**24/24 source-test files, 332/332 PASS, 0 FAIL**.
Because running V4 container image provenance was not independently
attested to that candidate, none of these read-only HTTP checks closes
the separate 38-case negative-UAT matrix or the 52-case clinical UAT.

### Bounded Forgejo Flutter CI parallelism

Because the Forgejo runner shares a VPS with existing services (6 logical
CPUs, approximately 11 GiB RAM), the Flutter CI matrix now explicitly uses
`strategy.max-parallel: 1`. This prevents **the four Flutter web matrix
entries** from compiling simultaneously; Node and PostgreSQL jobs are still
independent and their runner-level resource use must be checked before
triggering the complete workflow. Negative source tests reject removal or
loosening of this matrix limit. The limit does not itself impose a per-job
memory cap or establish that Forgejo Actions has executed successfully.

### Release boundaries / still open

- All four Flutter analysis and bounded JavaScript release builds, and the Admin Next.js build, have passed. Full CI's default WebAssembly diagnostic, authenticated real API HTTP negatives and Forgejo Actions execution on the exact candidate are unverified; **do not infer PASS before logged outcomes**.
- SEC-03 still lacks authoritative facility/clinical endpoint integration; SEC-04 device GPS lifecycle needs real device UAT; SEC-07 dependent questionnaire policy needs a business/clinical decision.
- FIN-01 needs provider-authoritative payment reconciliation and exactly-once invoice settlement; TRN-01 needs unit/crew reservation and overlap validation. ADM-03 hard-delete/retention behavior requires approval.
- The 38-case negative regression specification and the 52-case live clinical UAT matrix are **not signed off**. **PRIMARY_READY and production release approval are not established**.
- V3, production, protected `main` and `desarrollo`, deployment ports, real records and real service credentials were not changed.
