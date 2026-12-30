import { z } from "zod";
import {
  extraFieldDefSchema,
  markingSchemeSchema,
  numericStringSchema,
  tieBreakerRuleSchema,
} from "../contracts";
import {
  examCycleStatusSchema,
  paperLanguageSchema,
  regionTypeSchema,
} from "../core/enums";
import { objectionThresholdsSchema } from "../normalization";

export const assignParserOnCreateSchema = z.object({
  source: z.enum(["template", "cycle"]),
  sourceId: z.uuid(),
  notes: z.string().max(1000).optional(),
});
export type AssignParserOnCreateInput = z.infer<
  typeof assignParserOnCreateSchema
>;

export const createExamCycleSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(
      /^[a-z0-9-]+$/,
      "Slug must contain lowercase letters, numbers, or hyphens",
    ),
  name: z.string().trim().min(2).max(200),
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
  status: examCycleStatusSchema.default("DRAFT"),
  examStartAt: z.iso.datetime().nullable().optional(),
  examEndAt: z.iso.datetime().nullable().optional(),
  assignParser: assignParserOnCreateSchema.optional(),
  normalizationPresetKey: z.string().trim().max(100).nullable().optional(),
});
export type CreateExamCycleInput = z.infer<typeof createExamCycleSchema>;

export const updateExamCycleSchema = createExamCycleSchema
  .partial()
  .omit({ slug: true, assignParser: true });
export type UpdateExamCycleInput = z.infer<typeof updateExamCycleSchema>;
