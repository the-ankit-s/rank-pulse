import type {
  AdminRole,
  NormScheduleMode,
  RuntimeSettingsDto,
  RuntimeSettingsUpdateInput,
} from "@repo/shared";
import { env } from "../../env";
import { logger } from "../../logger";
import { eq, getDb, schema } from "../infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
  registerRuntimeSettingsInvalidationHook,
} from "../storage/cache";

const RUNTIME_SETTINGS_ID = 1;
const CACHE_TTL_MS = 5_000;

let cachedSettings: RuntimeSettingsDto | null = null;
let cachedAtMs = 0;

function defaultRuntimeSettings(): RuntimeSettingsDto {
  return {
    fetchWorkerEnabled: env.FETCH_WORKER_ENABLED,
    hostConcurrency: env.FETCH_INITIAL_CONCURRENCY,
    fetchMaxConcurrency: Math.max(
      env.FETCH_INITIAL_CONCURRENCY,
      env.FETCH_MAX_CONCURRENCY,
    ),
    fetchTimeoutMs: env.FETCH_TIMEOUT_MS,
    maxAttemptsPerWave: 3,
    maxRequeueRounds: 3,
    fetchRequeueDelayMs: env.FETCH_REQUEUE_DELAY_MS,
    staleLockMs: 120_000,
    fetchBreakerMinCooldownMs: env.FETCH_BREAKER_MIN_COOLDOWN_MS,
    fetchBreakerMaxCooldownMs: Math.max(
      env.FETCH_BREAKER_MIN_COOLDOWN_MS,
      env.FETCH_BREAKER_MAX_COOLDOWN_MS,
    ),
    fetchBreakerFailureRatePct: 50,
    fetchBreakerMinSamples: 6,
    maxHtmlBytes: 2_097_152,
    parseFailurePauseThresholdPct: 5,
    parseFailurePauseMinSamples: 10,
    minShiftSamplesForNorm: env.MIN_SHIFT_SAMPLES_FOR_NORM,
    submissionsPaused: false,
    chartsEnabled: true,
    championsEnabled: true,
    aggregatorIntervalMs: env.AGGREGATOR_INTERVAL_MS,
    normScheduleMode: "AUTO_SMART",
    normDailyRunTimeIst: "00:00",
    normLastDailyRunDateIst: null,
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
    allowedOrigins: [],
    primaryCorsOrigin: env.CORS_ORIGIN,
    updatedBy: null,
    updatedAt: new Date(0).toISOString(),
  };
}

function rowToDto(
  row: typeof schema.runtimeSettings.$inferSelect,
): RuntimeSettingsDto {
  return {
    fetchWorkerEnabled: row.fetchWorkerEnabled,
    hostConcurrency: row.hostConcurrency,
    fetchMaxConcurrency: row.fetchMaxConcurrency,
    fetchTimeoutMs: row.fetchTimeoutMs,
    maxAttemptsPerWave: row.maxAttemptsPerWave,
    maxRequeueRounds: row.maxRequeueRounds,
    fetchRequeueDelayMs: row.fetchRequeueDelayMs,
    staleLockMs: row.staleLockMs,
    fetchBreakerMinCooldownMs: row.fetchBreakerMinCooldownMs,
    fetchBreakerMaxCooldownMs: row.fetchBreakerMaxCooldownMs,
    fetchBreakerFailureRatePct: row.fetchBreakerFailureRatePct,
    fetchBreakerMinSamples: row.fetchBreakerMinSamples,
    maxHtmlBytes: row.maxHtmlBytes,
    parseFailurePauseThresholdPct: row.parseFailurePauseThresholdPct,
    parseFailurePauseMinSamples: row.parseFailurePauseMinSamples,
    minShiftSamplesForNorm: row.minShiftSamplesForNorm,
    submissionsPaused: row.submissionsPaused,
    chartsEnabled: row.chartsEnabled,
    championsEnabled: row.championsEnabled,
    aggregatorIntervalMs: row.aggregatorIntervalMs,
    normScheduleMode:
      (row.normScheduleMode as NormScheduleMode) || "AUTO_SMART",
    normDailyRunTimeIst: row.normDailyRunTimeIst || "00:00",
    normLastDailyRunDateIst: row.normLastDailyRunDateIst ?? null,
    rawHtmlRetentionDays: row.rawHtmlRetentionDays,
    autoRescoreEnabled: row.autoRescoreEnabled,
    autoRescoreMinQuorum: row.autoRescoreMinQuorum,
    autoRescoreMaxFlipPct: row.autoRescoreMaxFlipPct,
    rateLimitSubmissionsPerMin: row.rateLimitSubmissionsPerMin,
    rateLimitJobPollPerMin: row.rateLimitJobPollPerMin,
    rateLimitRollLoginPerMin: row.rateLimitRollLoginPerMin,
    rateLimitApiPerMin: row.rateLimitApiPerMin,
    rateLimitAdminPerMin: row.rateLimitAdminPerMin,
    rateLimitProfileChangePerMin: row.rateLimitProfileChangePerMin,
    allowedOrigins: Array.isArray(row.allowedOrigins) ? row.allowedOrigins : [],
    primaryCorsOrigin: env.CORS_ORIGIN,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Returns the live CORS / Better Auth origin allowlist synchronously from cache
 * (always including the locked primary env.CORS_ORIGIN so admins cannot lock themselves out).
 */
export function getActiveAllowedOriginsSync(): string[] {
  const dynamic = cachedSettings?.allowedOrigins ?? [];
  return [...new Set([env.CORS_ORIGIN, ...dynamic])];
}

export function isAllowedCorsOriginSync(requestOrigin: string): boolean {
  if (!requestOrigin) return false;
  return getActiveAllowedOriginsSync().includes(requestOrigin);
}

export function invalidateRuntimeSettingsCache(): void {
  cachedSettings = null;
  cachedAtMs = 0;
}

registerRuntimeSettingsInvalidationHook(() => {
  invalidateRuntimeSettingsCache();
});

export async function getRuntimeSettings(): Promise<RuntimeSettingsDto> {
  if (cachedSettings && Date.now() - cachedAtMs < CACHE_TTL_MS) {
    return cachedSettings;
  }

  const db = getDb();
  if (!db) {
    return defaultRuntimeSettings();
  }

  try {
    const [existing] = await db
      .select()
      .from(schema.runtimeSettings)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .limit(1);

    if (existing) {
      cachedSettings = rowToDto(existing);
      cachedAtMs = Date.now();
      return cachedSettings;
    }

    await db
      .insert(schema.runtimeSettings)
      .values({
        id: RUNTIME_SETTINGS_ID,
        hostConcurrency: env.FETCH_INITIAL_CONCURRENCY,
        fetchTimeoutMs: env.FETCH_TIMEOUT_MS,
        submissionsPaused: false,
        chartsEnabled: true,
        championsEnabled: true,
        aggregatorIntervalMs: env.AGGREGATOR_INTERVAL_MS,
        rawHtmlRetentionDays: 30,
      })
      .onConflictDoNothing({ target: schema.runtimeSettings.id });

    const [created] = await db
      .select()
      .from(schema.runtimeSettings)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .limit(1);

    cachedSettings = created ? rowToDto(created) : defaultRuntimeSettings();
    cachedAtMs = Date.now();
    return cachedSettings;
  } catch (err) {
    logger.warn(
      { err },
      "Failed to read runtime_settings; falling back to env defaults",
    );
    return defaultRuntimeSettings();
  }
}

export async function updateRuntimeSettings(params: {
  input: RuntimeSettingsUpdateInput;
  actorId: string;
  actorRole: AdminRole;
  requestId: string | null;
}): Promise<RuntimeSettingsDto> {
  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const updatedDto = await db.transaction(async (tx) => {
    await tx
      .insert(schema.runtimeSettings)
      .values({
        id: RUNTIME_SETTINGS_ID,
        hostConcurrency: env.FETCH_INITIAL_CONCURRENCY,
        fetchTimeoutMs: env.FETCH_TIMEOUT_MS,
        submissionsPaused: false,
        chartsEnabled: true,
        championsEnabled: true,
        aggregatorIntervalMs: env.AGGREGATOR_INTERVAL_MS,
        rawHtmlRetentionDays: 30,
      })
      .onConflictDoNothing({ target: schema.runtimeSettings.id });

    const [before] = await tx
      .select()
      .from(schema.runtimeSettings)
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .limit(1);

    const nextHostConcurrency =
      params.input.hostConcurrency ??
      before?.hostConcurrency ??
      env.FETCH_INITIAL_CONCURRENCY;
    const nextFetchMaxConcurrency =
      params.input.fetchMaxConcurrency ??
      before?.fetchMaxConcurrency ??
      env.FETCH_MAX_CONCURRENCY;
    if (nextHostConcurrency > nextFetchMaxConcurrency) {
      throw new Error(
        "Max concurrency must be greater than or equal to initial host concurrency.",
      );
    }

    const nextMinCooldown =
      params.input.fetchBreakerMinCooldownMs ??
      before?.fetchBreakerMinCooldownMs ??
      env.FETCH_BREAKER_MIN_COOLDOWN_MS;
    const nextMaxCooldown =
      params.input.fetchBreakerMaxCooldownMs ??
      before?.fetchBreakerMaxCooldownMs ??
      env.FETCH_BREAKER_MAX_COOLDOWN_MS;
    if (nextMinCooldown > nextMaxCooldown) {
      throw new Error(
        "Max breaker cooldown must be greater than or equal to min breaker cooldown.",
      );
    }

    const [after] = await tx
      .update(schema.runtimeSettings)
      .set({
        ...(params.input.fetchWorkerEnabled !== undefined
          ? { fetchWorkerEnabled: params.input.fetchWorkerEnabled }
          : {}),
        ...(params.input.hostConcurrency !== undefined
          ? { hostConcurrency: params.input.hostConcurrency }
          : {}),
        ...(params.input.fetchMaxConcurrency !== undefined
          ? { fetchMaxConcurrency: params.input.fetchMaxConcurrency }
          : {}),
        ...(params.input.fetchTimeoutMs !== undefined
          ? { fetchTimeoutMs: params.input.fetchTimeoutMs }
          : {}),
        ...(params.input.maxAttemptsPerWave !== undefined
          ? { maxAttemptsPerWave: params.input.maxAttemptsPerWave }
          : {}),
        ...(params.input.maxRequeueRounds !== undefined
          ? { maxRequeueRounds: params.input.maxRequeueRounds }
          : {}),
        ...(params.input.fetchRequeueDelayMs !== undefined
          ? { fetchRequeueDelayMs: params.input.fetchRequeueDelayMs }
          : {}),
        ...(params.input.staleLockMs !== undefined
          ? { staleLockMs: params.input.staleLockMs }
          : {}),
        ...(params.input.fetchBreakerMinCooldownMs !== undefined
          ? {
              fetchBreakerMinCooldownMs: params.input.fetchBreakerMinCooldownMs,
            }
          : {}),
        ...(params.input.fetchBreakerMaxCooldownMs !== undefined
          ? {
              fetchBreakerMaxCooldownMs: params.input.fetchBreakerMaxCooldownMs,
            }
          : {}),
        ...(params.input.fetchBreakerFailureRatePct !== undefined
          ? {
              fetchBreakerFailureRatePct:
                params.input.fetchBreakerFailureRatePct,
            }
          : {}),
        ...(params.input.fetchBreakerMinSamples !== undefined
          ? { fetchBreakerMinSamples: params.input.fetchBreakerMinSamples }
          : {}),
        ...(params.input.maxHtmlBytes !== undefined
          ? { maxHtmlBytes: params.input.maxHtmlBytes }
          : {}),
        ...(params.input.parseFailurePauseThresholdPct !== undefined
          ? {
              parseFailurePauseThresholdPct:
                params.input.parseFailurePauseThresholdPct,
            }
          : {}),
        ...(params.input.parseFailurePauseMinSamples !== undefined
          ? {
              parseFailurePauseMinSamples:
                params.input.parseFailurePauseMinSamples,
            }
          : {}),
        ...(params.input.minShiftSamplesForNorm !== undefined
          ? { minShiftSamplesForNorm: params.input.minShiftSamplesForNorm }
          : {}),
        ...(params.input.submissionsPaused !== undefined
          ? { submissionsPaused: params.input.submissionsPaused }
          : {}),
        ...(params.input.chartsEnabled !== undefined
          ? { chartsEnabled: params.input.chartsEnabled }
          : {}),
        ...(params.input.championsEnabled !== undefined
          ? { championsEnabled: params.input.championsEnabled }
          : {}),
        ...(params.input.aggregatorIntervalMs !== undefined
          ? { aggregatorIntervalMs: params.input.aggregatorIntervalMs }
          : {}),
        ...(params.input.normScheduleMode !== undefined
          ? { normScheduleMode: params.input.normScheduleMode }
          : {}),
        ...(params.input.normDailyRunTimeIst !== undefined
          ? { normDailyRunTimeIst: params.input.normDailyRunTimeIst }
          : {}),
        ...(params.input.rawHtmlRetentionDays !== undefined
          ? { rawHtmlRetentionDays: params.input.rawHtmlRetentionDays }
          : {}),
        ...(params.input.autoRescoreEnabled !== undefined
          ? { autoRescoreEnabled: params.input.autoRescoreEnabled }
          : {}),
        ...(params.input.autoRescoreMinQuorum !== undefined
          ? { autoRescoreMinQuorum: params.input.autoRescoreMinQuorum }
          : {}),
        ...(params.input.autoRescoreMaxFlipPct !== undefined
          ? { autoRescoreMaxFlipPct: params.input.autoRescoreMaxFlipPct }
          : {}),
        ...(params.input.rateLimitSubmissionsPerMin !== undefined
          ? {
              rateLimitSubmissionsPerMin:
                params.input.rateLimitSubmissionsPerMin,
            }
          : {}),
        ...(params.input.rateLimitJobPollPerMin !== undefined
          ? { rateLimitJobPollPerMin: params.input.rateLimitJobPollPerMin }
          : {}),
        ...(params.input.rateLimitRollLoginPerMin !== undefined
          ? { rateLimitRollLoginPerMin: params.input.rateLimitRollLoginPerMin }
          : {}),
        ...(params.input.rateLimitApiPerMin !== undefined
          ? { rateLimitApiPerMin: params.input.rateLimitApiPerMin }
          : {}),
        ...(params.input.rateLimitAdminPerMin !== undefined
          ? { rateLimitAdminPerMin: params.input.rateLimitAdminPerMin }
          : {}),
        ...(params.input.rateLimitProfileChangePerMin !== undefined
          ? {
              rateLimitProfileChangePerMin:
                params.input.rateLimitProfileChangePerMin,
            }
          : {}),
        ...(params.input.allowedOrigins !== undefined
          ? { allowedOrigins: params.input.allowedOrigins }
          : {}),
        updatedBy: params.actorId,
        updatedAt: new Date(),
      })
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
      .returning();

    if (!after) {
      throw new Error("Failed to persist runtime settings update");
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actorId,
      actorRole: params.actorRole,
      action: "RUNTIME_SETTINGS_UPDATE",
      targetType: "runtime_settings",
      targetId: String(RUNTIME_SETTINGS_ID),
      beforeJson: before
        ? (rowToDto(before) as unknown as Record<string, unknown>)
        : null,
      afterJson: {
        ...rowToDto(after),
        reason: params.input.reason,
      },
      requestId: params.requestId,
    });

    return rowToDto(after);
  });

  cachedSettings = updatedDto;
  cachedAtMs = Date.now();
  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.runtimeSettings,
    String(RUNTIME_SETTINGS_ID),
  );
  // Restore fresh snapshot locally right after invalidation hook clears it.
  cachedSettings = updatedDto;
  cachedAtMs = Date.now();

  return updatedDto;
}

export async function markDailyNormRunCompleted(
  dateIst: string,
): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db
      .update(schema.runtimeSettings)
      .set({ normLastDailyRunDateIst: dateIst, updatedAt: new Date() })
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));
    if (cachedSettings) {
      cachedSettings = { ...cachedSettings, normLastDailyRunDateIst: dateIst };
    }
  } catch (err) {
    logger.warn({ err, dateIst }, "Failed to record daily norm run date");
  }
}
