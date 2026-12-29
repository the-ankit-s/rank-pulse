CREATE TABLE "runtime_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"host_concurrency" integer DEFAULT 5 NOT NULL,
	"fetch_timeout_ms" integer DEFAULT 30000 NOT NULL,
	"submissions_paused" boolean DEFAULT false NOT NULL,
	"charts_enabled" boolean DEFAULT true NOT NULL,
	"champions_enabled" boolean DEFAULT true NOT NULL,
	"aggregator_interval_ms" integer DEFAULT 120000 NOT NULL,
	"raw_html_retention_days" integer DEFAULT 30 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
