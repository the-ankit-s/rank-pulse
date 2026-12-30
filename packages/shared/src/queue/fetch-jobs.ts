import { z } from "zod";
import { fetchJobStatusSchema, hostBreakerStateSchema } from "../core/enums";

export const fetchJobPartStateSchema = z.object({
  url: z.string(),
  index: z.number().int().nonnegative(),
  storageKey: z.string(),
  sha256: z.string(),
  sections: z.array(z.string()),
  questionCount: z.number().int().nonnegative(),
  hasMetadata: z.boolean(),
  fetchedAt: z.string(),
});
export type FetchJobPartState = z.infer<typeof fetchJobPartStateSchema>;

export const submissionPartialProgressSchema = z.object({
  loadedParts: z.number().int().nonnegative(),
  totalParts: z.number().int().positive(),
  loadedSections: z.array(z.string()),
  pendingSections: z.array(z.string()),
  jobId: z.uuid().nullable(),
  lastError: z.string().nullable(),
  updatedAt: z.string(),
});
export type SubmissionPartialProgress = z.infer<
  typeof submissionPartialProgressSchema
>;

export const fetchJobEnqueuedResponseSchema = z.object({
  queued: z.literal(true),
  jobId: z.uuid(),
  status: fetchJobStatusSchema,
  position: z.number().int().nonnegative(),
  estimatedWaitSeconds: z.number().int().nonnegative(),
  deduplicated: z.boolean(),
  message: z.string(),
  submissionId: z.uuid().nullable().optional(),
});
export type FetchJobEnqueuedResponse = z.infer<
  typeof fetchJobEnqueuedResponseSchema
>;

export const fetchJobStatusResponseSchema = z.object({
  jobId: z.uuid(),
  examCycleId: z.uuid(),
  status: fetchJobStatusSchema,
  position: z.number().int().nonnegative(),
  estimatedWaitSeconds: z.number().int().nonnegative(),
  attemptCount: z.number().int().nonnegative(),
  requeueRound: z.number().int().nonnegative(),
  nextRunAt: z.string().nullable(),
  hostState: hostBreakerStateSchema,
  hostPausedUntil: z.string().nullable(),
  message: z.string(),
  lastError: z.string().nullable(),
  submissionId: z.uuid().nullable(),
  isQuarantined: z.boolean(),
  isPartial: z.boolean().optional(),
  loadedParts: z.number().int().nonnegative().optional(),
  totalParts: z.number().int().positive().nullable().optional(),
  fallbackRecommended: z.boolean(),
  updatedAt: z.string(),
});
export type FetchJobStatusResponse = z.infer<
  typeof fetchJobStatusResponseSchema
>;

export interface HostControllerSnapshot {
  host: string;
  breakerState: "CLOSED" | "OPEN" | "HALF_OPEN";
  currentConcurrency: number;
  inFlight: number;
  consecutiveSuccesses: number;
  windowTotal: number;
  windowFailures: number;
  failureRatePct: number;
  pausedUntil: string | null;
  halfOpenProbeActive: boolean;
  /** True when seeded from DB job history before the worker has contacted this host since restart. */
  idleSinceRestart?: boolean;
}

export interface FetchQueueCounts {
  QUEUED: number;
  FETCHING: number;
  REQUEUED: number;
  COMPLETED: number;
  FAILED: number;
}

export interface FetchQueuePartSummary {
  index: number;
  sections: string[];
  questionCount: number;
  hasMetadata: boolean;
  fetchedAt: string;
}

export interface FetchQueueAdminStatus {
  workerEnabled: boolean;
  workerEnvEnabled?: boolean;
  workerPausedByAdmin?: boolean;
  submissionsPaused: boolean;
  counts: FetchQueueCounts;
  cycleCounts?: FetchQueueCounts;
  oldestPendingAgeSec: number | null;
  queuedOldestAgeSec?: number | null;
  staleLocksCount: number;
  completedLast5m: number;
  failedLast5m: number;
  totalWaiters: number;
  dlqOpenCount?: number;
  maxAttemptsPerWave?: number;
  maxRequeueRounds?: number;
  staleLockMs?: number;
  fetchTimeoutMs?: number;
  siblingConcurrencyCap?: number;
  hosts: HostControllerSnapshot[];
}

export const FETCH_QUEUE_STATUS_FILTERS = [
  "ALL",
  "ACTIVE",
  "QUEUED",
  "FETCHING",
  "REQUEUED",
  "COMPLETED",
  "FAILED",
] as const;
export const fetchQueueStatusFilterSchema = z.enum(FETCH_QUEUE_STATUS_FILTERS);
export type FetchQueueStatusFilter = z.infer<
  typeof fetchQueueStatusFilterSchema
>;

export const FETCH_QUEUE_SORTS = [
  "newest",
  "oldest",
  "next_run",
  "attempts_desc",
] as const;
export const fetchQueueSortSchema = z.enum(FETCH_QUEUE_SORTS);
export type FetchQueueSort = z.infer<typeof fetchQueueSortSchema>;

export const fetchQueueJobsQuerySchema = z.object({
  examCycleId: z
    .string()
    .trim()
    .refine((v) => v === "all" || z.uuid().safeParse(v).success, {
      message: "Must be 'all' or a valid UUID",
    })
    .default("all"),
  status: fetchQueueStatusFilterSchema.default("ALL"),
  targetHost: z.string().trim().max(255).optional(),
  errorCode: z.string().trim().max(100).optional(),
  q: z.string().trim().max(200).optional(),
  sort: fetchQueueSortSchema.default("newest"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type FetchQueueJobsQuery = z.infer<typeof fetchQueueJobsQuerySchema>;

export interface FetchQueueJobRow {
  id: string;
  examCycleId: string;
  examCycleName: string | null;
  canonicalUrl: string;
  targetHost: string;
  status: "QUEUED" | "FETCHING" | "REQUEUED" | "COMPLETED" | "FAILED";
  attemptCount: number;
  requeueRound: number;
  nextRunAt: string;
  lockedAt: string | null;
  workerId: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
  primarySubmissionId: string | null;
  rawHtmlSha256: string | null;
  loadedParts: number;
  totalParts: number | null;
  awaitingMetadata?: boolean;
  partSummary?: FetchQueuePartSummary[];
  waiterCount: number;
  isStaleLock: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface FetchQueueWaiterSummary {
  id: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string | null;
  paperLanguage: string;
  submissionId: string | null;
  createdAt: string;
}

export interface FetchQueueJobAuditRow {
  id: string;
  actorUserId: string;
  actorRole: string;
  action: string;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface FetchQueueJobsResponse {
  jobs: FetchQueueJobRow[];
  total: number;
  limit: number;
  offset: number;
  facets: {
    hosts: string[];
    errorCodes: string[];
  };
}

export interface FetchQueueJobDetailResponse {
  job: FetchQueueJobRow;
  waiters: FetchQueueWaiterSummary[];
  hostState: {
    breakerState: "CLOSED" | "OPEN" | "HALF_OPEN";
    pausedUntil: string | null;
    currentConcurrency: number;
  };
  auditLogs: FetchQueueJobAuditRow[];
}

export const fetchQueueJobActionSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type FetchQueueJobActionInput = z.infer<
  typeof fetchQueueJobActionSchema
>;

export const fetchQueueBulkRetrySchema = z
  .object({
    jobIds: z.array(z.uuid()).min(1).max(200).optional(),
    scope: z
      .object({
        examCycleId: z
          .string()
          .trim()
          .refine((v) => v === "all" || z.uuid().safeParse(v).success)
          .optional(),
        status: z.enum(["FAILED", "REQUEUED"]).default("FAILED"),
        errorCode: z.string().trim().max(100).optional(),
        targetHost: z.string().trim().max(255).optional(),
      })
      .optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((v) => Boolean(v.jobIds?.length || v.scope), {
    message: "Provide jobIds or scope for bulk retry",
  });
export type FetchQueueBulkRetryInput = z.infer<
  typeof fetchQueueBulkRetrySchema
>;

export interface FetchQueueBulkRetryResult {
  retriedIds: string[];
  retriedCount: number;
  capped: boolean;
}

export const fetchQueueHostResetSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type FetchQueueHostResetInput = z.infer<
  typeof fetchQueueHostResetSchema
>;
