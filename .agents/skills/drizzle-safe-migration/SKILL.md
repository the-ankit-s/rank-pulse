---

name: drizzle-safe-migration
description: Design and migrate PostgreSQL schemas using drizzle-orm, postgres (postgres.js), and drizzle-kit with NUMERIC(12,5) precision, immutable versioning tables, and zero-downtime migration checks. Do NOT use for frontend UI or parser regex editing.
---

# Safe Drizzle & PostgreSQL Migration Skill

## When to Use

Use whenever adding or modifying database tables for exam cycles, parser versions, normalization formulas, candidate scorecards, snapshots, quarantine, or audit logs.

## Workflow

1. **Enforce Column Types:** Use PostgreSQL `numeric('...', { precision: 12, scale: 5 })` for all scores, marks, and normalized metrics; `jsonb` paired with shared `zod` types for declarative parser profiles and extra exam fields; `timestamptz` for all dates/schedules.
2. **Preserve Immutability & Indexing:** Give versioned tables (`parser_profiles`, `normalization_formulas`, `score_snapshots`) unique `(exam_cycle_id, version)` constraints and partial/composite indexes for fast shift, category, and `roll_number` lookups.
3. **Generate & Inspect SQL:** Run `bunx drizzle-kit generate` and inspect the generated SQL migration file to confirm no accidental column drops or destructive casts on live student data.
4. **Verify & Lint:** Run `bunx drizzle-kit migrate` against the local test database using `dotenv-cli`, run `bun test` for query contracts, and format schema files with `bunx biome check --write`.
