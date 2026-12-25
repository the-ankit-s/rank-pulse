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

export const htmlPreTransformSchema = z.enum([
  "strip_comments",
  "strip_scripts",
  "strip_styles",
  "strip_hidden",
]);
export type HtmlPreTransform = z.infer<typeof htmlPreTransformSchema>;

export const fieldTransformSchema = z.enum([
  "trim",
  "lower",
  "upper",
  "digits_only",
  "remove_spaces",
  "normalize_unicode",
]);
export type FieldTransform = z.infer<typeof fieldTransformSchema>;

export const selectorEntrySchema = z.object({
  type: z.enum(["css", "xpath"]).default("css"),
  expr: z.string().min(1).max(300),
});
export type SelectorEntry = z.infer<typeof selectorEntrySchema>;

export const selectorFilterSchema = z.object({
  excludeDescendantTag: z.string().min(1).max(32).optional(),
  mustContainText: z.string().min(1).max(100).optional(),
  mustContainTag: z.string().min(1).max(32).optional(),
  excludeTextContaining: z.string().min(1).max(100).optional(),
  afterRowContaining: z.string().min(1).max(100).optional(),
});
export type SelectorFilter = z.infer<typeof selectorFilterSchema>;

export const parserSelectorChainSchema = z.object({
  selectors: z.array(selectorEntrySchema).min(1),
  attribute: z.string().min(1).max(100).optional(),
  regex: z.string().min(1).max(200).optional(),
  regexGroup: z.number().int().min(0).max(10).default(1),
  transforms: z.array(fieldTransformSchema).optional(),
  optional: z.boolean().optional(),
  filter: selectorFilterSchema.optional(),
});
export type ParserSelectorChain = z.infer<typeof parserSelectorChainSchema>;

export const colorStatusConfigSchema = z.object({
  indicatorSelector: selectorEntrySchema,
  rightColors: z.array(z.string().min(1)).min(1),
  wrongColors: z.array(z.string().min(1)).min(1),
  correctKeyColors: z.array(z.string().min(1)).min(1),
  unattemptedColors: z.array(z.string().min(1)).default(["gray", "grey"]),
});
export type ColorStatusConfig = z.infer<typeof colorStatusConfigSchema>;

export const multiPartFetchConfigSchema = z.object({
  enabled: z.boolean().default(false),
  partLinkSelector: selectorEntrySchema,
  maxParts: z.number().int().min(2).max(10).default(4),
  /**
   * Optional declarative sibling-page URL expansion for ASP.NET WebForms postback
   * response sheets (where part buttons are `<input type="submit">` instead of `<a href>`).
   */
  siblingUrlPattern: z
    .object({
      markerSelector: selectorEntrySchema.optional(),
      matchRegex: z.string().min(1).max(200),
      pageNames: z.array(z.string().min(1).max(120)).min(2).max(10),
    })
    .optional(),
});
export type MultiPartFetchConfig = z.infer<typeof multiPartFetchConfigSchema>;

export const parserFingerprintSchema = z.object({
  hostPatterns: z.array(z.string().min(1).max(255)).default([]),
  requiredSelectors: z.array(selectorEntrySchema).default([]),
  forbiddenSelectors: z.array(selectorEntrySchema).default([]),
  textMarkers: z.array(z.string().min(1).max(200)).default([]),
  minQuestionCount: z.number().int().positive().optional(),
});
export type ParserFingerprint = z.infer<typeof parserFingerprintSchema>;

export const nestedBlockQuestionConfigSchema = z.object({
  container: parserSelectorChainSchema,
  questionId: parserSelectorChainSchema,
  section: parserSelectorChainSchema,
  sectionFallback: parserSelectorChainSchema.optional(),
  chosenOption: parserSelectorChainSchema,
  officialKey: parserSelectorChainSchema,
  optionTexts: parserSelectorChainSchema,
  optionRows: parserSelectorChainSchema.optional(),
  optionImageAttr: z.string().min(1).max(50).optional(),
  colorStatus: colorStatusConfigSchema.optional(),
  statusToken: parserSelectorChainSchema.optional(),
});

export const flatStreamConfigSchema = z.object({
  rootSelector: selectorEntrySchema,
  childSelector: selectorEntrySchema.default({ type: "css", expr: "> *" }),
  sectionStart: parserSelectorChainSchema,
  questionStart: parserSelectorChainSchema,
  questionId: parserSelectorChainSchema,
  chosenOption: parserSelectorChainSchema.optional(),
  officialKey: parserSelectorChainSchema.optional(),
  optionItem: parserSelectorChainSchema.optional(),
  statusToken: parserSelectorChainSchema.optional(),
  stopAt: selectorEntrySchema.optional(),
});
export type FlatStreamConfig = z.infer<typeof flatStreamConfigSchema>;

export const tableMatrixConfigSchema = z.object({
  tableSelector: selectorEntrySchema,
  headerRowSelector: selectorEntrySchema.optional(),
  dataRowSelector: selectorEntrySchema.optional(),
  columns: z.object({
    questionId: z.string().min(1),
    section: z.string().min(1).optional(),
    chosenOption: z.string().min(1),
    officialKey: z.string().min(1).optional(),
    statusToken: z.string().min(1).optional(),
    optionTexts: z.string().min(1).optional(),
  }),
  headerAliases: z.record(z.string(), z.array(z.string().min(1))).default({}),
});
export type TableMatrixConfig = z.infer<typeof tableMatrixConfigSchema>;

export const embeddedJsonConfigSchema = z.object({
  scriptSelector: selectorEntrySchema.optional(),
  extractionRegex: z.string().min(1).max(200),
  regexGroup: z.number().int().min(0).max(10).default(1),
  rootPath: z.string().max(200).default(""),
  candidatePathMap: z.object({
    candidateName: z.string().min(1).max(200),
    rollNumber: z.string().min(1).max(200),
    dob: z.string().max(200).optional(),
    examDate: z.string().min(1).max(200),
    examTime: z.string().min(1).max(200),
    venue: z.string().min(1).max(200),
    examSubject: z.string().min(1).max(200),
  }),
  questionsPath: z.string().min(1).max(200),
  questionPathMap: z.object({
    questionId: z.string().min(1).max(200),
    section: z.string().max(200).optional(),
    chosenOption: z.string().min(1).max(200),
    officialKey: z.string().max(200).optional(),
    statusToken: z.string().max(200).optional(),
    optionsPath: z.string().max(200).optional(),
  }),
});
export type EmbeddedJsonConfig = z.infer<typeof embeddedJsonConfigSchema>;

export const responseKeyJoinConfigSchema = z.object({
  rowSelector: parserSelectorChainSchema,
  questionId: parserSelectorChainSchema,
  chosenOption: parserSelectorChainSchema,
  section: parserSelectorChainSchema.optional(),
  optionTexts: parserSelectorChainSchema.optional(),
  fallbackMasterKeyReleaseId: z.uuid().optional(),
});
export type ResponseKeyJoinConfig = z.infer<typeof responseKeyJoinConfigSchema>;

export const parserFetchConfigSchema = z.object({
  allowedHosts: z.array(z.string().min(1)).default([]),
  timeoutMs: z.number().int().min(500).max(30_000).default(10_000),
  allowedHeaders: z.record(z.string(), z.string()).default({}),
  encoding: z.string().min(1).max(32).optional(),
  retryCount: z.number().int().min(0).max(3).optional(),
});
export type ParserFetchConfig = z.infer<typeof parserFetchConfigSchema>;

const parserProfileBaseSchema = z.object({
  schemaVersion: z.literal(1),
  fetch: parserFetchConfigSchema,
  preTransforms: z.array(htmlPreTransformSchema).optional(),
  skipUnknownSections: z.boolean().optional(),
  expectedSectionCounts: z
    .partialRecord(normalizedSubjectSchema, z.number().int().positive())
    .optional(),
  fingerprint: parserFingerprintSchema.optional(),
  metadata: z.object({
    candidateName: parserSelectorChainSchema,
    rollNumber: parserSelectorChainSchema,
    dob: parserSelectorChainSchema,
    examDate: parserSelectorChainSchema,
    examTime: parserSelectorChainSchema,
    venue: parserSelectorChainSchema,
    examSubject: parserSelectorChainSchema,
  }),
  multiPart: multiPartFetchConfigSchema.optional(),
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

export const nestedBlockProfileSchema = parserProfileBaseSchema.extend({
  strategyType: z.literal("nested_block"),
  questionBlock: nestedBlockQuestionConfigSchema,
});

export const flatStreamProfileSchema = parserProfileBaseSchema.extend({
  strategyType: z.literal("flat_stream"),
  stream: flatStreamConfigSchema,
  questionBlock: nestedBlockQuestionConfigSchema.optional(),
});

export const tableMatrixProfileSchema = parserProfileBaseSchema.extend({
  strategyType: z.literal("table_matrix"),
  tableMatrix: tableMatrixConfigSchema,
  questionBlock: nestedBlockQuestionConfigSchema.optional(),
});

export const embeddedJsonProfileSchema = parserProfileBaseSchema.extend({
  strategyType: z.literal("embedded_json"),
  embeddedJson: embeddedJsonConfigSchema,
  questionBlock: nestedBlockQuestionConfigSchema.optional(),
});

export const responsePlusMasterKeyProfileSchema =
  parserProfileBaseSchema.extend({
    strategyType: z.literal("response_plus_master_key"),
    responseKeyJoin: responseKeyJoinConfigSchema,
    questionBlock: nestedBlockQuestionConfigSchema.optional(),
  });

export const parserProfileConfigSchema = z.discriminatedUnion("strategyType", [
  nestedBlockProfileSchema,
  flatStreamProfileSchema,
  tableMatrixProfileSchema,
  embeddedJsonProfileSchema,
  responsePlusMasterKeyProfileSchema,
]);
export type ParserProfileConfig = z.infer<typeof parserProfileConfigSchema>;

/**
 * Normalizes legacy v1/v2 JSON profiles stored without `strategyType` into the
 * discriminated union shape (`strategyType: "nested_block"`).
 */
export function normalizeLegacyParserProfile(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !("strategyType" in raw)) {
    return {
      ...(raw as Record<string, unknown>),
      strategyType: "nested_block",
    };
  }
  return raw;
}

export function safeParseParserProfile(raw: unknown) {
  return parserProfileConfigSchema.safeParse(normalizeLegacyParserProfile(raw));
}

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
