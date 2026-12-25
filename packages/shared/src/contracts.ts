import { z } from "zod";
import { normalizedSubjectSchema } from "./enums";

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

export const parserSelectorChainSchema = z.object({
  selectors: z.array(z.string().min(1)).min(1),
  attribute: z.string().optional(),
  regex: z.string().optional(),
});

export const parserProfileConfigSchema = z.object({
  schemaVersion: z.literal(1),
  metadata: z.record(z.string(), parserSelectorChainSchema),
  tokenMap: z.object({
    right: z.array(z.string()),
    wrong: z.array(z.string()),
    unattempted: z.array(z.string()),
    bonus: z.array(z.string()).default([]),
    dropped: z.array(z.string()).default([]),
  }),
  sectionMap: z.record(z.string(), normalizedSubjectSchema),
  optionNormalizer: z.object({
    trim: z.boolean().default(true),
    collapseWhitespace: z.boolean().default(true),
    stripPrefixRegex: z.string().optional(),
  }),
});
export type ParserProfileConfig = z.infer<typeof parserProfileConfigSchema>;

export const subjectScoreSchema = z.object({
  subject: normalizedSubjectSchema,
  attempted: z.number().int().nonnegative(),
  unattempted: z.number().int().nonnegative(),
  right: z.number().int().nonnegative(),
  wrong: z.number().int().nonnegative(),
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
