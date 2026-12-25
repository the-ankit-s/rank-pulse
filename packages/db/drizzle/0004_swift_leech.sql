CREATE TYPE "public"."parser_strategy_type" AS ENUM('nested_block', 'flat_stream', 'table_matrix', 'embedded_json', 'response_plus_master_key');--> statement-breakpoint
CREATE TABLE "exam_cycle_parser_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"variant_key" text NOT NULL,
	"label" text NOT NULL,
	"active_parser_profile_id" uuid NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parser_profiles" ALTER COLUMN "exam_cycle_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD COLUMN "strategy_type" "parser_strategy_type" DEFAULT 'nested_block' NOT NULL;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD COLUMN "variant_key" text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD COLUMN "priority" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD COLUMN "is_global_template" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "parser_profiles" ADD COLUMN "fingerprint" jsonb DEFAULT '{"hostPatterns":[],"requiredSelectors":[],"forbiddenSelectors":[],"textMarkers":[]}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "matched_parser_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "matched_strategy_type" "parser_strategy_type" DEFAULT 'nested_block' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_cycle_parser_variants" ADD CONSTRAINT "exam_cycle_parser_variants_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_cycle_parser_variants" ADD CONSTRAINT "exam_cycle_parser_variants_active_parser_profile_id_parser_profiles_id_fk" FOREIGN KEY ("active_parser_profile_id") REFERENCES "public"."parser_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "exam_cycle_variants_cycle_key_uidx" ON "exam_cycle_parser_variants" USING btree ("exam_cycle_id","variant_key");--> statement-breakpoint
CREATE INDEX "exam_cycle_variants_route_idx" ON "exam_cycle_parser_variants" USING btree ("exam_cycle_id","enabled","priority");--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_matched_parser_profile_id_parser_profiles_id_fk" FOREIGN KEY ("matched_parser_profile_id") REFERENCES "public"."parser_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parser_profiles_cycle_variant_version_idx" ON "parser_profiles" USING btree ("exam_cycle_id","variant_key","version");--> statement-breakpoint
CREATE INDEX "parser_profiles_global_tpl_idx" ON "parser_profiles" USING btree ("is_global_template");--> statement-breakpoint
CREATE INDEX "submissions_cycle_strategy_idx" ON "submissions" USING btree ("exam_cycle_id","matched_strategy_type");