import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { verticalCategoryEnum } from "../enums";
import { examCycles } from "./exam-cycles";

/** Admin-maintained expected attendance per shift and vertical category for selection-bias rank weighting. */
export const expectedAttendance = pgTable(
  "expected_attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    shiftKey: text("shift_key").notNull(),
    verticalCategory: verticalCategoryEnum("vertical_category").notNull(),
    expectedCount: integer("expected_count").notNull(),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("expected_attendance_cycle_shift_cat_uidx").on(
      table.examCycleId,
      table.shiftKey,
      table.verticalCategory,
    ),
    index("expected_attendance_cycle_idx").on(table.examCycleId),
  ],
);
