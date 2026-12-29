CREATE TABLE "histograms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"shift_key" text NOT NULL,
	"vertical_category" "vertical_category" NOT NULL,
	"gender" "gender" DEFAULT 'NONE' NOT NULL,
	"score_bucket" numeric(12, 5) NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "responses" (
	"submission_id" uuid NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"normalized_subject" text NOT NULL,
	"chosen_option" text DEFAULT '' NOT NULL,
	"official_key" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "responses_submission_id_question_id_pk" PRIMARY KEY("submission_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "stats_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"total_verified" integer DEFAULT 0 NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "candidate_key" text;--> statement-breakpoint
ALTER TABLE "histograms" ADD CONSTRAINT "histograms_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "responses" ADD CONSTRAINT "responses_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stats_snapshots" ADD CONSTRAINT "stats_snapshots_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "histograms_composite_uidx" ON "histograms" USING btree ("exam_cycle_id","key_version","shift_key","vertical_category","gender","score_bucket");--> statement-breakpoint
CREATE INDEX "histograms_cycle_key_shift_idx" ON "histograms" USING btree ("exam_cycle_id","key_version","shift_key");--> statement-breakpoint
CREATE INDEX "responses_cycle_qid_idx" ON "responses" USING btree ("exam_cycle_id","question_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stats_snapshots_cycle_version_uidx" ON "stats_snapshots" USING btree ("exam_cycle_id","version");--> statement-breakpoint
CREATE INDEX "stats_snapshots_cycle_created_idx" ON "stats_snapshots" USING btree ("exam_cycle_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_cycle_candidate_key_uidx" ON "submissions" USING btree ("exam_cycle_id","candidate_key") WHERE "submissions"."is_quarantined" = false AND "submissions"."is_verified" = true AND "submissions"."candidate_key" IS NOT NULL;