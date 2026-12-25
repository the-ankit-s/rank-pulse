import { z } from "zod";
import {
  genderSchema,
  horizontalCategorySchema,
  normalizedSubjectSchema,
  paperLanguageSchema,
  quarantineReasonSchema,
  regionCodeSchema,
  verticalCategorySchema,
} from "./enums";

export const APP_NAME = "Rank Mitra";

/** Fixed-point decimal string with up to 5 fractional digits (matches NUMERIC(12,5)). */
export const numericStringSchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,5})?$/, "Expected fixed-point decimal string");
export type NumericString = z.infer<typeof numericStringSchema>;

export const markingSchemeSchema = z.object({
  rightMarks: numericStringSchema,
  wrongMarks: numericStringSchema,
  maxMarks: numericStringSchema,
  bonusPolicy: z.enum([
    "EXCLUDE_FROM_TOTAL",
    "INCLUDE_IN_TOTAL",
    "DROPPED_ALL",
  ]),
});
export type MarkingScheme = z.infer<typeof markingSchemeSchema>;

export const tieBreakerRuleSchema = z.object({
  order: z.number().int().min(1),
  rule: z.enum([
    "SECTION_SCORE",
    "NEGATIVE_MARKS",
    "DOB_OLDER_FIRST",
    "ALPHABETICAL_NAME",
  ]),
  subject: normalizedSubjectSchema.optional(),
});
export type TieBreakerRule = z.infer<typeof tieBreakerRuleSchema>;

export const extraFieldDefSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["boolean", "string", "decimal"]),
  required: z.boolean().default(false),
});
export type ExtraFieldDef = z.infer<typeof extraFieldDefSchema>;

export const selectorEntrySchema = z.object({
  type: z.enum(["css", "xpath"]).default("css"),
  expr: z.string().min(1).max(300),
});
export type SelectorEntry = z.infer<typeof selectorEntrySchema>;

export const parserSelectorChainSchema = z.object({
  selectors: z.array(selectorEntrySchema).min(1),
  attribute: z.string().min(1).max(100).optional(),
  regex: z.string().min(1).max(200).optional(),
  regexGroup: z.number().int().min(0).max(10).default(1),
});
export type ParserSelectorChain = z.infer<typeof parserSelectorChainSchema>;

export const parserProfileConfigSchema = z.object({
  schemaVersion: z.literal(1),
  fetch: z.object({
    allowedHosts: z.array(z.string().min(1)).default([]),
    timeoutMs: z.number().int().min(500).max(30_000).default(10_000),
    allowedHeaders: z.record(z.string(), z.string()).default({}),
  }),
  metadata: z.object({
    candidateName: parserSelectorChainSchema,
    rollNumber: parserSelectorChainSchema,
    dob: parserSelectorChainSchema,
    examDate: parserSelectorChainSchema,
    examTime: parserSelectorChainSchema,
    venue: parserSelectorChainSchema,
    examSubject: parserSelectorChainSchema,
  }),
  questionBlock: z.object({
    container: parserSelectorChainSchema,
    questionId: parserSelectorChainSchema,
    section: parserSelectorChainSchema,
    chosenOption: parserSelectorChainSchema,
    officialKey: parserSelectorChainSchema,
    optionTexts: parserSelectorChainSchema,
    statusToken: parserSelectorChainSchema.optional(),
  }),
  tokenMap: z.object({
    right: z.array(z.string().min(1)).min(1),
    wrong: z.array(z.string().min(1)).min(1),
    unattempted: z.array(z.string().min(1)).min(1),
    bonus: z.array(z.string().min(1)).default([]),
    dropped: z.array(z.string().min(1)).default([]),
  }),
  sectionMap: z.record(z.string(), normalizedSubjectSchema),
  defaultSubject: normalizedSubjectSchema.optional(),
  optionNormalizer: z.object({
    trim: z.boolean().default(true),
    collapseWhitespace: z.boolean().default(true),
    stripPrefixRegex: z.string().min(1).max(200).optional(),
    caseFold: z.boolean().default(true),
  }),
  integrity: z
    .object({
      requiredMarkers: z.array(z.string().min(1)).default([]),
      checksumSelector: selectorEntrySchema.optional(),
      expectedChecksumRegex: z.string().min(1).max(200).optional(),
      rejectScriptTags: z.boolean().default(false),
    })
    .default({ requiredMarkers: [], rejectScriptTags: false }),
  expectedQuestionCount: z.number().int().positive().optional(),
});
export type ParserProfileConfig = z.infer<typeof parserProfileConfigSchema>;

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

export const parsedResponseSheetSchema = z.object({
  metadata: parsedStudentMetadataSchema,
  questions: z.array(parsedQuestionSchema),
  declaredChecksum: z.string().nullable(),
  answerDigestSha256: z.string(),
});
export type ParsedResponseSheet = z.infer<typeof parsedResponseSheetSchema>;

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
  regionCode: regionCodeSchema.optional(),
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
});
export type RollNumberLoginInput = z.infer<typeof rollNumberLoginSchema>;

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

export const submissionOutcomeSchema = z.object({
  submissionId: z.uuid().nullable(),
  quarantineId: z.uuid().nullable(),
  isQuarantined: z.boolean(),
  quarantineReasons: z.array(quarantineReasonSchema),
  metadata: parsedStudentMetadataSchema,
  score: genericCalcResponseSchema,
  subjectBreakdown: z.array(subjectScoreSchema),
  parserProfileVersion: z.number().int().positive(),
});
export type SubmissionOutcome = z.infer<typeof submissionOutcomeSchema>;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  runtime: z.string(),
  timestamp: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const helloQuerySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name cannot be empty")
    .max(50, "Name must be 50 characters or fewer")
    .optional(),
});
export type HelloQuery = z.infer<typeof helloQuerySchema>;

export const helloResponseSchema = z.object({
  message: z.string(),
  name: z.string(),
  timestamp: z.iso.datetime(),
});
export type HelloResponse = z.infer<typeof helloResponseSchema>;

export const validationErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(
    z.object({
      slot: z.string(),
      issues: z.array(
        z.object({
          message: z.string(),
          path: z.string().optional(),
        }),
      ),
    }),
  ),
});
export type ValidationErrorResponse = z.infer<
  typeof validationErrorResponseSchema
>;
