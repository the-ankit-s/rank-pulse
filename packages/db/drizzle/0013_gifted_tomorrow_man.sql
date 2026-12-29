CREATE TABLE "profile_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"roll_number" text NOT NULL,
	"current_details" jsonb NOT NULL,
	"requested_details" jsonb NOT NULL,
	"reason_note" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"auto_approval_reason" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profile_change_requests_pending_sub_uidx" ON "profile_change_requests" USING btree ("submission_id") WHERE "profile_change_requests"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "profile_change_requests_cycle_status_created_idx" ON "profile_change_requests" USING btree ("exam_cycle_id","status","created_at");--> statement-breakpoint
CREATE INDEX "profile_change_requests_sub_created_idx" ON "profile_change_requests" USING btree ("submission_id","created_at");