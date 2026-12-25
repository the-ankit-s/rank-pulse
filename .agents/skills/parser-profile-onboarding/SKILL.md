---

name: parser-profile-onboarding
description: Build, test, and publish a declarative versioned JSON response-sheet parser profile (v1, v2, v3) using Zod schemas, unstorage/ioredis invalidation, ofetch allowlists, and Bun regression tests on complete unstripped student HTML fixtures. Do NOT use for normalization formulas or final answer-key diffing.
---

# Parser Profile Onboarding & Regression Skill

## When to Use

Use when onboarding a new exam board template (SSC, RRB, TCS iON, State boards) or updating selectors when an exam body modifies its response-sheet HTML structure.

## Workflow

1. **Load Private Sample Fixtures:** Pull 5–10 complete `.html` response sheets (multiple shifts, languages, unattempted markers, bonus/dropped items) from private internal storage or a `.gitignore`d local fixture folder. Never strip student data from fixtures.
2. **Author Zod-Validated Declarative Profile (`vN`):**
   - `allowed_hosts`, `ofetch` timeout ms, and allowed request headers.
   - Ordered **fallback selector chains** (CSS/XPath) for full student metadata (`name`, `roll_number`, `dob`, `exam_date`, `exam_time`, `venue`, `exam_subject`) and question blocks (`question_id`, `section`, `chosen_option`, `official_key`, `option_texts`).
   - Bounded/linear-time regexes and **token maps** (`Right`, `Wrong`, `Unattempted` e.g. `--`/`Not Attempted`, `Bonus`/`Dropped`).
   - **Section normalizer** (`Subject-1`..`Subject-4`) and **option text normalizer** for shuffled-paper matching.
3. **Visual Sandbox & Bun Regression Suite:** Preview parsed fields in the Admin Visual Sandbox and run `bun test` against all 5–10 saved shift fixtures asserting 100% deterministic parity and full student metadata retention.
4. **Publish & Invalidate Cache:** Save the immutable row in Postgres inside a `drizzle-orm` transaction with `audit_logs`, flip the active pointer, broadcast invalidation over `ioredis` so `unstorage` / memory caches refresh instantly, and verify one-click rollback to `v(N-1)`.
5. **Verify Failure Capture:** Confirm > 2% parse failures over a rolling 5-minute `ioredis` window capture the complete unstripped `.html` upload into private RBAC-gated storage.
