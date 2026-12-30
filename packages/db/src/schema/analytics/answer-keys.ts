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
import { examCycles } from "../exams/exam-cycles";
import { submissions } from "../ingestion/submissions";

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

export const answerKeySyncAlertTypeEnum = pgEnum("answer_key_sync_alert_type", [
  "CONFLICT",
  "MASS_FLIP_HOLD",
  "COLLECTING_QUORUM",
  "AUTO_APPLIED",
]);

export const answerKeySyncAlertStatusEnum = pgEnum(
  "answer_key_sync_alert_status",
  ["OPEN", "RESOLVED", "DISMISSED", "AUTO_APPLIED"],
);

export interface KeySyncCandidateVote {
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  voteCount: number;
}

/**
 * Per-student verified answer-key change observations (STRICTLY from verified server URL fetches).
 * Unique per (examCycleId, shiftKey, questionId, candidateKey) so one student can only vote once.
 */
export const answerKeyObservations = pgTable(
  "answer_key_observations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    shiftKey: text("shift_key").notNull(),
    questionId: text("question_id").notNull(),
    officialKey: text("official_key").notNull(),
    transition: text("transition").notNull(),
    candidateKey: text("candidate_key").notNull(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    sourceUrlHash: text("source_url_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("answer_key_obs_cycle_shift_qid_cand_uidx").on(
      table.examCycleId,
      table.shiftKey,
      table.questionId,
      table.candidateKey,
    ),
    index("answer_key_obs_cycle_shift_idx").on(
      table.examCycleId,
      table.shiftKey,
    ),
  ],
);

/**
 * Exception-driven alerts and quorum tracking for student-driven auto final-key sync.
 * Admins only intervene when an alert is OPEN with type CONFLICT or MASS_FLIP_HOLD.
 */
export const answerKeySyncAlerts = pgTable(
  "answer_key_sync_alerts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    shiftKey: text("shift_key").notNull(),
    questionId: text("question_id"),
    alertType: answerKeySyncAlertTypeEnum("alert_type").notNull(),
    status: answerKeySyncAlertStatusEnum("status").notNull().default("OPEN"),
    candidatesJson: jsonb("candidates_json")
      .$type<KeySyncCandidateVote[]>()
      .notNull()
      .default([]),
    detailsJson: jsonb("details_json").$type<Record<string, unknown>>(),
    appliedReleaseId: uuid("applied_release_id").references(
      () => answerKeyReleases.id,
      { onDelete: "set null" },
    ),
    resolutionNote: text("resolution_note"),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("answer_key_sync_alerts_cycle_status_idx").on(
      table.examCycleId,
      table.status,
    ),
    index("answer_key_sync_alerts_cycle_shift_idx").on(
      table.examCycleId,
      table.shiftKey,
    ),
  ],
);
