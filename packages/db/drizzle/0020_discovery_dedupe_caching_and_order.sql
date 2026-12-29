-- Additive migration: discovery link dedupe, canonical cross-source merge,
-- release-order sorting, ETag/SHA-256 caching, seen_at unread inbox, and
-- PRIMARY_WITH_FALLBACK adaptive IST scheduling.

ALTER TABLE "exam_discovery_items"
  ADD COLUMN IF NOT EXISTS "canonical_exam_key" text,
  ADD COLUMN IF NOT EXISTS "also_seen_in" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "source_rank" integer,
  ADD COLUMN IF NOT EXISTS "seen_at" timestamp with time zone;

CREATE INDEX IF NOT EXISTS "exam_discovery_items_canonical_key_idx"
  ON "exam_discovery_items" USING btree ("canonical_exam_key");

CREATE INDEX IF NOT EXISTS "exam_discovery_items_release_order_idx"
  ON "exam_discovery_items" USING btree ("status", "published_at_source" DESC NULLS LAST, "created_at" DESC);

ALTER TABLE "runtime_settings"
  ADD COLUMN IF NOT EXISTS "exam_discovery_source_strategy" text DEFAULT 'PRIMARY_WITH_FALLBACK' NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_schedule_mode" text DEFAULT 'AUTO_ADAPTIVE' NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_sarkari_rss_url" text DEFAULT 'https://www.sarkariresult.com/feed/' NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_fast_watch_until" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "exam_discovery_config_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_source_states" jsonb DEFAULT '{}'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "exam_discovery_last_scan_summary" jsonb;
