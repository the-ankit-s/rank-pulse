import {
  type NormalizationFormulaConfig,
  normalizationFormulaConfigSchema,
} from "@repo/shared";
import { eq, getDb, schema } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  configStorage,
  publishCacheInvalidation,
} from "../lib/storage";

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
  const cached = await configStorage.getItem<ActiveFormulaContext>(key);
  if (cached) {
    const valid = normalizationFormulaConfigSchema.safeParse(cached.config);
    if (valid.success) {
      return { ...cached, config: valid.data };
    }
    await configStorage.removeItem(key);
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

  await configStorage.setItem(key, context);
  return context;
}

export async function invalidateFormulaCache(
  examCycleId: string,
): Promise<void> {
  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.normalizationFormula,
    examCycleId,
  );
}
