---

name: wrong-question-detector
description: Implement or tune the crowdsourced wrong-question detector (top 10% cohort, >=30 attempts, >=60% rival share, >=3x lead over tentative key, shuffled option matching, SSC ₹100 context) using Drizzle SQL aggregations, ioredis caching, and Key Moderator review queue. Do NOT use for final-key batch re-scoring.
---

# Crowdsourced Wrong-Question Detector Skill

## When to Use

Use when implementing or tuning the objection-detection aggregation job, candidate challenge UI, or Admin Wrong-Question Review Queue.

## Workflow

1. **Isolate Clean Top-10% Cohort:** Exclude `quarantine` rows. Compute shift-wise top `10%` raw-score cutoff in Postgres via `drizzle-orm` window functions (`PERCENT_RANK` / `NTILE`). Skip any `question_id` whose shift has fewer than `30` top-cohort attempts (admin-configurable).
2. **Aggregate Canonicalized Options:** Group attempts by `(question_id, canonical_option_key)` using normalized option text or canonical option ID so shuffled paper variants aggregate accurately.
3. **Apply Priority & Suppression Rules:** Flag `HIGH_OBJECTION_PRIORITY` ONLY when the leading non-official option captures `>= 60%` of top-cohort attempts AND beats the tentative official key by `>= 3x`. Suppress alerts on split-vote tricky questions.
4. **Cache & Wire Moderator Queue:** Cache shift objection summaries in `unstorage` / `ioredis`, display top-cohort option shares + challenge fee context (`₹100` on SSC exams) to candidates, and expose RBAC-guarded Hono endpoints for `KEY_MODERATOR` / `SUPER_ADMIN` to tune thresholds, pin verified objection notes, or dismiss false alarms with transactional `audit_logs`.
