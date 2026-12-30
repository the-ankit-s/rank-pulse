import { eq, getDb, schema } from "../../lib/infra/db";
import { GLOBAL_FORMULA_TEMPLATES } from "../presets/templates";

/**
 * Idempotently seeds all 6 global normalization formula templates (`is_global_template = true`).
 */
async function seedFormulaTemplates() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured");

  let insertedCount = 0;
  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ displayLabel: schema.normalizationFormulas.displayLabel })
      .from(schema.normalizationFormulas)
      .where(eq(schema.normalizationFormulas.isGlobalTemplate, true));
    const existingLabels = new Set(
      existing.map((r) => r.displayLabel).filter(Boolean),
    );

    const missing = GLOBAL_FORMULA_TEMPLATES.filter(
      (tpl) => !existingLabels.has(tpl.displayLabel),
    ).map((tpl) => ({
      examCycleId: null,
      version: 1,
      strategyType: tpl.config.strategyType,
      formulaSlot: "PRIMARY" as const,
      displayLabel: tpl.displayLabel,
      isGlobalTemplate: true,
      presetName: tpl.config.presetName ?? null,
      expression: tpl.config.expression,
      config: tpl.config,
      scoreFloor: tpl.config.scoreFloor,
      scoreCeiling: tpl.config.scoreCeiling,
      minSampleCount: tpl.config.minSampleCount,
      shadowDryRunPassed: true,
      goldenTestsPassed: true,
      notes: tpl.description,
      createdBy: "seed-formula-templates",
    }));

    if (missing.length > 0) {
      await tx.insert(schema.normalizationFormulas).values(missing);
      insertedCount = missing.length;
    }
  });

  console.log(
    `Seeded ${insertedCount} new global formula template(s) (${GLOBAL_FORMULA_TEMPLATES.length} total defined).`,
  );
  process.exit(0);
}

seedFormulaTemplates().catch((err) => {
  console.error("Failed to seed global formula templates:", err);
  process.exit(1);
});
