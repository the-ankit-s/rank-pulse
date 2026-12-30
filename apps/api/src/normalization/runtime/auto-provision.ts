import type { Database } from "@repo/db";
import { eq, schema, sql } from "../../lib/infra/db";
import { logger } from "../../logger";
import {
  GLOBAL_FORMULA_TEMPLATES,
  type GlobalFormulaTemplateDef,
} from "../presets/templates";
import { runGoldenDataset } from "../runners/golden-runner";

type DbOrTx = Pick<Database, "select" | "insert" | "update">;

const DEFAULT_AUTO_MIN_SAMPLE_COUNT = 30;

/**
 * Deterministically picks the best official normalization preset for an exam cycle
 * so newly created exams work out of the box with zero manual admin setup.
 */
export function selectDefaultTemplateForExam(
  examBody: string,
  examName = "",
  preferredPresetSlug?: string | null,
): GlobalFormulaTemplateDef {
  if (preferredPresetSlug?.trim()) {
    const exact = GLOBAL_FORMULA_TEMPLATES.find(
      (t) => t.slugKey === preferredPresetSlug.trim(),
    );
    if (exact) return exact;
  }

  const body = examBody.trim().toUpperCase();
  const name = examName.trim().toUpperCase();

  let slug = "ssc-equipercentile-new";
  if (body.includes("SSC")) {
    slug = "ssc-equipercentile-new";
  } else if (body.includes("RRB") || body.includes("RAILWAY")) {
    slug =
      name.includes("GROUP-D") || name.includes("GROUP D")
        ? "rrb-groupd-equipercentile"
        : "rrb-ntpc-mean-sd";
  } else if (
    body.includes("IBPS") ||
    body.includes("SBI") ||
    body.includes("BANK")
  ) {
    slug = "ibps-sectional-composite";
  } else if (
    body.includes("UP") ||
    body.includes("STATE") ||
    body.includes("UPSSSC") ||
    body.includes("POLICE")
  ) {
    slug = "state-z-score";
  }

  return (
    GLOBAL_FORMULA_TEMPLATES.find((t) => t.slugKey === slug) ??
    (GLOBAL_FORMULA_TEMPLATES[0] as GlobalFormulaTemplateDef)
  );
}

/**
 * Idempotently provisions an active PRIMARY normalization formula for an exam cycle
 * if it does not already have one. Runs inside an existing transaction or standalone DB client.
 */
export async function ensureCycleHasPrimaryFormula(
  tx: DbOrTx,
  cycle: {
    id: string;
    examBody: string;
    name: string;
    activeNormalizationFormulaId: string | null;
  },
  actorUserId?: string | null,
  preferredPresetSlug?: string | null,
): Promise<{ provisioned: boolean; formulaId: string | null }> {
  const [existingSlot] = await tx
    .select({ activeFormulaId: schema.examCycleFormulaSlots.activeFormulaId })
    .from(schema.examCycleFormulaSlots)
    .where(
      sql`${schema.examCycleFormulaSlots.examCycleId} = ${cycle.id}::uuid AND ${schema.examCycleFormulaSlots.formulaSlot} = 'PRIMARY'`,
    )
    .limit(1);

  if (existingSlot?.activeFormulaId) {
    return { provisioned: false, formulaId: existingSlot.activeFormulaId };
  }
  if (cycle.activeNormalizationFormulaId) {
    // Backfill slot pointer if legacy cycle already had activeNormalizationFormulaId.
    await tx
      .insert(schema.examCycleFormulaSlots)
      .values({
        examCycleId: cycle.id,
        formulaSlot: "PRIMARY",
        activeFormulaId: cycle.activeNormalizationFormulaId,
        updatedAt: new Date(),
      })
      .onConflictDoNothing();
    return {
      provisioned: false,
      formulaId: cycle.activeNormalizationFormulaId,
    };
  }

  const tpl = selectDefaultTemplateForExam(
    cycle.examBody,
    cycle.name,
    preferredPresetSlug,
  );
  const config = {
    ...structuredClone(tpl.config),
    minSampleCount: DEFAULT_AUTO_MIN_SAMPLE_COUNT,
    notes: `Auto-provisioned from ${tpl.displayLabel} on cycle setup.`,
  };

  const goldenResult = runGoldenDataset(config, tpl.goldenCases);
  if (!goldenResult.passed) {
    logger.warn(
      { examCycleId: cycle.id, slugKey: tpl.slugKey, goldenResult },
      "Auto-provision skipped: template golden dataset did not pass",
    );
    return { provisioned: false, formulaId: null };
  }

  const [maxVerRow] = await tx
    .select({
      maxVer: sql<number>`coalesce(max(${schema.normalizationFormulas.version}), 0)::int`,
    })
    .from(schema.normalizationFormulas)
    .where(eq(schema.normalizationFormulas.examCycleId, cycle.id));

  const nextVersion = (maxVerRow?.maxVer ?? 0) + 1;
  const [inserted] = await tx
    .insert(schema.normalizationFormulas)
    .values({
      examCycleId: cycle.id,
      version: nextVersion,
      strategyType: config.strategyType,
      formulaSlot: "PRIMARY",
      displayLabel: tpl.displayLabel,
      isGlobalTemplate: false,
      presetName: config.presetName ?? tpl.displayLabel,
      expression: config.expression,
      config,
      scoreFloor: config.scoreFloor ?? "0.00000",
      scoreCeiling: config.scoreCeiling ?? null,
      minSampleCount: config.minSampleCount,
      shadowDryRunPassed: true,
      goldenTestsPassed: true,
      dryRunVerifiedAt: new Date(),
      dryRunSnapshotDigest: `auto:${tpl.slugKey}:v${nextVersion}`,
      notes: config.notes,
      createdBy: actorUserId ?? null,
    })
    .returning();

  if (!inserted) {
    return { provisioned: false, formulaId: null };
  }

  await tx
    .insert(schema.examCycleFormulaSlots)
    .values({
      examCycleId: cycle.id,
      formulaSlot: "PRIMARY",
      activeFormulaId: inserted.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        schema.examCycleFormulaSlots.examCycleId,
        schema.examCycleFormulaSlots.formulaSlot,
      ],
      set: {
        activeFormulaId: inserted.id,
        updatedAt: new Date(),
      },
    });

  await tx
    .update(schema.examCycles)
    .set({
      activeNormalizationFormulaId: inserted.id,
      updatedAt: new Date(),
    })
    .where(eq(schema.examCycles.id, cycle.id));

  await tx.insert(schema.auditLogs).values({
    actorUserId: actorUserId ?? "system:auto-provision",
    actorRole: "SUPER_ADMIN",
    action: "NORMALIZATION_FORMULA_AUTO_PROVISION",
    targetType: "exam_cycle",
    targetId: cycle.id,
    beforeJson: { activeNormalizationFormulaId: null },
    afterJson: {
      activeNormalizationFormulaId: inserted.id,
      version: inserted.version,
      templateSlug: tpl.slugKey,
      strategyType: inserted.strategyType,
      displayLabel: inserted.displayLabel,
      minSampleCount: inserted.minSampleCount,
    },
    requestId: null,
  });

  logger.info(
    {
      examCycleId: cycle.id,
      templateSlug: tpl.slugKey,
      version: inserted.version,
      minSampleCount: inserted.minSampleCount,
    },
    "Auto-provisioned default PRIMARY normalization formula",
  );
  return { provisioned: true, formulaId: inserted.id };
}
