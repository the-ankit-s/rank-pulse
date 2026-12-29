CREATE TYPE "public"."answer_key_sync_alert_status" AS ENUM('OPEN', 'RESOLVED', 'DISMISSED', 'AUTO_APPLIED');--> statement-breakpoint
CREATE TYPE "public"."answer_key_sync_alert_type" AS ENUM('CONFLICT', 'MASS_FLIP_HOLD', 'COLLECTING_QUORUM', 'AUTO_APPLIED');--> statement-breakpoint
CREATE TABLE "answer_key_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"shift_key" text NOT NULL,
	"question_id" text NOT NULL,
	"official_key" text NOT NULL,
	"transition" text NOT NULL,
	"candidate_key" text NOT NULL,
	"submission_id" uuid NOT NULL,
	"source_url_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "answer_key_sync_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"shift_key" text NOT NULL,
	"question_id" text,
	"alert_type" "answer_key_sync_alert_type" NOT NULL,
	"status" "answer_key_sync_alert_status" DEFAULT 'OPEN' NOT NULL,
	"candidates_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"details_json" jsonb,
	"applied_release_id" uuid,
	"resolution_note" text,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "auto_rescore_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "auto_rescore_min_quorum" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "runtime_settings" ADD COLUMN "auto_rescore_max_flip_pct" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "answer_key_observations" ADD CONSTRAINT "answer_key_observations_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_key_observations" ADD CONSTRAINT "answer_key_observations_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_key_sync_alerts" ADD CONSTRAINT "answer_key_sync_alerts_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_key_sync_alerts" ADD CONSTRAINT "answer_key_sync_alerts_applied_release_id_answer_key_releases_id_fk" FOREIGN KEY ("applied_release_id") REFERENCES "public"."answer_key_releases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "answer_key_obs_cycle_shift_qid_cand_uidx" ON "answer_key_observations" USING btree ("exam_cycle_id","shift_key","question_id","candidate_key");--> statement-breakpoint
CREATE INDEX "answer_key_obs_cycle_shift_idx" ON "answer_key_observations" USING btree ("exam_cycle_id","shift_key");--> statement-breakpoint
CREATE INDEX "answer_key_sync_alerts_cycle_status_idx" ON "answer_key_sync_alerts" USING btree ("exam_cycle_id","status");--> statement-breakpoint
CREATE INDEX "answer_key_sync_alerts_cycle_shift_idx" ON "answer_key_sync_alerts" USING btree ("exam_cycle_id","shift_key");