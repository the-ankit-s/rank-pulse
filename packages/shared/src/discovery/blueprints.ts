import { z } from "zod";
import {
  extraFieldDefSchema,
  markingSchemeSchema,
  numericStringSchema,
  tieBreakerRuleSchema,
} from "../contracts";
import { paperLanguageSchema, regionTypeSchema } from "../core/enums";
import { objectionThresholdsSchema } from "../normalization";

export const createExamBlueprintSchema = z.object({
  slugKey: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(
      /^[a-z0-9-]+$/,
      "Blueprint key must contain lowercase letters, numbers, or hyphens",
    ),
  displayName: z.string().trim().min(2).max(120),
  examBody: z.string().trim().min(2).max(100),
  regionType: regionTypeSchema,
  supportedLanguages: z.array(paperLanguageSchema).min(1).max(15),
  markingScheme: markingSchemeSchema,
  tieBreakerSequence: z.array(tieBreakerRuleSchema).default([]),
  extraFieldsSchema: z.array(extraFieldDefSchema).default([]),
  allowedHosts: z.array(z.string().trim().min(1).max(255)).default([]),
  challengeFeeInr: z.number().int().min(0).max(50_000).nullable().optional(),
  parseFailureThresholdPct: numericStringSchema.default("2.00000"),
  objectionThresholds: objectionThresholdsSchema.nullable().optional(),
  defaultParserTemplateKey: z.string().trim().max(100).nullable().optional(),
  defaultNormalizationPresetKey: z
    .string()
    .trim()
    .max(100)
    .nullable()
    .optional(),
  matchKeywords: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  hostPatterns: z.array(z.string().trim().min(1).max(120)).max(15).default([]),
  priority: z.number().int().min(1).max(10_000).default(100),
  enabled: z.boolean().default(true),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateExamBlueprintInput = z.infer<
  typeof createExamBlueprintSchema
>;

export const updateExamBlueprintSchema = createExamBlueprintSchema
  .partial()
  .omit({ slugKey: true });
export type UpdateExamBlueprintInput = z.infer<
  typeof updateExamBlueprintSchema
>;

export const examBlueprintDtoSchema = createExamBlueprintSchema.extend({
  id: z.uuid(),
  updatedBy: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ExamBlueprintDto = z.infer<typeof examBlueprintDtoSchema>;
