CREATE TYPE "public"."objection_decision" AS ENUM('OPEN', 'VERIFIED', 'DISMISSED');--> statement-breakpoint
CREATE TABLE "expected_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"shift_key" text NOT NULL,
	"vertical_category" "vertical_category" NOT NULL,
	"expected_count" integer NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "objection_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"shift_key" text NOT NULL,
	"question_id" text NOT NULL,
	"decision" "objection_decision" DEFAULT 'OPEN' NOT NULL,
	"pinned_note" text,
	"moderator_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expected_attendance" ADD CONSTRAINT "expected_attendance_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objection_reviews" ADD CONSTRAINT "objection_reviews_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expected_attendance_cycle_shift_cat_uidx" ON "expected_attendance" USING btree ("exam_cycle_id","shift_key","vertical_category");--> statement-breakpoint
CREATE INDEX "expected_attendance_cycle_idx" ON "expected_attendance" USING btree ("exam_cycle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "objection_reviews_cycle_shift_qid_uidx" ON "objection_reviews" USING btree ("exam_cycle_id","shift_key","question_id");--> statement-breakpoint
CREATE INDEX "objection_reviews_cycle_decision_idx" ON "objection_reviews" USING btree ("exam_cycle_id","decision");