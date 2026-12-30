import { index, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { submissions } from "./submissions";

/**
 * Compact per-question chosen options separated from full parsed JSON so batch
 * answer-key revisions re-score without deserializing heavy raw option text.
 */
export const responses = pgTable(
  "responses",
  {
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    examCycleId: uuid("exam_cycle_id").notNull(),
    questionId: text("question_id").notNull(),
    normalizedSubject: text("normalized_subject").notNull(),
    chosenOption: text("chosen_option").notNull().default(""),
    officialKey: text("official_key").notNull().default(""),
    status: text("status").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.submissionId, table.questionId] }),
    index("responses_cycle_qid_idx").on(table.examCycleId, table.questionId),
  ],
);
