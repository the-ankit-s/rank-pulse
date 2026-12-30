import { z } from "zod";
import { numericStringSchema } from "../contracts";
import { questionFlipStateSchema } from "../core/enums";

export const finalKeyEntrySchema = z.object({
  shiftKey: z.string().trim().min(1).max(100),
  questionId: z.string().trim().min(1).max(128),
  officialKey: z.string().trim().min(1).max(64),
  transition: z.enum(["RIGHT", "BONUS", "DROPPED"]),
});
export type FinalKeyEntry = z.infer<typeof finalKeyEntrySchema>;

export const finalKeyReleaseInputSchema = z.object({
  examCycleId: z.uuid(),
  stage: z.enum(["REVISED", "FINAL"]).default("FINAL"),
  entries: z.array(finalKeyEntrySchema).min(1).max(5000),
  chunkSize: z.number().int().min(1).max(1000).default(200),
  notes: z.string().max(1000).optional(),
});
export type FinalKeyReleaseInput = z.infer<typeof finalKeyReleaseInputSchema>;

export const finalKeyImpactPreviewSchema = z.object({
  examCycleId: z.uuid(),
  impactedSubmissions: z.number().int().nonnegative(),
  totalCleanSubmissions: z.number().int().nonnegative(),
  quarantinedExcluded: z.number().int().nonnegative(),
  flipCounts: z.record(questionFlipStateSchema, z.number().int().nonnegative()),
  averageDelta: numericStringSchema,
});
export type FinalKeyImpactPreview = z.infer<typeof finalKeyImpactPreviewSchema>;

export const finalKeyRescoreResultSchema = z.object({
  releaseId: z.uuid(),
  version: z.number().int().positive(),
  stage: z.enum(["REVISED", "FINAL"]),
  processedSubmissions: z.number().int().nonnegative(),
  impactedSubmissions: z.number().int().nonnegative(),
  questionDiffsWritten: z.number().int().nonnegative(),
  chunksProcessed: z.number().int().nonnegative(),
  chunkSize: z.number().int().positive(),
  flipCounts: z.record(questionFlipStateSchema, z.number().int().nonnegative()),
});
export type FinalKeyRescoreResult = z.infer<typeof finalKeyRescoreResultSchema>;

export const finalKeyRollbackSchema = z.object({
  examCycleId: z.uuid(),
  releaseId: z.uuid(),
});
export type FinalKeyRollbackInput = z.infer<typeof finalKeyRollbackSchema>;

export const finalKeyRefreshRequestSchema = z.object({
  url: z.url().optional(),
});
export type FinalKeyRefreshRequest = z.infer<
  typeof finalKeyRefreshRequestSchema
>;

export const finalKeyAlertResolveSchema = z.object({
  action: z.enum(["APPLY", "DISMISS"]),
  officialKey: z.string().trim().min(1).max(64).optional(),
  transition: z.enum(["RIGHT", "BONUS", "DROPPED"]).optional(),
  note: z.string().trim().max(500).optional(),
});
export type FinalKeyAlertResolveInput = z.infer<
  typeof finalKeyAlertResolveSchema
>;

export interface KeySyncCandidateVoteDto {
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  voteCount: number;
}

export interface AnswerKeySyncAlertDto {
  id: string;
  examCycleId: string;
  shiftKey: string;
  questionId: string | null;
  alertType:
    | "CONFLICT"
    | "MASS_FLIP_HOLD"
    | "COLLECTING_QUORUM"
    | "AUTO_APPLIED";
  status: "OPEN" | "RESOLVED" | "DISMISSED" | "AUTO_APPLIED";
  candidatesJson: KeySyncCandidateVoteDto[];
  detailsJson: Record<string, unknown> | null;
  appliedReleaseId: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnswerKeyQuorumProgressDto {
  shiftKey: string;
  questionId: string;
  officialKey: string;
  transition: "RIGHT" | "BONUS" | "DROPPED";
  voteCount: number;
  requiredQuorum: number;
}

export interface AnswerKeySyncStatusDto {
  examCycleId: string;
  autoRescoreEnabled: boolean;
  minQuorum: number;
  maxFlipPct: number;
  openAlerts: AnswerKeySyncAlertDto[];
  collectingQuorum: AnswerKeyQuorumProgressDto[];
  recentAutoApplied: AnswerKeySyncAlertDto[];
}
