import { z } from "zod";
import {
  dlqFailureCategorySchema,
  type dlqStatusSchema,
  fetchJobStatusSchema,
  hostBreakerStateSchema,
} from "./enums";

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
  ownerToken: z.string().optional(),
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

export const normScheduleModeSchema = z.enum([
  "AUTO_SMART",
  "DAILY_SCHEDULED",
  "INTERVAL_ONLY",
]);
export type NormScheduleMode = z.infer<typeof normScheduleModeSchema>;

export const normDailyRunTimeIstSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM IST format");

/** Validates and normalizes an HTTP(S) browser origin (no trailing slash, path, or wildcard). */
export const allowedOriginSchema = z
  .string()
  .trim()
  .min(8)
  .max(200)
  .transform((raw, ctx) => {
    try {
      const u = new URL(raw);
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        ctx.addIssue({
          code: "custom",
          message: "Origin must start with http:// or https://",
        });
        return z.NEVER;
      }
      if (u.pathname !== "/" || u.search || u.hash) {
        ctx.addIssue({
          code: "custom",
          message:
            "Use origin only (e.g. http://192.168.31.235:3000) without path or query",
        });
        return z.NEVER;
      }
      return u.origin;
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid origin URL (e.g. http://192.168.31.235:3000)",
      });
      return z.NEVER;
    }
  });

export const allowedOriginsListSchema = z
  .array(allowedOriginSchema)
  .max(25)
  .transform((arr) => [...new Set(arr)]);

export const DEFAULT_RUNTIME_SETTINGS_RECOMMENDED = {
  fetchWorkerEnabled: true,
  hostConcurrency: 5,
  fetchMaxConcurrency: 15,
  fetchTimeoutMs: 30_000,
  maxAttemptsPerWave: 3,
  maxRequeueRounds: 3,
  fetchRequeueDelayMs: 180_000,
  staleLockMs: 120_000,
  fetchBreakerMinCooldownMs: 60_000,
  fetchBreakerMaxCooldownMs: 120_000,
  fetchBreakerFailureRatePct: 50,
  fetchBreakerMinSamples: 6,
  maxHtmlBytes: 2_097_152,
  parseFailurePauseThresholdPct: 5,
  parseFailurePauseMinSamples: 10,
  minShiftSamplesForNorm: 500,
  aggregatorIntervalMs: 120_000,
  normScheduleMode: "AUTO_SMART" as NormScheduleMode,
  normDailyRunTimeIst: "00:00",
  rawHtmlRetentionDays: 30,
  autoRescoreEnabled: true,
  autoRescoreMinQuorum: 2,
  autoRescoreMaxFlipPct: 15,
  rateLimitSubmissionsPerMin: 30,
  rateLimitJobPollPerMin: 120,
  rateLimitRollLoginPerMin: 20,
  rateLimitApiPerMin: 300,
  rateLimitAdminPerMin: 300,
  rateLimitProfileChangePerMin: 10,
  submissionsPaused: false,
  chartsEnabled: true,
  championsEnabled: true,
  allowedOrigins: ["http://192.168.31.235:3000"] as string[],
} as const;

export const runtimeSettingsUpdateSchema = z
  .object({
    // Fetch & Queue
    fetchWorkerEnabled: z.boolean().optional(),
    hostConcurrency: z.number().int().min(1).max(50).optional(),
    fetchMaxConcurrency: z.number().int().min(1).max(50).optional(),
    fetchTimeoutMs: z.number().int().min(5_000).max(120_000).optional(),
    maxAttemptsPerWave: z.number().int().min(1).max(10).optional(),
    maxRequeueRounds: z.number().int().min(0).max(10).optional(),
    fetchRequeueDelayMs: z.number().int().min(10_000).max(3_600_000).optional(),
    staleLockMs: z.number().int().min(60_000).max(600_000).optional(),
    // Circuit Breaker & Safety
    fetchBreakerMinCooldownMs: z
      .number()
      .int()
      .min(10_000)
      .max(600_000)
      .optional(),
    fetchBreakerMaxCooldownMs: z
      .number()
      .int()
      .min(10_000)
      .max(600_000)
      .optional(),
    fetchBreakerFailureRatePct: z.number().int().min(10).max(100).optional(),
    fetchBreakerMinSamples: z.number().int().min(2).max(100).optional(),
    maxHtmlBytes: z.number().int().min(524_288).max(10_485_760).optional(),
    parseFailurePauseThresholdPct: z.number().int().min(1).max(100).optional(),
    parseFailurePauseMinSamples: z.number().int().min(5).max(500).optional(),
    // Analytics & Rank
    minShiftSamplesForNorm: z.number().int().min(1).max(100_000).optional(),
    aggregatorIntervalMs: z
      .number()
      .int()
      .min(30_000)
      .max(3_600_000)
      .optional(),
    normScheduleMode: normScheduleModeSchema.optional(),
    normDailyRunTimeIst: normDailyRunTimeIstSchema.optional(),
    rawHtmlRetentionDays: z.number().int().min(7).max(365).optional(),
    autoRescoreEnabled: z.boolean().optional(),
    autoRescoreMinQuorum: z.number().int().min(1).max(20).optional(),
    autoRescoreMaxFlipPct: z.number().int().min(1).max(100).optional(),
    // Rate Limits (per 60s window)
    rateLimitSubmissionsPerMin: z.number().int().min(1).max(500).optional(),
    rateLimitJobPollPerMin: z.number().int().min(10).max(1_000).optional(),
    rateLimitRollLoginPerMin: z.number().int().min(5).max(300).optional(),
    rateLimitApiPerMin: z.number().int().min(30).max(3_000).optional(),
    rateLimitAdminPerMin: z.number().int().min(30).max(3_000).optional(),
    rateLimitProfileChangePerMin: z.number().int().min(1).max(100).optional(),
    // Kill Switches
    submissionsPaused: z.boolean().optional(),
    chartsEnabled: z.boolean().optional(),
    championsEnabled: z.boolean().optional(),
    allowedOrigins: allowedOriginsListSchema.optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .superRefine((data, ctx) => {
    if (
      data.hostConcurrency !== undefined &&
      data.fetchMaxConcurrency !== undefined &&
      data.hostConcurrency > data.fetchMaxConcurrency
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["fetchMaxConcurrency"],
        message: "Max concurrency must be >= initial host concurrency",
      });
    }
    if (
      data.fetchBreakerMinCooldownMs !== undefined &&
      data.fetchBreakerMaxCooldownMs !== undefined &&
      data.fetchBreakerMinCooldownMs > data.fetchBreakerMaxCooldownMs
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["fetchBreakerMaxCooldownMs"],
        message: "Max breaker cooldown must be >= min breaker cooldown",
      });
    }
  });
export type RuntimeSettingsUpdateInput = z.infer<
  typeof runtimeSettingsUpdateSchema
>;

export interface RuntimeSettingsDto {
  fetchWorkerEnabled: boolean;
  hostConcurrency: number;
  fetchMaxConcurrency: number;
  fetchTimeoutMs: number;
  maxAttemptsPerWave: number;
  maxRequeueRounds: number;
  fetchRequeueDelayMs: number;
  staleLockMs: number;
  fetchBreakerMinCooldownMs: number;
  fetchBreakerMaxCooldownMs: number;
  fetchBreakerFailureRatePct: number;
  fetchBreakerMinSamples: number;
  maxHtmlBytes: number;
  parseFailurePauseThresholdPct: number;
  parseFailurePauseMinSamples: number;
  minShiftSamplesForNorm: number;
  submissionsPaused: boolean;
  chartsEnabled: boolean;
  championsEnabled: boolean;
  aggregatorIntervalMs: number;
  normScheduleMode: NormScheduleMode;
  normDailyRunTimeIst: string;
  normLastDailyRunDateIst: string | null;
  rawHtmlRetentionDays: number;
  autoRescoreEnabled: boolean;
  autoRescoreMinQuorum: number;
  autoRescoreMaxFlipPct: number;
  rateLimitSubmissionsPerMin: number;
  rateLimitJobPollPerMin: number;
  rateLimitRollLoginPerMin: number;
  rateLimitApiPerMin: number;
  rateLimitAdminPerMin: number;
  rateLimitProfileChangePerMin: number;
  allowedOrigins: string[];
  primaryCorsOrigin?: string;
  updatedBy: string | null;
  updatedAt: string;
}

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
