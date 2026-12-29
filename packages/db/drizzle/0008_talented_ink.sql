CREATE TYPE "public"."fetch_job_status" AS ENUM('QUEUED', 'FETCHING', 'REQUEUED', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TABLE "fetch_job_waiters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"vertical_category" "vertical_category" NOT NULL,
	"horizontal_category" "horizontal_category" DEFAULT 'NONE' NOT NULL,
	"gender" "gender" DEFAULT 'NONE' NOT NULL,
	"region_code" text,
	"paper_language" "paper_language" DEFAULT 'EN' NOT NULL,
	"password_hash" text,
	"extra_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"submission_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fetch_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"canonical_url" text NOT NULL,
	"canonical_url_hash" text NOT NULL,
	"target_host" text NOT NULL,
	"status" "fetch_job_status" DEFAULT 'QUEUED' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"requeue_round" integer DEFAULT 0 NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"worker_id" text,
	"last_error" text,
	"last_error_code" text,
	"raw_html_storage_key" text,
	"raw_html_sha256" text,
	"primary_submission_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "is_verified" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "fetch_job_waiters" ADD CONSTRAINT "fetch_job_waiters_job_id_fetch_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."fetch_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_job_waiters" ADD CONSTRAINT "fetch_job_waiters_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_job_waiters" ADD CONSTRAINT "fetch_job_waiters_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_jobs" ADD CONSTRAINT "fetch_jobs_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_jobs" ADD CONSTRAINT "fetch_jobs_primary_submission_id_submissions_id_fk" FOREIGN KEY ("primary_submission_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fetch_job_waiters_job_idx" ON "fetch_job_waiters" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fetch_jobs_cycle_url_hash_uidx" ON "fetch_jobs" USING btree ("exam_cycle_id","canonical_url_hash");--> statement-breakpoint
CREATE INDEX "fetch_jobs_claim_idx" ON "fetch_jobs" USING btree ("status","target_host","next_run_at");--> statement-breakpoint
CREATE INDEX "fetch_jobs_created_idx" ON "fetch_jobs" USING btree ("exam_cycle_id","created_at");--> statement-breakpoint
CREATE INDEX "submissions_ranked_idx" ON "submissions" USING btree ("exam_cycle_id","shift_key") WHERE "submissions"."is_quarantined" = false AND "submissions"."is_verified" = true;