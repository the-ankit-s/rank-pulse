---

trigger: glob
globs:

- "**/admin/**"
- "**/auth/**"
- "**/rbac/**"
- "**/broadcasts/**"
- "**/audit/**"

description: better-auth RBAC middleware, Drizzle transactional audit logging, private student data governance, and zero-deploy publish gates.

---

# Admin Panel RBAC & Governance Rules

## Authentication & Role Matrix (`better-auth` + Hono)

- Enforce session validation and role checks in Hono middleware using `better-auth` before any admin handler executes:
  - **SUPER_ADMIN:** Exam cycle builder, parser publishing/rollback, unstripped failed-HTML captures, normalization formula publishing/rollback, final key batch re-scoring, attendance/vacancy tables, RBAC management, scheduler, and `@Rankmitra` broadcasts.
  - **KEY_MODERATOR:** Wrong-question review queue (tune thresholds, pin verified objection notes, dismiss false alarms), final key draft preview, duplicate/edited-HTML quarantine review, failed-HTML inspection, and cutoff note drafts.
  - **SUPPORT:** Roll-number lookup, fixing category/horizontal tags, handling explicit candidate-requested data deletions, and read-only audit log inspection.
- Apply strict `hono-rate-limiter` (`ioredis` store) on login, batch re-score triggers, and broadcast routes.

## Transactional Auditing & Data Governance

- Every mutating admin route MUST run inside `db.transaction(async (tx) => ...)` (`drizzle-orm`) so the domain change and `audit_logs` insert (actor ID, role, action, target ID, before/after JSON diff, timestamp) commit or roll back atomically.
- **No Automated Stripping:** Automated jobs, parser failure captures, and quarantine queues MUST retain full student records intact. Only explicit RBAC-audited `SUPPORT` or `SUPER_ADMIN` actions may edit or delete a student record.
- **Hard Publish Gates:** Block parser publishing if the 5–10 HTML fixture regression suite fails; block normalization publishing if any golden-dataset unit test differs by `0.00001` or more or if shadow dry-run hasn't been executed.
