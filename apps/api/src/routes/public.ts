import {
  formatDecimal,
  parseDecimal,
  resolveSubjectDisplayLabels,
  subDecimal,
} from "@repo/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  binarySearchRank,
  getOrLoadStatsSnapshot,
} from "../analytics/aggregator";
import { getCachedObjectionSummary } from "../analytics/wrong-question";
import {
  computeLatestExamsFacetCounts,
  getCycleSlugMap,
  getOrLoadLatestExamDetailBySlug,
  toLatestExamListItemDto,
} from "../discovery/latest-exams-service";
import { and, desc, eq, getDb, gte, isNull, or, schema, sql } from "../lib/db";
import { getRuntimeSettings } from "../lib/runtime-settings";
import { signShareToken, verifyShareToken } from "../lib/share-token";
import { registerAnalyticsInvalidationHook } from "../lib/storage";
import { getPublicSiteConfig } from "../lib/telegram-settings";
import { createScopedRateLimiter } from "../middleware/rate-limit";
import { computeNextScheduledRefreshLabel } from "../normalization/schedule";

const uuidParamSchema = z.uuid();
const leaderboardRateLimiter = createScopedRateLimiter({
  scope: "leaderboard",
  windowMs: 60_000,
  limit: 60,
});

/**
 * Deterministic display-time masking for the public Top Rankers leaderboard.
 * Raw unstripped student records stay untouched in Postgres and visible to admins.
 */
export function maskPublicCandidateName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "****";
  return words
    .map((word) => {
      if (word.length <= 2) return `${word[0] ?? "*"}*`;
      if (word.length <= 4)
        return `${word.slice(0, 1)}${"*".repeat(word.length - 2)}${word.slice(-1)}`;
      return `${word.slice(0, 2)}${"*".repeat(Math.min(4, word.length - 3))}${word.slice(-2)}`;
    })
    .join(" ");
}

export function maskPublicRollNumber(roll: string): string {
  const trimmed = roll.trim();
  if (trimmed.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

const broadcastCache = new Map<
  string,
  {
    items: Array<{
      id: string;
      channel: string;
      title: string;
      body: string;
      categoryTag: string;
      publishedAt: string;
    }>;
    loadedAtMs: number;
  }
>();

type CachedCycleMeta = {
  cycle: {
    id: string;
    slug: string;
    name: string;
    examBody: string;
    regionType: typeof schema.examCycles.$inferSelect.regionType;
    markingScheme: typeof schema.examCycles.$inferSelect.markingScheme;
    challengeFeeInr: number | null;
    objectionThresholds: typeof schema.examCycles.$inferSelect.objectionThresholds;
    activeAnswerKeyReleaseId: string | null;
    activeNormalizationFormulaId: string | null;
    activeParserProfileId: string | null;
    rankRefreshAt: Date | null;
  };
  vacancies: Array<{
    id: string;
    postCode: string;
    postName: string;
    regionCode: string;
    verticalCategory: typeof schema.postVacancies.$inferSelect.verticalCategory;
    vacancies: number;
    cutoffLow: string | null;
    cutoffMid: string | null;
    cutoffHigh: string | null;
  }>;
  loadedAtMs: number;
};

type CachedParserMeta = {
  version: number;
  subjectLabels: Record<string, string>;
  loadedAtMs: number;
};

const cycleMetaCache = new Map<string, CachedCycleMeta>();
const parserMetaCache = new Map<string, CachedParserMeta>();
const CYCLE_META_TTL_MS = 60_000;
const PARSER_META_TTL_MS = 5 * 60_000;

async function getCachedCycleMeta(
  examCycleId: string,
): Promise<Omit<CachedCycleMeta, "loadedAtMs"> | null> {
  const hit = cycleMetaCache.get(examCycleId);
  if (hit && Date.now() - hit.loadedAtMs < CYCLE_META_TTL_MS) {
    return { cycle: hit.cycle, vacancies: hit.vacancies };
  }
  const db = getDb();
  if (!db) return null;
  const [[cycle], vacancies] = await Promise.all([
    db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
        examBody: schema.examCycles.examBody,
        regionType: schema.examCycles.regionType,
        markingScheme: schema.examCycles.markingScheme,
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        objectionThresholds: schema.examCycles.objectionThresholds,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        activeParserProfileId: schema.examCycles.activeParserProfileId,
        rankRefreshAt: schema.examCycles.rankRefreshAt,
      })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, examCycleId))
      .limit(1),
    db
      .select({
        id: schema.postVacancies.id,
        postCode: schema.postVacancies.postCode,
        postName: schema.postVacancies.postName,
        regionCode: schema.postVacancies.regionCode,
        verticalCategory: schema.postVacancies.verticalCategory,
        vacancies: schema.postVacancies.vacancies,
        cutoffLow: schema.postVacancies.cutoffLow,
        cutoffMid: schema.postVacancies.cutoffMid,
        cutoffHigh: schema.postVacancies.cutoffHigh,
      })
      .from(schema.postVacancies)
      .where(eq(schema.postVacancies.examCycleId, examCycleId)),
  ]);
  if (!cycle) return null;
  const entry: CachedCycleMeta = { cycle, vacancies, loadedAtMs: Date.now() };
  cycleMetaCache.set(examCycleId, entry);
  return { cycle, vacancies };
}

async function getCachedParserMeta(
  parserProfileId: string,
): Promise<{ version: number; subjectLabels: Record<string, string> }> {
  const hit = parserMetaCache.get(parserProfileId);
  if (hit && Date.now() - hit.loadedAtMs < PARSER_META_TTL_MS) {
    return { version: hit.version, subjectLabels: hit.subjectLabels };
  }
  const db = getDb();
  if (!db) {
    return { version: 1, subjectLabels: resolveSubjectDisplayLabels(null) };
  }
  const [parserProfile] = await db
    .select({
      version: schema.parserProfiles.version,
      profileJson: schema.parserProfiles.profileJson,
    })
    .from(schema.parserProfiles)
    .where(eq(schema.parserProfiles.id, parserProfileId))
    .limit(1);
  const rawSectionMap = (
    parserProfile?.profileJson as { sectionMap?: Record<string, string> } | null
  )?.sectionMap;
  const meta: CachedParserMeta = {
    version: parserProfile?.version ?? 1,
    subjectLabels: resolveSubjectDisplayLabels(rawSectionMap),
    loadedAtMs: Date.now(),
  };
  parserMetaCache.set(parserProfileId, meta);
  return { version: meta.version, subjectLabels: meta.subjectLabels };
}

const latestExamsCatalogCache: {
  items: ReturnType<typeof toLatestExamListItemDto>[];
  loadedAtMs: number;
} = { items: [], loadedAtMs: 0 };

registerAnalyticsInvalidationHook((examCycleId) => {
  publicCatalogCache = null;
  if (!examCycleId || examCycleId === "latest-exams") {
    latestExamsCatalogCache.loadedAtMs = 0;
  }
  if (examCycleId) {
    broadcastCache.delete(examCycleId);
    cycleMetaCache.delete(examCycleId);
  } else {
    broadcastCache.clear();
    cycleMetaCache.clear();
  }
});

const CATALOG_CACHE_TTL_MS = 60_000;
type PublicExamCycleListItem = {
  id: string;
  slug: string;
  name: string;
  examBody: string;
  regionType: string;
  supportedLanguages: string[];
  markingScheme: unknown;
  extraFieldsSchema: unknown;
  challengeFeeInr: number | null;
  status: string;
  examStartAt: Date | null;
  examEndAt: Date | null;
  rankRefreshAt: Date | null;
  activeParserProfileId: string | null;
  activeNormalizationFormulaId: string | null;
  activeAnswerKeyReleaseId: string | null;
  createdAt: Date;
  updatedAt: Date;
  candidateCount: number;
};
let publicCatalogCache: {
  items: PublicExamCycleListItem[];
  loadedAtMs: number;
} | null = null;

async function loadPublicExamCyclesCached(): Promise<
  PublicExamCycleListItem[]
> {
  if (
    publicCatalogCache &&
    Date.now() - publicCatalogCache.loadedAtMs < CATALOG_CACHE_TTL_MS
  ) {
    return publicCatalogCache.items;
  }

  const db = getDb();
  if (!db) return [];

  const cycles = await db
    .select({
      id: schema.examCycles.id,
      slug: schema.examCycles.slug,
      name: schema.examCycles.name,
      examBody: schema.examCycles.examBody,
      regionType: schema.examCycles.regionType,
      supportedLanguages: schema.examCycles.supportedLanguages,
      markingScheme: schema.examCycles.markingScheme,
      extraFieldsSchema: schema.examCycles.extraFieldsSchema,
      challengeFeeInr: schema.examCycles.challengeFeeInr,
      status: schema.examCycles.status,
      examStartAt: schema.examCycles.examStartAt,
      examEndAt: schema.examCycles.examEndAt,
      rankRefreshAt: schema.examCycles.rankRefreshAt,
      activeParserProfileId: schema.examCycles.activeParserProfileId,
      activeNormalizationFormulaId:
        schema.examCycles.activeNormalizationFormulaId,
      activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
      createdAt: schema.examCycles.createdAt,
      updatedAt: schema.examCycles.updatedAt,
    })
    .from(schema.examCycles)
    .where(sql`${schema.examCycles.status} <> 'ARCHIVED'`)
    .orderBy(desc(schema.examCycles.createdAt));

  // Read verified counts from the latest stats_snapshots rows in 1 batched DISTINCT ON query.
  const countMap = new Map<string, number>();
  if (cycles.length > 0) {
    const snapRows = await db.execute(sql`
      SELECT DISTINCT ON (exam_cycle_id)
        exam_cycle_id,
        total_verified
      FROM stats_snapshots
      WHERE exam_cycle_id IN (${sql.join(
        cycles.map((cycle) => sql`${cycle.id}::uuid`),
        sql`, `,
      )})
      ORDER BY exam_cycle_id, version DESC
    `);
    for (const row of Array.from(snapRows) as Array<{
      exam_cycle_id: string;
      total_verified: number | string;
    }>) {
      countMap.set(row.exam_cycle_id, Number(row.total_verified ?? 0));
    }
  }

  const items = await Promise.all(
    cycles.map(async (cycle) => {
      const existingCount = countMap.get(cycle.id);
      if (existingCount !== undefined) {
        return { ...cycle, candidateCount: existingCount };
      }
      const snap = await getOrLoadStatsSnapshot(cycle.id);
      return { ...cycle, candidateCount: snap.totalVerified };
    }),
  );

  publicCatalogCache = { items, loadedAtMs: Date.now() };
  return items;
}

async function buildSafeSharedSummary(token: string) {
  const verified = verifyShareToken(token);
  if (!verified) return null;

  const db = getDb();
  if (!db) {
    throw new Error("Database is not configured");
  }

  const [submission] = await db
    .select({
      id: schema.submissions.id,
      examCycleId: schema.submissions.examCycleId,
      candidateName: schema.submissions.candidateName,
      shiftKey: schema.submissions.shiftKey,
      verticalCategory: schema.submissions.verticalCategory,
      gender: schema.submissions.gender,
      regionCode: schema.submissions.regionCode,
      parserProfileId: schema.submissions.parserProfileId,
      isQuarantined: schema.submissions.isQuarantined,
      isVerified: schema.submissions.isVerified,
      isPartial: schema.submissions.isPartial,
    })
    .from(schema.submissions)
    .where(eq(schema.submissions.id, verified.submissionId))
    .limit(1);

  if (!submission || submission.isQuarantined) {
    return null;
  }

  const [cycleMeta, parserMeta, latestSnapRows] = await Promise.all([
    getCachedCycleMeta(submission.examCycleId),
    getCachedParserMeta(submission.parserProfileId),
    db
      .select()
      .from(schema.scoreSnapshots)
      .where(
        and(
          eq(schema.scoreSnapshots.examCycleId, submission.examCycleId),
          eq(schema.scoreSnapshots.submissionId, submission.id),
        ),
      )
      .orderBy(desc(schema.scoreSnapshots.version))
      .limit(1),
  ]);
  const cycle = cycleMeta?.cycle;
  const latestSnap = latestSnapRows[0];

  if (!cycle || !latestSnap) return null;

  const snapshot = await getOrLoadStatsSnapshot(cycle.id);
  const snapshotNormScore =
    snapshot.normByShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null;
  const effectiveNormScore = latestSnap.normalizedScore ?? snapshotNormScore;
  const zeroRank = { rank: 0, total: 0, percentile: "0.00000" };

  const computeRank = (
    curve: (typeof snapshot.rawCurves)["overall"] | undefined,
    scoreStr: string | null,
  ) => {
    if (!submission.isVerified || scoreStr === null || !curve) {
      return { ...zeroRank, total: curve?.total ?? 0 };
    }
    return binarySearchRank(curve, scoreStr);
  };

  const subjects = latestSnap.subjectBreakdown.map((sub) => {
    const curve = submission.isVerified
      ? snapshot.subjectCurves?.[sub.subject]
      : undefined;
    const rankObj =
      curve && curve.total > 0 ? binarySearchRank(curve, sub.marks) : null;
    const accuracyPct =
      sub.attempted > 0 ? Math.round((sub.right / sub.attempted) * 100) : 0;
    return {
      subject: sub.subject,
      attempted: sub.attempted,
      unattempted: sub.unattempted,
      right: sub.right,
      wrong: sub.wrong,
      marks: sub.marks,
      accuracyPct,
      subjectRank: rankObj && rankObj.rank > 0 ? rankObj.rank : null,
    };
  });

  const shiftRow = snapshot.shifts.find(
    (s) => s.shiftKey === submission.shiftKey,
  );

  return {
    token,
    examCycle: {
      id: cycle.id,
      slug: cycle.slug,
      name: cycle.name,
      maxMarks: cycle.markingScheme.maxMarks,
      challengeFeeInr: cycle.challengeFeeInr,
    },
    candidate: {
      displayName: maskPublicCandidateName(submission.candidateName),
      category: submission.verticalCategory,
      regionCode: submission.regionCode ?? "",
      gender: submission.gender,
      shiftKey: submission.shiftKey,
      shiftMeanRawScore: shiftRow?.meanRawScore ?? null,
      isVerified: submission.isVerified,
      isPartial: submission.isPartial,
      snapshotStage: latestSnap.snapshotStage,
    },
    score: {
      rawScore: latestSnap.rawScore,
      normalizedScore: effectiveNormScore,
      primaryFormulaLabel: snapshot.primaryFormulaLabel ?? "Formula-1",
      bonusMarks: latestSnap.bonusMarks,
      accuracyPct: latestSnap.accuracyPct,
      attemptedCount: latestSnap.attemptedCount,
      unattemptedCount: latestSnap.unattemptedCount,
      rightCount: latestSnap.rightCount,
      wrongCount: latestSnap.wrongCount,
    },
    ranks: {
      overall: computeRank(snapshot.rawCurves.overall, latestSnap.rawScore),
      shift: computeRank(
        snapshot.rawCurves.byShift[submission.shiftKey],
        latestSnap.rawScore,
      ),
      category: computeRank(
        snapshot.rawCurves.byCategory[submission.verticalCategory],
        latestSnap.rawScore,
      ),
      overallNormalized: computeRank(
        snapshot.normCurves.overall,
        effectiveNormScore,
      ),
      categoryNormalized: computeRank(
        snapshot.normCurves.byCategory[submission.verticalCategory],
        effectiveNormScore,
      ),
    },
    subjects,
    subjectLabels: parserMeta.subjectLabels,
    averages: {
      all: snapshot.overallAvgRaw,
      shift: snapshot.shiftAverages[submission.shiftKey] ?? null,
      category: snapshot.categoryAverages[submission.verticalCategory] ?? null,
    },
    snapshotBuiltAt: snapshot.builtAt,
  };
}

export const publicRouter = new Hono()
  .get("/exam-cycles", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const examCycles = await loadPublicExamCyclesCached();
    c.header("Cache-Control", "public, max-age=10, stale-while-revalidate=30");
    return c.json({ examCycles });
  })
  .get("/exam-cycles/:slugOrId", async (c) => {
    const slugOrId = c.req.param("slugOrId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const isUuid = uuidParamSchema.safeParse(slugOrId).success;
    const cachedList = await loadPublicExamCyclesCached();
    const cachedMatch = cachedList.find((item) =>
      isUuid ? item.id === slugOrId : item.slug === slugOrId,
    );
    if (cachedMatch) {
      c.header(
        "Cache-Control",
        "public, max-age=10, stale-while-revalidate=30",
      );
      return c.json({ examCycle: cachedMatch });
    }

    const [cycle] = await db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
        examBody: schema.examCycles.examBody,
        regionType: schema.examCycles.regionType,
        supportedLanguages: schema.examCycles.supportedLanguages,
        markingScheme: schema.examCycles.markingScheme,
        extraFieldsSchema: schema.examCycles.extraFieldsSchema,
        challengeFeeInr: schema.examCycles.challengeFeeInr,
        status: schema.examCycles.status,
        examStartAt: schema.examCycles.examStartAt,
        examEndAt: schema.examCycles.examEndAt,
        rankRefreshAt: schema.examCycles.rankRefreshAt,
        activeParserProfileId: schema.examCycles.activeParserProfileId,
        activeNormalizationFormulaId:
          schema.examCycles.activeNormalizationFormulaId,
        activeAnswerKeyReleaseId: schema.examCycles.activeAnswerKeyReleaseId,
      })
      .from(schema.examCycles)
      .where(
        isUuid
          ? eq(schema.examCycles.id, slugOrId)
          : eq(schema.examCycles.slug, slugOrId),
      )
      .limit(1);

    if (!cycle) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }

    const snap = await getOrLoadStatsSnapshot(cycle.id);
    c.header("Cache-Control", "public, max-age=10, stale-while-revalidate=30");
    return c.json({
      examCycle: {
        ...cycle,
        candidateCount: snap.totalVerified,
      },
    });
  })
  .get("/site-config", async (c) => {
    const config = await getPublicSiteConfig();
    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    return c.json(config);
  })
  .get("/scorecards/:submissionId", async (c) => {
    const submissionId = c.req.param("submissionId");
    if (!uuidParamSchema.safeParse(submissionId).success) {
      return c.json({ error: "Invalid submissionId UUID" }, 400);
    }

    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const [submission] = await db
      .select({
        id: schema.submissions.id,
        examCycleId: schema.submissions.examCycleId,
        rollNumber: schema.submissions.rollNumber,
        candidateName: schema.submissions.candidateName,
        dob: schema.submissions.dob,
        examDate: schema.submissions.examDate,
        examTime: schema.submissions.examTime,
        shiftKey: schema.submissions.shiftKey,
        venue: schema.submissions.venue,
        examSubject: schema.submissions.examSubject,
        verticalCategory: schema.submissions.verticalCategory,
        horizontalCategory: schema.submissions.horizontalCategory,
        gender: schema.submissions.gender,
        regionCode: schema.submissions.regionCode,
        paperLanguage: schema.submissions.paperLanguage,
        extraFields: schema.submissions.extraFields,
        parserProfileId: schema.submissions.parserProfileId,
        parsedPayload: schema.submissions.parsedPayload,
        isQuarantined: schema.submissions.isQuarantined,
        isVerified: schema.submissions.isVerified,
        isPartial: schema.submissions.isPartial,
        partialProgress: schema.submissions.partialProgress,
        createdAt: schema.submissions.createdAt,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, submissionId))
      .limit(1);

    if (!submission) {
      return c.json({ error: "Scorecard not found" }, 404);
    }

    const [cycleMeta, latestSnapRows, parserMeta, snapshot, runtimeSettings] =
      await Promise.all([
        getCachedCycleMeta(submission.examCycleId),
        db
          .select()
          .from(schema.scoreSnapshots)
          .where(
            and(
              eq(schema.scoreSnapshots.examCycleId, submission.examCycleId),
              eq(schema.scoreSnapshots.submissionId, submission.id),
            ),
          )
          .orderBy(desc(schema.scoreSnapshots.version))
          .limit(1),
        getCachedParserMeta(submission.parserProfileId),
        getOrLoadStatsSnapshot(submission.examCycleId),
        getRuntimeSettings(),
      ]);

    const cycle = cycleMeta?.cycle;
    if (!cycle) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }
    const latestSnap = latestSnapRows[0];
    if (!latestSnap) {
      return c.json({ error: "Score snapshot not found" }, 404);
    }
    const vacancies = cycleMeta?.vacancies ?? [];

    const viewParam =
      c.req.query("view") === "normalized" ? "normalized" : "raw";
    const histCatParam = c.req.query("histCat") ?? "ALL";
    const histGenderRaw = c.req.query("histGender") ?? "ALL";
    const histGenderParam =
      histGenderRaw === "MALE" || histGenderRaw === "FEMALE"
        ? histGenderRaw
        : "ALL";

    // Only show normalized score once the shift crosses the minimum sample gate (default 500).
    const snapshotNormScore =
      snapshot.normByShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null;
    const effectiveNormScore = latestSnap.normalizedScore ?? snapshotNormScore;
    const useNorm = viewParam === "normalized" && effectiveNormScore !== null;
    const targetScoreStr = useNorm ? effectiveNormScore : latestSnap.rawScore;
    const targetRawScaled = parseDecimal(latestSnap.rawScore);

    const allAvg = snapshot.overallAvgRaw;
    const shiftAvg = snapshot.shiftAverages[submission.shiftKey] ?? null;
    const catAvg =
      snapshot.categoryAverages[submission.verticalCategory] ?? null;

    const deltaOrNull = (avg: string | null) =>
      avg === null
        ? null
        : formatDecimal(subDecimal(targetRawScaled, parseDecimal(avg)));

    const activeCurves = useNorm ? snapshot.normCurves : snapshot.rawCurves;
    const sgKey = `${submission.shiftKey}||${submission.gender}`;
    const cgKey = `${submission.verticalCategory}||${submission.gender}`;

    const zeroRank = { rank: 0, total: 0, percentile: "0.00000" };
    const computeRankSet = (
      curves: typeof snapshot.rawCurves,
      scoreStr: string | null,
    ) => {
      if (!submission.isVerified || scoreStr === null) {
        return {
          overall: {
            ...zeroRank,
            total: curves.overall.total,
          },
          shift: {
            ...zeroRank,
            total: curves.byShift[submission.shiftKey]?.total ?? 0,
          },
          category: {
            ...zeroRank,
            total: curves.byCategory[submission.verticalCategory]?.total ?? 0,
          },
          overallGender: {
            ...zeroRank,
            total: curves.byGender?.[submission.gender]?.total ?? 0,
          },
          shiftGender: {
            ...zeroRank,
            total: curves.byShiftGender[sgKey]?.total ?? 0,
          },
          categoryGender: {
            ...zeroRank,
            total: curves.byCategoryGender[cgKey]?.total ?? 0,
          },
        };
      }
      return {
        overall: binarySearchRank(curves.overall, scoreStr),
        shift: binarySearchRank(curves.byShift[submission.shiftKey], scoreStr),
        category: binarySearchRank(
          curves.byCategory[submission.verticalCategory],
          scoreStr,
        ),
        overallGender: binarySearchRank(
          curves.byGender?.[submission.gender],
          scoreStr,
        ),
        shiftGender: binarySearchRank(curves.byShiftGender[sgKey], scoreStr),
        categoryGender: binarySearchRank(
          curves.byCategoryGender[cgKey],
          scoreStr,
        ),
      };
    };

    const histogramBuckets =
      histGenderParam !== "ALL"
        ? (snapshot.histogramBuckets.byCategoryGender?.[
            `${histCatParam}||${histGenderParam}`
          ] ?? [])
        : (snapshot.histogramBuckets.byCategory[histCatParam] ??
          snapshot.histogramBuckets.byCategory.ALL ??
          []);
    const histTotalCandidates = histogramBuckets.reduce(
      (sum, b) => sum + b.count,
      0,
    );

    // Real per-subject rank from snapshot subjectCurves (only for verified submissions).
    const subjectBreakdownWithRanks = latestSnap.subjectBreakdown.map((sub) => {
      if (!submission.isVerified) return { ...sub, subjectRank: undefined };
      const curve = snapshot.subjectCurves?.[sub.subject];
      if (!curve || curve.total <= 0) return { ...sub, subjectRank: undefined };
      const r = binarySearchRank(curve, sub.marks);
      return { ...sub, subjectRank: r.rank > 0 ? r.rank : undefined };
    });

    // Secondary normalization slot scores (e.g., Formula-1 vs Formula-2 comparison).
    const secondaryNormalizedScores = (snapshot.secondaryNormSlots ?? []).map(
      (slot) => ({
        slot: slot.slot,
        label: slot.label,
        strategyType: slot.strategyType,
        score: slot.byShift[submission.shiftKey]?.[latestSnap.rawScore] ?? null,
      }),
    );

    // Public Top Rankers preview: send top 5 rows inline; full modal uses cached paginated /leaderboard.
    const allMaskedRankers = runtimeSettings.championsEnabled
      ? snapshot.topRankers.map((row) => {
          const isSelf = row.submissionId === submission.id;
          return {
            rank: row.rank,
            rollNumber: isSelf
              ? row.rollNumber
              : maskPublicRollNumber(row.rollNumber),
            candidateName: isSelf
              ? row.candidateName
              : maskPublicCandidateName(row.candidateName),
            shiftKey: row.shiftKey,
            verticalCategory: row.verticalCategory,
            horizontalCategory: row.horizontalCategory,
            gender: row.gender,
            regionCode: row.regionCode,
            paperLanguage: row.paperLanguage,
            rawScore: row.rawScore,
            normalizedScore: row.normalizedScore,
            isCurrentCandidate: isSelf,
          };
        })
      : [];
    const topRankers = allMaskedRankers.slice(0, 7);
    const topRankersTotal = allMaskedRankers.length;

    // Cached real Telegram broadcast notes for this exam cycle (zero fake posts).
    let recentBroadcasts: Array<{
      id: string;
      channel: string;
      title: string;
      body: string;
      categoryTag: string;
      publishedAt: string;
    }> = [];
    const cachedBc = broadcastCache.get(cycle.id);
    if (cachedBc && Date.now() - cachedBc.loadedAtMs < CATALOG_CACHE_TTL_MS) {
      recentBroadcasts = cachedBc.items;
    } else {
      const bcRows = await db
        .select({
          id: schema.broadcastNotes.id,
          channel: schema.broadcastNotes.channel,
          title: schema.broadcastNotes.title,
          body: schema.broadcastNotes.body,
          categoryTag: schema.broadcastNotes.categoryTag,
          publishedAt: schema.broadcastNotes.publishedAt,
          createdAt: schema.broadcastNotes.createdAt,
        })
        .from(schema.broadcastNotes)
        .where(
          and(
            eq(schema.broadcastNotes.examCycleId, cycle.id),
            eq(schema.broadcastNotes.status, "PUBLISHED"),
          ),
        )
        .orderBy(desc(schema.broadcastNotes.publishedAt))
        .limit(3);
      recentBroadcasts = bcRows.map((b) => ({
        id: b.id,
        channel: b.channel,
        title: b.title,
        body: b.body,
        categoryTag: b.categoryTag,
        publishedAt: (b.publishedAt ?? b.createdAt).toISOString(),
      }));
      broadcastCache.set(cycle.id, {
        items: recentBroadcasts,
        loadedAtMs: Date.now(),
      });
    }

    const categoryStats = Object.entries(snapshot.categoryAverages).map(
      ([category, avgRawScore]) => ({
        category,
        avgRawScore,
        candidateCount: snapshot.categoryCounts?.[category] ?? 0,
      }),
    );
    const genderStats = Object.entries(snapshot.genderAverages ?? {}).map(
      ([gender, avgRawScore]) => ({
        gender,
        avgRawScore,
        candidateCount: snapshot.genderCounts?.[gender] ?? 0,
      }),
    );

    c.header("Cache-Control", "private, no-store");
    c.header("X-Content-Type-Options", "nosniff");

    // Active answer-key question score diffs for this submission
    const questionDiffs = cycle.activeAnswerKeyReleaseId
      ? await db
          .select({
            questionId: schema.questionScoreDiffs.questionId,
            flipState: schema.questionScoreDiffs.flipState,
            tentativeStatus: schema.questionScoreDiffs.tentativeStatus,
            finalStatus: schema.questionScoreDiffs.finalStatus,
            scoreDelta: schema.questionScoreDiffs.scoreDelta,
          })
          .from(schema.questionScoreDiffs)
          .where(
            and(
              eq(
                schema.questionScoreDiffs.releaseId,
                cycle.activeAnswerKeyReleaseId,
              ),
              eq(schema.questionScoreDiffs.submissionId, submission.id),
            ),
          )
      : [];

    // Read cached wrong-question summary (never scan full shift rows on scorecard requests).
    const cachedObjections = await getCachedObjectionSummary(
      cycle.id,
      submission.shiftKey,
    );

    // Unstripped raw metadata strings from parsedPayload when available
    const payloadMeta = (
      submission.parsedPayload as { metadata?: Record<string, string> }
    )?.metadata;

    // Fetch pending and most-recently-resolved profile-change requests (no admin PII exposed).
    const [
      pendingChange,
      latestResolvedChange,
      priorChangesRow,
      hasPasscodeRow,
    ] = await Promise.all([
      db
        .select({
          id: schema.profileChangeRequests.id,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          reasonNote: schema.profileChangeRequests.reasonNote,
          createdAt: schema.profileChangeRequests.createdAt,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            eq(schema.profileChangeRequests.status, "PENDING"),
          ),
        )
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select({
          id: schema.profileChangeRequests.id,
          status: schema.profileChangeRequests.status,
          currentDetails: schema.profileChangeRequests.currentDetails,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          resolutionNote: schema.profileChangeRequests.resolutionNote,
          reviewedAt: schema.profileChangeRequests.reviewedAt,
          createdAt: schema.profileChangeRequests.createdAt,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            sql`${schema.profileChangeRequests.status} IN ('APPROVED', 'AUTO_APPROVED', 'REJECTED')`,
          ),
        )
        .orderBy(
          desc(
            sql`COALESCE(${schema.profileChangeRequests.reviewedAt}, ${schema.profileChangeRequests.createdAt})`,
          ),
        )
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(schema.profileChangeRequests)
        .where(
          and(
            eq(schema.profileChangeRequests.submissionId, submission.id),
            sql`${schema.profileChangeRequests.status} IN ('AUTO_APPROVED', 'APPROVED')`,
          ),
        )
        .then((r) => r[0] ?? null),
      db
        .select({
          hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, submission.id))
        .limit(1)
        .then((r) => r[0] ?? null),
    ]);

    return c.json({
      provisional: true,
      snapshotBuiltAt: snapshot.builtAt,
      minShiftSamplesForNorm: snapshot.minShiftSamplesForNorm,
      shiftSampleCount: snapshot.shiftCounts[submission.shiftKey] ?? 0,
      normScheduleSummary: computeNextScheduledRefreshLabel({
        mode: runtimeSettings.normScheduleMode,
        dailyRunTimeIst: runtimeSettings.normDailyRunTimeIst,
        intervalMs: runtimeSettings.aggregatorIntervalMs,
      }),
      flags: {
        chartsEnabled: runtimeSettings.chartsEnabled,
        championsEnabled: runtimeSettings.championsEnabled,
      },
      examCycle: cycle,
      submission: {
        submissionId: submission.id,
        shareToken: signShareToken(submission.id),
        isQuarantined: submission.isQuarantined,
        isVerified: submission.isVerified,
        isPartial: submission.isPartial,
        partialProgress: submission.partialProgress ?? null,
        parserProfileVersion: parserMeta.version,
        verticalCategory: submission.verticalCategory,
        horizontalCategory: submission.horizontalCategory,
        gender: submission.gender,
        regionCode: submission.regionCode ?? "",
        paperLanguage: submission.paperLanguage,
        shiftKey: submission.shiftKey,
        metadata: {
          candidateName: payloadMeta?.candidateName ?? submission.candidateName,
          rollNumber: payloadMeta?.rollNumber ?? submission.rollNumber,
          dob:
            payloadMeta?.dob ??
            submission.dob?.toISOString().slice(0, 10) ??
            "",
          examDate:
            payloadMeta?.examDate ??
            submission.examDate?.toISOString().slice(0, 10) ??
            "",
          examTime: payloadMeta?.examTime ?? submission.examTime ?? "",
          venue: payloadMeta?.venue ?? submission.venue ?? "",
          examSubject: payloadMeta?.examSubject ?? submission.examSubject ?? "",
        },
        score: {
          rawScore: latestSnap.rawScore,
          bonusMarks: latestSnap.bonusMarks,
          bonusIncludedInTotal: latestSnap.bonusIncludedInTotal,
          totalScore: latestSnap.rawScore,
          accuracyPct: latestSnap.accuracyPct,
          attemptedCount: latestSnap.attemptedCount,
          unattemptedCount: latestSnap.unattemptedCount,
          rightCount: latestSnap.rightCount,
          wrongCount: latestSnap.wrongCount,
        },
        normalizedScore: effectiveNormScore,
        primaryFormulaLabel: snapshot.primaryFormulaLabel ?? "Formula-1",
        secondaryNormalizedScores,
        scoreDiffFromPrevious: latestSnap.scoreDiffFromPrevious,
        snapshotStage: latestSnap.snapshotStage,
        rankMetrics: latestSnap.rankMetrics,
        subjectBreakdown: subjectBreakdownWithRanks,
        subjectLabels: parserMeta.subjectLabels,
      },
      ranks: computeRankSet(activeCurves, targetScoreStr),
      normalizedRanks: computeRankSet(snapshot.normCurves, effectiveNormScore),
      averages: {
        all: { avg: allAvg, delta: deltaOrNull(allAvg) },
        shift: { avg: shiftAvg, delta: deltaOrNull(shiftAvg) },
        category: { avg: catAvg, delta: deltaOrNull(catAvg) },
      },
      categoryStats,
      genderStats,
      subjectAverages: snapshot.subjectAverages,
      subjectAccuracyAverages: snapshot.subjectAccuracyAverages ?? {},
      seriousCandidateCount:
        snapshot.seriousCandidateCount ?? snapshot.totalVerified,
      seriousThresholdMarks: snapshot.seriousThresholdMarks ?? "0.00000",
      seriousFallbackUsed: Boolean(snapshot.seriousFallbackUsed),
      shifts: snapshot.shifts,
      histogram: {
        stepSize: snapshot.histogramBuckets.stepSize,
        totalCandidates: histTotalCandidates,
        buckets: histogramBuckets,
        byCategory: snapshot.histogramBuckets.byCategory,
        byCategoryGender: snapshot.histogramBuckets.byCategoryGender ?? {},
      },
      pendingProfileChangeRequest: pendingChange
        ? {
            id: pendingChange.id,
            requestedDetails: pendingChange.requestedDetails,
            reasonNote: pendingChange.reasonNote,
            createdAt: pendingChange.createdAt.toISOString(),
          }
        : null,
      latestResolvedProfileChange: latestResolvedChange
        ? {
            id: latestResolvedChange.id,
            status: latestResolvedChange.status as
              | "AUTO_APPROVED"
              | "APPROVED"
              | "REJECTED",
            currentDetails: latestResolvedChange.currentDetails,
            requestedDetails: latestResolvedChange.requestedDetails,
            resolutionNote: latestResolvedChange.resolutionNote,
            reviewedAt: (
              latestResolvedChange.reviewedAt ?? latestResolvedChange.createdAt
            ).toISOString(),
          }
        : null,
      usedProfileCorrections: priorChangesRow?.count ?? 0,
      hasPasscode: Boolean(hasPasscodeRow?.hasPasscode),
      questionDiffs,
      objections: cachedObjections?.items ?? [],
      vacancies,
      topRankers,
      topRankersTotal,
      recentBroadcasts,
      availableShifts: snapshot.availableShifts,
    });
  })
  .get("/leaderboard/:slugOrId", leaderboardRateLimiter, async (c) => {
    const slugOrId = c.req.param("slugOrId");
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const isUuid = uuidParamSchema.safeParse(slugOrId).success;
    let examCycleId = isUuid ? slugOrId : null;
    if (!examCycleId) {
      const cachedList = await loadPublicExamCyclesCached();
      const match = cachedList.find((item) => item.slug === slugOrId);
      examCycleId = match?.id ?? null;
    }
    if (!examCycleId) {
      return c.json({ error: "Exam cycle not found" }, 404);
    }

    const querySchema = z.object({
      page: z.coerce.number().int().min(1).max(10).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(25),
      category: z.enum(["ALL", "UR", "OBC", "EWS", "SC", "ST"]).default("ALL"),
      shift: z.string().max(120).default("ALL"),
      q: z.string().max(64).default(""),
      view: z.enum(["raw", "normalized"]).default("raw"),
      selfId: z.uuid().optional(),
    });
    const parsedQuery = querySchema.safeParse({
      page: c.req.query("page"),
      limit: c.req.query("limit"),
      category: c.req.query("category"),
      shift: c.req.query("shift"),
      q: c.req.query("q"),
      view: c.req.query("view"),
      selfId: c.req.query("selfId") || undefined,
    });
    if (!parsedQuery.success) {
      return c.json({ error: "Invalid leaderboard query parameters" }, 400);
    }
    const { page, limit, category, shift, q, view, selfId } = parsedQuery.data;

    const [snapshot, runtimeSettings] = await Promise.all([
      getOrLoadStatsSnapshot(examCycleId),
      getRuntimeSettings(),
    ]);

    if (!runtimeSettings.championsEnabled) {
      c.header("Cache-Control", "public, max-age=15");
      return c.json({
        rows: [],
        total: 0,
        page: 1,
        limit,
        totalPages: 0,
        hasNormalized: false,
        availableShifts: [],
        snapshotBuiltAt: snapshot.builtAt,
        paused: true,
      });
    }

    // Read strictly from in-memory snapshot.topRankers (hard-capped at 100 — zero DB queries!).
    const baseMasked = snapshot.topRankers.map((row) => {
      const isSelf = Boolean(selfId && row.submissionId === selfId);
      return {
        rank: row.rank,
        rollNumber: isSelf
          ? row.rollNumber
          : maskPublicRollNumber(row.rollNumber),
        candidateName: isSelf
          ? row.candidateName
          : maskPublicCandidateName(row.candidateName),
        shiftKey: row.shiftKey,
        verticalCategory: row.verticalCategory,
        horizontalCategory: row.horizontalCategory,
        gender: row.gender,
        regionCode: row.regionCode,
        paperLanguage: row.paperLanguage,
        rawScore: row.rawScore,
        normalizedScore: row.normalizedScore,
        isCurrentCandidate: isSelf,
      };
    });

    const hasNormalized = baseMasked.some((r) => r.normalizedScore !== null);
    const effectiveView =
      view === "normalized" && hasNormalized ? "normalized" : "raw";
    const availableShifts = [
      ...new Set(baseMasked.map((r) => r.shiftKey)),
    ].sort();

    const needle = q.trim().toLowerCase();
    let filtered = baseMasked.filter((row) => {
      if (category !== "ALL" && row.verticalCategory !== category) return false;
      if (shift !== "ALL" && row.shiftKey !== shift) return false;
      if (!needle) return true;
      return (
        row.candidateName.toLowerCase().includes(needle) ||
        row.shiftKey.toLowerCase().includes(needle) ||
        row.verticalCategory.toLowerCase().includes(needle)
      );
    });

    if (effectiveView === "normalized") {
      filtered = [...filtered].sort(
        (a, b) =>
          (Number(b.normalizedScore ?? b.rawScore) || 0) -
          (Number(a.normalizedScore ?? a.rawScore) || 0),
      );
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const rows = filtered.slice(start, start + limit).map((row, idx) => ({
      ...row,
      displayRank: start + idx + 1,
    }));

    c.header(
      "Cache-Control",
      selfId
        ? "private, max-age=15"
        : "public, max-age=30, stale-while-revalidate=60",
    );
    c.header("X-Content-Type-Options", "nosniff");
    return c.json({
      rows,
      total,
      page: safePage,
      limit,
      totalPages,
      hasNormalized,
      availableShifts,
      snapshotBuiltAt: snapshot.builtAt,
      paused: false,
    });
  })
  .get("/shared/:token", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const token = c.req.param("token");
    const summary = await buildSafeSharedSummary(token);
    if (!summary) {
      return c.json({ error: "Shared scorecard not found or invalid" }, 404);
    }
    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    c.header("X-Content-Type-Options", "nosniff");
    return c.json(summary);
  })
  .get("/compare", async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const rawTokens = (c.req.query("tokens") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const uniqueTokens = [...new Set(rawTokens)].slice(0, 4);
    if (uniqueTokens.length === 0) {
      return c.json({ error: "Provide at least one share token" }, 400);
    }

    const resolved = await Promise.all(
      uniqueTokens.map((t) => buildSafeSharedSummary(t)),
    );
    const participants = resolved.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );
    if (participants.length === 0) {
      return c.json({ error: "No valid shared scorecards found" }, 404);
    }

    const cycleId = participants[0]?.examCycle.id;
    const mismatch = participants.some((p) => p.examCycle.id !== cycleId);
    if (mismatch) {
      return c.json(
        { error: "All friends must be from the same exam cycle to compare." },
        400,
      );
    }

    const subjectOrder: string[] = [];
    for (const p of participants) {
      for (const s of p.subjects) {
        if (!subjectOrder.includes(s.subject)) {
          subjectOrder.push(s.subject);
        }
      }
    }

    c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    c.header("X-Content-Type-Options", "nosniff");
    return c.json({
      examCycle: participants[0]?.examCycle,
      participants,
      subjectOrder,
      subjectLabels: participants[0]?.subjectLabels ?? {},
      invalidCount: uniqueTokens.length - participants.length,
    });
  })
  .get("/latest-exams", async (c) => {
    const db = getDb();
    if (!db) return c.json({ error: "Database is not configured" }, 503);

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    let allItems = latestExamsCatalogCache.items;
    if (
      latestExamsCatalogCache.loadedAtMs === 0 ||
      nowMs - latestExamsCatalogCache.loadedAtMs > CATALOG_CACHE_TTL_MS
    ) {
      const [rows, cycleSlugMap] = await Promise.all([
        db
          .select()
          .from(schema.latestExams)
          .where(
            and(
              eq(schema.latestExams.status, "PUBLISHED"),
              or(
                isNull(schema.latestExams.expiresAt),
                gte(schema.latestExams.expiresAt, nowDate),
              ),
            ),
          )
          .orderBy(
            sql`${schema.latestExams.publishedAtSource} desc nulls last`,
            desc(schema.latestExams.createdAt),
          )
          .limit(200),
        getCycleSlugMap(),
      ]);
      allItems = rows.map((r) =>
        toLatestExamListItemDto(r, cycleSlugMap, nowMs),
      );
      latestExamsCatalogCache.items = allItems;
      latestExamsCatalogCache.loadedAtMs = nowMs;
    }

    const facetCounts = computeLatestExamsFacetCounts(allItems);

    const board = (c.req.query("board") ?? "").trim().toUpperCase();
    const lifecycle = (c.req.query("lifecycle") ?? "").trim().toUpperCase();
    const sort = (c.req.query("sort") ?? "NEWEST_PUBLISHED")
      .trim()
      .toUpperCase();
    const qualRaw = (c.req.query("qual") ?? "").trim().toUpperCase();
    const quals = qualRaw
      ? qualRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const fee = (c.req.query("fee") ?? "ALL").trim().toUpperCase();
    const ageParam = Number.parseInt(c.req.query("age") ?? "", 10);
    const ageFilter =
      Number.isFinite(ageParam) && ageParam >= 14 && ageParam <= 65
        ? ageParam
        : null;
    const minVacParam = Number.parseInt(c.req.query("minVacancies") ?? "", 10);
    const minVacancies =
      Number.isFinite(minVacParam) && minVacParam > 0 ? minVacParam : null;
    const state = (c.req.query("state") ?? "ALL").trim().toUpperCase();
    const hasExamDate = c.req.query("hasExamDate") === "1";
    const hasBreakdown = c.req.query("hasBreakdown") === "1";
    const liveOnly = c.req.query("liveOnly") === "1";
    const linkedOnly = c.req.query("linkedOnly") === "1";
    const recentlyUpdated = c.req.query("recentlyUpdated") === "1";
    const admitCardOnly = c.req.query("admitCard") === "1";
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    const limitParam = Number.parseInt(c.req.query("limit") ?? "120", 10);
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(200, limitParam))
      : 120;

    const filtered = allItems.filter((item) => {
      if (board && board !== "ALL") {
        const bodyUpper = item.examBody.toUpperCase();
        if (board === "BANKING") {
          if (!/IBPS|SBI|RBI|LIC|BANK|INSURANCE/.test(bodyUpper)) return false;
        } else if (board === "PSC") {
          if (
            !/UPSC|UPPSC|MPPSC|BPSC|RPSC|HPPSC|APSC|TNPSC|KPSC|UKPSC|JKPSC|HSSC|UPSSSC|UPESSC|HIGH_COURT/.test(
              bodyUpper,
            )
          ) {
            return false;
          }
        } else if (board === "DEFENCE") {
          if (!/DEFENCE|AIRFORCE|NAVY|ARMY|ESIC|DRDO|PSU/.test(bodyUpper)) {
            return false;
          }
        } else if (board === "STATE") {
          if (
            /SSC|RRB|RAILWAY|IBPS|SBI|RBI|LIC|BANK|INSURANCE|UPSC|NTA|DEFENCE|PSU/.test(
              bodyUpper,
            )
          ) {
            return false;
          }
        } else if (bodyUpper !== board) {
          return false;
        }
      }
      if (lifecycle && lifecycle !== "ALL" && item.lifecycle !== lifecycle) {
        return false;
      }
      if (quals.length > 0) {
        if (!quals.some((req) => item.qualifications.includes(req as never))) {
          return false;
        }
      }
      if (fee && fee !== "ALL") {
        if (fee === "FREE" && !item.hasZeroFee) return false;
        if (fee === "FEMALE_FREE" && !item.femaleExempt && !item.hasZeroFee) {
          return false;
        }
        if (
          fee === "LTE_100" &&
          !(
            item.hasZeroFee ||
            (item.feeGeneralInr !== null && item.feeGeneralInr <= 100)
          )
        ) {
          return false;
        }
        if (
          fee === "LTE_500" &&
          !(
            item.hasZeroFee ||
            (item.feeGeneralInr !== null && item.feeGeneralInr <= 500)
          )
        ) {
          return false;
        }
      }
      if (ageFilter !== null) {
        if (item.minAgeYears === null && item.maxAgeYears === null) {
          return false;
        }
        if (item.minAgeYears !== null && ageFilter < item.minAgeYears) {
          return false;
        }
        if (item.maxAgeYears !== null && ageFilter > item.maxAgeYears) {
          return false;
        }
      }
      if (minVacancies !== null) {
        if ((item.totalVacancies ?? 0) < minVacancies) return false;
      }
      if (state && state !== "ALL") {
        if (!item.stateTags.includes(state)) return false;
      }
      if (hasExamDate && !item.hasExamDate) return false;
      if (hasBreakdown && !item.hasBreakdown) return false;
      if (liveOnly && !item.hasLiveApplyLink) return false;
      if (linkedOnly && !item.linkedExamCycleSlug) return false;
      if (recentlyUpdated && !item.isRecentlyUpdated) return false;
      if (
        admitCardOnly &&
        !(
          item.admitCard &&
          (item.admitCard.status === "LIVE_LINK" ||
            item.admitCard.status === "DATED" ||
            item.admitCard.status === "RELATIVE")
        )
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${item.title} ${item.examBody} ${item.advertisementNo ?? ""} ${item.updateNote ?? ""} ${item.qualifications.join(" ")} ${item.stateTags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sort === "CLOSING_SOONEST") {
        const aClosed = a.lifecycle === "CLOSED" ? 1 : 0;
        const bClosed = b.lifecycle === "CLOSED" ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        const ad = a.lastDateApply ?? "9999-12-31";
        const bd = b.lastDateApply ?? "9999-12-31";
        return ad.localeCompare(bd);
      }
      if (sort === "MOST_VACANCIES") {
        return (b.totalVacancies ?? -1) - (a.totalVacancies ?? -1);
      }
      if (sort === "RECENTLY_UPDATED") {
        const am = Date.parse(
          a.lastSourceUpdateAt ?? a.publishedAtSource ?? a.createdAt,
        );
        const bm = Date.parse(
          b.lastSourceUpdateAt ?? b.publishedAtSource ?? b.createdAt,
        );
        return bm - am;
      }
      if (sort === "EXAM_DATE_SOONEST") {
        const ad = a.examDateIso ?? "9999-12-31";
        const bd = b.examDateIso ?? "9999-12-31";
        return ad.localeCompare(bd);
      }
      // Default: strict NEWEST_PUBLISHED (latest -> oldest).
      const am = Date.parse(a.publishedAtSource ?? a.createdAt);
      const bm = Date.parse(b.publishedAtSource ?? b.createdAt);
      return bm - am;
    });

    c.header("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    return c.json({
      items: sorted.slice(0, limit),
      total: sorted.length,
      catalogTotal: allItems.length,
      facetCounts,
    });
  })
  .get("/latest-exams/:slug", async (c) => {
    const slug = c.req.param("slug");
    const result = await getOrLoadLatestExamDetailBySlug(slug);
    if (!result) return c.json({ error: "Latest exam not found" }, 404);

    c.header("ETag", result.etag);
    c.header(
      "Cache-Control",
      "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    );
    const ifNoneMatch = c.req.header("if-none-match");
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      return c.body(null, 304);
    }
    return c.json({
      item: { ...result.item, sourceUrl: "" },
      related: result.related,
    });
  });
