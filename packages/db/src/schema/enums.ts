import {
  ADMIN_ROLES,
  EXAM_CYCLE_STATUSES,
  GENDERS,
  HORIZONTAL_CATEGORIES,
  PAPER_LANGUAGE_CODES,
  PARSER_STRATEGY_TYPES,
  QUARANTINE_REASONS,
  QUARANTINE_STATUSES,
  REGION_TYPES,
  SNAPSHOT_STAGES,
  SUBMISSION_SOURCES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { pgEnum } from "drizzle-orm/pg-core";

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
  PARSER_STRATEGY_TYPES,
);
