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
import { examCycles } from "./exam-cycles";

export const normalizationFormulas = pgTable(
  "normalization_formulas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    presetName: text("preset_name"),
    expression: text("expression").notNull(),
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
  ],
);
