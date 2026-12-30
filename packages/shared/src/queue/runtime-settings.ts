import { z } from "zod";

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
