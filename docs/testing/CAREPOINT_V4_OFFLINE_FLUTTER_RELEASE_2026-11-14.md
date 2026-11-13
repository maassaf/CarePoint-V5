# CarePoint V4 — offline Flutter Web release integrity

**Checkpoint:** 2026-11-14

## Scope and risk

The original exact-source candidate, fc2ed0eb1a25e9942f9f1f44ddd6a48a005f58d7, passed
Forgejo Actions run 1218 (seven jobs). In an isolated no-egress browser lab, however,
the four initial Flutter release web bundles attempted to load CanvasKit from
www.gstatic.com and Roboto from fonts.gstatic.com. Their index and JavaScript
files all returned HTTP 200 while the actual login UI remained blank. Thus the
previous build validation did not prove offline runtime usability.

Flutter 3.47.2 enables external web resources by default. The correct permanent
solution is to build using --no-web-resources-cdn, preserving release-mode
hardening, source SHA, bounded CI and all application functionality.

## Changes in this branch

- The V4 Forgejo Flutter matrix builds with --no-web-resources-cdn.
- A new V4-only Dockerfile (ops/test-v4/Dockerfile.flutter-web) builds with
  the same flag; all four V4 Compose services reference this dedicated file.
  The shared V2/V3 Dockerfile is deliberately unchanged.
- Mandatory exact-SHA release evidence verifies the compiled bundle's local
  CanvasKit configuration and non-symlinked CanvasKit JS/WASM assets.
- The gate also verifies the local Roboto fallback file and the matching
  Flutter FontManifest declaration.
- Negative tests cover missing fonts, missing CanvasKit, incorrect manifest,
  restoring the external CDN, source SHA and API base mismatch.
- The existing WASM diagnostic dry run remains enabled in the official CI.
- No app source logic, user access controls, container images, ports or live
  environments are changed by this patch.

## Evidence and strictly scoped claims

At the initial checkpoint, the offline-feature branch passed 476/476
source-regression tests across 34 files, and the repository security scanner
passed on 1,994 tracked text files. These tests are not clinical UAT.

A Patient Flutter build performed with --no-web-resources-cdn and an isolated
HTTPS API base succeeded. The bundled local CanvasKit, FontManifest and Roboto
were inspected. The same build retained its original source SHA
and complied with a test-only HTTPS release API base. A real Chromium browser using an explicit lab-certificate
public-key pin rendered the full Patient login page with HTTP 200 and no
JavaScript errors or failed external requests. The source SHA was identical.
The 127.0.0.1 host mapping and two-day certificate are local, synthetic,
temporary test infrastructure. They are not public TLS or domain readiness.

Further Doctor, Provider and Transport Provider bundle builds and UI checks
must be recorded separately; do not infer that Patient browser PASS means
all four UIs are usable.

## Security constraints

CarePointMobileReleaseConfig requires an HTTPS API with a non-development host,
an explicit staging or production environment, and a full 40-character release
SHA. Preserve that validation. Never weaken it to allow an HTTP release app.

Never commit laboratory keys, synthetic credentials, user tokens, environment
files, screenshots containing sensitive data, private CA files, or fixture
databases. All UAT runs require separate proof that the API and all relevant
frontends use the intended SHA.

Existing V3 and V4 deployments, their data and routes, protected branches
(main, desarrollo), and recovery tags remain untouched.

## Remaining obligations

This change is not clinical acceptance. The selected 52-case visual and live
functional UAT, 38 negative acceptance cases, five release-policy decisions,
provenance of each actually served artifact, and real public ingress/TLS require
their own evidence and approvals. PRIMARY_READY must stay false.
