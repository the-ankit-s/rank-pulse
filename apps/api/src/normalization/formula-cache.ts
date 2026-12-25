import {
  type NormalizationFormulaConfig,
  normalizationFormulaConfigSchema,
} from "@repo/shared";
import { env } from "../env";
import { eq, getDb, schema } from "../lib/db";
import {
  createRedisClient,
  getRedisClient,
  REDIS_INVALIDATION_CHANNELS,
} from "../lib/redis";
import { cacheKeys, storage } from "../lib/storage";
import { logger } from "../logger";

export interface ActiveFormulaContext {
  examCycleId: string;
  formulaId: string;
  version: number;
  config: NormalizationFormulaConfig;
}

export async function getActiveFormulaContext(
  examCycleId: string,
): Promise<ActiveFormulaContext | null> {
  const key = cacheKeys.normalizationFormula(examCycleId);
  const cached = await storage.getItem<ActiveFormulaContext>(key);
  if (cached) {
    const valid = normalizationFormulaConfigSchema.safeParse(cached.config);
    if (valid.success) {
      return { ...cached, config: valid.data };
    }
    await storage.removeItem(key);
  }

  const db = getDb();
  if (!db) return null;

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.id, examCycleId))
    .limit(1);

  if (!cycle?.activeNormalizationFormulaId) return null;

  const [row] = await db
    .select()
    .from(schema.normalizationFormulas)
    .where(
      eq(schema.normalizationFormulas.id, cycle.activeNormalizationFormulaId),
    )
    .limit(1);

  if (!row) return null;

  const context: ActiveFormulaContext = {
    examCycleId: cycle.id,
    formulaId: row.id,
    version: row.version,
    config: normalizationFormulaConfigSchema.parse({
      presetName: row.presetName ?? undefined,
      expression: row.expression,
      scoreFloor: row.scoreFloor,
      scoreCeiling: row.scoreCeiling,
      minSampleCount: row.minSampleCount,
      notes: row.notes ?? undefined,
    }),
  };

  await storage.setItem(key, context);
  return context;
}

export async function invalidateFormulaCache(
  examCycleId: string,
): Promise<void> {
  await storage.removeItem(cacheKeys.normalizationFormula(examCycleId));
  const redis = getRedisClient();
  if (redis) {
    await redis
      .publish(REDIS_INVALIDATION_CHANNELS.normalizationFormula, examCycleId)
      .catch((err) => {
        logger.error(
          { err, examCycleId },
          "Failed to publish normalization formula invalidation",
        );
      });
  }
}

export async function startFormulaInvalidationListener(): Promise<
  (() => Promise<void>) | null
> {
  if (!env.REDIS_URL) return null;
  const subscriber = createRedisClient(env.REDIS_URL);
  await subscriber.subscribe(REDIS_INVALIDATION_CHANNELS.normalizationFormula);

  subscriber.on("message", (channel, examCycleId) => {
    if (channel === REDIS_INVALIDATION_CHANNELS.normalizationFormula) {
      void storage.removeItem(cacheKeys.normalizationFormula(examCycleId));
      logger.info({ examCycleId }, "Invalidated normalization formula cache");
    }
  });

  return async () => {
    await subscriber.unsubscribe(
      REDIS_INVALIDATION_CHANNELS.normalizationFormula,
    );
    await subscriber.quit().catch(() => {
      subscriber.disconnect();
    });
  };
}
