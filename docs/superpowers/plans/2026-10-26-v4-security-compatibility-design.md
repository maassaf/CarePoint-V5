# CarePoint V4 Dependency Security and Compatibility Design

## Intent
Resolve the inherited Node CI security findings without disrupting working CarePoint V4 behavior, financial refund reservation safeguards, UAT data, or deployed services.

## Boundaries
- Recovery tags for `entorno-v4`, `v4/development`, and PR #49 are verified in Forgejo.
- Work exclusively in isolated `uat/v4-refund-reservation-cap-20261026` until validation and review.
- Leave `main`, V3, LIVE, Docker services, and running UAT images untouched.
- Never disable `npm audit` or security gates to create a green status.

## Existing usage audit (2026-10-26)
- Admin alone declares Next.js `16.3.8`. Static source search finds no explicit `use cache`, `use server`, or `next/image`; this lowers observed exposure but does not fix the vulnerable framework.
- API configures Nest Express with `bodyParser:false` and then `app.useBodyParser("json")` and `app.useBodyParser("urlencoded")`. Rejecting compressed payloads with `inflate:false` is a possible interim mitigation but changes request acceptance; do not change it without regression evidence.
- No own Multer `fileFilter` or `FileInterceptor` in API source. Multer is transitive via Nest platform Express.
- No own direct `fast-uri` consumption. It is transitive.
- Node CI `npm audit` blocks on Next.js 16.3.8, Multer 2.4.0, body-parser 2.3.0, fast-uri 3.1.8.

## Approaches
1. Code-only mitigations on existing versions: smallest dependency change, but Next.js has vulnerabilities without supported workarounds and npm audit remains red. Insufficient as final security remedy.
2. **Selected hybrid:** check actual usage first; preserve application APIs and behavior; choose narrow vendor-fixed component updates only for unresolved vulnerabilities; validate in isolated checkout before proposing any deployment.
3. Broad forced automatic upgrades: larger dependency graph and functional regression risk. Rejected.

## Success criteria
- Exact vulnerable packages move only to minimally acceptable fixed versions (Next.js 16.4.3 per CI; Multer >=2.5.0; body-parser >=2.4.0; fast-uri >=3.1.9), no unrelated major bumps.
- `npm audit` no reported high/critical vulnerabilities; document any remaining moderate issues.
- Existing financial targeted suite, source and compiled smoke matrices, Admin build and CI pass.
- Review changes before push; retain original recovery tags and rollout control.
- No change to financial logic or clinical workflow as part of dependency remediation.
