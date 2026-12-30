import { z } from "zod";
import {
  normalizeLegacyParserProfile,
  parserFetchConfigSchema,
  parserProfileConfigSchema,
} from "../contracts";
import { parserStrategyTypeSchema } from "../core/enums";

export const selectorTraceEntrySchema = z.object({
  field: z.string(),
  matchedIndex: z.number().int().nonnegative().nullable(),
  selectorCount: z.number().int().nonnegative(),
  matchedType: z.enum(["css", "xpath"]).nullable(),
  matchCount: z.number().int().nonnegative(),
  extractedPreview: z.string().nullable(),
  status: z.enum(["MATCHED", "OPTIONAL_EMPTY", "FAILED"]),
  durationMs: z.number().nonnegative(),
});
export type SelectorTraceEntry = z.infer<typeof selectorTraceEntrySchema>;

const compatParserProfileSchema = z.preprocess(
  normalizeLegacyParserProfile,
  parserProfileConfigSchema,
);

export const parserSandboxRequestSchema = z.object({
  profile: compatParserProfileSchema,
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  includeTrace: z.boolean().optional(),
  examCycleId: z.uuid().optional(),
});
export type ParserSandboxRequest = z.infer<typeof parserSandboxRequestSchema>;

export const variantRouteDiagnosticSchema = z.object({
  variantId: z.string(),
  profileId: z.string(),
  version: z.number().int().positive(),
  variantKey: z.string(),
  label: z.string(),
  strategyType: parserStrategyTypeSchema,
  priority: z.number().int(),
  enabled: z.boolean(),
  fingerprintScore: z.number().nullable(),
  disqualifiedReason: z.string().nullable(),
  attempted: z.boolean(),
  succeeded: z.boolean(),
  questionCount: z.number().int().nonnegative().optional(),
  durationMs: z.number().nonnegative(),
  error: z.string().nullable(),
});
export type VariantRouteDiagnostic = z.infer<
  typeof variantRouteDiagnosticSchema
>;

export const parserRouterTestRequestSchema = z.object({
  examCycleId: z.uuid(),
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  sourceUrl: z.url().max(2048).optional(),
});
export type ParserRouterTestRequest = z.infer<
  typeof parserRouterTestRequestSchema
>;

export const variantUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  label: z.string().trim().min(1).max(120).optional(),
});
export type VariantUpdateInput = z.infer<typeof variantUpdateSchema>;

export const variantReorderSchema = z.object({
  orderedVariantIds: z.array(z.uuid()).min(1),
});
export type VariantReorderInput = z.infer<typeof variantReorderSchema>;

export const variantRollbackSchema = z.object({
  targetVersion: z.number().int().positive(),
});
export type VariantRollbackInput = z.infer<typeof variantRollbackSchema>;

export const cloneGlobalTemplateSchema = z.object({
  examCycleId: z.uuid(),
  variantKey: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/),
  label: z.string().trim().min(1).max(120).optional(),
  priority: z.number().int().min(1).max(10_000).default(100),
});
export type CloneGlobalTemplateInput = z.infer<
  typeof cloneGlobalTemplateSchema
>;

export const createGlobalTemplateSchema = z.object({
  variantKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(
      /^[a-z0-9_-]+$/,
      "Template key must use lowercase letters, numbers, hyphens, or underscores",
    ),
  notes: z.string().trim().max(1000).nullable().optional(),
  priority: z.number().int().min(1).max(10_000).default(100),
  profile: compatParserProfileSchema,
});
export type CreateGlobalTemplateInput = z.infer<
  typeof createGlobalTemplateSchema
>;

export const updateGlobalTemplateSchema = z.object({
  variantKey: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(
      /^[a-z0-9_-]+$/,
      "Template key must use lowercase letters, numbers, hyphens, or underscores",
    )
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  profile: compatParserProfileSchema.optional(),
});
export type UpdateGlobalTemplateInput = z.infer<
  typeof updateGlobalTemplateSchema
>;

export const parserTestFetchRequestSchema = z.object({
  url: z.url().max(2048),
  fetch: parserFetchConfigSchema,
  examCycleId: z.uuid().optional(),
});
export type ParserTestFetchRequest = z.infer<
  typeof parserTestFetchRequestSchema
>;

export const parserSkeletonRequestSchema = z.object({
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  maxLines: z.number().int().min(20).max(1000).default(250),
  collapseRepeats: z.boolean().default(true),
});
export type ParserSkeletonRequest = z.infer<typeof parserSkeletonRequestSchema>;

export const pickedElementMessageSchema = z.object({
  type: z.literal("RANKMITRA_ELEMENT_PICKED"),
  tag: z.string().min(1).max(32),
  textPreview: z.string().max(200),
  cssCandidates: z.array(z.string().min(1).max(300)).max(8),
  xpathCandidates: z.array(z.string().min(1).max(300)).max(8),
  cssMatchCounts: z.array(z.number().int().nonnegative()).max(8).optional(),
  xpathMatchCounts: z.array(z.number().int().nonnegative()).max(8).optional(),
  hasBgColor: z.string().max(64).optional(),
  imageSrc: z.string().max(500).optional(),
});
export type PickedElementMessage = z.infer<typeof pickedElementMessageSchema>;

export const parserFixtureCaseSchema = z.object({
  id: z.string().trim().min(1).max(100),
  html: z
    .string()
    .min(1)
    .max(2 * 1024 * 1024),
  expectedQuestionCount: z.number().int().positive(),
  expectedRollNumber: z.string().trim().min(1).optional(),
  expectedCandidateName: z.string().trim().min(1).optional(),
});
export type ParserFixtureCase = z.infer<typeof parserFixtureCaseSchema>;

export const parserRegressionRequestSchema = z.object({
  profile: compatParserProfileSchema,
  fixtures: z.array(parserFixtureCaseSchema).min(5).max(10),
});
export type ParserRegressionRequest = z.infer<
  typeof parserRegressionRequestSchema
>;

export const parserPublishSchema = z.object({
  examCycleId: z.uuid(),
  profile: compatParserProfileSchema,
  fixtures: z.array(parserFixtureCaseSchema).min(1).max(10),
  variantKey: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/)
    .default("default"),
  label: z.string().trim().min(1).max(120).optional(),
  priority: z.number().int().min(1).max(10_000).optional(),
  notes: z.string().max(1000).optional(),
});
export type ParserPublishInput = z.infer<typeof parserPublishSchema>;

export const parserRollbackSchema = z.object({
  examCycleId: z.uuid(),
  targetVersion: z.number().int().positive(),
});
export type ParserRollbackInput = z.infer<typeof parserRollbackSchema>;

export const parserAssignSchema = z.object({
  examCycleId: z.uuid(),
  source: z.enum(["template", "version", "cycle"]),
  sourceId: z.uuid(),
  notes: z.string().max(1000).optional(),
});
export type ParserAssignInput = z.infer<typeof parserAssignSchema>;
