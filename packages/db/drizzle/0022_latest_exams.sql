-- Additive migration: automated Latest Released Exams / Recruitment Notices

CREATE TABLE IF NOT EXISTS "latest_exams" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "source_url" text NOT NULL,
  "source_url_sha256" text NOT NULL,
  "canonical_exam_key" text,
  "title" text NOT NULL,
  "raw_title" text NOT NULL,
  "exam_body" text DEFAULT 'OTHER' NOT NULL,
  "advertisement_no" text,
  "short_summary" text,
  "total_vacancies" integer,
  "application_begin_at" date,
  "last_date_apply" date,
  "published_at_source" timestamp with time zone,
  "important_dates" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "application_fees" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "age_limit" jsonb DEFAULT '{"asOnDate":null,"minAge":null,"maxAge":null,"notes":[]}'::jsonb NOT NULL,
  "vacancy_rows" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "category_vacancies" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "official_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "linked_exam_cycle_id" uuid REFERENCES "public"."exam_cycles"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'PUBLISHED' NOT NULL,
  "updated_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "latest_exams_url_sha_uidx"
  ON "latest_exams" USING btree ("source_url_sha256");

CREATE INDEX IF NOT EXISTS "latest_exams_canonical_key_idx"
  ON "latest_exams" USING btree ("canonical_exam_key");

CREATE INDEX IF NOT EXISTS "latest_exams_status_pub_idx"
  ON "latest_exams" USING btree ("status", "published_at_source");

CREATE INDEX IF NOT EXISTS "latest_exams_last_date_idx"
  ON "latest_exams" USING btree ("last_date_apply");

ALTER TABLE "runtime_settings"
  ADD COLUMN IF NOT EXISTS "latest_exams_enabled" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "latest_exams_auto_publish" boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS "latest_exams_supported_only" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "latest_exams_listing_url" text DEFAULT 'https://www.sarkariresult.com/latestjob/' NOT NULL;
