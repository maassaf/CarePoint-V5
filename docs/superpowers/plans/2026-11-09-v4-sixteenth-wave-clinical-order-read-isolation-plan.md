# Clinical Order Target Ownership Isolation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent a provider from decrypting another provider's clinical order based only on authorship of a different same-patient order.

**Architecture:** Restrict the foreign-target fallback inside `OrdersService.orderAccessBasis` to treatment and consent. Preserve own-target authorship, patient self access and patient-level own-author orders list. Exercise actual method bodies in a synthetic Node18 VM with mocked Prisma/presenter/audit boundaries.

**Tech Stack:** Nest/Prisma TypeScript production source; built-in Node18 `node:test`, `assert`, `fs`, `vm` test harness.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-sixteenth-wave-clinical-order-read-isolation-design.md`

## Global Constraints

- Only modify `services/api/src/modules/orders/orders.service.ts` and create `services/api/scripts/v4-clinical-order-target-read-isolation.test.mjs`.
- No schema, controller, FHIR, lab-result write-policy, role-permission, dependency, `.env`, deployment or data changes.
- VPS operations only through installed VPS SSH Gateway, isolated candidate worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`.
- Never read `.ci` contents, known three dirty paths, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, secrets.
- No installs, Docker, sudo, DB, live HTTP, push, merge, deploy or release claims.

## Review Focus

- Authorship of the requested order is sufficient; authorship of another order is not.
- Denial stops before decryption/presentation and success audit.
- Treatment relationship and valid consent still grant foreign-order read.
- Patient self branch and patient-level authorship list filtering remain unchanged.
- No changes to lab-result write authorization or external FHIR routes.

---

### Task 1: Narrow target-record authorization check

**Files:**
- Modify: `services/api/src/modules/orders/orders.service.ts`
- Create: `services/api/scripts/v4-clinical-order-target-read-isolation.test.mjs`

**Interfaces:**
- Consumes `orderAccessBasis(principal, order)` and existing `providerPatientAccessBasis(providerId, patientId)` return values (`OWN_AUTHORSHIP`, `TREATMENT_RELATIONSHIP`, `PATIENT_CONSENT`, `null`).
- Produces the existing `{ basis, patientView } | null` structure, never treating patient-level `OWN_AUTHORSHIP` as authorization for a different provider's order.

- [ ] **Step 1: RED.** Build bounded, fail-closed extraction of actual `getOrder`, `orderAccessBasis` and patient-level helper bodies from the real TypeScript source into a VM. Use mock provider/order/patient delegates, audit, presenter and exceptions; prove current foreign-order leak with A-owned historical order and foreign B target. Include own-order, treatment, consent, patient-self, denial/no-presenter, and list-provider-filter source guard.
- [ ] **Step 2: Run RED:** `node services/api/scripts/v4-clinical-order-target-read-isolation.test.mjs`, showing wrong-owner expectation fail while control cases pass.
- [ ] **Step 3: Fix only `orderAccessBasis`** after the requested-target own-provider early return: allow patient-level fallback exactly for `TREATMENT_RELATIONSHIP` or `PATIENT_CONSENT`; return null for `OWN_AUTHORSHIP` or missing basis.
- [ ] **Step 4: GREEN:** run focused test plus clean relevant clinical-orders source smoke(s) identified without reading `.ci` or protected files; `node --check` on new test; exact-path tracked/new-file whitespace checks. Record Node18-only limits.
- [ ] **Step 5: Independent spec/security review.** Root stages and commits exactly the two authorized paths after reviewer approval. Preserve all user-dirty files and active services.
