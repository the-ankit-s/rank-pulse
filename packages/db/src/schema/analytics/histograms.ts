import {
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { genderEnum, verticalCategoryEnum } from "../enums";
import { examCycles } from "../exams/exam-cycles";

/**
 * Score-bucket frequency counts incremented atomically inside the same transaction
 * as each new verified, non-quarantined submission. Enables O(unique scores) aggregation
 * instead of scanning raw submission rows on every request.
 */
export const histograms = pgTable(
  "histograms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    keyVersion: integer("key_version").notNull().default(1),
    shiftKey: text("shift_key").notNull(),
    verticalCategory: verticalCategoryEnum("vertical_category").notNull(),
    gender: genderEnum("gender").notNull().default("NONE"),
    scoreBucket: numeric("score_bucket", { precision: 12, scale: 5 }).notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("histograms_composite_uidx").on(
      table.examCycleId,
      table.keyVersion,
      table.shiftKey,
      table.verticalCategory,
      table.gender,
      table.scoreBucket,
    ),
    index("histograms_cycle_key_shift_idx").on(
      table.examCycleId,
      table.keyVersion,
      table.shiftKey,
    ),
  ],
);
