-- Additive migration: DB-backed reusable exam config blueprints

CREATE TABLE IF NOT EXISTS "exam_config_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug_key" text NOT NULL UNIQUE,
  "display_name" text NOT NULL,
  "exam_body" text NOT NULL,
  "region_type" "region_type" NOT NULL,
  "supported_languages" jsonb NOT NULL,
  "marking_scheme" jsonb NOT NULL,
  "tie_breaker_sequence" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "extra_fields_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "allowed_hosts" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "challenge_fee_inr" integer,
  "parse_failure_threshold_pct" numeric(12, 5) DEFAULT '2.00000' NOT NULL,
  "objection_thresholds" jsonb,
  "default_parser_template_key" text,
  "default_normalization_preset_key" text,
  "match_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "host_patterns" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "priority" integer DEFAULT 100 NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "notes" text,
  "updated_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "exam_config_templates_enabled_priority_idx"
  ON "exam_config_templates" USING btree ("enabled", "priority");
