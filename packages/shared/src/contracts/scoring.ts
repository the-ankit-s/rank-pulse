import { z } from "zod";
import {
  genderSchema,
  horizontalCategorySchema,
  normalizedSubjectSchema,
  paperLanguageSchema,
  parserStrategyTypeSchema,
  quarantineReasonSchema,
  regionCodeSchema,
  verticalCategorySchema,
} from "../core/enums";
import { numericStringSchema } from "./primitives";

export const parsedStudentMetadataSchema = z.object({
  candidateName: z.string(),
  rollNumber: z.string(),
  dob: z.string(),
  examDate: z.string(),
  examTime: z.string(),
  venue: z.string(),
  examSubject: z.string(),
});
export type ParsedStudentMetadata = z.infer<typeof parsedStudentMetadataSchema>;

export const questionStatusSchema = z.enum([
  "RIGHT",
  "WRONG",
  "UNATTEMPTED",
  "BONUS",
  "DROPPED",
]);
export type QuestionStatus = z.infer<typeof questionStatusSchema>;

export const parsedOptionSchema = z.object({
  index: z.number().int().positive(),
  rawText: z.string(),
  normalizedText: z.string(),
  canonicalOptionKey: z.string(),
});
export type ParsedOption = z.infer<typeof parsedOptionSchema>;

export const parsedQuestionSchema = z.object({
  questionId: z.string(),
  rawSection: z.string(),
  normalizedSubject: normalizedSubjectSchema,
  chosenOption: z.string(),
  officialKey: z.string(),
  rawStatusToken: z.string(),
  status: questionStatusSchema,
  options: z.array(parsedOptionSchema),
  chosenCanonicalOptionKey: z.string().nullable(),
  officialCanonicalOptionKey: z.string().nullable(),
});
export type ParsedQuestion = z.infer<typeof parsedQuestionSchema>;

export const sectionValidationIssueSchema = z.object({
  type: z.enum(["missing_section", "extra_section", "count_mismatch"]),
  subject: normalizedSubjectSchema,
  actual: z.number().int().nonnegative(),
  expected: z.number().int().nonnegative(),
  detail: z.string(),
});
export type SectionValidationIssue = z.infer<
  typeof sectionValidationIssueSchema
>;

export const parsedResponseSheetSchema = z.object({
  metadata: parsedStudentMetadataSchema,
  questions: z.array(parsedQuestionSchema),
  declaredChecksum: z.string().nullable(),
  answerDigestSha256: z.string(),
  warnings: z.array(sectionValidationIssueSchema).optional(),
  strategyType: parserStrategyTypeSchema.optional(),
  variantKey: z.string().optional(),
});
export type ParsedResponseSheet = z.infer<typeof parsedResponseSheetSchema>;

/** Unified alias emitted by all 5 parser strategies. */
export const parsedSheetSchema = parsedResponseSheetSchema;
export type ParsedSheet = ParsedResponseSheet;

export const subjectScoreSchema = z.object({
  subject: normalizedSubjectSchema,
  attempted: z.number().int().nonnegative(),
  unattempted: z.number().int().nonnegative(),
  right: z.number().int().nonnegative(),
  wrong: z.number().int().nonnegative(),
  bonus: z.number().int().nonnegative().default(0),
  dropped: z.number().int().nonnegative().default(0),
  marks: numericStringSchema,
  subjectRank: z.number().int().positive().nullable(),
});
export type SubjectScore = z.infer<typeof subjectScoreSchema>;

export const rankMetricsSchema = z.object({
  uploadedRank: z.number().int().positive().nullable(),
  projectedOverallRankMin: z.number().int().positive().nullable(),
  projectedOverallRankMax: z.number().int().positive().nullable(),
  sharedScoreRank: z.number().int().positive().nullable(),
  tieBrokenRank: z.number().int().positive().nullable(),
  decidingRule: z.string().nullable(),
  lowSample: z.boolean().default(false),
});
export type RankMetrics = z.infer<typeof rankMetricsSchema>;

export const candidateSubmissionFieldsSchema = z.object({
  examCycleId: z.uuid(),
  verticalCategory: verticalCategorySchema,
  horizontalCategory: horizontalCategorySchema.default("NONE"),
  gender: genderSchema.default("NONE"),
  regionCode: regionCodeSchema,
  paperLanguage: paperLanguageSchema.default("EN"),
  password: z.string().min(4).max(128).optional(),
  extraFields: z.record(z.string(), z.unknown()).default({}),
});

export const fetchUrlSubmissionSchema = candidateSubmissionFieldsSchema.extend({
  url: z.url().max(2048),
});
export type FetchUrlSubmissionInput = z.infer<typeof fetchUrlSubmissionSchema>;

export const rollNumberLoginSchema = z.object({
  examCycleId: z.uuid(),
  rollNumber: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128).optional(),
  dob: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
    .optional(),
});
export type RollNumberLoginInput = z.infer<typeof rollNumberLoginSchema>;

export const resetPasscodeByUrlSchema = z.object({
  examCycleId: z.uuid(),
  sourceUrl: z.url(),
  newPassword: z.string().min(4).max(128).optional(),
});
export type ResetPasscodeByUrlInput = z.infer<typeof resetPasscodeByUrlSchema>;

export const genericCalcRequestSchema = z.object({
  rightMarks: numericStringSchema,
  wrongMarks: numericStringSchema,
  rightCount: z.number().int().nonnegative().max(10_000),
  wrongCount: z.number().int().nonnegative().max(10_000),
  unattemptedCount: z.number().int().nonnegative().max(10_000).default(0),
  bonusMarks: numericStringSchema.default("0.00000"),
  bonusIncludedInTotal: z.boolean().default(false),
  maxMarks: numericStringSchema.optional(),
});
export type GenericCalcRequest = z.infer<typeof genericCalcRequestSchema>;

export const genericCalcResponseSchema = z.object({
  rawScore: numericStringSchema,
  bonusMarks: numericStringSchema,
  bonusIncludedInTotal: z.boolean(),
  totalScore: numericStringSchema,
  accuracyPct: numericStringSchema,
  attemptedCount: z.number().int().nonnegative(),
  unattemptedCount: z.number().int().nonnegative(),
  rightCount: z.number().int().nonnegative(),
  wrongCount: z.number().int().nonnegative(),
});
export type GenericCalcResponse = z.infer<typeof genericCalcResponseSchema>;

export const profileDetailsSnapshotSchema = z.object({
  verticalCategory: verticalCategorySchema,
  horizontalCategory: horizontalCategorySchema.default("NONE"),
  gender: genderSchema.default("NONE"),
  regionCode: regionCodeSchema.nullable().optional(),
  paperLanguage: paperLanguageSchema.default("EN"),
  extraFields: z.record(z.string(), z.unknown()).default({}),
});
export type ProfileDetailsSnapshot = z.infer<
  typeof profileDetailsSnapshotSchema
>;

export const profileChangeStatusSchema = z.enum([
  "PENDING",
  "AUTO_APPROVED",
  "APPROVED",
  "REJECTED",
]);
export type ProfileChangeStatus = z.infer<typeof profileChangeStatusSchema>;

export const profileChangeRequestInputSchema = z.object({
  verticalCategory: verticalCategorySchema,
  horizontalCategory: horizontalCategorySchema.default("NONE"),
  gender: genderSchema.default("NONE"),
  regionCode: regionCodeSchema,
  paperLanguage: paperLanguageSchema.default("EN"),
  extraFields: z.record(z.string(), z.unknown()).default({}),
  note: z.string().trim().max(300).optional(),
});
export type ProfileChangeRequestInput = z.infer<
  typeof profileChangeRequestInputSchema
>;

export const profileChangeResolveSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  resolutionNote: z.string().trim().max(300).optional(),
});
export type ProfileChangeResolveInput = z.infer<
  typeof profileChangeResolveSchema
>;

export const submissionOutcomeSchema = z.object({
  submissionId: z.uuid().nullable(),
  quarantineId: z.uuid().nullable(),
  isQuarantined: z.boolean(),
  isVerified: z.boolean().default(true),
  quarantineReasons: z.array(quarantineReasonSchema),
  metadata: parsedStudentMetadataSchema,
  score: genericCalcResponseSchema,
  subjectBreakdown: z.array(subjectScoreSchema),
  parserProfileVersion: z.number().int().positive(),
  /** True when duplicate URL resubmit kept the originally saved profile details (Option B). */
  detailsUnchanged: z.boolean().optional(),
  savedDetails: profileDetailsSnapshotSchema.optional(),
  requestedDetails: profileDetailsSnapshotSchema.optional(),
  autoLinkStatus: z
    .enum([
      "LINKED",
      "ALREADY_OWNED",
      "SKIPPED_OTHER_OWNER",
      "SKIPPED_PASSCODE",
      "SKIPPED_SUSPICIOUS",
    ])
    .optional(),
});
export type SubmissionOutcome = z.infer<typeof submissionOutcomeSchema>;
