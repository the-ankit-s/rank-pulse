import {
  ADMIN_ROLES,
  DLQ_FAILURE_CATEGORIES,
  DLQ_STATUSES,
  EXAM_CYCLE_STATUSES,
  FETCH_JOB_STATUSES,
  GENDERS,
  HORIZONTAL_CATEGORIES,
  NORMALIZATION_FORMULA_SLOTS,
  NORMALIZATION_STRATEGY_TYPES,
  PAPER_LANGUAGE_CODES,
  QUARANTINE_REASONS,
  QUARANTINE_STATUSES,
  REGION_TYPES,
  SNAPSHOT_STAGES,
  SUBMISSION_SOURCES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { pgEnum } from "drizzle-orm/pg-core";

/** Preserved full PostgreSQL enum values so migrations remain strictly additive (zero DROP TYPE). */
const DB_PARSER_STRATEGY_TYPES = [
  "nested_block",
  "flat_stream",
  "table_matrix",
  "embedded_json",
  "response_plus_master_key",
] as const;

export const verticalCategoryEnum = pgEnum(
  "vertical_category",
  VERTICAL_CATEGORIES,
);
export const horizontalCategoryEnum = pgEnum(
  "horizontal_category",
  HORIZONTAL_CATEGORIES,
);
export const genderEnum = pgEnum("gender", GENDERS);
export const regionTypeEnum = pgEnum("region_type", REGION_TYPES);
export const paperLanguageEnum = pgEnum("paper_language", PAPER_LANGUAGE_CODES);
export const adminRoleEnum = pgEnum("admin_role", ADMIN_ROLES);
export const examCycleStatusEnum = pgEnum(
  "exam_cycle_status",
  EXAM_CYCLE_STATUSES,
);
export const snapshotStageEnum = pgEnum("snapshot_stage", SNAPSHOT_STAGES);
export const submissionSourceEnum = pgEnum(
  "submission_source",
  SUBMISSION_SOURCES,
);
export const quarantineReasonEnum = pgEnum(
  "quarantine_reason",
  QUARANTINE_REASONS,
);
export const quarantineStatusEnum = pgEnum(
  "quarantine_status",
  QUARANTINE_STATUSES,
);
export const parserStrategyTypeEnum = pgEnum(
  "parser_strategy_type",
  DB_PARSER_STRATEGY_TYPES,
);
export const normalizationStrategyTypeEnum = pgEnum(
  "normalization_strategy_type",
  NORMALIZATION_STRATEGY_TYPES,
);
export const normalizationFormulaSlotEnum = pgEnum(
  "normalization_formula_slot",
  NORMALIZATION_FORMULA_SLOTS,
);
export const fetchJobStatusEnum = pgEnum(
  "fetch_job_status",
  FETCH_JOB_STATUSES,
);
export const dlqStatusEnum = pgEnum("dlq_status", DLQ_STATUSES);
export const dlqFailureCategoryEnum = pgEnum(
  "dlq_failure_category",
  DLQ_FAILURE_CATEGORIES,
);
