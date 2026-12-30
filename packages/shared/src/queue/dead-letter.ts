import { z } from "zod";
import { dlqFailureCategorySchema, type dlqStatusSchema } from "../core/enums";

// --- Dead-Letter Queue (DLQ) Contracts ---

export const dlqWaiterSummarySchema = z.object({
  id: z.string(),
  verticalCategory: z.string(),
  horizontalCategory: z.string(),
  gender: z.string(),
  regionCode: z.string().nullable(),
  paperLanguage: z.string(),
  submissionId: z.string().nullable(),
  createdAt: z.string(),
});
export type DlqWaiterSummary = z.infer<typeof dlqWaiterSummarySchema>;

export const DLQ_STATUS_FILTERS = [
  "ALL",
  "OPEN",
  "REPLAYED",
  "ACKNOWLEDGED",
  "DISCARDED",
] as const;
export const dlqStatusFilterSchema = z.enum(DLQ_STATUS_FILTERS);
export type DlqStatusFilter = z.infer<typeof dlqStatusFilterSchema>;

export const dlqJobsQuerySchema = z.object({
  examCycleId: z
    .string()
    .trim()
    .refine((v) => v === "all" || z.uuid().safeParse(v).success, {
      message: "Must be 'all' or a valid UUID",
    })
    .default("all"),
  status: dlqStatusFilterSchema.default("OPEN"),
  failureCategory: z
    .union([z.literal("ALL"), dlqFailureCategorySchema])
    .default("ALL"),
  targetHost: z.string().trim().max(255).optional(),
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type DlqJobsQuery = z.infer<typeof dlqJobsQuerySchema>;

export interface DlqCounts {
  OPEN: number;
  REPLAYED: number;
  ACKNOWLEDGED: number;
  DISCARDED: number;
}

export interface DeadLetterJobRow {
  id: string;
  fetchJobId: string | null;
  examCycleId: string;
  examCycleName: string | null;
  canonicalUrl: string;
  targetHost: string;
  failureCategory: z.infer<typeof dlqFailureCategorySchema>;
  status: z.infer<typeof dlqStatusSchema>;
  attemptCount: number;
  requeueRound: number;
  lastError: string | null;
  lastErrorCode: string | null;
  loadedParts: number;
  totalParts: number | null;
  hasRawHtmlCheckpoint: boolean;
  rawHtmlSha256: string | null;
  waiterCount: number;
  waitersSummary: DlqWaiterSummary[];
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  replayedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeadLetterListResponse {
  jobs: DeadLetterJobRow[];
  total: number;
  counts: DlqCounts;
  limit: number;
  offset: number;
  facets: {
    hosts: string[];
  };
}

export const dlqReplayInputSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type DlqReplayInput = z.infer<typeof dlqReplayInputSchema>;

export const dlqAcknowledgeInputSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type DlqAcknowledgeInput = z.infer<typeof dlqAcknowledgeInputSchema>;

export const dlqDiscardInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Provide a short reason before discarding (min 3 characters)")
    .max(500),
});
export type DlqDiscardInput = z.infer<typeof dlqDiscardInputSchema>;

export const dlqBulkReplaySchema = z.object({
  dlqIds: z.array(z.uuid()).min(1).max(200),
  reason: z.string().trim().max(500).optional(),
});
export type DlqBulkReplayInput = z.infer<typeof dlqBulkReplaySchema>;

export interface DlqBulkReplayResult {
  replayedIds: string[];
  replayedCount: number;
  skippedCount: number;
}
