import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "../exams/exam-cycles";

export const objectionDecisionEnum = pgEnum("objection_decision", [
  "OPEN",
  "VERIFIED",
  "DISMISSED",
]);

/** Key Moderator review state for crowdsourced wrong-question alerts. */
export const objectionReviews = pgTable(
  "objection_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    shiftKey: text("shift_key").notNull(),
    questionId: text("question_id").notNull(),
    decision: objectionDecisionEnum("decision").notNull().default("OPEN"),
    pinnedNote: text("pinned_note"),
    moderatorId: text("moderator_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("objection_reviews_cycle_shift_qid_uidx").on(
      table.examCycleId,
      table.shiftKey,
      table.questionId,
    ),
    index("objection_reviews_cycle_decision_idx").on(
      table.examCycleId,
      table.decision,
    ),
  ],
);
