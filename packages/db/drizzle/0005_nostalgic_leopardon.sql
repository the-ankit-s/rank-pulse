CREATE TYPE "public"."normalization_formula_slot" AS ENUM('PRIMARY', 'SECONDARY_1', 'SECONDARY_2');--> statement-breakpoint
CREATE TYPE "public"."normalization_strategy_type" AS ENUM('algebraic_ast', 'equipercentile', 'percentile_only', 'z_score_linear', 'sectional_composite');--> statement-breakpoint
CREATE TABLE "exam_cycle_formula_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_cycle_id" uuid NOT NULL,
	"formula_slot" "normalization_formula_slot" NOT NULL,
	"active_formula_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "normalization_formulas" ALTER COLUMN "exam_cycle_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "strategy_type" "normalization_strategy_type" DEFAULT 'algebraic_ast' NOT NULL;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "formula_slot" "normalization_formula_slot" DEFAULT 'PRIMARY' NOT NULL;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "display_label" text;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "is_global_template" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "config" jsonb;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "dry_run_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "normalization_formulas" ADD COLUMN "dry_run_snapshot_digest" text;--> statement-breakpoint
ALTER TABLE "exam_cycle_formula_slots" ADD CONSTRAINT "exam_cycle_formula_slots_exam_cycle_id_exam_cycles_id_fk" FOREIGN KEY ("exam_cycle_id") REFERENCES "public"."exam_cycles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_cycle_formula_slots" ADD CONSTRAINT "exam_cycle_formula_slots_active_formula_id_normalization_formulas_id_fk" FOREIGN KEY ("active_formula_id") REFERENCES "public"."normalization_formulas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "exam_cycle_formula_slots_cycle_slot_uidx" ON "exam_cycle_formula_slots" USING btree ("exam_cycle_id","formula_slot");--> statement-breakpoint
CREATE INDEX "exam_cycle_formula_slots_formula_idx" ON "exam_cycle_formula_slots" USING btree ("active_formula_id");--> statement-breakpoint
CREATE INDEX "normalization_formulas_cycle_slot_version_idx" ON "normalization_formulas" USING btree ("exam_cycle_id","formula_slot","version");--> statement-breakpoint
CREATE INDEX "normalization_formulas_global_tpl_idx" ON "normalization_formulas" USING btree ("is_global_template");