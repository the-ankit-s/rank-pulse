ALTER TABLE "fetch_jobs" ADD COLUMN "part_states" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "fetch_jobs" ADD COLUMN "total_parts" integer;--> statement-breakpoint
ALTER TABLE "fetch_jobs" ADD COLUMN "loaded_parts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "is_partial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "partial_progress" jsonb;