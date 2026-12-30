import {
  computeLatestExamLifecycle,
  extractAdmitCardInfo,
  extractResultInfo,
  type LatestExamDetailDto,
  type LatestExamListItemDto,
  type LatestExamStatus,
  type LatestExamsFacetCountsDto,
  type LatestExamsKpiCountsDto,
} from "@repo/shared";
import { and, desc, eq, getDb, schema } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  publishCacheInvalidation,
  storage,
} from "../../lib/storage/cache";
import { sha256Hex } from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import {
  DETAIL_CACHE_TTL_MS,
  DETAIL_NEGATIVE_CACHE_TTL_MS,
  EXPIRING_SOON_WINDOW_MS,
  getCycleSlugMap,
  getLatestExamSettings,
  type LatestExamRow,
  RECENT_UPDATE_WINDOW_MS,
} from "./settings";
import { ingestLatestExamDetailUrl } from "./sync";

export interface CachedLatestExamDetailEntry {
  notFound?: boolean;
  item?: LatestExamDetailDto;
  related?: LatestExamListItemDto[];
  etag?: string;
  expiresAtMs: number;
}

const inFlightDetailFetches = new Map<
  string,
  Promise<{
    item: LatestExamDetailDto;
    related: LatestExamListItemDto[];
    etag: string;
  } | null>
>();

export function toLatestExamListItemDto(
  row: LatestExamRow,
  cycleSlugMap?: Map<string, string>,
  nowMs: number = Date.now(),
): LatestExamListItemDto {
  const status: LatestExamStatus =
    row.status === "DRAFT" || row.status === "HIDDEN"
      ? row.status
      : "PUBLISHED";
  const lastUpdateMs = row.lastSourceUpdateAt?.getTime() ?? 0;
  const isRecentlyUpdated =
    Boolean(row.updateNote) &&
    !isNoiseUpdateNote(row.updateNote) &&
    lastUpdateMs > 0 &&
    nowMs - lastUpdateMs <= RECENT_UPDATE_WINDOW_MS;
  const isExpiringSoon = Boolean(
    row.expiresAt &&
      row.expiresAt.getTime() >= nowMs &&
      row.expiresAt.getTime() - nowMs <= EXPIRING_SOON_WINDOW_MS,
  );

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    examBody: row.examBody,
    advertisementNo: row.advertisementNo,
    totalVacancies: row.totalVacancies,
    applicationBeginAt: row.applicationBeginAt,
    lastDateApply: row.lastDateApply,
    examDateIso: row.examDateIso,
    publishedAtSource: row.publishedAtSource
      ? row.publishedAtSource.toISOString()
      : null,
    lastSourceUpdateAt: row.lastSourceUpdateAt
      ? row.lastSourceUpdateAt.toISOString()
      : null,
    updateNote: isNoiseUpdateNote(row.updateNote)
      ? null
      : (row.updateNote ?? null),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    detailLoaded: row.detailLoaded,
    qualifications: row.qualifications ?? [],
    minAgeYears: row.minAgeYears ?? null,
    maxAgeYears: row.maxAgeYears ?? null,
    feeGeneralInr: row.feeGeneralInr ?? null,
    hasZeroFee: Boolean(row.hasZeroFee),
    femaleExempt: Boolean(row.femaleExempt),
    stateTags: row.stateTags ?? [],
    hasExamDate: Boolean(row.examDateIso),
    hasBreakdown:
      (row.extraTables?.length ?? 0) > 0 ||
      (row.categoryVacancies?.length ?? 0) > 0,
    hasLiveApplyLink: (row.officialLinks ?? []).some(
      (l) => l.kind === "APPLY" && Boolean(l.url),
    ),
    admitCard: extractAdmitCardInfo({
      importantDates: row.importantDates ?? [],
      officialLinks: row.officialLinks ?? [],
    }),
    resultInfo: extractResultInfo({
      importantDates: row.importantDates ?? [],
      officialLinks: row.officialLinks ?? [],
    }),
    isRecentlyUpdated,
    isExpiringSoon,
    lifecycle: computeLatestExamLifecycle(
      row.applicationBeginAt,
      row.lastDateApply,
      nowMs,
    ),
    status,
    linkedExamCycleId: row.linkedExamCycleId,
    linkedExamCycleSlug: row.linkedExamCycleId
      ? (cycleSlugMap?.get(row.linkedExamCycleId) ?? null)
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toLatestExamDetailDto(
  row: LatestExamRow,
  cycleSlugMap?: Map<string, string>,
  nowMs: number = Date.now(),
): LatestExamDetailDto {
  return {
    ...toLatestExamListItemDto(row, cycleSlugMap, nowMs),
    sourceUrl: row.sourceUrl,
    rawTitle: row.rawTitle,
    shortSummary: row.shortSummary,
    importantDates: row.importantDates,
    applicationFees: row.applicationFees,
    ageLimit: row.ageLimit,
    vacancyRows: row.vacancyRows,
    categoryVacancies: row.categoryVacancies,
    extraTables: row.extraTables,
    faqs: row.faqs,
    officialLinks: row.officialLinks,
    detailFetchedAt: row.detailFetchedAt
      ? row.detailFetchedAt.toISOString()
      : null,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computeLatestExamsKpis(
  items: LatestExamListItemDto[],
): LatestExamsKpiCountsDto {
  const counts: LatestExamsKpiCountsDto = {
    total: items.length,
    published: 0,
    draft: 0,
    hidden: 0,
    open: 0,
    upcoming: 0,
    closingSoon: 0,
    closed: 0,
    updatedRecently: 0,
    expiringSoon: 0,
  };
  for (const item of items) {
    if (item.status === "PUBLISHED") counts.published++;
    else if (item.status === "DRAFT") counts.draft++;
    else counts.hidden++;

    if (item.lifecycle === "OPEN") counts.open++;
    else if (item.lifecycle === "UPCOMING") counts.upcoming++;
    else if (item.lifecycle === "CLOSING_SOON") counts.closingSoon++;
    else counts.closed++;

    if (item.isRecentlyUpdated) counts.updatedRecently++;
    if (item.isExpiringSoon) counts.expiringSoon++;
  }
  return counts;
}

export function computeLatestExamsFacetCounts(
  items: LatestExamListItemDto[],
): LatestExamsFacetCountsDto {
  const qualifications: Record<string, number> = {};
  const states: Record<string, number> = {};
  let freeCount = 0;
  let femaleFreeCount = 0;
  let examDateCount = 0;
  let breakdownCount = 0;
  let liveApplyCount = 0;
  let linkedCalculatorCount = 0;
  let detailLoadedCount = 0;
  let recentlyUpdatedCount = 0;
  let admitCardReadyCount = 0;

  for (const item of items) {
    for (const q of item.qualifications) {
      qualifications[q] = (qualifications[q] ?? 0) + 1;
    }
    for (const st of item.stateTags) {
      states[st] = (states[st] ?? 0) + 1;
    }
    if (item.hasZeroFee) freeCount++;
    if (item.femaleExempt) femaleFreeCount++;
    if (item.hasExamDate) examDateCount++;
    if (item.hasBreakdown) breakdownCount++;
    if (item.hasLiveApplyLink) liveApplyCount++;
    if (item.linkedExamCycleSlug) linkedCalculatorCount++;
    if (item.detailLoaded) detailLoadedCount++;
    if (item.isRecentlyUpdated) recentlyUpdatedCount++;
    if (
      item.admitCard &&
      (item.admitCard.status === "LIVE_LINK" ||
        item.admitCard.status === "DATED" ||
        item.admitCard.status === "RELATIVE")
    ) {
      admitCardReadyCount++;
    }
  }

  return {
    qualifications,
    states,
    freeCount,
    femaleFreeCount,
    examDateCount,
    breakdownCount,
    liveApplyCount,
    linkedCalculatorCount,
    detailLoadedCount,
    recentlyUpdatedCount,
    admitCardReadyCount,
  };
}

export function isNoiseUpdateNote(note: string | null | undefined): boolean {
  if (!note) return true;
  return /breakdown\s+tables\s+added|refreshed\s+from\s+source/i.test(note);
}

function computeDetailEtag(row: LatestExamRow): string {
  const seed = `${row.id}:${row.contentSha256 ?? row.updatedAt.toISOString()}:${row.detailLoaded ? "1" : "0"}`;
  return `W/"${sha256Hex(seed).slice(0, 16)}"`;
}

async function computeRelatedForRow(
  target: LatestExamRow,
  cycleSlugMap: Map<string, string>,
): Promise<LatestExamListItemDto[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select()
    .from(schema.latestExams)
    .where(eq(schema.latestExams.status, "PUBLISHED"))
    .orderBy(desc(schema.latestExams.publishedAtSource))
    .limit(100);

  const targetQuals = new Set(target.qualifications ?? []);
  const targetStates = new Set(
    (target.stateTags ?? []).filter((s) => s !== "ALL_INDIA"),
  );
  const scored = rows
    .filter((r) => r.id !== target.id)
    .map((r) => {
      let score = 0;
      if (r.examBody === target.examBody && target.examBody !== "OTHER") {
        score += 6;
      }
      // Strongly boost same-state relevance (e.g. UP school notices -> UP school/education notices).
      for (const st of r.stateTags ?? []) {
        if (st !== "ALL_INDIA" && targetStates.has(st)) {
          score += 5;
        }
      }
      // Boost matching teaching/medical/ITI specializations.
      for (const q of r.qualifications ?? []) {
        if (targetQuals.has(q)) {
          score += q === "TEACHING" || q === "MEDICAL" || q === "ITI" ? 3 : 1;
        }
      }
      const lc = computeLatestExamLifecycle(
        r.applicationBeginAt,
        r.lastDateApply,
      );
      if (lc === "OPEN" || lc === "CLOSING_SOON") score += 2;
      if (lc === "CLOSED") score -= 3;
      return { row: r, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  return scored.map((s) => toLatestExamListItemDto(s.row, cycleSlugMap));
}

/**
 * Multi-tier cached + single-flight lazy detail loader:
 * 1) Checks unstorage (Redis L2 / LRU L1) first -> instant ~1ms hit!
 * 2) On miss, loads DB row. If `detail_loaded === false`, fetches upstream once
 *    (single-flight deduplicated across concurrent viewers), saves to Postgres,
 *    and caches in unstorage so every subsequent student sees instant results.
 */
export async function getOrLoadLatestExamDetailBySlug(slug: string): Promise<{
  item: LatestExamDetailDto;
  related: LatestExamListItemDto[];
  etag: string;
} | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;

  const key = cacheKeys.latestExamDetail(cleanSlug);
  const nowMs = Date.now();
  const cached = (await storage.getItem(
    key,
  )) as CachedLatestExamDetailEntry | null;
  if (cached && cached.expiresAtMs > nowMs) {
    if (cached.notFound) return null;
    if (cached.item && cached.etag) {
      return {
        item: cached.item,
        related: cached.related ?? [],
        etag: cached.etag,
      };
    }
  }

  const inflight = inFlightDetailFetches.get(cleanSlug);
  if (inflight) return inflight;

  const loader = (async () => {
    const db = getDb();
    if (!db) return null;

    const [row] = await db
      .select()
      .from(schema.latestExams)
      .where(
        and(
          eq(schema.latestExams.slug, cleanSlug),
          eq(schema.latestExams.status, "PUBLISHED"),
        ),
      )
      .limit(1);

    if (!row) {
      await storage.setItem(key, {
        notFound: true,
        expiresAtMs: Date.now() + DETAIL_NEGATIVE_CACHE_TTL_MS,
      } satisfies CachedLatestExamDetailEntry);
      return null;
    }

    let finalRow = row;
    let shortCache = false;
    if (!row.detailLoaded) {
      const settings = await getLatestExamSettings();
      const res = await ingestLatestExamDetailUrl({
        url: row.sourceUrl,
        fallbackTitle: row.rawTitle,
        fallbackPublishedAt: row.publishedAtSource,
        refreshIfExists: true,
        existingRow: row,
        postExamGraceDays: settings.postExamGraceDays,
        awaitingExamGraceDays: settings.awaitingExamGraceDays,
      });
      if (res.row) {
        finalRow = res.row;
      }
      if (!finalRow.detailLoaded) {
        // Upstream transiently failed/blocked — return card summary gracefully with short cache.
        shortCache = true;
        logger.warn(
          { slug: cleanSlug, outcome: res.outcome, reason: res.reason },
          "Lazy detail fetch failed; serving card summary temporarily",
        );
      } else {
        // Invalidate catalog cache so updated facets/badges appear immediately.
        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          "latest-exams",
        );
      }
    }

    const cycleSlugMap = await getCycleSlugMap();
    const item = toLatestExamDetailDto(finalRow, cycleSlugMap);
    const related = await computeRelatedForRow(finalRow, cycleSlugMap);
    const etag = computeDetailEtag(finalRow);

    await storage.setItem(key, {
      item,
      related,
      etag,
      expiresAtMs: Date.now() + (shortCache ? 30_000 : DETAIL_CACHE_TTL_MS),
    } satisfies CachedLatestExamDetailEntry);

    return { item, related, etag };
  })().finally(() => {
    inFlightDetailFetches.delete(cleanSlug);
  });

  inFlightDetailFetches.set(cleanSlug, loader);
  return loader;
}
