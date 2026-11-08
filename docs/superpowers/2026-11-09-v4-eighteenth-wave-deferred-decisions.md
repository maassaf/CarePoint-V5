# CarePoint V4 — Eighteenth-wave deferred decisions

State: **NOT_RUN**. This register records pending decisions from the round18 review evidence supplied for this documentation task; it does not report new execution, database reproduction, or live UAT. Scope is V4 only; V3 is unaffected.

## 1. Clinical lab: successful write followed by read 403

- **Evidence / uncertainty:** Delegated `LAB_RESULT_ENTRY` / `LAB_RESULT_VALIDATE` writes are followed by `getOrder`, whose read authorization can return 403. The external-import `READY` versus result `ENTERED` distinction is inferred from the reviewed flow, not confirmed by a database reproduction. A 403 on the follow-up read must not be described as proof that the preceding write failed or succeeded in a live environment.
- **Pending choice:** **A — Target-read-basis preflight:** check the target read authorization before the write. This can avoid a write followed by an unreadable response, but may block otherwise authorized delegated writes and needs an agreed read policy; a preflight alone does not remove authorization races. **B — Minimal receipt:** return only an authorized, minimal write acknowledgement rather than requiring a full order read. This can preserve delegated write capability but needs an explicit response contract, disclosure policy, and client handling for missing order details.
- **Owner / policy question:** Clinical workflow owner and authorization/API owners: must delegated writers also be able to read the order, or is a restricted write receipt the intended contract? Confirm expected external-import and result status semantics before selecting A or B.
- **Safe next test action — NOT_RUN:** With a controlled fixture and explicit role matrix, test delegated entry and validation separately; capture write outcome, follow-up read authorization, returned receipt, and authoritative persisted state without assuming status transitions.

## 2. Shared four-app MFA submit guard

- **Evidence / uncertainty:** The shared UI can submit short or nondigit MFA input; the backend validates against `/^\d{6}$/`. No Flutter execution is available in this environment.
- **Pending choice:** Add only trim plus a six-ASCII-digit submit guard, retaining backend validation as authoritative. This reduces avoidable invalid requests without changing MFA policy; it must not silently remove internal characters or accept Unicode digits.
- **Owner / policy question:** Authentication and shared app UI owners: confirm that surrounding whitespace may be trimmed and that every affected app uses the same six-ASCII-digit input and error contract.
- **Safe next test action — NOT_RUN:** In a Flutter-capable environment, cover all four apps with empty, short, long, alphabetic, internal-space, Unicode-digit, valid six-digit, and surrounding-whitespace cases; verify invalid input never submits and backend rejection remains handled.

## 3. Patient Transport saved-location provenance

- **Evidence / uncertainty:** Optional `placeId` / source metadata is lost when a selected saved location is reconstructed as a manual location. Route preview remains supported by address / coordinates; an ETA failure has not been proven.
- **Pending choice:** Preserve the saved-location identity and optional metadata, or explicitly normalize to a manual snapshot under an agreed provenance contract. Preservation retains origin context but requires clear freshness and identity semantics; normalization simplifies the payload but intentionally discards that context. Neither option should be framed as a demonstrated ETA fix.
- **Owner / policy question:** Patient Transport product and location/API owners: is the submitted location a reference to a saved entity or a trip-time snapshot, and what does `source` mean after selection or editing? Resolve provenance semantics before implementation.
- **Safe next test action — NOT_RUN:** Trace controlled saved and manual location fixtures through selection, edits, submission, and route preview; compare identity, optional metadata, address, and coordinates. Test ETA behavior separately and report only observed outcomes.

## 4. Separate auth-helper downstream-503 behavior

- **Evidence / uncertainty:** Deferred review concern: `verifyIssuedAdminSession` may revoke a refreshed session when a downstream dependency returns 503. This is separate from the Admin BFF cookie fix; no new reproduction is claimed here.
- **Pending choice:** Distinguish transient downstream unavailability from invalid-session evidence, or retain revocation under an explicitly approved security policy. Preserving a session through transient failures improves availability but must not weaken handling of proven invalid sessions; revocation can force unnecessary sign-in during outages.
- **Owner / policy question:** Authentication/security owners: which verified failure classes justify revocation, and which require a retryable service-unavailable response without session invalidation?
- **Safe next test action — NOT_RUN:** Use isolated dependency mocks to exercise refresh success followed by downstream 503, genuine invalid-session failures, and recovery; assert session-store effects, response classification, and cookie behavior independently of the BFF cookie regression tests.

## Validation and scope limits

- **State: NOT_RUN.** Runtime available for this review context is Node 18; Flutter and Dart are absent. No live UAT was performed for this register.
- Three original dirty files are excluded from this task. This register neither identifies them without supplied evidence nor claims their contents were inspected or changed.
- This documentation task does not modify code, tests, Git state, VPS state, or V3. It assigns no completion percentage and makes no passing-validation claim.
- **Owner / release question:** Engineering and release owners must choose the supported runtime and Flutter-capable validation environment, identify excluded changes in their own release review, and authorize any live UAT.
- **Safe next test action — NOT_RUN:** In the approved environment, record runtime/tool versions and execute only the selected decision's focused checks before broader regression or live UAT; keep excluded changes and V3 outside this scope.
