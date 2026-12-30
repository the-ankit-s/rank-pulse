import { resolveSubjectDisplayLabels } from "@repo/shared";
import { getOrLoadStatsSnapshot } from "../../analytics/aggregator/snapshot-cache";
import type { toLatestExamListItemDto } from "../../discovery/latest-exams/queries";
import { desc, eq, getDb, schema, sql } from "../../lib/infra/db";
import { registerAnalyticsInvalidationHook } from "../../lib/storage/cache";

export const broadcastCache = new Map<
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

export async function getCachedCycleMeta(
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

export async function getCachedParserMeta(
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

export const latestExamsCatalogCache: {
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

export const CATALOG_CACHE_TTL_MS = 60_000;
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

export async function loadPublicExamCyclesCached(): Promise<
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
