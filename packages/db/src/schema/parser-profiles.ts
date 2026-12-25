import type { ParserProfileConfig } from "@repo/shared";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "./exam-cycles";

export const parserProfiles = pgTable(
  "parser_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    profileJson: jsonb("profile_json").$type<ParserProfileConfig>().notNull(),
    checksum: text("checksum").notNull(),
    fixturePassCount: integer("fixture_pass_count").notNull().default(0),
    fixtureTotalCount: integer("fixture_total_count").notNull().default(0),
    notes: text("notes"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("parser_profiles_cycle_version_uidx").on(
      table.examCycleId,
      table.version,
    ),
    index("parser_profiles_cycle_created_idx").on(
      table.examCycleId,
      table.createdAt,
    ),
  ],
);
