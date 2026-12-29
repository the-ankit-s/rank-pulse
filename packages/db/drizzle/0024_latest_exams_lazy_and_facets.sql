-- Additive zero-downtime migration adding lazy detail tracking and compact
-- indexed filter facets (qualifications, age bounds, fees, state tags).

ALTER TABLE "latest_exams"
  ADD COLUMN IF NOT EXISTS "detail_loaded" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "detail_fetched_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "qualifications" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "min_age_years" integer,
  ADD COLUMN IF NOT EXISTS "max_age_years" integer,
  ADD COLUMN IF NOT EXISTS "fee_general_inr" integer,
  ADD COLUMN IF NOT EXISTS "has_zero_fee" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "female_exempt" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "state_tags" jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Mark any already-parsed rows (those with dates/summary/vacancies/links) as detail_loaded = true.
UPDATE "latest_exams"
SET
  "detail_loaded" = true,
  "detail_fetched_at" = COALESCE("last_checked_at", "updated_at", "created_at")
WHERE
  "detail_loaded" = false
  AND (
    "short_summary" IS NOT NULL
    OR jsonb_array_length("important_dates") > 0
    OR jsonb_array_length("vacancy_rows") > 0
    OR jsonb_array_length("official_links") > 0
  );
