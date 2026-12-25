---

trigger: glob
globs:

- "**/scoring/**"
- "**/normalization/**"
- "**/analytics/**"
- "**/ranks/**"
- "**/objections/**"

description: Exact fixed-point BigInt/Postgres NUMERIC math, whitelisted normalization AST, ioredis distribution caching, date-fns tie-breakers, and wrong-question detection.

---

# Scoring, Normalization & Analytics Invariants

## Exact Fixed-Point Math (Postgres NUMERIC + Scaled BigInt)

- Store all marks, bonus values, normalized scores, accuracy percentages, and diffs in PostgreSQL `NUMERIC(12, 5)` columns via `drizzle-orm`.
- Perform TypeScript arithmetic using a dedicated fixed-point scaled `BigInt` decimal module (zero floating-point drift, explicit `ROUND_HALF_UP` rounding mode, configurable decimal places). Never use raw JS `number` floats for score math.
- Compute per-section (`Subject-1`..`Subject-4`) counts: `attempted`, `unattempted` (`N/A`), `right` (`R`), `wrong` (`W`), `marks`, and `subject_rank`.
- Always return `bonus_marks` explicitly alongside `bonus_included_in_total` so candidates see when bonus marks are already factored into total score.
- Generic fallback calculator accepts `zod`-validated custom positive (`right_marks`) and negative (`wrong_marks`) fields without altering exam-cycle configs.

## Whitelisted Normalization AST

- Evaluate formula expressions strictly via a typed recursive-descent AST supporting ONLY:
  - **Operators/Functions:** `+`, `-`, `*`, `/`, `^`, `min`, `max`, `abs`, `sqrt`, `clamp`, `round`
  - **Variables:** `M_ij`, `M_ti`, `M_tg`, `M_g`, `M_q`, `M_iq`, `sd_shift`, `sd_global`, `pct_shift`, `base_shift_mean`, `max_marks`
- Enforce score floor/ceiling bounds and **zero-division guards** (`sd_shift == 0` or low-count shift falls back cleanly and attaches `LOW_SAMPLE`).
- Support maintained presets (`New`, `Old`, `Formula-2`, `z-score`, `equipercentile`) and cloned custom immutable versions validated via `zod`.

## Ranks, Statistical Bands & Tie-Breakers

- **Confidence Intervals:** Compute `Low - Mid - High` normalized mark bands from shift variance and submission count `n`; attach a `Low Sample` warning badge whenever a shift or horizontal category (`EX_SM`, `OH`, `VH`, `HH`, `OTHER_PWD`) is below the minimum reliable count.
- **Selection-Bias Weighting:** Weight submitted score buckets against admin-maintained expected attendance tables (by shift and vertical category) to output both `uploaded_rank` and `projected_overall_rank_range`.
- **Mark-by-Mark Distribution & Shift Difficulty:** Pre-aggregate score histograms in `ioredis` / Postgres materialized snapshots so distribution slider queries (exact score, at-or-above, below for both Raw and Normalized) respond in sub-50ms. Order shifts from hardest (lowest mean) to easiest (highest mean) with candidate counts.
- **Tie-Breaker Preview:** Compare DOB/age deterministically with `date-fns` alongside section scores and alphabetical name strictly per the exam cycle's configured sequence; output `shared_score_rank`, `tie_broken_rank`, and `deciding_rule`.

## Crowdsourced Wrong-Question Detection

- Exclude quarantined rows. Evaluate each `question_id` ONLY when its shift has at least `30` attempted entries in the top `10%` cohort (admin-tunable).
- Group shuffled paper variants by `(question_id, canonical_option_key)` derived from normalized option text or canonical option ID.
- Flag `HIGH_OBJECTION_PRIORITY` ONLY when a single non-official option captures at least `60%` of top-cohort attempts AND beats the tentative official key by `3x` or more; suppress alerts on split-vote tricky questions. Include exam challenge-fee context (e.g., `₹100` on SSC exams).
