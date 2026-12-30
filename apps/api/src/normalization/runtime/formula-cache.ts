import {
  type NormalizationFormulaConfig,
  type NormalizationFormulaSlot,
  normalizationFormulaConfigSchema,
  normalizeLegacyNormalizationConfig,
} from "@repo/shared";
import { and, eq, getDb, schema } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  configStorage,
  publishCacheInvalidation,
} from "../../lib/storage/cache";

export interface ActiveFormulaContext {
  examCycleId: string;
  formulaSlot: NormalizationFormulaSlot;
  formulaId: string;
  version: number;
  displayLabel: string | null;
  config: NormalizationFormulaConfig;
}

export function hydrateFormulaRowConfig(
  row: typeof schema.normalizationFormulas.$inferSelect,
): NormalizationFormulaConfig {
  if (row.config) {
    return normalizationFormulaConfigSchema.parse(
      normalizeLegacyNormalizationConfig(row.config),
    );
  }
  return normalizationFormulaConfigSchema.parse(
    normalizeLegacyNormalizationConfig({
      presetName: row.presetName ?? undefined,
      displayLabel: row.displayLabel ?? undefined,
      expression: row.expression,
      scoreFloor: row.scoreFloor,
      scoreCeiling: row.scoreCeiling,
      minSampleCount: row.minSampleCount,
      notes: row.notes ?? undefined,
    }),
  );
}

export async function getActiveFormulaContext(
  examCycleId: string,
  slot: NormalizationFormulaSlot = "PRIMARY",
): Promise<ActiveFormulaContext | null> {
  const key =
    slot === "PRIMARY"
      ? cacheKeys.normalizationFormula(examCycleId)
      : `${cacheKeys.normalizationFormula(examCycleId)}:${slot}`;

  const cached = await configStorage.getItem<ActiveFormulaContext>(key);
  if (cached) {
    const valid = normalizationFormulaConfigSchema.safeParse(
      normalizeLegacyNormalizationConfig(cached.config),
    );
    if (valid.success) {
      return { ...cached, config: valid.data };
    }
    await configStorage.removeItem(key);
  }

  const db = getDb();
  if (!db) return null;

  let formulaId: string | null = null;
  const [slotRow] = await db
    .select({ activeFormulaId: schema.examCycleFormulaSlots.activeFormulaId })
    .from(schema.examCycleFormulaSlots)
    .where(
      and(
        eq(schema.examCycleFormulaSlots.examCycleId, examCycleId),
        eq(schema.examCycleFormulaSlots.formulaSlot, slot),
      ),
    )
    .limit(1);

  if (slotRow) {
    formulaId = slotRow.activeFormulaId;
  } else if (slot === "PRIMARY") {
    const [cycle] = await db
      .select({
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, examCycleId))
      .limit(1);
    formulaId = cycle?.activeNormalizationFormulaId ?? null;
  }

  if (!formulaId) return null;

  const [row] = await db
    .select()
    .from(schema.normalizationFormulas)
    .where(eq(schema.normalizationFormulas.id, formulaId))
    .limit(1);

  if (!row) return null;

  const context: ActiveFormulaContext = {
    examCycleId,
    formulaSlot: slot,
    formulaId: row.id,
    version: row.version,
    displayLabel: row.displayLabel ?? row.presetName ?? null,
    config: hydrateFormulaRowConfig(row),
  };

  await configStorage.setItem(key, context);
  return context;
}

export async function invalidateFormulaCache(
  examCycleId: string,
): Promise<void> {
  const baseKey = cacheKeys.normalizationFormula(examCycleId);
  await Promise.all([
    configStorage.removeItem(`${baseKey}:SECONDARY_1`),
    configStorage.removeItem(`${baseKey}:SECONDARY_2`),
    publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.normalizationFormula,
      examCycleId,
    ),
  ]);
}
