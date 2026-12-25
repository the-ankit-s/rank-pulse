import {
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "./exam-cycles";
import { submissions } from "./submissions";

export const answerKeyReleaseStatusEnum = pgEnum("answer_key_release_status", [
  "DRAFT",
  "FROZEN",
  "PUBLISHED",
  "ROLLED_BACK",
]);

export const questionFlipStateEnum = pgEnum("question_flip_state", [
  "WRONG_TO_RIGHT",
  "RIGHT_TO_BONUS",
  "WRONG_TO_DROPPED",
  "RIGHT_TO_WRONG",
  "UNATTEMPTED_TO_BONUS",
]);

export interface AnswerKeyEntryRow {
  shiftKey: string;
  questionId: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
}

export const answerKeyReleases = pgTable(
  "answer_key_releases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    stage: text("stage").notNull().default("FINAL"),
    keyPayload: jsonb("key_payload").$type<AnswerKeyEntryRow[]>().notNull(),
    status: answerKeyReleaseStatusEnum("status").notNull().default("DRAFT"),
    impactSummary: jsonb("impact_summary").$type<Record<string, unknown>>(),
    tentativeFrozenAt: timestamp("tentative_frozen_at", {
      withTimezone: true,
    }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("answer_key_releases_cycle_version_uidx").on(
      table.examCycleId,
      table.version,
    ),
    index("answer_key_releases_cycle_status_idx").on(
      table.examCycleId,
      table.status,
    ),
  ],
);

export const questionScoreDiffs = pgTable(
  "question_score_diffs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    releaseId: uuid("release_id")
      .notNull()
      .references(() => answerKeyReleases.id, { onDelete: "restrict" }),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    questionId: text("question_id").notNull(),
    flipState: questionFlipStateEnum("flip_state").notNull(),
    tentativeStatus: text("tentative_status").notNull(),
    finalStatus: text("final_status").notNull(),
    scoreDelta: numeric("score_delta", { precision: 12, scale: 5 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("question_score_diffs_rel_sub_qid_uidx").on(
      table.releaseId,
      table.submissionId,
      table.questionId,
    ),
    index("question_score_diffs_sub_idx").on(table.submissionId),
  ],
);
