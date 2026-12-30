import { createHash } from "node:crypto";
import { buildStatsSnapshot } from "../../apps/api/src/analytics/aggregator/snapshot-builder";
import { clearSnapshotMemoryCache } from "../../apps/api/src/analytics/aggregator/snapshot-cache";
import { desc, eq, getDb, schema, sql } from "../../apps/api/src/lib/infra/db";
import { GLOBAL_FORMULA_TEMPLATES } from "../../apps/api/src/normalization/presets/templates";
import type {
  NormalizationFormulaConfig,
  ParserProfileConfig,
} from "../../packages/shared/src/index";
import {
  CPO_2025_ALLOWED_SIZES,
  CPO_2025_LAB_NAME,
  CPO_2025_LAB_SLUG,
  CPO_2025_PROFILE,
  CPO_2025_SUBJECT_LABELS,
  CPO_2025_SYNTHETIC_TAG,
  type Cpo2025CohortSize,
  generateCpo2025CalibratedCohort,
} from "./cpo-2025-profile";

const CHUNK_SIZE = 100;

function sha256(val: string): string {
  return createHash("sha256").update(val, "utf8").digest("hex");
}

function getFormulaTemplate(slugKey: string) {
  const found =
    GLOBAL_FORMULA_TEMPLATES.find((t) => t.slugKey === slugKey) ??
    GLOBAL_FORMULA_TEMPLATES[0];
  if (!found) {
    throw new Error(`Missing formula template: ${slugKey}`);
  }
  return found;
}

export async function ensureCpo2025Cycle(): Promise<{
  cycleId: string;
  parserProfileId: string;
  equipercentileFormulaId: string;
  oldMeanSdFormulaId: string;
  activePrimaryFormulaId: string;
}> {
  const db = getDb();
  if (!db) {
    throw new Error("DATABASE_URL is not configured for Calibration Lab.");
  }

  // 1. Ensure isolated exam cycle exists
  let [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.slug, CPO_2025_LAB_SLUG))
    .limit(1);

  if (!cycle) {
    const [inserted] = await db
      .insert(schema.examCycles)
      .values({
        slug: CPO_2025_LAB_SLUG,
        name: CPO_2025_LAB_NAME,
        examBody: CPO_2025_PROFILE.examBody,
        regionType: "STATES_36",
        supportedLanguages: ["EN", "HI"],
        markingScheme: {
          maxMarks: "200.00000",
          rightMarks: CPO_2025_PROFILE.rightMarks,
          wrongMarks: CPO_2025_PROFILE.wrongMarks,
          bonusPolicy: "INCLUDE_IN_TOTAL",
        },
        tieBreakerSequence: [],
        extraFieldsSchema: [],
        allowedHosts: ["localhost", "127.0.0.1"],
        challengeFeeInr: 100,
        status: "ACTIVE",
        examStartAt: new Date(CPO_2025_PROFILE.examStartIso),
        examEndAt: new Date(CPO_2025_PROFILE.examEndIso),
      })
      .returning();
    cycle = inserted!;
  }

  // 2. Ensure a parser profile exists for this lab cycle
  let [parser] = await db
    .select()
    .from(schema.parserProfiles)
    .where(eq(schema.parserProfiles.examCycleId, cycle.id))
    .orderBy(desc(schema.parserProfiles.version))
    .limit(1);

  if (!parser) {
    const [existingTemplate] = await db
      .select()
      .from(schema.parserProfiles)
      .where(eq(schema.parserProfiles.isGlobalTemplate, true))
      .orderBy(schema.parserProfiles.priority)
      .limit(1);

    const profileJson: ParserProfileConfig =
      existingTemplate?.profileJson ??
      ({
        profileName: "SSC CPO 2025 Lab Profile",
        version: 1,
        format: "ssc_cpo_2025_lab",
        selectors: {
          questionBlock: ".question-pnl",
          questionId: ".q-id",
          chosenOption: ".chosen",
          officialKey: ".rightAns",
        },
      } as unknown as ParserProfileConfig);

    const [insertedParser] = await db
      .insert(schema.parserProfiles)
      .values({
        examCycleId: cycle.id,
        version: 1,
        strategyType: existingTemplate?.strategyType ?? "nested_block",
        variantKey: "default",
        priority: 100,
        isGlobalTemplate: false,
        fingerprint: existingTemplate?.fingerprint ?? {
          hostPatterns: ["localhost", "127.0.0.1"],
          requiredSelectors: [],
          forbiddenSelectors: [],
          textMarkers: [],
        },
        profileJson,
        checksum: sha256(JSON.stringify(profileJson)),
        fixturePassCount: 1,
        fixtureTotalCount: 1,
        notes:
          "Auto-provisioned parser profile for SSC CPO 2025 Calibration Lab.",
        createdBy: "testing-dashboard",
      })
      .returning();
    parser = insertedParser!;
  }

  // 3. Ensure v1 (SSC Equipercentile New) and v2 (SSC Old Mean-SD) formulas exist
  const existingFormulas = await db
    .select()
    .from(schema.normalizationFormulas)
    .where(eq(schema.normalizationFormulas.examCycleId, cycle.id))
    .orderBy(schema.normalizationFormulas.version);

  let eqFormula = existingFormulas.find(
    (f) => f.strategyType === "equipercentile",
  );
  let oldFormula = existingFormulas.find(
    (f) => f.strategyType === "algebraic_ast",
  );

  if (!eqFormula) {
    const tpl = getFormulaTemplate("ssc-equipercentile-new");
    const cfg: NormalizationFormulaConfig = {
      ...tpl.config,
      displayLabel: "SSC Equipercentile New",
      minSampleCount: CPO_2025_PROFILE.minSampleForNorm,
    };
    const [insertedEq] = await db
      .insert(schema.normalizationFormulas)
      .values({
        examCycleId: cycle.id,
        version: 1,
        strategyType: "equipercentile",
        formulaSlot: "PRIMARY",
        displayLabel: "SSC Equipercentile New",
        isGlobalTemplate: false,
        presetName: "New",
        expression: cfg.expression,
        config: cfg,
        parameters: {},
        scoreFloor: "0.00000",
        scoreCeiling: "200.00000",
        minSampleCount: CPO_2025_PROFILE.minSampleForNorm,
        shadowDryRunPassed: true,
        goldenTestsPassed: true,
        dryRunVerifiedAt: new Date(),
        notes:
          "Official SSC June 2025 equipercentile method (inclusive ties, 7dp, all shifts equal weight).",
        createdBy: "testing-dashboard",
      })
      .returning();
    eqFormula = insertedEq!;
  }

  if (!oldFormula) {
    const tpl = getFormulaTemplate("ssc-old-mean-sd");
    const nextVer =
      existingFormulas.reduce((m, f) => Math.max(m, f.version), 1) + 1;
    const cfg: NormalizationFormulaConfig = {
      ...tpl.config,
      displayLabel: "SSC Old Mean-SD",
      minSampleCount: CPO_2025_PROFILE.minSampleForNorm,
    };
    const [insertedOld] = await db
      .insert(schema.normalizationFormulas)
      .values({
        examCycleId: cycle.id,
        version: nextVer,
        strategyType: "algebraic_ast",
        formulaSlot: "SECONDARY_1",
        displayLabel: "SSC Old Mean-SD",
        isGlobalTemplate: false,
        presetName: "Old",
        expression: cfg.expression,
        config: cfg,
        parameters: {},
        scoreFloor: "0.00000",
        scoreCeiling: "200.00000",
        minSampleCount: CPO_2025_PROFILE.minSampleForNorm,
        shadowDryRunPassed: true,
        goldenTestsPassed: true,
        dryRunVerifiedAt: new Date(),
        notes: "Legacy SSC Mean-SD formula for side-by-side comparison.",
        createdBy: "testing-dashboard",
      })
      .returning();
    oldFormula = insertedOld!;
  }

  // 4. Ensure active pointers & slots are bound cleanly
  const existingSlots = await db
    .select()
    .from(schema.examCycleFormulaSlots)
    .where(eq(schema.examCycleFormulaSlots.examCycleId, cycle.id));

  let primarySlot = existingSlots.find((s) => s.formulaSlot === "PRIMARY");
  if (!primarySlot) {
    const [ins] = await db
      .insert(schema.examCycleFormulaSlots)
      .values({
        examCycleId: cycle.id,
        formulaSlot: "PRIMARY",
        activeFormulaId: eqFormula.id,
      })
      .returning();
    primarySlot = ins!;
  }

  const secondarySlot = existingSlots.find(
    (s) => s.formulaSlot === "SECONDARY_1",
  );
  if (!secondarySlot) {
    await db
      .insert(schema.examCycleFormulaSlots)
      .values({
        examCycleId: cycle.id,
        formulaSlot: "SECONDARY_1",
        activeFormulaId: oldFormula.id,
      })
      .onConflictDoNothing();
  }

  if (
    cycle.activeParserProfileId !== parser.id ||
    !cycle.activeNormalizationFormulaId
  ) {
    await db
      .update(schema.examCycles)
      .set({
        activeParserProfileId: parser.id,
        activeNormalizationFormulaId: primarySlot.activeFormulaId,
        updatedAt: new Date(),
      })
      .where(eq(schema.examCycles.id, cycle.id));
  }

  return {
    cycleId: cycle.id,
    parserProfileId: parser.id,
    equipercentileFormulaId: eqFormula.id,
    oldMeanSdFormulaId: oldFormula.id,
    activePrimaryFormulaId: primarySlot.activeFormulaId,
  };
}

export async function seedCpo2025Cohort(rawSize?: number) {
  const cohortSize: Cpo2025CohortSize = (
    CPO_2025_ALLOWED_SIZES as readonly number[]
  ).includes(Number(rawSize))
    ? (Number(rawSize) as Cpo2025CohortSize)
    : 480;

  const started = Date.now();
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");

  const refs = await ensureCpo2025Cycle();
  const generated = generateCpo2025CalibratedCohort(cohortSize);

  await db.transaction(async (tx) => {
    // Delete ONLY tagged synthetic lab rows inside the dedicated lab cycle.
    const oldIds = await tx.execute(sql`
      SELECT id FROM submissions
      WHERE exam_cycle_id = ${refs.cycleId}::uuid
        AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
    `);
    const idsToDelete = Array.from(oldIds).map((r) =>
      String((r as { id: string }).id),
    );
    if (idsToDelete.length > 0) {
      await tx.execute(sql`
        DELETE FROM score_snapshots
        WHERE exam_cycle_id = ${refs.cycleId}::uuid
          AND submission_id IN (
            SELECT id FROM submissions
            WHERE exam_cycle_id = ${refs.cycleId}::uuid
              AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
          )
      `);
      await tx.execute(sql`
        DELETE FROM submissions
        WHERE exam_cycle_id = ${refs.cycleId}::uuid
          AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
      `);
    }

    // Batch-insert submissions, score_snapshots, and responses in chunks of 100.
    for (let i = 0; i < generated.candidates.length; i += CHUNK_SIZE) {
      const chunk = generated.candidates.slice(i, i + CHUNK_SIZE);
      await tx.insert(schema.submissions).values(
        chunk.map((c) => ({
          id: c.id,
          examCycleId: refs.cycleId,
          rollNumber: c.rollNumber,
          candidateKey: sha256(`lab:${CPO_2025_LAB_SLUG}:${c.rollNumber}`),
          candidateName: c.candidateName,
          dob: new Date(c.dobIso),
          examDate: new Date(c.examDateIso),
          examTime: c.examTime,
          shiftKey: c.shiftKey,
          venue: c.venue,
          examSubject: CPO_2025_LAB_NAME,
          verticalCategory: c.verticalCategory,
          horizontalCategory: c.horizontalCategory,
          gender: c.gender,
          regionCode: c.regionCode,
          paperLanguage: c.paperLanguage,
          extraFields: {
            syntheticLab: CPO_2025_SYNTHETIC_TAG,
            cohortSize,
            ...(c.sampleTag ? { sampleTag: c.sampleTag } : {}),
          },
          sourceType: "MANUAL" as const,
          sourceUrl: null,
          rawHtmlStorageKey: null,
          rawHtmlSha256: sha256(`synthetic:${c.id}:${c.rawScore}`),
          parsedPayload: {
            synthetic: true,
            subjectLabels: CPO_2025_SUBJECT_LABELS,
            metadata: {
              candidateName: c.candidateName,
              rollNumber: c.rollNumber,
              dob: c.dobIso.slice(0, 10),
              examDate: c.examDateIso.slice(0, 10),
              examTime: c.examTime,
              venue: c.venue,
              examSubject: CPO_2025_LAB_NAME,
            },
          },
          parserProfileId: refs.parserProfileId,
          matchedParserProfileId: refs.parserProfileId,
          matchedStrategyType: "nested_block" as const,
          isQuarantined: c.isQuarantined,
          isVerified: c.isVerified,
          isPartial: false,
          partialProgress: null,
        })),
      );

      await tx.insert(schema.scoreSnapshots).values(
        chunk.map((c) => ({
          submissionId: c.id,
          examCycleId: refs.cycleId,
          version: 1,
          snapshotStage: "TENTATIVE" as const,
          answerKeyVersion: 1,
          normalizationFormulaId: null,
          rawScore: c.rawScore,
          bonusMarks: c.bonusMarks,
          bonusIncludedInTotal: true,
          normalizedScore: null,
          accuracyPct: c.accuracyPct,
          scoreDiffFromPrevious: null,
          attemptedCount: c.attemptedCount,
          unattemptedCount: c.unattemptedCount,
          rightCount: c.rightCount,
          wrongCount: c.wrongCount,
          subjectBreakdown: c.subjectBreakdown,
        })),
      );

      const responseBatch = chunk.flatMap((c) =>
        c.responses.map((r) => ({
          submissionId: c.id,
          examCycleId: refs.cycleId,
          questionId: r.questionId,
          normalizedSubject: r.normalizedSubject,
          chosenOption: r.chosenOption,
          officialKey: r.officialKey,
          status: r.status,
        })),
      );
      if (responseBatch.length > 0) {
        await tx.insert(schema.responses).values(responseBatch);
      }
    }
  });

  clearSnapshotMemoryCache(refs.cycleId);
  const snapshot = await buildStatsSnapshot(refs.cycleId, {
    forceRebuildHistograms: true,
    force: true,
  });

  const sampleScorecards = generated.candidates
    .filter((c) => Boolean(c.sampleTag))
    .map((c) => ({
      tag: c.sampleTag!,
      id: c.id,
      rollNumber: c.rollNumber,
      shiftKey: c.shiftKey,
      category: c.verticalCategory,
      gender: c.gender,
      rawScore: c.rawScore,
      isQuarantined: c.isQuarantined,
    }));

  return {
    cycleId: refs.cycleId,
    slug: CPO_2025_LAB_SLUG,
    cohortSize,
    totalInserted: generated.candidates.length,
    verifiedCount: generated.candidates.length - generated.quarantinedCount,
    quarantinedCount: generated.quarantinedCount,
    tiedPairRawScore: generated.tiedPairRawScore,
    durationMs: Date.now() - started,
    eligibleShiftCount: snapshot?.eligibleShiftCount ?? 0,
    totalShiftCount: snapshot?.totalShiftCount ?? 0,
    primaryFormulaLabel: snapshot?.primaryFormulaLabel ?? null,
    sampleScorecards,
  };
}

export async function resetCpo2025Lab() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.slug, CPO_2025_LAB_SLUG))
    .limit(1);

  if (!cycle) {
    return { cycleId: null, deletedCount: 0 };
  }

  let deletedCount = 0;
  await db.transaction(async (tx) => {
    const countRows = await tx.execute(sql`
      SELECT count(*)::int AS cnt FROM submissions
      WHERE exam_cycle_id = ${cycle.id}::uuid
        AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
    `);
    deletedCount = Number(
      (Array.from(countRows)[0] as { cnt: number })?.cnt ?? 0,
    );

    await tx.execute(sql`
      DELETE FROM score_snapshots
      WHERE exam_cycle_id = ${cycle.id}::uuid
        AND submission_id IN (
          SELECT id FROM submissions
          WHERE exam_cycle_id = ${cycle.id}::uuid
            AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
        )
    `);
    await tx.execute(sql`
      DELETE FROM submissions
      WHERE exam_cycle_id = ${cycle.id}::uuid
        AND extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG}
    `);
  });

  clearSnapshotMemoryCache(cycle.id);
  await buildStatsSnapshot(cycle.id, {
    forceRebuildHistograms: true,
    force: true,
  });

  return { cycleId: cycle.id, deletedCount };
}

export async function switchLabPrimaryFormula(
  target: "equipercentile" | "old_mean_sd",
) {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");
  const refs = await ensureCpo2025Cycle();

  const nextPrimaryId =
    target === "equipercentile"
      ? refs.equipercentileFormulaId
      : refs.oldMeanSdFormulaId;
  const nextSecondaryId =
    target === "equipercentile"
      ? refs.oldMeanSdFormulaId
      : refs.equipercentileFormulaId;

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.examCycleFormulaSlots)
      .values({
        examCycleId: refs.cycleId,
        formulaSlot: "PRIMARY",
        activeFormulaId: nextPrimaryId,
      })
      .onConflictDoUpdate({
        target: [
          schema.examCycleFormulaSlots.examCycleId,
          schema.examCycleFormulaSlots.formulaSlot,
        ],
        set: { activeFormulaId: nextPrimaryId, updatedAt: new Date() },
      });

    await tx
      .insert(schema.examCycleFormulaSlots)
      .values({
        examCycleId: refs.cycleId,
        formulaSlot: "SECONDARY_1",
        activeFormulaId: nextSecondaryId,
      })
      .onConflictDoUpdate({
        target: [
          schema.examCycleFormulaSlots.examCycleId,
          schema.examCycleFormulaSlots.formulaSlot,
        ],
        set: { activeFormulaId: nextSecondaryId, updatedAt: new Date() },
      });

    await tx
      .update(schema.examCycles)
      .set({
        activeNormalizationFormulaId: nextPrimaryId,
        updatedAt: new Date(),
      })
      .where(eq(schema.examCycles.id, refs.cycleId));
  });

  clearSnapshotMemoryCache(refs.cycleId);
  const snapshot = await buildStatsSnapshot(refs.cycleId, {
    forceRebuildHistograms: false,
    force: true,
  });

  return {
    cycleId: refs.cycleId,
    activeMode: target,
    primaryFormulaLabel: snapshot?.primaryFormulaLabel ?? null,
    primaryFormulaMeta: snapshot?.primaryFormulaMeta ?? null,
    eligibleShiftCount: snapshot?.eligibleShiftCount ?? 0,
    totalShiftCount: snapshot?.totalShiftCount ?? 0,
  };
}

export async function getCpo2025LabStatus() {
  const db = getDb();
  if (!db) {
    return {
      dbConfigured: false,
      profile: CPO_2025_PROFILE,
      cycle: null,
    };
  }

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.slug, CPO_2025_LAB_SLUG))
    .limit(1);

  if (!cycle) {
    return {
      dbConfigured: true,
      profile: CPO_2025_PROFILE,
      cycle: null,
      counts: { total: 0, verified: 0, quarantined: 0, synthetic: 0 },
      primaryFormulaLabel: null,
      primaryFormulaMeta: null,
      eligibleShiftCount: 0,
      totalShiftCount: 0,
      sampleScorecards: [],
    };
  }

  const [countRow] = Array.from(
    await db.execute(sql`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE is_verified = true AND is_quarantined = false)::int AS verified,
        count(*) FILTER (WHERE is_quarantined = true)::int AS quarantined,
        count(*) FILTER (WHERE extra_fields->>'syntheticLab' = ${CPO_2025_SYNTHETIC_TAG})::int AS synthetic
      FROM submissions
      WHERE exam_cycle_id = ${cycle.id}::uuid
    `),
  ) as Array<{
    total: number;
    verified: number;
    quarantined: number;
    synthetic: number;
  }>;

  const [snapRow] = await db
    .select({ payload: schema.statsSnapshots.payload })
    .from(schema.statsSnapshots)
    .where(eq(schema.statsSnapshots.examCycleId, cycle.id))
    .orderBy(desc(schema.statsSnapshots.version))
    .limit(1);

  const sampleRows = Array.from(
    await db.execute(sql`
      SELECT
        s.id,
        s.roll_number,
        s.shift_key,
        s.vertical_category,
        s.gender,
        s.is_quarantined,
        s.extra_fields->>'sampleTag' AS sample_tag,
        ls.raw_score::text AS raw_score
      FROM submissions s
      INNER JOIN LATERAL (
        SELECT raw_score FROM score_snapshots ss
        WHERE ss.submission_id = s.id
        ORDER BY ss.version DESC LIMIT 1
      ) ls ON true
      WHERE s.exam_cycle_id = ${cycle.id}::uuid
        AND s.extra_fields ? 'sampleTag'
      ORDER BY s.extra_fields->>'sampleTag'
    `),
  ) as Array<Record<string, unknown>>;

  const p = snapRow?.payload;
  return {
    dbConfigured: true,
    profile: CPO_2025_PROFILE,
    cycle: {
      id: cycle.id,
      slug: cycle.slug,
      name: cycle.name,
      status: cycle.status,
      activeNormalizationFormulaId: cycle.activeNormalizationFormulaId,
    },
    counts: countRow ?? { total: 0, verified: 0, quarantined: 0, synthetic: 0 },
    primaryFormulaLabel: p?.primaryFormulaLabel ?? null,
    primaryFormulaMeta: p?.primaryFormulaMeta ?? null,
    overallAvgRaw: p?.overallAvgRaw ?? null,
    overallUnweightedShiftAvgRaw: p?.overallUnweightedShiftAvgRaw ?? null,
    normOverallAvg: p?.normOverallAvg ?? null,
    eligibleShiftCount: p?.eligibleShiftCount ?? 0,
    totalShiftCount: p?.totalShiftCount ?? 0,
    sampleScorecards: sampleRows.map((r) => ({
      tag: String(r.sample_tag),
      id: String(r.id),
      rollNumber: String(r.roll_number),
      shiftKey: String(r.shift_key),
      category: String(r.vertical_category),
      gender: String(r.gender),
      rawScore: String(r.raw_score),
      isQuarantined: Boolean(r.is_quarantined),
    })),
  };
}
