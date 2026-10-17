# CarePoint V4 — Orphan appointment notifications (Issue #41)

## Problem and safety
The V4 UAT operational-data reset removed legacy appointments but deliberately preserved immutable notification/template-binding evidence. The PostgreSQL shadow contained **2,420** NotificationEvent records of type APPOINTMENT with missing Appointment IDs, with **9,680** associated delivery records; these records cannot be deleted casually because NotificationEventTemplateBinding rows are protected by an immutable DELETE/UPDATE trigger. Do not drop, disable, or bypass that trigger and do not reset users, templates, or unrelated notifications.

## Implementation
- `NotificationsService.list`: parameterized, account-scoped PostgreSQL query selects valid inbox event IDs before the 200-row limit, excluding an APPOINTMENT event unless its referenced Appointment still exists. A second Prisma query loads deliveries and immutable pinned template bindings, preserving the original descending order. Unrelated notification categories are unaffected.
- `NotificationsService.markRead`: an account-scoped, atomic parameterized SQL UPDATE refuses to mark a stale orphan appointment notification as read. It returns the same NotFound as a missing or unauthorized item.
- `NotificationOutboxStoreService.routingContext`: appointment existence is checked for **every** APPOINTMENT template, not just reminders, so pending orphan notification deliveries become SKIPPED rather than being sent. Reminder-specific time/status/generation checks remain intact.
- No schema migrations and no mutation or deletion of historic audit records.

## Verified evidence
- TypeScript check: PASS; NestJS build: PASS.
- PostgreSQL shadow integration script: `services/api/test/v4-orphan-inbox.postgres.test.cjs`, output in `/opt/carepoint-v4/backups/uat-financial-rebaseline-20261017/orphan-inbox-shadow-integration.log`: PASS for hiding a historical orphan, denying mark-read, suppressing stale outbox, retaining unrelated events, rendering a legitimate appointment event despite 205 newer orphan events, enforcing account scope, rollback and immutable binding preservation.
- Database used: UAT shadow (network-isolated, no public database port). Test writes were rolled back; no active V3/V4 database was touched.

## Remaining steps
- Full CI and browser notification inbox UAT in patient/doctor views, with locale and RTL checks.
- Validate retry behavior under a concurrent appointment deletion and any delivery already handed to a third-party service. The worker denies orphans at routing time, not a remote recall of previously delivered notifications.
- Coordinate promotion with PR #38 and the eventual operational reset, without bypassing Forgejo status gates.
