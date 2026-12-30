import type { ProfileChangeStatus, ProfileDetailsSnapshot } from "@repo/shared";
import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "../exams/exam-cycles";
import { submissions } from "./submissions";

/**
 * Stores candidate-requested corrections for self-reported form details
 * (category, horizontal tag, gender, region, language, extra fields).
 * Kept separate from `quarantine` so legitimate typo fixes never mix with
 * suspicious/tampered/unreadable submissions.
 */
export const profileChangeRequests = pgTable(
  "profile_change_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    rollNumber: text("roll_number").notNull(),
    currentDetails: jsonb("current_details")
      .$type<ProfileDetailsSnapshot>()
      .notNull(),
    requestedDetails: jsonb("requested_details")
      .$type<ProfileDetailsSnapshot>()
      .notNull(),
    reasonNote: text("reason_note"),
    status: text("status")
      .$type<ProfileChangeStatus>()
      .notNull()
      .default("PENDING"),
    autoApprovalReason: text("auto_approval_reason"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("profile_change_requests_pending_sub_uidx")
      .on(table.submissionId)
      .where(sql`${table.status} = 'PENDING'`),
    index("profile_change_requests_cycle_status_created_idx").on(
      table.examCycleId,
      table.status,
      table.createdAt,
    ),
    index("profile_change_requests_sub_created_idx").on(
      table.submissionId,
      table.createdAt,
    ),
  ],
);
