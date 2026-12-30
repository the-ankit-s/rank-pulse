import type { ShiftDifficultyRow } from "@repo/shared";
import {
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { examCycles } from "../exams/exam-cycles";

export interface CumulativeCurve {
  /** Sorted ascending score strings (NUMERIC(12,5)). */
  scores: string[];
  /** Cumulative count at or below scores[i]. */
  cumCounts: number[];
  total: number;
}

export interface SnapshotTopRanker {
  rank: number;
  submissionId: string;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string;
  paperLanguage: string;
  rawScore: string;
  normalizedScore: string | null;
}

export interface SecondaryNormSlot {
  slot: "SECONDARY_1" | "SECONDARY_2";
  label: string;
  strategyType: string;
  byShift: Record<string, Record<string, string> | null>;
}

export interface PrimaryFormulaMeta {
  strategyType: string;
  tieRule: string | null;
  percentileDecimals: number | null;
  baseShiftRule: string | null;
  minSampleCount: number;
}

export interface StatsSnapshotPayload {
  keyVersion: number;
  totalVerified: number;
  minShiftSamplesForNorm: number;
  overallAvgRaw: string | null;
  overallUnweightedShiftAvgRaw?: string | null;
  eligibleShiftCount?: number;
  totalShiftCount?: number;
  normOverallAvg?: string | null;
  normShiftAverages?: Record<string, string>;
  normCategoryAverages?: Record<string, string>;
  shiftAverages: Record<string, string>;
  shiftCounts: Record<string, number>;
  categoryAverages: Record<string, string>;
  categoryCounts?: Record<string, number>;
  genderAverages?: Record<string, string>;
  genderCounts?: Record<string, number>;
  subjectAverages: Record<string, string | null>;
  subjectAccuracyAverages?: Record<string, string | null>;
  subjectCurves?: Record<string, CumulativeCurve>;
  seriousCandidateCount?: number;
  seriousThresholdMarks?: string;
  seriousFallbackUsed?: boolean;
  primaryFormulaLabel?: string | null;
  primaryFormulaMeta?: PrimaryFormulaMeta | null;
  secondaryNormSlots?: SecondaryNormSlot[];
  /** Raw cumulative curves for O(log N) binary-search ranks. */
  rawCurves: {
    overall: CumulativeCurve;
    byShift: Record<string, CumulativeCurve>;
    byCategory: Record<string, CumulativeCurve>;
    byGender?: Record<string, CumulativeCurve>;
    byShiftGender: Record<string, CumulativeCurve>;
    byCategoryGender: Record<string, CumulativeCurve>;
  };
  /** Normalised score lookup per shift (keyed by raw scoreBucket string). Null when shift < minShiftSamplesForNorm. */
  normByShift: Record<string, Record<string, string> | null>;
  normCurves: {
    overall: CumulativeCurve;
    byShift: Record<string, CumulativeCurve>;
    byCategory: Record<string, CumulativeCurve>;
    byGender?: Record<string, CumulativeCurve>;
    byShiftGender: Record<string, CumulativeCurve>;
    byCategoryGender: Record<string, CumulativeCurve>;
  };
  shifts: ShiftDifficultyRow[];
  histogramBuckets: {
    stepSize: number;
    byCategory: Record<string, { start: number; count: number }[]>;
    byCategoryGender?: Record<string, { start: number; count: number }[]>;
  };
  topRankers: SnapshotTopRanker[];
  availableShifts: string[];
  builtAt: string;
}

/**
 * Versioned precomputed analytics snapshots rebuilt by the single advisory-locked
 * background aggregator and loaded into API memory for O(log N) rank queries.
 */
export const statsSnapshots = pgTable(
  "stats_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examCycleId: uuid("exam_cycle_id")
      .notNull()
      .references(() => examCycles.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    totalVerified: integer("total_verified").notNull().default(0),
    payload: jsonb("payload").$type<StatsSnapshotPayload>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("stats_snapshots_cycle_version_uidx").on(
      table.examCycleId,
      table.version,
    ),
    index("stats_snapshots_cycle_created_idx").on(
      table.examCycleId,
      table.createdAt,
    ),
  ],
);
