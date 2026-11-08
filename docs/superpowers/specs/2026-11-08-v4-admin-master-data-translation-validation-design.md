# Admin Master Data Translation Validation — Design

**Date:** 2026-11-08
**Project:** CarePoint-V4, isolated candidate branch only

## Intent and contract

Before an administrator saves a medical specialty or provider category, verify that its EN, AR, FR, and ES labels each contain non-whitespace text. If any is missing, do not issue the save request; show clear localized feedback beside each missing input. As the user corrects the value, its error immediately disappears, and a later Save proceeds normally. The API remains the authority and retains its existing validation.

## Diagnosis

`apps/admin/app/master-data/page.tsx` currently calls the mutation endpoint without validating `labels`. Its buttons are outside a form; adding HTML `required` alone does not intercept these direct handlers. The API module trims and rejects empty strings in any of EN/AR/FR/ES. Both new and edited rows can have a missing label; `normalizeLabels` can expose incomplete legacy labels.

## Approaches

1. **Selected: shared pure four-language validation, independent attempt state for each form, and inline field feedback.** Prevents avoidable API requests and automatically clears corrected errors without extra stored error lists.
2. Rely on server errors or add only `required` attributes. Rejected: does not prevent direct submission or identify each missing field in place.
3. Build a form library/schema framework. Rejected: unnecessary dependencies and scope.

## Behavior

- Initial forms have no premature red errors; Save with blank/whitespace labels shows an error for each missing locale.
- Specialty and provider-category forms have independent validation-attempt flags; switching tabs retains drafts normally.
- Field correction removes the corresponding error while retaining errors on still-missing fields.
- Cancel, choose an edited row, and successful save clear that form's validation-attempt flag.
- A valid Save uses the existing POST/PATCH payload and backend error flow unchanged; deactivation and other fields are not in scope.
- Inputs expose `required`, `aria-invalid`, and accessible error associations; messages follow portal language EN/AR/FR/ES while each label's language code remains clear.

## Constraints and verification

- No changes to backend validation, data, V3, services, main branch, protected/dirty files, or environment variables; no push/merge/deploy.
- Prefer a dependency-free ESM `.mjs` helper plus matching `.d.mts` declaration; this makes Node 18 import behavior explicit without changing package-wide module settings. It must also resolve correctly from the Next/TypeScript page.
- Helper input accepts nullable/undefined partial EN/AR/FR/ES label maps; it neither coerces non-string input into labels nor changes the API's trimming requirement.
- Error IDs include both form identity and locale; `aria-invalid` is true only when Save was attempted and that field is still missing. Prefer focusing the first invalid field after a rejected Save.
- Node 18 is below this project's supported Node 22 version, and the VPS lacks a supported Next/React UI test runtime. Pure helper tests do **not** prove UI wiring or inline accessibility; schedule those checks for Node 22 and authenticated UAT.
