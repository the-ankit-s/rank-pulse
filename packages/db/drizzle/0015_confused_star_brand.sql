CREATE TYPE "public"."dlq_failure_category" AS ENUM('MAX_RETRIES_EXHAUSTED', 'NON_TRANSIENT_SSRF', 'ADMIN_CANCELLED', 'PARSE_INVARIANT', 'UNEXPECTED_WORKER_ERROR');--> statement-breakpoint
CREATE TYPE "public"."dlq_status" AS ENUM('OPEN', 'REPLAYED', 'ACKNOWLEDGED', 'DISCARDED');--> statement-breakpoint
CREATE TABLE "dead_letter_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fetch_job_id" uuid,
	"exam_cycle_id" uuid NOT NULL,
	"canonical_url" text NOT NULL,
	"canonical_url_hash" text NOT NULL,
	"target_host" text NOT NULL,
	"failure_category" "dlq_failure_category" NOT NULL,
	"status" "dlq_status" DEFAULT 'OPEN' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"requeue_round" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"last_error_code" text,
	"part_states_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"loaded_parts" integer DEFAULT 0 NOT NULL,
	"total_parts" integer,
	"raw_html_storage_key" text,
	"raw_html_sha256" text,
	"waiter_count" integer DEFAULT 0 NOT NULL,
	"waiters_summary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"resolution_note" text,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"replayed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dead_letter_jobs" ADD CONSTRAINT "dead_letter_jobs_fetch_job_id_fetch_jobs_id_fk" FOREIGN KEY ("fetch_job_id") REFERENCES "public"."fetch_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dead_letter_jobs" ADD CONSTRAINT "dead_letter_jobs_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dead_letter_jobs_open_fetch_job_uidx" ON "dead_letter_jobs" USING btree ("fetch_job_id") WHERE "dead_letter_jobs"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "dead_letter_jobs_status_created_idx" ON "dead_letter_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "dead_letter_jobs_cycle_status_idx" ON "dead_letter_jobs" USING btree ("exam_cycle_id","status");--> statement-breakpoint
CREATE INDEX "dead_letter_jobs_host_status_idx" ON "dead_letter_jobs" USING btree ("target_host","status");--> statement-breakpoint
CREATE INDEX "dead_letter_jobs_resolved_purge_idx" ON "dead_letter_jobs" USING btree ("status","resolved_at") WHERE "dead_letter_jobs"."status" IN ('ACKNOWLEDGED', 'DISCARDED');