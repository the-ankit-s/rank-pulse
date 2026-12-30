import type { NormalizationFormulaConfig } from "@repo/shared";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  normalizationFormulaSlotEnum,
  normalizationStrategyTypeEnum,
} from "../enums";
import { examCycles } from "./exam-cycles";

export const normalizationFormulas = pgTable(
  "normalization_formulas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id").references(() => examCycles.id, {
      onDelete: "restrict",
    }),
    version: integer("version").notNull(),
    strategyType: normalizationStrategyTypeEnum("strategy_type")
      .notNull()
      .default("algebraic_ast"),
    formulaSlot: normalizationFormulaSlotEnum("formula_slot")
      .notNull()
      .default("PRIMARY"),
    displayLabel: text("display_label"),
    isGlobalTemplate: boolean("is_global_template").notNull().default(false),
    presetName: text("preset_name"),
    expression: text("expression").notNull(),
    config: jsonb("config").$type<NormalizationFormulaConfig>(),
    parameters: jsonb("parameters")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    scoreFloor: numeric("score_floor", { precision: 12, scale: 5 }),
    scoreCeiling: numeric("score_ceiling", { precision: 12, scale: 5 }),
    minSampleCount: integer("min_sample_count").notNull().default(30),
    shadowDryRunPassed: boolean("shadow_dry_run_passed")
      .notNull()
      .default(false),
    goldenTestsPassed: boolean("golden_tests_passed").notNull().default(false),
    dryRunVerifiedAt: timestamp("dry_run_verified_at", { withTimezone: true }),
    dryRunSnapshotDigest: text("dry_run_snapshot_digest"),
    notes: text("notes"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("normalization_formulas_cycle_version_uidx").on(
      table.examCycleId,
      table.version,
    ),
    index("normalization_formulas_cycle_created_idx").on(
      table.examCycleId,
      table.createdAt,
    ),
    index("normalization_formulas_cycle_slot_version_idx").on(
      table.examCycleId,
      table.formulaSlot,
      table.version,
    ),
    index("normalization_formulas_global_tpl_idx").on(table.isGlobalTemplate),
  ],
);

/**
 * Active pointer table allowing one independent active formula per
 * (exam_cycle_id, formula_slot) while keeping normalization_formulas immutable.
 */
export const examCycleFormulaSlots = pgTable(
  "exam_cycle_formula_slots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    formulaSlot: normalizationFormulaSlotEnum("formula_slot").notNull(),
    activeFormulaId: uuid("active_formula_id")
      .notNull()
      .references(() => normalizationFormulas.id, { onDelete: "restrict" }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("exam_cycle_formula_slots_cycle_slot_uidx").on(
      table.examCycleId,
      table.formulaSlot,
    ),
    index("exam_cycle_formula_slots_formula_idx").on(table.activeFormulaId),
  ],
);
