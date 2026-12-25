CREATE TYPE "public"."admin_role" AS ENUM('SUPER_ADMIN', 'KEY_MODERATOR', 'SUPPORT');--> statement-breakpoint
CREATE TYPE "public"."exam_cycle_status" AS ENUM('DRAFT', 'ACTIVE', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('NONE', 'MALE', 'FEMALE');--> statement-breakpoint
CREATE TYPE "public"."horizontal_category" AS ENUM('NONE', 'EX_SM', 'OH', 'VH', 'HH', 'OTHER_PWD');--> statement-breakpoint
CREATE TYPE "public"."paper_language" AS ENUM('EN', 'HI', 'AS', 'BN', 'GU', 'KN', 'KOK', 'ML', 'MNI', 'MR', 'OR', 'PA', 'TA', 'TE', 'UR');--> statement-breakpoint
CREATE TYPE "public"."quarantine_reason" AS ENUM('TAMPERED_HTML_CHECKSUM', 'IMPOSSIBLE_SCORE_BOUNDS', 'CONFLICTING_DUPLICATE_ROLL', 'PARSE_FAILURE_CAPTURE');--> statement-breakpoint
CREATE TYPE "public"."quarantine_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."region_type" AS ENUM('STATES_36', 'RRB_ZONES_21');--> statement-breakpoint
CREATE TYPE "public"."snapshot_stage" AS ENUM('TENTATIVE', 'REVISED', 'FINAL');--> statement-breakpoint
CREATE TYPE "public"."submission_source" AS ENUM('URL', 'HTML_UPLOAD', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."vertical_category" AS ENUM('UR', 'OBC', 'EWS', 'SC', 'ST');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text NOT NULL,
	"actor_role" "admin_role" NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"before_json" jsonb,
	"after_json" jsonb,
	"request_id" text,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"impersonated_by" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" text DEFAULT 'USER' NOT NULL,
	"banned" boolean DEFAULT false NOT NULL,
	"ban_reason" text,
	"ban_expires" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"exam_body" text NOT NULL,
	"region_type" "region_type" NOT NULL,
	"supported_languages" jsonb NOT NULL,
	"marking_scheme" jsonb NOT NULL,
	"tie_breaker_sequence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extra_fields_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allowed_hosts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"challenge_fee_inr" integer,
	"parse_failure_threshold_pct" numeric(12, 5) DEFAULT '2.00000' NOT NULL,
	"active_parser_profile_id" uuid,
	"active_normalization_formula_id" uuid,
	"status" "exam_cycle_status" DEFAULT 'DRAFT' NOT NULL,
	"exam_start_at" timestamp with time zone,
	"exam_end_at" timestamp with time zone,
	"rank_refresh_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_cycles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "normalization_formulas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"preset_name" text,
	"expression" text NOT NULL,
	"parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_floor" numeric(12, 5),
	"score_ceiling" numeric(12, 5),
	"min_sample_count" integer DEFAULT 30 NOT NULL,
	"shadow_dry_run_passed" boolean DEFAULT false NOT NULL,
	"golden_tests_passed" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parser_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"profile_json" jsonb NOT NULL,
	"checksum" text NOT NULL,
	"fixture_pass_count" integer DEFAULT 0 NOT NULL,
	"fixture_total_count" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quarantine" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"submission_id" uuid,
	"roll_number" text,
	"reason" "quarantine_reason" NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"raw_html_storage_key" text,
	"raw_payload" jsonb NOT NULL,
	"status" "quarantine_status" DEFAULT 'PENDING' NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "score_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot_stage" "snapshot_stage" NOT NULL,
	"answer_key_version" integer DEFAULT 1 NOT NULL,
	"normalization_formula_id" uuid,
	"raw_score" numeric(12, 5) NOT NULL,
	"bonus_marks" numeric(12, 5) DEFAULT '0.00000' NOT NULL,
	"bonus_included_in_total" boolean DEFAULT false NOT NULL,
	"normalized_score" numeric(12, 5),
	"accuracy_pct" numeric(12, 5) NOT NULL,
	"score_diff_from_previous" numeric(12, 5),
	"attempted_count" integer DEFAULT 0 NOT NULL,
	"unattempted_count" integer DEFAULT 0 NOT NULL,
	"right_count" integer DEFAULT 0 NOT NULL,
	"wrong_count" integer DEFAULT 0 NOT NULL,
	"subject_breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rank_metrics" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"roll_number" text NOT NULL,
	"password_hash" text,
	"candidate_name" text NOT NULL,
	"dob" timestamp with time zone,
	"exam_date" timestamp with time zone,
	"exam_time" text,
	"shift_key" text NOT NULL,
	"venue" text,
	"exam_subject" text,
	"vertical_category" "vertical_category" NOT NULL,
	"horizontal_category" "horizontal_category" DEFAULT 'NONE' NOT NULL,
	"gender" "gender" DEFAULT 'NONE' NOT NULL,
	"region_code" text,
	"paper_language" "paper_language" DEFAULT 'EN' NOT NULL,
	"extra_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_type" "submission_source" NOT NULL,
	"source_url" text,
	"raw_html_storage_key" text,
	"raw_html_sha256" text NOT NULL,
	"parsed_payload" jsonb NOT NULL,
	"parser_profile_id" uuid NOT NULL,
	"is_quarantined" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD CONSTRAINT "normalization_formulas_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD CONSTRAINT "parser_profiles_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quarantine" ADD CONSTRAINT "quarantine_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quarantine" ADD CONSTRAINT "quarantine_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD CONSTRAINT "score_snapshots_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD CONSTRAINT "score_snapshots_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD CONSTRAINT "score_snapshots_normalization_formula_id_normalization_formulas_id_fk" FOREIGN KEY ("normalization_formula_id") REFERENCES "public"."normalization_formulas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_parser_profile_id_parser_profiles_id_fk" FOREIGN KEY ("parser_profile_id") REFERENCES "public"."parser_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_target_created_idx" ON "audit_logs" USING btree ("target_type","target_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "exam_cycles_status_idx" ON "exam_cycles" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "normalization_formulas_cycle_version_uidx" ON "normalization_formulas" USING btree ("exam_cycle_id","version");--> statement-breakpoint
CREATE INDEX "normalization_formulas_cycle_created_idx" ON "normalization_formulas" USING btree ("exam_cycle_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "parser_profiles_cycle_version_uidx" ON "parser_profiles" USING btree ("exam_cycle_id","version");--> statement-breakpoint
CREATE INDEX "parser_profiles_cycle_created_idx" ON "parser_profiles" USING btree ("exam_cycle_id","created_at");--> statement-breakpoint
CREATE INDEX "quarantine_cycle_status_created_idx" ON "quarantine" USING btree ("exam_cycle_id","status","created_at");--> statement-breakpoint
CREATE INDEX "quarantine_cycle_roll_idx" ON "quarantine" USING btree ("exam_cycle_id","roll_number");--> statement-breakpoint
CREATE UNIQUE INDEX "score_snapshots_cycle_sub_version_uidx" ON "score_snapshots" USING btree ("exam_cycle_id","submission_id","version");--> statement-breakpoint
CREATE INDEX "score_snapshots_cycle_stage_raw_idx" ON "score_snapshots" USING btree ("exam_cycle_id","snapshot_stage","raw_score");--> statement-breakpoint
CREATE INDEX "score_snapshots_cycle_stage_norm_idx" ON "score_snapshots" USING btree ("exam_cycle_id","snapshot_stage","normalized_score");--> statement-breakpoint
CREATE INDEX "submissions_cycle_roll_idx" ON "submissions" USING btree ("exam_cycle_id","roll_number");--> statement-breakpoint
CREATE INDEX "submissions_active_shift_idx" ON "submissions" USING btree ("exam_cycle_id","shift_key") WHERE "submissions"."is_quarantined" = false;--> statement-breakpoint
CREATE INDEX "submissions_active_category_idx" ON "submissions" USING btree ("exam_cycle_id","vertical_category","horizontal_category") WHERE "submissions"."is_quarantined" = false;--> statement-breakpoint
CREATE INDEX "submissions_active_region_idx" ON "submissions" USING btree ("exam_cycle_id","region_code") WHERE "submissions"."is_quarantined" = false;