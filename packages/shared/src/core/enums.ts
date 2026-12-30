import { z } from "zod";

export const VERTICAL_CATEGORIES = ["UR", "OBC", "EWS", "SC", "ST"] as const;
export const verticalCategorySchema = z.enum(VERTICAL_CATEGORIES);
export type VerticalCategory = z.infer<typeof verticalCategorySchema>;

export const HORIZONTAL_CATEGORIES = [
  "NONE",
  "EX_SM",
  "OH",
  "VH",
  "HH",
  "OTHER_PWD",
] as const;
export const horizontalCategorySchema = z.enum(HORIZONTAL_CATEGORIES);
export type HorizontalCategory = z.infer<typeof horizontalCategorySchema>;

export const GENDERS = ["NONE", "MALE", "FEMALE"] as const;
export const genderSchema = z.enum(GENDERS);
export type Gender = z.infer<typeof genderSchema>;

export const REGION_TYPES = ["STATES_36", "RRB_ZONES_21"] as const;
export const regionTypeSchema = z.enum(REGION_TYPES);
export type RegionType = z.infer<typeof regionTypeSchema>;

export const INDIAN_STATES_UTS = [
  { code: "AP", label: "Andhra Pradesh", type: "STATE" },
  { code: "AR", label: "Arunachal Pradesh", type: "STATE" },
  { code: "AS", label: "Assam", type: "STATE" },
  { code: "BR", label: "Bihar", type: "STATE" },
  { code: "CG", label: "Chhattisgarh", type: "STATE" },
  { code: "GA", label: "Goa", type: "STATE" },
  { code: "GJ", label: "Gujarat", type: "STATE" },
  { code: "HR", label: "Haryana", type: "STATE" },
  { code: "HP", label: "Himachal Pradesh", type: "STATE" },
  { code: "JH", label: "Jharkhand", type: "STATE" },
  { code: "KA", label: "Karnataka", type: "STATE" },
  { code: "KL", label: "Kerala", type: "STATE" },
  { code: "MP", label: "Madhya Pradesh", type: "STATE" },
  { code: "MH", label: "Maharashtra", type: "STATE" },
  { code: "MN", label: "Manipur", type: "STATE" },
  { code: "ML", label: "Meghalaya", type: "STATE" },
  { code: "MZ", label: "Mizoram", type: "STATE" },
  { code: "NL", label: "Nagaland", type: "STATE" },
  { code: "OD", label: "Odisha", type: "STATE" },
  { code: "PB", label: "Punjab", type: "STATE" },
  { code: "RJ", label: "Rajasthan", type: "STATE" },
  { code: "SK", label: "Sikkim", type: "STATE" },
  { code: "TN", label: "Tamil Nadu", type: "STATE" },
  { code: "TS", label: "Telangana", type: "STATE" },
  { code: "TR", label: "Tripura", type: "STATE" },
  { code: "UP", label: "Uttar Pradesh", type: "STATE" },
  { code: "UK", label: "Uttarakhand", type: "STATE" },
  { code: "WB", label: "West Bengal", type: "STATE" },
  { code: "AN", label: "Andaman and Nicobar Islands", type: "UT" },
  { code: "CH", label: "Chandigarh", type: "UT" },
  {
    code: "DN",
    label: "Dadra and Nagar Haveli and Daman and Diu",
    type: "UT",
  },
  { code: "DL", label: "Delhi", type: "UT" },
  { code: "JK", label: "Jammu and Kashmir", type: "UT" },
  { code: "LA", label: "Ladakh", type: "UT" },
  { code: "LD", label: "Lakshadweep", type: "UT" },
  { code: "PY", label: "Puducherry", type: "UT" },
] as const;

export const STATE_UT_CODES = [
  "AP",
  "AR",
  "AS",
  "BR",
  "CG",
  "GA",
  "GJ",
  "HR",
  "HP",
  "JH",
  "KA",
  "KL",
  "MP",
  "MH",
  "MN",
  "ML",
  "MZ",
  "NL",
  "OD",
  "PB",
  "RJ",
  "SK",
  "TN",
  "TS",
  "TR",
  "UP",
  "UK",
  "WB",
  "AN",
  "CH",
  "DN",
  "DL",
  "JK",
  "LA",
  "LD",
  "PY",
] as const;

export const stateUtCodeSchema = z.enum(STATE_UT_CODES);
export type StateUtCode = z.infer<typeof stateUtCodeSchema>;

export const RRB_ZONES = [
  { code: "RRB_AHMEDABAD", label: "Ahmedabad" },
  { code: "RRB_AJMER", label: "Ajmer" },
  { code: "RRB_PRAYAGRAJ", label: "Prayagraj (Allahabad)" },
  { code: "RRB_BANGALORE", label: "Bangalore" },
  { code: "RRB_BHOPAL", label: "Bhopal" },
  { code: "RRB_BHUBANESWAR", label: "Bhubaneswar" },
  { code: "RRB_BILASPUR", label: "Bilaspur" },
  { code: "RRB_CHANDIGARH", label: "Chandigarh" },
  { code: "RRB_CHENNAI", label: "Chennai" },
  { code: "RRB_GORAKHPUR", label: "Gorakhpur" },
  { code: "RRB_GUWAHATI", label: "Guwahati" },
  { code: "RRB_JAMMU_SRINAGAR", label: "Jammu-Srinagar" },
  { code: "RRB_KOLKATA", label: "Kolkata" },
  { code: "RRB_MALDA", label: "Malda" },
  { code: "RRB_MUMBAI", label: "Mumbai" },
  { code: "RRB_MUZAFFARPUR", label: "Muzaffarpur" },
  { code: "RRB_PATNA", label: "Patna" },
  { code: "RRB_RANCHI", label: "Ranchi" },
  { code: "RRB_SECUNDERABAD", label: "Secunderabad" },
  { code: "RRB_SILIGURI", label: "Siliguri" },
  { code: "RRB_THIRUVANANTHAPURAM", label: "Thiruvananthapuram" },
] as const;

export const RRB_ZONE_CODES = [
  "RRB_AHMEDABAD",
  "RRB_AJMER",
  "RRB_PRAYAGRAJ",
  "RRB_BANGALORE",
  "RRB_BHOPAL",
  "RRB_BHUBANESWAR",
  "RRB_BILASPUR",
  "RRB_CHANDIGARH",
  "RRB_CHENNAI",
  "RRB_GORAKHPUR",
  "RRB_GUWAHATI",
  "RRB_JAMMU_SRINAGAR",
  "RRB_KOLKATA",
  "RRB_MALDA",
  "RRB_MUMBAI",
  "RRB_MUZAFFARPUR",
  "RRB_PATNA",
  "RRB_RANCHI",
  "RRB_SECUNDERABAD",
  "RRB_SILIGURI",
  "RRB_THIRUVANANTHAPURAM",
] as const;

export const rrbZoneCodeSchema = z.enum(RRB_ZONE_CODES);
export type RrbZoneCode = z.infer<typeof rrbZoneCodeSchema>;

export const regionCodeSchema = z.union([stateUtCodeSchema, rrbZoneCodeSchema]);
export type RegionCode = z.infer<typeof regionCodeSchema>;

const STATE_UT_CODE_SET: ReadonlySet<string> = new Set(STATE_UT_CODES);
const RRB_ZONE_CODE_SET: ReadonlySet<string> = new Set(RRB_ZONE_CODES);

export function isRegionCodeValidForType(
  regionCode: RegionCode,
  regionType: RegionType,
): boolean {
  return regionType === "RRB_ZONES_21"
    ? RRB_ZONE_CODE_SET.has(regionCode)
    : STATE_UT_CODE_SET.has(regionCode);
}

export const PAPER_LANGUAGES = [
  { code: "EN", label: "English" },
  { code: "HI", label: "Hindi" },
  { code: "AS", label: "Assamese" },
  { code: "BN", label: "Bengali" },
  { code: "GU", label: "Gujarati" },
  { code: "KN", label: "Kannada" },
  { code: "KOK", label: "Konkani" },
  { code: "ML", label: "Malayalam" },
  { code: "MNI", label: "Manipuri" },
  { code: "MR", label: "Marathi" },
  { code: "OR", label: "Odia" },
  { code: "PA", label: "Punjabi" },
  { code: "TA", label: "Tamil" },
  { code: "TE", label: "Telugu" },
  { code: "UR", label: "Urdu" },
] as const;

export const PAPER_LANGUAGE_CODES = [
  "EN",
  "HI",
  "AS",
  "BN",
  "GU",
  "KN",
  "KOK",
  "ML",
  "MNI",
  "MR",
  "OR",
  "PA",
  "TA",
  "TE",
  "UR",
] as const;

export const paperLanguageSchema = z.enum(PAPER_LANGUAGE_CODES);
export type PaperLanguage = z.infer<typeof paperLanguageSchema>;

export const NORMALIZED_SUBJECTS = [
  "Subject-1",
  "Subject-2",
  "Subject-3",
  "Subject-4",
] as const;
export const normalizedSubjectSchema = z.enum(NORMALIZED_SUBJECTS);
export type NormalizedSubject = z.infer<typeof normalizedSubjectSchema>;

export const CUTOFF_LABELS = ["SAFE", "BORDERLINE", "REACH"] as const;
export const cutoffLabelSchema = z.enum(CUTOFF_LABELS);
export type CutoffLabel = z.infer<typeof cutoffLabelSchema>;

export const QUESTION_FLIP_STATES = [
  "WRONG_TO_RIGHT",
  "RIGHT_TO_BONUS",
  "WRONG_TO_DROPPED",
  "RIGHT_TO_WRONG",
  "UNATTEMPTED_TO_BONUS",
] as const;
export const questionFlipStateSchema = z.enum(QUESTION_FLIP_STATES);
export type QuestionFlipState = z.infer<typeof questionFlipStateSchema>;

export const ADMIN_ROLES = ["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"] as const;
export const adminRoleSchema = z.enum(ADMIN_ROLES);
export type AdminRole = z.infer<typeof adminRoleSchema>;

export const EXAM_CYCLE_STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export const examCycleStatusSchema = z.enum(EXAM_CYCLE_STATUSES);
export type ExamCycleStatus = z.infer<typeof examCycleStatusSchema>;

export const SNAPSHOT_STAGES = ["TENTATIVE", "REVISED", "FINAL"] as const;
export const snapshotStageSchema = z.enum(SNAPSHOT_STAGES);
export type SnapshotStage = z.infer<typeof snapshotStageSchema>;

export const SUBMISSION_SOURCES = ["URL", "HTML_UPLOAD", "MANUAL"] as const;
export const submissionSourceSchema = z.enum(SUBMISSION_SOURCES);
export type SubmissionSource = z.infer<typeof submissionSourceSchema>;

export const QUARANTINE_REASONS = [
  "TAMPERED_HTML_CHECKSUM",
  "IMPOSSIBLE_SCORE_BOUNDS",
  "CONFLICTING_DUPLICATE_ROLL",
  "PARSE_FAILURE_CAPTURE",
] as const;
export const quarantineReasonSchema = z.enum(QUARANTINE_REASONS);
export type QuarantineReason = z.infer<typeof quarantineReasonSchema>;

export const QUARANTINE_STATUSES = [
  "PENDING",
  "ESCALATED",
  "APPROVED",
  "REJECTED",
  "DISMISSED",
] as const;
export const quarantineStatusSchema = z.enum(QUARANTINE_STATUSES);
export type QuarantineStatus = z.infer<typeof quarantineStatusSchema>;

export const QUARANTINE_ACTIONS = [
  "APPROVE",
  "REJECT",
  "DISMISS",
  "ESCALATE",
] as const;
export const quarantineActionSchema = z.enum(QUARANTINE_ACTIONS);
export type QuarantineAction = z.infer<typeof quarantineActionSchema>;

export const QUARANTINE_DUPLICATE_RESOLUTIONS = [
  "KEEP_ORIGINAL",
  "REPLACE_WITH_NEW",
] as const;
export const quarantineDuplicateResolutionSchema = z.enum(
  QUARANTINE_DUPLICATE_RESOLUTIONS,
);
export type QuarantineDuplicateResolution = z.infer<
  typeof quarantineDuplicateResolutionSchema
>;

export const QUARANTINE_DECISION_REASON_CODES = [
  "WRONG_FILE_UPLOADED",
  "PORTAL_LOGIN_ERROR_PAGE",
  "BLANK_CORRUPTED_FILE",
  "NEEDS_PARSER_FIX",
  "VERIFIED_VALID",
  "CONFIRMED_DUPLICATE_KEEP_ORIGINAL",
  "CONFIRMED_DUPLICATE_REPLACE",
  "SUSPICIOUS_TAMPERING",
  "ESCALATED_ENGINEERING",
  "OTHER",
] as const;
export const quarantineDecisionReasonCodeSchema = z.enum(
  QUARANTINE_DECISION_REASON_CODES,
);
export type QuarantineDecisionReasonCode = z.infer<
  typeof quarantineDecisionReasonCodeSchema
>;

export const PARSER_STRATEGY_TYPES = ["nested_block"] as const;
export const parserStrategyTypeSchema = z.enum(PARSER_STRATEGY_TYPES);
export type ParserStrategyType = z.infer<typeof parserStrategyTypeSchema>;

export const NORMALIZATION_STRATEGY_TYPES = [
  "algebraic_ast",
  "equipercentile",
  "percentile_only",
  "z_score_linear",
  "sectional_composite",
] as const;
export const normalizationStrategyTypeSchema = z.enum(
  NORMALIZATION_STRATEGY_TYPES,
);
export type NormalizationStrategyType = z.infer<
  typeof normalizationStrategyTypeSchema
>;

export const NORMALIZATION_FORMULA_SLOTS = [
  "PRIMARY",
  "SECONDARY_1",
  "SECONDARY_2",
] as const;
export const normalizationFormulaSlotSchema = z.enum(
  NORMALIZATION_FORMULA_SLOTS,
);
export type NormalizationFormulaSlot = z.infer<
  typeof normalizationFormulaSlotSchema
>;

export const NORMALIZATION_ROUNDING_MODES = [
  "ROUND_HALF_UP",
  "ROUND_HALF_EVEN",
  "TRUNCATE",
] as const;
export const normalizationRoundingModeSchema = z.enum(
  NORMALIZATION_ROUNDING_MODES,
);
export type NormalizationRoundingMode = z.infer<
  typeof normalizationRoundingModeSchema
>;

export const NORMALIZATION_SCOPES = ["overall", "sectional_sum"] as const;
export const normalizationScopeSchema = z.enum(NORMALIZATION_SCOPES);
export type NormalizationScope = z.infer<typeof normalizationScopeSchema>;

export const ZERO_DIVISION_FALLBACKS = [
  "raw_passthrough",
  "shrink_to_global",
  "flag_only",
] as const;
export const zeroDivisionFallbackSchema = z.enum(ZERO_DIVISION_FALLBACKS);
export type ZeroDivisionFallback = z.infer<typeof zeroDivisionFallbackSchema>;

export const EQUIPERCENTILE_TIE_RULES = [
  "inclusive",
  "exclusive",
  "midpoint",
] as const;
export const equipercentileTieRuleSchema = z.enum(EQUIPERCENTILE_TIE_RULES);
export type EquipercentileTieRule = z.infer<typeof equipercentileTieRuleSchema>;

export const BASE_SHIFT_RULES = [
  "highest_mean",
  "median_mean",
  "largest_sample",
  "all_shifts_mean",
  "custom",
] as const;
export const baseShiftRuleSchema = z.enum(BASE_SHIFT_RULES);
export type BaseShiftRule = z.infer<typeof baseShiftRuleSchema>;

export const CONFIDENCE_INTERVAL_LEVELS = ["90", "95", "99"] as const;
export const confidenceIntervalLevelSchema = z.enum(CONFIDENCE_INTERVAL_LEVELS);
export type ConfidenceIntervalLevel = z.infer<
  typeof confidenceIntervalLevelSchema
>;

export const FETCH_JOB_STATUSES = [
  "QUEUED",
  "FETCHING",
  "REQUEUED",
  "COMPLETED",
  "FAILED",
] as const;
export const fetchJobStatusSchema = z.enum(FETCH_JOB_STATUSES);
export type FetchJobStatus = z.infer<typeof fetchJobStatusSchema>;

export const HOST_BREAKER_STATES = ["CLOSED", "OPEN", "HALF_OPEN"] as const;
export const hostBreakerStateSchema = z.enum(HOST_BREAKER_STATES);
export type HostBreakerState = z.infer<typeof hostBreakerStateSchema>;

export const DLQ_STATUSES = [
  "OPEN",
  "REPLAYED",
  "ACKNOWLEDGED",
  "DISCARDED",
] as const;
export const dlqStatusSchema = z.enum(DLQ_STATUSES);
export type DlqStatus = z.infer<typeof dlqStatusSchema>;

export const DLQ_FAILURE_CATEGORIES = [
  "MAX_RETRIES_EXHAUSTED",
  "NON_TRANSIENT_SSRF",
  "ADMIN_CANCELLED",
  "PARSE_INVARIANT",
  "UNEXPECTED_WORKER_ERROR",
] as const;
export const dlqFailureCategorySchema = z.enum(DLQ_FAILURE_CATEGORIES);
export type DlqFailureCategory = z.infer<typeof dlqFailureCategorySchema>;
