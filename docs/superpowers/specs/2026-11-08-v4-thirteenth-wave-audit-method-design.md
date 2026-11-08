# CarePoint V4 — Thirteenth Wave Safe Audit Method Label Design

Date: 2026-11-08

## Intent and observed source

Admin Security Operations shows security event action, result, actor and target. A denied API route currently projects as the generic `API_ROUTE` target because the backend deliberately prevents raw request URLs reaching the workspace. The API audit guard already records the HTTP method, and AdminSecurityService selectively exposes only a fixed uppercase method allowlist in `indicators`.

## Approaches

1. Show raw request URLs so admins can identify routes. **Rejected:** path IDs and query strings can contain patient identifiers, grants and tokens, so the existing privacy boundary must not be relaxed.
2. **Chosen:** show the independently allowlisted HTTP method next to `API_ROUTE` for denied authorization events. This adds useful action context without exposing the route or inventing URL sanitization.
3. Introduce trusted route templates for future denied events and a safe route-name mapping. Deferred until source/runtime consent, migration and privacy review; requires a reliable framework-derived template and explicit treatment of historical raw URL records.

## Behavior

- For `AUTHORIZATION_DENIED`, `result=DENIED`, `objectType=API_ROUTE`, display `GET · API_ROUTE`, `POST · API_ROUTE`, etc. only when the projected indicator is an exact uppercase method in `GET/POST/PUT/PATCH/DELETE`.
- With no safe method or any malformed value, display the previous `API_ROUTE` text unchanged. Never render raw URL, `objectId`, `requiredPermissions`, secret metadata or guessed route names.
- For every other security event, preserve the existing `targetRef ?? objectType` display unchanged (including account/session pseudonyms). Do not change sorting, filters, pagination, badges, permissions or the security API output.
- English code and tests, existing multilingual UI copy unaffected because HTTP methods and type identifier are not translated strings.

## Acceptance and limits

One pure dependency-free label helper, TypeScript declaration and a focused Node18 behavioral test, with a narrow source wiring check in the Admin card. RED on current UI/helper baseline then GREEN; existing security two-column source smoke and relevant clean tests remain PASS. No Next.js runtime/DOM authentication tests are available. Route-template display and deployed 401 diagnosis remain deferred, not claimed fixed.
