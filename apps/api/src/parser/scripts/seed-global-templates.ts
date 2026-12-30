import { createHash } from "node:crypto";
import { eq, getDb, inArray, schema } from "../../lib/infra/db";
import { BUILTIN_PARSER_PRESETS } from "../presets";
import { invalidateParserProfileCache } from "../profile-cache";

/**
 * Idempotently seeds the 3 tested global nested_block template rows (`is_global_template = true`)
 * AND backfills `exam_cycle_parser_variants` rows for every existing exam cycle that
 * already has an `active_parser_profile_id` (zero destructive writes, batched queries).
 */
async function seedGlobalTemplatesAndBackfillVariants() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured");

  await db.transaction(async (tx) => {
    const existingTemplates = await tx
      .select({ variantKey: schema.parserProfiles.variantKey })
      .from(schema.parserProfiles)
      .where(eq(schema.parserProfiles.isGlobalTemplate, true));
    const existingKeys = new Set(existingTemplates.map((t) => t.variantKey));

    const missingTemplates = BUILTIN_PARSER_PRESETS.map((preset, i) => ({
      preset,
      priority: (i + 1) * 10,
    }))
      .filter(({ preset }) => !existingKeys.has(preset.id))
      .map(({ preset, priority }) => ({
        examCycleId: null,
        version: 1,
        strategyType: preset.profile.strategyType,
        variantKey: preset.id,
        priority,
        isGlobalTemplate: true,
        fingerprint: preset.profile.fingerprint ?? {
          hostPatterns: [],
          requiredSelectors: [],
          forbiddenSelectors: [],
          textMarkers: [],
        },
        profileJson: preset.profile,
        checksum: createHash("sha256")
          .update(JSON.stringify(preset.profile))
          .digest("hex"),
        fixturePassCount: 0,
        fixtureTotalCount: 0,
        notes: `${preset.label} — ${preset.description}`,
        createdBy: "seed-global-templates",
      }));

    if (missingTemplates.length > 0) {
      await tx.insert(schema.parserProfiles).values(missingTemplates);
    }

    // Backfill exam_cycle_parser_variants in batched queries.
    const cycles = await tx.select().from(schema.examCycles);
    const activeProfileIds = [
      ...new Set(
        cycles
          .map((c) => c.activeParserProfileId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    if (activeProfileIds.length > 0) {
      const [profiles, existingVariants] = await Promise.all([
        tx
          .select()
          .from(schema.parserProfiles)
          .where(inArray(schema.parserProfiles.id, activeProfileIds)),
        tx
          .select({
            examCycleId: schema.examCycleParserVariants.examCycleId,
            variantKey: schema.examCycleParserVariants.variantKey,
          })
          .from(schema.examCycleParserVariants),
      ]);

      const profileById = new Map(profiles.map((p) => [p.id, p]));
      const existingVariantKeys = new Set(
        existingVariants.map((v) => `${v.examCycleId}||${v.variantKey}`),
      );

      const variantsToInsert: Array<
        typeof schema.examCycleParserVariants.$inferInsert
      > = [];
      for (const cycle of cycles) {
        if (!cycle.activeParserProfileId) continue;
        const profileRow = profileById.get(cycle.activeParserProfileId);
        if (!profileRow) continue;
        if (existingVariantKeys.has(`${cycle.id}||${profileRow.variantKey}`)) {
          continue;
        }
        variantsToInsert.push({
          examCycleId: cycle.id,
          variantKey: profileRow.variantKey,
          label: `${cycle.name} (${profileRow.strategyType})`,
          activeParserProfileId: profileRow.id,
          priority: 100,
          enabled: true,
        });
      }

      if (variantsToInsert.length > 0) {
        await tx
          .insert(schema.examCycleParserVariants)
          .values(variantsToInsert);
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
