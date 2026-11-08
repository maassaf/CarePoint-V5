# Patient Find Care Quick-Actions Regression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add executable Node18 source contracts protecting the existing Home/Find Care quick-action distinction.

**Architecture:** Read only the real `apps/patient-mobile/lib/main.dart`, extract bounded Dart source structures, and fail closed when expected wrappers, headers, conditional blocks or widget wiring disappear or duplicate. No Dart execution or generated substitute logic.

**Tech Stack:** Dart/Flutter production source; Node18 `node:test`, `node:assert/strict`, `node:fs` for source contracts.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-sixteenth-wave-patient-find-care-contract-design.md`

## Global Constraints

- Create only `apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`; no production changes or dependencies.
- Use exact source paths relative to test `import.meta.url`, assert unique ordered region boundaries, and use balanced delimiters for nested structures. Avoid whole-file absence assertions and generic JS reimplementations of Dart behavior.
- VPS operations exclusively installed VPS SSH Gateway, worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`.
- Never read `.ci` contents, any of the three dirty paths, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, `.env` or secrets.
- No Flutter/Dart, install, DB, network, Docker, sudo, push, merge, deploy, or live UAT claims.

## Review Focus

- Home communication shortcuts preserved while Find Care hides both.
- No direct alternate notification/message construction inside either header.
- Separate transport gate retains emergency and scheduled transport actions.
- Availability remains independent of the communication and transport conditions.
- Responsive `desired` count correctly tracks communication inclusion.

---

### Task 1: Node-only Patient quick-action source contract

**Files:**
- Create: `apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`

**Interfaces:**
- Consumes only existing Dart source, no imports of Flutter or production app.
- Produces deterministic `node:test` assertions for the five spec invariants.

- [ ] **Step 1: Write bounded source-extraction helpers** that assert unique method/constructor/gate markers and order. Use balanced delimiters to distinguish actual `Wrap.children` entries from nested callback arguments; fail closed on missing or repeated expected constructs.
- [ ] **Step 2: Add five named tests** for exact Home/Find Care `includeCommunications` wrappers, correct dashboard headers, guarded notification/messages with session/locale, independent emergency/transport/availability callbacks, and 5-versus-3 responsive layout. Assertions must refer to the real extracted source rather than JS copies of Dart logic.
- [ ] **Step 3: Run** `node --check apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs` and `node apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`. Expected 5/5 PASS. Since source behavior already exists, this is regression characterization, not a RED/GREEN production fix.
- [ ] **Step 4: Run a new-file whitespace check** and inspect the exact worktree dirty-path names. Document limitations: no rendered Flutter widget, localization UAT, or actual transport booking interactions.
- [ ] **Step 5: Independent spec and quality review.** Root commits only the new test file after clean review; keep the existing dirty paths untouched.
