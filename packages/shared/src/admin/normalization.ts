import { z } from "zod";
import { normalizationFormulaSlotSchema } from "../core/enums";
import {
  compatNormalizationConfigSchema,
  goldenTestCaseSchema,
} from "../normalization";

export const normalizationPublishRequestSchema = z.object({
  examCycleId: z.uuid(),
  formulaSlot: normalizationFormulaSlotSchema.default("PRIMARY"),
  config: compatNormalizationConfigSchema,
  goldenCases: z.array(goldenTestCaseSchema).min(1),
  shadowDryRunPassed: z.boolean(),
  dryRunSnapshotDigest: z.string().min(1).max(128).optional(),
});
export type NormalizationPublishRequest = z.infer<
  typeof normalizationPublishRequestSchema
>;
