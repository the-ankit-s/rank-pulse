import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { quarantineReasonEnum, quarantineStatusEnum } from "../enums";
import { examCycles } from "../exams/exam-cycles";
import { submissions } from "./submissions";

/**
 * Holds flagged submissions and unstripped parse-failure captures.
 * Rows in this table MUST NEVER enter shift averages, normalization, or leaderboards.
 */
export const quarantine = pgTable(
  "quarantine",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    submissionId: uuid("submission_id").references(() => submissions.id, {
      onDelete: "set null",
    }),
    rollNumber: text("roll_number"),
    reason: quarantineReasonEnum("reason").notNull(),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    rawHtmlStorageKey: text("raw_html_storage_key"),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull(),
    status: quarantineStatusEnum("status").notNull().default("PENDING"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("quarantine_cycle_status_created_idx").on(
      table.examCycleId,
      table.status,
      table.createdAt,
    ),
    index("quarantine_cycle_roll_idx").on(table.examCycleId, table.rollNumber),
  ],
);
