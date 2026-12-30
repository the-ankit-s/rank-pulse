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
import { verticalCategoryEnum } from "../enums";
import { examCycles } from "./exam-cycles";

export const postVacancies = pgTable(
  "post_vacancies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    postCode: text("post_code").notNull(),
    postName: text("post_name").notNull(),
    regionCode: text("region_code").notNull().default("ALL"),
    verticalCategory: verticalCategoryEnum("vertical_category").notNull(),
    vacancies: integer("vacancies").notNull(),
    cutoffLow: numeric("cutoff_low", { precision: 12, scale: 5 }),
    cutoffMid: numeric("cutoff_mid", { precision: 12, scale: 5 }),
    cutoffHigh: numeric("cutoff_high", { precision: 12, scale: 5 }),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("post_vacancies_cycle_post_region_cat_uidx").on(
      table.examCycleId,
      table.postCode,
      table.regionCode,
      table.verticalCategory,
    ),
    index("post_vacancies_cycle_idx").on(table.examCycleId),
  ],
);
