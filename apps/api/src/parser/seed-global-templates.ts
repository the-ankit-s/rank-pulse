import { createHash } from "node:crypto";
import { and, eq, getDb, schema } from "../lib/db";
import { BUILTIN_PARSER_PRESETS } from "./presets";
import { invalidateParserProfileCache } from "./profile-cache";

/**
 * Idempotently seeds all 7 global strategy template rows (`is_global_template = true`)
 * AND backfills `exam_cycle_parser_variants` rows for every existing exam cycle that
 * already has an `active_parser_profile_id` (zero destructive writes).
 */
async function seedGlobalTemplatesAndBackfillVariants() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured");

  await db.transaction(async (tx) => {
    for (let i = 0; i < BUILTIN_PARSER_PRESETS.length; i++) {
      const preset = BUILTIN_PARSER_PRESETS[i];
      if (!preset) continue;
      const checksum = createHash("sha256")
        .update(JSON.stringify(preset.profile))
        .digest("hex");

      const [existing] = await tx
        .select()
        .from(schema.parserProfiles)
        .where(
          and(
            eq(schema.parserProfiles.isGlobalTemplate, true),
            eq(schema.parserProfiles.variantKey, preset.id),
          ),
        )
        .limit(1);

      if (!existing) {
        await tx.insert(schema.parserProfiles).values({
          examCycleId: null,
          version: 1,
          strategyType: preset.profile.strategyType,
          variantKey: preset.id,
          priority: (i + 1) * 10,
          isGlobalTemplate: true,
          fingerprint: preset.profile.fingerprint ?? {
            hostPatterns: [],
            requiredSelectors: [],
            forbiddenSelectors: [],
            textMarkers: [],
          },
          profileJson: preset.profile,
          checksum,
          fixturePassCount: 0,
          fixtureTotalCount: 0,
          notes: `${preset.label} — ${preset.description}`,
          createdBy: "seed-global-templates",
        });
      }
    }

    // Backfill exam_cycle_parser_variants for existing cycles with active_parser_profile_id.
    const cycles = await tx.select().from(schema.examCycles);
    for (const cycle of cycles) {
      if (!cycle.activeParserProfileId) continue;
      const [profileRow] = await tx
        .select()
        .from(schema.parserProfiles)
        .where(eq(schema.parserProfiles.id, cycle.activeParserProfileId))
        .limit(1);
      if (!profileRow) continue;

      const [existingVariant] = await tx
        .select()
        .from(schema.examCycleParserVariants)
        .where(
          and(
            eq(schema.examCycleParserVariants.examCycleId, cycle.id),
            eq(
              schema.examCycleParserVariants.variantKey,
              profileRow.variantKey,
            ),
          ),
        )
        .limit(1);

      if (!existingVariant) {
        await tx.insert(schema.examCycleParserVariants).values({
          examCycleId: cycle.id,
          variantKey: profileRow.variantKey,
          label: `${cycle.name} (${profileRow.strategyType})`,
          activeParserProfileId: profileRow.id,
          priority: 100,
          enabled: true,
        });
      }
    }
  });

  const dbAfter = getDb();
  if (dbAfter) {
    const cycles = await dbAfter
      .select({ id: schema.examCycles.id })
      .from(schema.examCycles);
    await Promise.all(cycles.map((c) => invalidateParserProfileCache(c.id)));
  }

  console.log(
    `Seeded ${BUILTIN_PARSER_PRESETS.length} global strategy templates and backfilled exam_cycle_parser_variants.`,
  );
  process.exit(0);
}

seedGlobalTemplatesAndBackfillVariants().catch((err) => {
  console.error("Failed to seed global strategy templates:", err);
  process.exit(1);
});
