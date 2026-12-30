import type { RankMetrics, SubjectScore } from "@repo/shared";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { snapshotStageEnum } from "../enums";
import { examCycles } from "../exams/exam-cycles";
import { normalizationFormulas } from "../exams/normalization-formulas";
import { submissions } from "../ingestion/submissions";

export const scoreSnapshots = pgTable(
  "score_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "restrict" }),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    snapshotStage: snapshotStageEnum("snapshot_stage").notNull(),
    answerKeyVersion: integer("answer_key_version").notNull().default(1),
    normalizationFormulaId: uuid("normalization_formula_id").references(
      () => normalizationFormulas.id,
      { onDelete: "restrict" },
    ),
    rawScore: numeric("raw_score", { precision: 12, scale: 5 }).notNull(),
    bonusMarks: numeric("bonus_marks", { precision: 12, scale: 5 })
      .notNull()
      .default("0.00000"),
    bonusIncludedInTotal: boolean("bonus_included_in_total")
      .notNull()
      .default(false),
    normalizedScore: numeric("normalized_score", { precision: 12, scale: 5 }),
    accuracyPct: numeric("accuracy_pct", { precision: 12, scale: 5 }).notNull(),
    scoreDiffFromPrevious: numeric("score_diff_from_previous", {
      precision: 12,
      scale: 5,
    }),
    attemptedCount: integer("attempted_count").notNull().default(0),
    unattemptedCount: integer("unattempted_count").notNull().default(0),
    rightCount: integer("right_count").notNull().default(0),
    wrongCount: integer("wrong_count").notNull().default(0),
    subjectBreakdown: jsonb("subject_breakdown")
      .$type<SubjectScore[]>()
      .notNull()
      .default([]),
    rankMetrics: jsonb("rank_metrics").$type<RankMetrics>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("score_snapshots_cycle_sub_version_uidx").on(
      table.examCycleId,
      table.submissionId,
      table.version,
    ),
    index("score_snapshots_cycle_stage_raw_idx").on(
      table.examCycleId,
      table.snapshotStage,
      table.rawScore,
    ),
    index("score_snapshots_cycle_stage_norm_idx").on(
      table.examCycleId,
      table.snapshotStage,
      table.normalizedScore,
    ),
    index("score_snapshots_cycle_ver_sub_score_idx").on(
      table.examCycleId,
      table.version,
      table.submissionId,
      table.rawScore,
      table.normalizedScore,
    ),
    index("score_snapshots_cycle_stage_sub_score_idx").on(
      table.examCycleId,
      table.snapshotStage,
      table.submissionId,
      table.rawScore,
      table.normalizedScore,
    ),
    index("score_snapshots_submission_id_idx").on(table.submissionId),
    index("score_snapshots_sub_version_idx").on(
      table.submissionId,
      table.version,
    ),
  ],
);
