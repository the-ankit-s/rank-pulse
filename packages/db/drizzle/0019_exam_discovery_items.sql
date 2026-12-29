-- Additive migration: automated exam cycle discovery inbox & settings

CREATE TABLE IF NOT EXISTS "exam_discovery_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "source_type" text NOT NULL,
  "source_url" text NOT NULL,
  "source_url_sha256" text NOT NULL,
  "raw_title" text NOT NULL,
  "published_at_source" timestamp with time zone,
  "official_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "detected_hosts" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "suggested_payload" jsonb NOT NULL,
  "duplicate_cycle_id" uuid REFERENCES "public"."exam_cycles"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'PENDING' NOT NULL,
  "created_cycle_id" uuid REFERENCES "public"."exam_cycles"("id") ON DELETE SET NULL,
  "reviewed_by" text,
  "reviewed_at" timestamp with time zone,
  "dismiss_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "exam_discovery_items_url_sha_uidx"
  ON "exam_discovery_items" USING btree ("source_url_sha256");

CREATE INDEX IF NOT EXISTS "exam_discovery_items_status_created_idx"
  ON "exam_discovery_items" USING btree ("status", "created_at");

ALTER TABLE "runtime_settings"
  ADD COLUMN IF NOT EXISTS "exam_discovery_enabled" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_interval_ms" integer DEFAULT 1800000 NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_sarkari_url" text DEFAULT 'https://www.sarkariresult.com/answerkey/' NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_telegram_handle" text DEFAULT 'SarkariResult2012',
  ADD COLUMN IF NOT EXISTS "exam_discovery_supported_only" boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_last_run_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "exam_discovery_last_status" text,
  ADD COLUMN IF NOT EXISTS "exam_discovery_last_error" text;
