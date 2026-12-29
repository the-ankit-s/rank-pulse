-- Additive zero-downtime migration for self-cleaning Latest Exams retention,
-- update tracking, dynamic breakdown tables (State/Zone/Category-wise), and factual FAQs.

ALTER TABLE "latest_exams"
  ADD COLUMN IF NOT EXISTS "exam_date_iso" date,
  ADD COLUMN IF NOT EXISTS "expires_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "content_sha256" text,
  ADD COLUMN IF NOT EXISTS "last_source_update_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "last_checked_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "update_note" text,
  ADD COLUMN IF NOT EXISTS "extra_tables" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "faqs" jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS "latest_exams_expires_at_idx"
  ON "latest_exams" ("expires_at");

-- Backfill expires_at for any existing rows (last_date + 120d, else published/created + 90d).
UPDATE "latest_exams"
SET "expires_at" = CASE
  WHEN "last_date_apply" IS NOT NULL THEN ("last_date_apply"::timestamptz + INTERVAL '120 days')
  ELSE (COALESCE("published_at_source", "created_at") + INTERVAL '90 days')
END
WHERE "expires_at" IS NULL;

ALTER TABLE "runtime_settings"
  ADD COLUMN IF NOT EXISTS "latest_exams_top_list_sync_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "latest_exams_top_list_interval_hours" integer NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS "latest_exams_post_exam_grace_days" integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS "latest_exams_awaiting_exam_grace_days" integer NOT NULL DEFAULT 120,
  ADD COLUMN IF NOT EXISTS "latest_exams_backfill_closed_window_days" integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS "latest_exams_keep_linked_cycles" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "latest_exams_last_list_sha256" text,
  ADD COLUMN IF NOT EXISTS "latest_exams_last_list_sync_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "latest_exams_last_purge_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "latest_exams_last_purge_count" integer NOT NULL DEFAULT 0;
