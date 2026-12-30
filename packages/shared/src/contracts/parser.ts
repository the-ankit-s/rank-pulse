import { z } from "zod";
import { normalizedSubjectSchema } from "../core/enums";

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

export const parserFetchConfigSchema = z.object({
  allowedHosts: z.array(z.string().min(1)).default([]),
  timeoutMs: z.number().int().min(500).max(120_000).default(30_000),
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
      examMatch: z
        .object({
          urlPathRegex: z.string().min(1).max(200).optional(),
          examSubjectKeywords: z.array(z.string().min(2).max(120)).default([]),
          forbiddenKeywords: z.array(z.string().min(2).max(120)).default([]),
        })
        .optional(),
    })
    .default({ requiredMarkers: [], rejectScriptTags: false }),
  expectedQuestionCount: z.number().int().positive().optional(),
});

export const nestedBlockProfileSchema = parserProfileBaseSchema.extend({
  strategyType: z.literal("nested_block"),
  questionBlock: nestedBlockQuestionConfigSchema,
});

export const parserProfileConfigSchema = nestedBlockProfileSchema;
export type ParserProfileConfig = z.infer<typeof parserProfileConfigSchema>;

/**
 * Normalizes legacy v1/v2 JSON profiles stored without `strategyType` into the
 * `nested_block` profile shape.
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
