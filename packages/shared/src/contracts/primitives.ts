import { z } from "zod";
import { normalizedSubjectSchema } from "../core/enums";

export const APP_NAME = "RankPulse";
export const APP_TAGLINE = "Live marks, fair normalization, instant rank.";
export const DEFAULT_PUBLIC_TELEGRAM_HANDLE = "@RankPulse";
export const DEFAULT_PUBLIC_TELEGRAM_URL = "https://t.me/RankPulse";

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
