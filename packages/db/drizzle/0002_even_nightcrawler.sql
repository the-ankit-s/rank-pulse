CREATE TYPE "public"."answer_key_release_status" AS ENUM('DRAFT', 'FROZEN', 'PUBLISHED', 'ROLLED_BACK');--> statement-breakpoint
CREATE TYPE "public"."question_flip_state" AS ENUM('WRONG_TO_RIGHT', 'RIGHT_TO_BONUS', 'WRONG_TO_DROPPED', 'RIGHT_TO_WRONG', 'UNATTEMPTED_TO_BONUS');--> statement-breakpoint
CREATE TYPE "public"."broadcast_status" AS ENUM('DRAFT', 'SCHEDULED', 'PUBLISHED');--> statement-breakpoint
CREATE TABLE "answer_key_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"stage" text DEFAULT 'FINAL' NOT NULL,
	"key_payload" jsonb NOT NULL,
	"status" "answer_key_release_status" DEFAULT 'DRAFT' NOT NULL,
	"impact_summary" jsonb,
	"tentative_frozen_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"rolled_back_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_score_diffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"release_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"flip_state" "question_flip_state" NOT NULL,
	"tentative_status" text NOT NULL,
	"final_status" text NOT NULL,
	"score_delta" numeric(12, 5) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "broadcast_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"channel" text DEFAULT '@Rankmitra' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"category_tag" text DEFAULT 'CUTOFF_UPDATE' NOT NULL,
	"status" "broadcast_status" DEFAULT 'DRAFT' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_vacancies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"post_code" text NOT NULL,
	"post_name" text NOT NULL,
	"region_code" text DEFAULT 'ALL' NOT NULL,
	"vertical_category" "vertical_category" NOT NULL,
	"vacancies" integer NOT NULL,
	"cutoff_low" numeric(12, 5),
	"cutoff_mid" numeric(12, 5),
	"cutoff_high" numeric(12, 5),
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exam_cycles" ADD COLUMN "active_answer_key_release_id" uuid;--> statement-breakpoint
ALTER TABLE "exam_cycles" ADD COLUMN "objection_thresholds" jsonb;--> statement-breakpoint
ALTER TABLE "answer_key_releases" ADD CONSTRAINT "answer_key_releases_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_score_diffs" ADD CONSTRAINT "question_score_diffs_release_id_answer_key_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."answer_key_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_score_diffs" ADD CONSTRAINT "question_score_diffs_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_score_diffs" ADD CONSTRAINT "question_score_diffs_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_notes" ADD CONSTRAINT "broadcast_notes_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_vacancies" ADD CONSTRAINT "post_vacancies_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "answer_key_releases_cycle_version_uidx" ON "answer_key_releases" USING btree ("exam_cycle_id","version");--> statement-breakpoint
CREATE INDEX "answer_key_releases_cycle_status_idx" ON "answer_key_releases" USING btree ("exam_cycle_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "question_score_diffs_rel_sub_qid_uidx" ON "question_score_diffs" USING btree ("release_id","submission_id","question_id");--> statement-breakpoint
CREATE INDEX "question_score_diffs_sub_idx" ON "question_score_diffs" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "broadcast_notes_cycle_status_idx" ON "broadcast_notes" USING btree ("exam_cycle_id","status");--> statement-breakpoint
CREATE INDEX "broadcast_notes_created_idx" ON "broadcast_notes" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "post_vacancies_cycle_post_region_cat_uidx" ON "post_vacancies" USING btree ("exam_cycle_id","post_code","region_code","vertical_category");--> statement-breakpoint
CREATE INDEX "post_vacancies_cycle_idx" ON "post_vacancies" USING btree ("exam_cycle_id");