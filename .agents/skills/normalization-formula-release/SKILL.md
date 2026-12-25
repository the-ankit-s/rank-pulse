---

name: normalization-formula-release
description: Create, test, shadow dry-run, and publish a versioned normalization formula using the whitelisted math AST, fixed-point BigInt/NUMERIC engine, 0.00001-precision Bun golden-dataset tests, and ioredis cache invalidation. Do NOT use for HTML parsing or UI layout work.
---

# Versioned Normalization Formula Release Skill

## When to Use

Use when configuring presets (`New`, `Old`, `Formula-2`, `z-score`, `equipercentile`) or cloning a custom versioned formula after an official exam board notification change.

## Workflow

1. **Validate Whitelisted AST (`zod`):** Restrict expressions strictly to `+`, `-`, `*`, `/`, `^`, `min`, `max`, `abs`, `sqrt`, `clamp`, `round` and variables `M_ij`, `M_ti`, `M_tg`, `M_g`, `M_q`, `M_iq`, `sd_shift`, `sd_global`, `pct_shift`, `base_shift_mean`, `max_marks`.
2. **Configure Fixed-Point Guards:** Specify rounding mode (`ROUND_HALF_UP`), decimal places, min/max score bounds, zero-division guards (`sd_shift == 0` -> `LOW_SAMPLE`), and Low-Mid-High confidence interval calculation from shift variance and sample size `n`.
3. **Run Mandatory Golden-Dataset Unit Tests (`bun test`):** Encode official notification worked examples to 5 decimal places. **Hard gate:** Block publish if `abs(actual - expected) >= 0.00001` on any case.
4. **Shadow Dry-Run & Distribution Diff:** Execute the draft formula read-only against live shift aggregates in Postgres and compute per-shift mean delta, min/max normalized delta, top-rank movement, and percentile flips.
5. **Atomic Publish & Rollback:** Swap the active formula pointer + write `audit_logs` inside a `drizzle-orm` transaction, invalidate `unstorage` / `ioredis` caches, and verify one-click rollback.
