import {
  computeLatestExamExpiresAt,
  computeLatestExamLifecycle,
  extractAdmitCardInfo,
  extractLatestExamFilterFacets,
  extractResultInfo,
  formatReadableNoticeDate,
  type LatestExamDetailDto,
  type LatestExamListItemDto,
  type LatestExamScanMode,
  type LatestExamStatus,
  type LatestExamsFacetCountsDto,
  type LatestExamsKpiCountsDto,
  type LatestExamsScanStatusDto,
  type LatestExamsSettingsDto,
} from "@repo/shared";
import { sha256Hex } from "../lib/storage/capture-storage";
import { and, desc, eq, getDb, isNull, lte, schema } from "../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  publishCacheInvalidation,
  registerAnalyticsInvalidationHook,
  storage,
} from "../lib/storage/cache";
import { logger } from "../logger";
import { buildCanonicalExamKey, slugifyExamTitle } from "./classifier";
import {
  classifyNoticeBoard,
  cleanJobHeadline,
  isLatestJobTitle,
  parseLatestJobDetailHtml,
  parseLatestJobListingHtml,
} from "./latest-exam-parser";
import { fetchPublicHtml, parseSarkariRssAllItems } from "./sources";

const RUNTIME_SETTINGS_ID = 1;
const RECENT_UPDATE_WINDOW_MS = 72 * 3_600_000;
const EXPIRING_SOON_WINDOW_MS = 7 * 86_400_000;
const RECHECK_PLACEHOLDER_INTERVAL_MS = 24 * 3_600_000;
const PURGE_INTERVAL_MS = 6 * 3_600_000;
const POLITE_DELAY_MS = 750;
const DETAIL_CACHE_TTL_MS = 10 * 60_000;
const DETAIL_NEGATIVE_CACHE_TTL_MS = 60_000;
const CYCLE_SLUG_MAP_TTL_MS = 60_000;

export type LatestExamRow = typeof schema.latestExams.$inferSelect;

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

let cachedCycleSlugMap: {
  map: Map<string, string>;
  loadedAtMs: number;
} | null = null;

registerAnalyticsInvalidationHook(() => {
  cachedCycleSlugMap = null;
});

let lastAutoPurgeCheckMs = 0;
let activeScanAbort: AbortController | null = null;
let activeScanPromise: Promise<void> | null = null;
let scanStatus: LatestExamsScanStatusDto = {
  state: "IDLE",
  mode: null,
  total: 0,
  processed: 0,
  inserted: 0,
  updated: 0,
  skipped: 0,
  errors: [],
  startedAt: null,
  finishedAt: null,
  lastMessage: null,
};

export function getLatestExamsScanStatus(): LatestExamsScanStatusDto {
  return { ...scanStatus, errors: [...scanStatus.errors] };
}

export function stopLatestExamsScan(): LatestExamsScanStatusDto {
  if (scanStatus.state === "RUNNING" && activeScanAbort) {
    scanStatus.state = "STOPPING";
    scanStatus.lastMessage = "Stopping politely after current request...";
    activeScanAbort.abort();
  }
  return getLatestExamsScanStatus();
}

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

export async function getLatestExamSettings(): Promise<LatestExamsSettingsDto> {
  const db = getDb();
  if (!db) {
    return {
      enabled: false,
      autoPublish: true,
      supportedOnly: false,
      listingUrl: "https://www.sarkariresult.com/latestjob/",
      topListSyncEnabled: true,
      topListIntervalHours: 6,
      postExamGraceDays: 15,
      awaitingExamGraceDays: 120,
      backfillClosedWindowDays: 60,
      keepLinkedCycles: true,
      lastListSyncAt: null,
      lastPurgeAt: null,
      lastPurgeCount: 0,
    };
  }
  const [row] = await db
    .select({
      enabled: schema.runtimeSettings.latestExamsEnabled,
      autoPublish: schema.runtimeSettings.latestExamsAutoPublish,
      supportedOnly: schema.runtimeSettings.latestExamsSupportedOnly,
      listingUrl: schema.runtimeSettings.latestExamsListingUrl,
      topListSyncEnabled: schema.runtimeSettings.latestExamsTopListSyncEnabled,
      topListIntervalHours:
        schema.runtimeSettings.latestExamsTopListIntervalHours,
      postExamGraceDays: schema.runtimeSettings.latestExamsPostExamGraceDays,
      awaitingExamGraceDays:
        schema.runtimeSettings.latestExamsAwaitingExamGraceDays,
      backfillClosedWindowDays:
        schema.runtimeSettings.latestExamsBackfillClosedWindowDays,
      keepLinkedCycles: schema.runtimeSettings.latestExamsKeepLinkedCycles,
      lastListSyncAt: schema.runtimeSettings.latestExamsLastListSyncAt,
      lastPurgeAt: schema.runtimeSettings.latestExamsLastPurgeAt,
      lastPurgeCount: schema.runtimeSettings.latestExamsLastPurgeCount,
    })
    .from(schema.runtimeSettings)
    .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
    .limit(1);

  return {
    enabled: row?.enabled ?? false,
    autoPublish: row?.autoPublish ?? true,
    supportedOnly: row?.supportedOnly ?? false,
    listingUrl: row?.listingUrl ?? "https://www.sarkariresult.com/latestjob/",
    topListSyncEnabled: row?.topListSyncEnabled ?? true,
    topListIntervalHours: row?.topListIntervalHours ?? 6,
    postExamGraceDays: row?.postExamGraceDays ?? 15,
    awaitingExamGraceDays: row?.awaitingExamGraceDays ?? 120,
    backfillClosedWindowDays: row?.backfillClosedWindowDays ?? 60,
    keepLinkedCycles: row?.keepLinkedCycles ?? true,
    lastListSyncAt: row?.lastListSyncAt
      ? row.lastListSyncAt.toISOString()
      : null,
    lastPurgeAt: row?.lastPurgeAt ? row.lastPurgeAt.toISOString() : null,
    lastPurgeCount: row?.lastPurgeCount ?? 0,
  };
}

function rowHasPendingPlaceholders(row: LatestExamRow): boolean {
  if (!row.detailLoaded) return false;
  if (!row.examDateIso) return true;
  if (row.officialLinks.some((l) => !l.url && Boolean(l.statusText))) {
    return true;
  }
  return row.extraTables.length === 0 && row.categoryVacancies.length === 0;
}

export function isNoiseUpdateNote(note: string | null | undefined): boolean {
  if (!note) return true;
  return /breakdown\s+tables\s+added|refreshed\s+from\s+source/i.test(note);
}

/**
 * Evaluates whether an upstream refresh contains a material, student-facing change.
 * Cosmetic/HTML/table-only diffs return `isMaterial: false` so they never push
 * or spam "Updated" badges.
 */
export function buildUpdateNote(
  before: Pick<
    LatestExamRow,
    | "examDateIso"
    | "lastDateApply"
    | "applicationBeginAt"
    | "totalVacancies"
    | "officialLinks"
  > & { importantDates?: LatestExamRow["importantDates"] },
  after: {
    examDateIso: string | null;
    lastDateApply: string | null;
    applicationBeginAt?: string | null;
    totalVacancies: number | null;
    officialLinks: LatestExamRow["officialLinks"];
    importantDates?: LatestExamRow["importantDates"];
  },
): { note: string | null; isMaterial: boolean } {
  const changes: string[] = [];
  if (!before.examDateIso && after.examDateIso) {
    changes.push(
      `Exam date announced: ${formatReadableNoticeDate(after.examDateIso)}`,
    );
  } else if (
    before.examDateIso &&
    after.examDateIso &&
    before.examDateIso !== after.examDateIso
  ) {
    changes.push(
      `Exam date updated: ${formatReadableNoticeDate(after.examDateIso)}`,
    );
  }

  if (
    before.lastDateApply &&
    after.lastDateApply &&
    after.lastDateApply > before.lastDateApply
  ) {
    changes.push(
      `Last date extended to ${formatReadableNoticeDate(after.lastDateApply)}`,
    );
  } else if (
    before.lastDateApply &&
    after.lastDateApply &&
    before.lastDateApply !== after.lastDateApply
  ) {
    changes.push(
      `Last date updated to ${formatReadableNoticeDate(after.lastDateApply)}`,
    );
  }

  if (
    after.applicationBeginAt &&
    before.applicationBeginAt &&
    before.applicationBeginAt !== after.applicationBeginAt
  ) {
    changes.push(
      `Start date updated to ${formatReadableNoticeDate(after.applicationBeginAt)}`,
    );
  }

  const prevApplyLive = before.officialLinks.some(
    (l) => l.kind === "APPLY" && Boolean(l.url),
  );
  const nextApplyLive = after.officialLinks.some(
    (l) => l.kind === "APPLY" && Boolean(l.url),
  );
  if (!prevApplyLive && nextApplyLive) {
    changes.push("Apply link is now active");
  }

  const prevNotifLive = before.officialLinks.some(
    (l) => l.kind === "NOTIFICATION" && Boolean(l.url),
  );
  const nextNotifLive = after.officialLinks.some(
    (l) => l.kind === "NOTIFICATION" && Boolean(l.url),
  );
  if (!prevNotifLive && nextNotifLive) {
    changes.push("Official notification PDF live");
  }

  const prevAdmit = extractAdmitCardInfo({
    importantDates: before.importantDates ?? [],
    officialLinks: before.officialLinks,
  });
  const nextAdmit = extractAdmitCardInfo({
    importantDates: after.importantDates ?? [],
    officialLinks: after.officialLinks,
  });
  if (prevAdmit.status !== "LIVE_LINK" && nextAdmit.status === "LIVE_LINK") {
    changes.push("Admit card link is now live");
  } else if (
    nextAdmit.status === "DATED" &&
    nextAdmit.isoDate &&
    nextAdmit.isoDate !== prevAdmit.isoDate
  ) {
    changes.push(`Admit card: ${nextAdmit.displayDate}`);
  }

  if (
    after.totalVacancies !== null &&
    before.totalVacancies !== after.totalVacancies
  ) {
    changes.push(
      `Vacancies updated: ${after.totalVacancies.toLocaleString("en-IN")}`,
    );
  }

  if (changes.length === 0) {
    return { note: null, isMaterial: false };
  }
  return { note: changes.slice(0, 2).join(" · "), isMaterial: true };
}

async function ensureUniqueSlug(baseSlug: string): Promise<string> {
  const db = getDb();
  if (!db) return baseSlug;
  const candidate = baseSlug.slice(0, 75) || "latest-exam";
  const [existing] = await db
    .select({ id: schema.latestExams.id })
    .from(schema.latestExams)
    .where(eq(schema.latestExams.slug, candidate))
    .limit(1);
  if (!existing) return candidate;
  const suffix = sha256Hex(`${candidate}-${Date.now()}`).slice(0, 6);
  return `${candidate.slice(0, 68)}-${suffix}`;
}

function extractHeadlineVacancies(title: string): number | null {
  const m = /(?:for|total)\s*:?\s*([\d,]{1,7})\s*posts?/i.exec(title);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1].replace(/,/g, ""), 10);
  return Number.isFinite(val) && val > 0 && val <= 5_000_000 ? val : null;
}

/**
 * Lightweight card-only upsert used by sync jobs (lazy fetch mode):
 * stores only compact card metadata (`detail_loaded: false`) with zero upstream detail fetches.
 */
export async function upsertLatestExamCardOnly(params: {
  url: string;
  rawTitle: string;
  lastDateApply: string | null;
  publishedAtSource: Date | null;
  autoPublish?: boolean;
  supportedOnly?: boolean;
  awaitingExamGraceDays?: number;
}): Promise<{
  outcome: "INSERTED" | "SKIPPED_EXISTING" | "SKIPPED_FILTER";
  row?: LatestExamRow;
}> {
  const db = getDb();
  if (!db) return { outcome: "SKIPPED_FILTER" };

  const cleanUrl = params.url.trim();
  const urlHash = sha256Hex(cleanUrl);
  const [existing] = await db
    .select()
    .from(schema.latestExams)
    .where(eq(schema.latestExams.sourceUrlSha256, urlHash))
    .limit(1);
  if (existing) {
    return { outcome: "SKIPPED_EXISTING", row: existing };
  }

  const title = cleanJobHeadline(params.rawTitle);
  const examBody = classifyNoticeBoard(title, []);
  if (params.supportedOnly && examBody === "OTHER") {
    return { outcome: "SKIPPED_FILTER" };
  }

  const facets = extractLatestExamFilterFacets({ title, examBody });
  const baseSlug = slugifyExamTitle(title)
    .slice(0, 75)
    .replace(/^-+|-+$/g, "");
  const uniqueSlug = await ensureUniqueSlug(baseSlug || "latest-exam");
  const now = new Date();
  const expiresAt = computeLatestExamExpiresAt({
    lastDateApply: params.lastDateApply,
    publishedAtSource: params.publishedAtSource ?? now,
    awaitingExamGraceDays: params.awaitingExamGraceDays,
    nowMs: now.getTime(),
  });
  const status: LatestExamStatus =
    params.autoPublish === false ? "DRAFT" : "PUBLISHED";

  const [inserted] = await db
    .insert(schema.latestExams)
    .values({
      slug: uniqueSlug,
      sourceUrl: cleanUrl,
      sourceUrlSha256: urlHash,
      canonicalExamKey: buildCanonicalExamKey(title),
      title,
      rawTitle: params.rawTitle.slice(0, 240),
      examBody,
      totalVacancies: extractHeadlineVacancies(params.rawTitle),
      lastDateApply: params.lastDateApply,
      publishedAtSource: params.publishedAtSource ?? now,
      lastSourceUpdateAt: null,
      expiresAt,
      detailLoaded: false,
      detailFetchedAt: null,
      qualifications: facets.qualifications,
      minAgeYears: null,
      maxAgeYears: null,
      feeGeneralInr: null,
      hasZeroFee: false,
      femaleExempt: false,
      stateTags: facets.stateTags,
      status,
    })
    .onConflictDoNothing()
    .returning();

  if (!inserted) return { outcome: "SKIPPED_EXISTING" };
  return { outcome: "INSERTED", row: inserted };
}

export async function ingestLatestExamDetailUrl(params: {
  url: string;
  fallbackTitle?: string;
  fallbackPublishedAt?: Date | null;
  autoPublish?: boolean;
  supportedOnly?: boolean;
  refreshIfExists?: boolean;
  existingRow?: LatestExamRow;
  postExamGraceDays?: number;
  awaitingExamGraceDays?: number;
  signal?: AbortSignal;
}): Promise<{
  outcome:
    | "INSERTED"
    | "UPDATED"
    | "UNCHANGED"
    | "SKIPPED_EXISTING"
    | "SKIPPED_FILTER"
    | "BLOCKED"
    | "ERROR";
  row?: LatestExamRow;
  updateNote?: string;
  reason?: string;
}> {
  const db = getDb();
  if (!db) return { outcome: "ERROR", reason: "Database unavailable" };

  const cleanUrl = params.url.trim();
  const urlHash = sha256Hex(cleanUrl);
  const existing =
    params.existingRow ??
    (
      await db
        .select()
        .from(schema.latestExams)
        .where(eq(schema.latestExams.sourceUrlSha256, urlHash))
        .limit(1)
    )[0];

  if (existing && !params.refreshIfExists) {
    return { outcome: "SKIPPED_EXISTING", row: existing };
  }

  const fetched = await fetchPublicHtml(cleanUrl, { signal: params.signal });
  if (fetched.kind === "BLOCKED") {
    return { outcome: "BLOCKED", reason: fetched.reason };
  }
  if (fetched.kind !== "OK") {
    return {
      outcome: "ERROR",
      reason: fetched.kind === "NOT_MODIFIED" ? "Not modified" : fetched.reason,
    };
  }

  const parsed = parseLatestJobDetailHtml(
    fetched.items,
    cleanUrl,
    params.fallbackTitle ?? existing?.rawTitle,
    params.fallbackPublishedAt ?? existing?.publishedAtSource,
  );
  const facets = extractLatestExamFilterFacets({
    title: parsed.title,
    examBody: parsed.examBody,
    vacancyRows: parsed.vacancyRows,
    applicationFees: parsed.applicationFees,
    ageLimit: parsed.ageLimit,
    extraTables: parsed.extraTables,
  });

  const now = new Date();
  const expiresAt = computeLatestExamExpiresAt({
    examDateIso: parsed.examDateIso,
    lastDateApply: parsed.lastDateApply,
    publishedAtSource: parsed.publishedAtSource,
    postExamGraceDays: params.postExamGraceDays,
    awaitingExamGraceDays: params.awaitingExamGraceDays,
    nowMs: now.getTime(),
  });

  if (existing) {
    const wasLazy = !existing.detailLoaded;
    if (!wasLazy && existing.contentSha256 === parsed.contentSha256) {
      const [touched] = await db
        .update(schema.latestExams)
        .set({ lastCheckedAt: now, expiresAt })
        .where(eq(schema.latestExams.id, existing.id))
        .returning();
      return { outcome: "UNCHANGED", row: touched ?? existing };
    }

    // Write-once release date: NEVER overwrite existing.publishedAtSource on updates
    // or lazy first-click loads so old edited notices never push down new releases.
    const updateResult = wasLazy
      ? { note: null, isMaterial: false }
      : buildUpdateNote(existing, parsed);
    const lockedPublishedAt =
      existing.publishedAtSource ?? parsed.publishedAtSource ?? now;
    const nextSourceUpdateAt = updateResult.isMaterial
      ? (parsed.publishedAtSource ?? now)
      : existing.lastSourceUpdateAt;
    const nextUpdateNote = updateResult.isMaterial
      ? updateResult.note
      : existing.updateNote;

    const [updated] = await db
      .update(schema.latestExams)
      .set({
        title: parsed.title,
        rawTitle: parsed.rawTitle,
        examBody: parsed.examBody,
        advertisementNo: parsed.advertisementNo,
        shortSummary: parsed.shortSummary,
        totalVacancies: parsed.totalVacancies,
        applicationBeginAt: parsed.applicationBeginAt,
        lastDateApply: parsed.lastDateApply,
        examDateIso: parsed.examDateIso,
        expiresAt,
        detailLoaded: true,
        detailFetchedAt: now,
        qualifications: facets.qualifications,
        minAgeYears: facets.minAgeYears,
        maxAgeYears: facets.maxAgeYears,
        feeGeneralInr: facets.feeGeneralInr,
        hasZeroFee: facets.hasZeroFee,
        femaleExempt: facets.femaleExempt,
        stateTags: facets.stateTags,
        contentSha256: parsed.contentSha256,
        publishedAtSource: lockedPublishedAt,
        lastSourceUpdateAt: nextSourceUpdateAt,
        lastCheckedAt: now,
        updateNote: nextUpdateNote,
        importantDates: parsed.importantDates,
        applicationFees: parsed.applicationFees,
        ageLimit: parsed.ageLimit,
        vacancyRows: parsed.vacancyRows,
        categoryVacancies: parsed.categoryVacancies,
        extraTables: parsed.extraTables,
        faqs: parsed.faqs,
        officialLinks: parsed.officialLinks,
        updatedAt: now,
      })
      .where(eq(schema.latestExams.id, existing.id))
      .returning();

    return {
      outcome: "UPDATED",
      row: updated ?? existing,
      updateNote: updateResult.isMaterial
        ? (updateResult.note ?? undefined)
        : undefined,
    };
  }

  if (params.supportedOnly && parsed.examBody === "OTHER") {
    return { outcome: "SKIPPED_FILTER" };
  }

  const uniqueSlug = await ensureUniqueSlug(parsed.slug);
  const status: LatestExamStatus =
    params.autoPublish === false ? "DRAFT" : "PUBLISHED";

  const [inserted] = await db
    .insert(schema.latestExams)
    .values({
      slug: uniqueSlug,
      sourceUrl: cleanUrl,
      sourceUrlSha256: urlHash,
      canonicalExamKey: parsed.canonicalExamKey,
      title: parsed.title,
      rawTitle: parsed.rawTitle,
      examBody: parsed.examBody,
      advertisementNo: parsed.advertisementNo,
      shortSummary: parsed.shortSummary,
      totalVacancies: parsed.totalVacancies,
      applicationBeginAt: parsed.applicationBeginAt,
      lastDateApply: parsed.lastDateApply,
      examDateIso: parsed.examDateIso,
      expiresAt,
      detailLoaded: true,
      detailFetchedAt: now,
      qualifications: facets.qualifications,
      minAgeYears: facets.minAgeYears,
      maxAgeYears: facets.maxAgeYears,
      feeGeneralInr: facets.feeGeneralInr,
      hasZeroFee: facets.hasZeroFee,
      femaleExempt: facets.femaleExempt,
      stateTags: facets.stateTags,
      contentSha256: parsed.contentSha256,
      lastSourceUpdateAt: null,
      lastCheckedAt: now,
      updateNote: null,
      publishedAtSource: parsed.publishedAtSource ?? now,
      importantDates: parsed.importantDates,
      applicationFees: parsed.applicationFees,
      ageLimit: parsed.ageLimit,
      vacancyRows: parsed.vacancyRows,
      categoryVacancies: parsed.categoryVacancies,
      extraTables: parsed.extraTables,
      faqs: parsed.faqs,
      officialLinks: parsed.officialLinks,
      status,
    })
    .onConflictDoNothing()
    .returning();

  if (!inserted) return { outcome: "SKIPPED_EXISTING" };
  return { outcome: "INSERTED", row: inserted };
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

/**
 * Self-cleaning retention sweeper: hard-deletes expired notices automatically
 * so the table remains compact (<~120 rows) with zero manual maintenance.
 */
export async function purgeExpiredLatestExams(): Promise<{
  purgedCount: number;
}> {
  const db = getDb();
  if (!db) return { purgedCount: 0 };

  const settings = await getLatestExamSettings();
  const now = new Date();
  const whereClause = settings.keepLinkedCycles
    ? and(
        lte(schema.latestExams.expiresAt, now),
        isNull(schema.latestExams.linkedExamCycleId),
      )
    : lte(schema.latestExams.expiresAt, now);

  const deleted = await db
    .delete(schema.latestExams)
    .where(whereClause)
    .returning({ id: schema.latestExams.id });

  const purgedCount = deleted.length;
  lastAutoPurgeCheckMs = now.getTime();

  await db
    .update(schema.runtimeSettings)
    .set({
      latestExamsLastPurgeAt: now,
      latestExamsLastPurgeCount: purgedCount,
      updatedAt: now,
    })
    .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));

  if (purgedCount > 0) {
    await publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.analytics,
      "latest-exams",
    );
    logger.info({ purgedCount }, "Purged expired latest exam notices");
  }
  return { purgedCount };
}

/**
 * Lazy RSS ingestion: stores compact card metadata (`detail_loaded: false`) for new jobs,
 * and only re-fetches full detail immediately when an existing loaded notice reports a correction/update.
 */
export async function runLatestExamsFromRssXml(
  rssXml: string,
  options?: { maxDetailFetches?: number; signal?: AbortSignal },
): Promise<{ inserted: number; updated: number; skipped: number }> {
  const settings = await getLatestExamSettings();
  if (!settings.enabled) return { inserted: 0, updated: 0, skipped: 0 };

  const allItems = parseSarkariRssAllItems(rssXml);
  const jobItems = allItems.filter((i) => isLatestJobTitle(i.title));
  const maxUpdates = Math.min(options?.maxDetailFetches ?? 5, 10);

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let updateFetches = 0;

  for (const item of jobItems) {
    const isCorrection = /edit|correction|extended|re-?open|revised/i.test(
      item.title,
    );
    if (isCorrection && updateFetches < maxUpdates) {
      const res = await ingestLatestExamDetailUrl({
        url: item.detailUrl,
        fallbackTitle: item.title,
        fallbackPublishedAt: item.publishedAtSource,
        autoPublish: settings.autoPublish,
        supportedOnly: settings.supportedOnly,
        refreshIfExists: true,
        postExamGraceDays: settings.postExamGraceDays,
        awaitingExamGraceDays: settings.awaitingExamGraceDays,
        signal: options?.signal,
      });
      if (res.outcome === "BLOCKED") break;
      if (res.outcome === "UPDATED") {
        updated++;
        updateFetches++;
        await new Promise((r) => setTimeout(r, POLITE_DELAY_MS));
      } else if (res.outcome === "INSERTED") {
        inserted++;
        updateFetches++;
        await new Promise((r) => setTimeout(r, POLITE_DELAY_MS));
      } else {
        skipped++;
      }
      continue;
    }

    const cardRes = await upsertLatestExamCardOnly({
      url: item.detailUrl,
      rawTitle: item.title,
      lastDateApply: null,
      publishedAtSource: item.publishedAtSource,
      autoPublish: settings.autoPublish,
      supportedOnly: settings.supportedOnly,
      awaitingExamGraceDays: settings.awaitingExamGraceDays,
    });
    if (cardRes.outcome === "INSERTED") inserted++;
    else skipped++;
  }

  if (inserted > 0 || updated > 0) {
    await publishCacheInvalidation(
      CACHE_INVALIDATION_CHANNELS.analytics,
      "latest-exams",
    );
  }
  return { inserted, updated, skipped };
}

/**
 * Appends a cache-busting query param for origin-fresh listing syncs because
 * upstream CloudFront ignores `Cache-Control: no-cache` headers and can serve
 * 16+ hour stale copies of `/latestjob/` to non-browser clients.
 */
export function buildFreshListingUrl(
  listingUrl: string,
  nowMs: number = Date.now(),
): string {
  try {
    const parsed = new URL(listingUrl);
    parsed.searchParams.set("_", String(nowMs));
    return parsed.toString();
  } catch {
    const sep = listingUrl.includes("?") ? "&" : "?";
    return `${listingUrl}${sep}_=${nowMs}`;
  }
}

/**
 * Detects Dec->Jan year-rollover typos in aggregator listing headlines
 * (e.g., URL `/2026/hprca-afg-dec-2026/` showing "Last Date: 27/01/2026"
 * when the real detail page deadline is `2027-01-27`).
 */
export function isLikelyListingYearTypo(
  lastDateApply: string | null,
  detailUrl: string,
  istToday: string,
): boolean {
  if (!lastDateApply) return false;
  const endMs = Date.parse(`${lastDateApply}T00:00:00Z`);
  const todayMs = Date.parse(`${istToday}T00:00:00Z`);
  if (!Number.isFinite(endMs) || !Number.isFinite(todayMs)) return false;
  const daysAgo = Math.round((todayMs - endMs) / 86_400_000);
  if (daysAgo < 250 || daysAgo > 410) return false;
  const currentYear = Number.parseInt(istToday.slice(0, 4), 10);
  const urlYearMatch = /\/(20\d{2})\//.exec(detailUrl);
  if (!urlYearMatch?.[1]) return false;
  const urlYear = Number.parseInt(urlYearMatch[1], 10);
  return urlYear >= currentYear;
}

function isWithinBackfillWindow(
  lastDateApply: string | null,
  backfillClosedWindowDays: number,
  istToday: string,
  detailUrl?: string,
): boolean {
  if (!lastDateApply) return true;
  if (lastDateApply >= istToday) return true;
  if (
    detailUrl &&
    isLikelyListingYearTypo(lastDateApply, detailUrl, istToday)
  ) {
    return true;
  }
  if (backfillClosedWindowDays <= 0) return false;
  const endMs = Date.parse(`${lastDateApply}T00:00:00Z`);
  const todayMs = Date.parse(`${istToday}T00:00:00Z`);
  const daysAgo = Math.round((todayMs - endMs) / 86_400_000);
  return daysAgo <= backfillClosedWindowDays;
}

async function executeScanJob(
  mode: LatestExamScanMode,
  controller: AbortController,
): Promise<void> {
  const db = getDb();
  if (!db) {
    scanStatus = {
      ...scanStatus,
      state: "ERROR",
      finishedAt: new Date().toISOString(),
      errors: ["Database unavailable"],
      lastMessage: "Database unavailable",
    };
    return;
  }

  try {
    const settings = await getLatestExamSettings();
    const existingRows = await db.select().from(schema.latestExams);
    const byUrlHash = new Map(existingRows.map((r) => [r.sourceUrlSha256, r]));
    const nowMs = Date.now();
    const istToday = new Date(nowMs + 5.5 * 3_600_000)
      .toISOString()
      .slice(0, 10);

    if (mode === "REFRESH_PENDING") {
      const candidates = existingRows
        .filter((r) => r.status !== "HIDDEN" && rowHasPendingPlaceholders(r))
        .sort(
          (a, b) =>
            (a.lastCheckedAt?.getTime() ?? 0) -
            (b.lastCheckedAt?.getTime() ?? 0),
        )
        .slice(0, 30);
      scanStatus.total = candidates.length;
      scanStatus.lastMessage =
        candidates.length === 0
          ? "No loaded notices awaiting placeholder refresh."
          : `Refreshing ${candidates.length} notices...`;

      for (const row of candidates) {
        if (controller.signal.aborted) break;
        const res = await ingestLatestExamDetailUrl({
          url: row.sourceUrl,
          fallbackTitle: row.rawTitle,
          fallbackPublishedAt: row.publishedAtSource,
          refreshIfExists: true,
          existingRow: row,
          postExamGraceDays: settings.postExamGraceDays,
          awaitingExamGraceDays: settings.awaitingExamGraceDays,
          signal: controller.signal,
        });
        scanStatus.processed++;
        if (res.outcome === "BLOCKED") {
          scanStatus.state = "BLOCKED";
          scanStatus.errors.push(res.reason ?? "Anti-bot gate detected");
          break;
        }
        if (res.outcome === "UPDATED") scanStatus.updated++;
        else scanStatus.skipped++;
        if (scanStatus.processed < scanStatus.total) {
          await new Promise((r) => setTimeout(r, POLITE_DELAY_MS));
        }
      }
    } else if (mode === "RSS") {
      const [rssRow] = await db
        .select({ rssUrl: schema.runtimeSettings.examDiscoverySarkariRssUrl })
        .from(schema.runtimeSettings)
        .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
        .limit(1);
      const rssUrl = rssRow?.rssUrl ?? "https://www.sarkariresult.com/feed/";
      const rssRes = await fetchPublicHtml(rssUrl, {
        signal: controller.signal,
      });
      if (rssRes.kind !== "OK") {
        scanStatus.state = rssRes.kind === "BLOCKED" ? "BLOCKED" : "ERROR";
        scanStatus.lastMessage =
          rssRes.kind === "NOT_MODIFIED" ? "Not modified" : rssRes.reason;
      } else {
        const res = await runLatestExamsFromRssXml(rssRes.items, {
          signal: controller.signal,
        });
        scanStatus.total = res.inserted + res.updated + res.skipped;
        scanStatus.processed = scanStatus.total;
        scanStatus.inserted = res.inserted;
        scanStatus.updated = res.updated;
        scanStatus.skipped = res.skipped;
      }
    } else {
      // FULL_ACTIVE (lazy): parses all ~100 active cards in ul[0] in a single origin-fresh HTTP request!
      const syncStartedAtMs = Date.now();
      const freshListingUrl = buildFreshListingUrl(
        settings.listingUrl,
        syncStartedAtMs,
      );
      const listRes = await fetchPublicHtml(freshListingUrl, {
        signal: controller.signal,
      });
      if (listRes.kind !== "OK") {
        scanStatus.state = listRes.kind === "BLOCKED" ? "BLOCKED" : "ERROR";
        scanStatus.lastMessage =
          listRes.kind === "NOT_MODIFIED" ? "Not modified" : listRes.reason;
      } else {
        const listSha = listRes.meta?.bodySha256 ?? sha256Hex(listRes.items);
        await db
          .update(schema.runtimeSettings)
          .set({
            latestExamsLastListSha256: listSha,
            latestExamsLastListSyncAt: new Date(),
          })
          .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));

        const entries = parseLatestJobListingHtml(
          listRes.items,
          settings.listingUrl,
          120,
        );
        scanStatus.total = entries.length;
        for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
          const entry = entries[entryIdx];
          if (!entry) continue;
          if (controller.signal.aborted) break;
          scanStatus.processed++;
          if (
            !isWithinBackfillWindow(
              entry.lastDateApply,
              settings.backfillClosedWindowDays,
              istToday,
              entry.detailUrl,
            )
          ) {
            scanStatus.skipped++;
            continue;
          }
          const hash = sha256Hex(entry.detailUrl.trim());
          const existing = byUrlHash.get(hash);
          if (existing) {
            if (
              entry.isUpdateListing &&
              existing.detailLoaded &&
              nowMs - (existing.lastCheckedAt?.getTime() ?? 0) >
                RECHECK_PLACEHOLDER_INTERVAL_MS
            ) {
              const r = await ingestLatestExamDetailUrl({
                url: entry.detailUrl,
                fallbackTitle: entry.title,
                refreshIfExists: true,
                existingRow: existing,
                postExamGraceDays: settings.postExamGraceDays,
                awaitingExamGraceDays: settings.awaitingExamGraceDays,
                signal: controller.signal,
              });
              if (r.outcome === "UPDATED") scanStatus.updated++;
              else scanStatus.skipped++;
            } else {
              scanStatus.skipped++;
            }
            continue;
          }

          // Clear suspicious year-typo deadlines so cards never show bogus "Closed" before lazy detail fetch.
          const safeLastDateApply = isLikelyListingYearTypo(
            entry.lastDateApply,
            entry.detailUrl,
            istToday,
          )
            ? null
            : entry.lastDateApply;

          // Save lightweight card preserving exact top-to-bottom release order (detail loads lazily on first click).
          const cardRes = await upsertLatestExamCardOnly({
            url: entry.detailUrl,
            rawTitle: entry.title,
            lastDateApply: safeLastDateApply,
            publishedAtSource: new Date(syncStartedAtMs - entryIdx * 1000),
            autoPublish: settings.autoPublish,
            supportedOnly: settings.supportedOnly,
            awaitingExamGraceDays: settings.awaitingExamGraceDays,
          });
          if (cardRes.outcome === "INSERTED") {
            scanStatus.inserted++;
            scanStatus.lastMessage = `Queued card (lazy): ${cardRes.row?.title ?? entry.title}`;
          } else {
            scanStatus.skipped++;
          }
        }
      }
    }

    if (scanStatus.inserted > 0 || scanStatus.updated > 0) {
      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        "latest-exams",
      );
    }

    if (scanStatus.state === "RUNNING" || scanStatus.state === "STOPPING") {
      scanStatus.state = "DONE";
      scanStatus.lastMessage = `Done: ${scanStatus.inserted} added (lazy), ${scanStatus.updated} updated, ${scanStatus.skipped} skipped.`;
    }
    scanStatus.finishedAt = new Date().toISOString();
    logger.info(
      {
        mode,
        inserted: scanStatus.inserted,
        updated: scanStatus.updated,
        skipped: scanStatus.skipped,
        state: scanStatus.state,
      },
      "Latest exams background scan completed",
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected scan error";
    scanStatus = {
      ...scanStatus,
      state: controller.signal.aborted ? "DONE" : "ERROR",
      finishedAt: new Date().toISOString(),
      errors: controller.signal.aborted ? scanStatus.errors : [msg],
      lastMessage: controller.signal.aborted ? "Scan stopped politely." : msg,
    };
  } finally {
    activeScanAbort = null;
    activeScanPromise = null;
  }
}

export function startLatestExamsBackfillJob(mode: LatestExamScanMode): {
  started: boolean;
  status: LatestExamsScanStatusDto;
} {
  if (scanStatus.state === "RUNNING" || scanStatus.state === "STOPPING") {
    return { started: false, status: getLatestExamsScanStatus() };
  }
  const controller = new AbortController();
  activeScanAbort = controller;
  scanStatus = {
    state: "RUNNING",
    mode,
    total: 0,
    processed: 0,
    inserted: 0,
    updated: 0,
    skipped: 0,
    errors: [],
    startedAt: new Date().toISOString(),
    finishedAt: null,
    lastMessage: `Starting ${mode} sync...`,
  };
  activeScanPromise = executeScanJob(mode, controller);
  return { started: true, status: getLatestExamsScanStatus() };
}

export async function runLatestExamsMaintenanceTick(): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastAutoPurgeCheckMs >= PURGE_INTERVAL_MS) {
    await purgeExpiredLatestExams().catch((err) =>
      logger.warn({ err }, "Latest exams auto-purge tick failed"),
    );
  }

  const settings = await getLatestExamSettings();
  if (!settings.enabled || !settings.topListSyncEnabled) return;
  if (activeScanPromise) return;

  const intervalMs = Math.max(1, settings.topListIntervalHours) * 3_600_000;
  const lastSyncMs = settings.lastListSyncAt
    ? Date.parse(settings.lastListSyncAt)
    : 0;
  if (nowMs - lastSyncMs >= intervalMs) {
    startLatestExamsBackfillJob("FULL_ACTIVE");
  }
}

/**
 * Serverless-safe awaited maintenance pass (used by POST /api/internal/cron/*).
 * Runs purge + listing sync inline with an abort ceiling instead of firing an
 * unawaited background promise that Lambda/Amplify SSR would freeze.
 */
export async function runLatestExamsMaintenancePass(options?: {
  forceSync?: boolean;
  maxSyncMs?: number;
}): Promise<{
  purgedAttempted: boolean;
  syncRan: boolean;
  status: LatestExamsScanStatusDto;
}> {
  let purgedAttempted = false;
  const nowMs = Date.now();
  if (options?.forceSync || nowMs - lastAutoPurgeCheckMs >= PURGE_INTERVAL_MS) {
    purgedAttempted = true;
    await purgeExpiredLatestExams().catch((err) =>
      logger.warn({ err }, "Latest exams auto-purge pass failed"),
    );
  }

  const settings = await getLatestExamSettings();
  if (!settings.enabled || !settings.topListSyncEnabled) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }
  if (activeScanPromise) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }

  const intervalMs = Math.max(1, settings.topListIntervalHours) * 3_600_000;
  const lastSyncMs = settings.lastListSyncAt
    ? Date.parse(settings.lastListSyncAt)
    : 0;
  const due = Boolean(options?.forceSync) || nowMs - lastSyncMs >= intervalMs;
  if (!due) {
    return {
      purgedAttempted,
      syncRan: false,
      status: getLatestExamsScanStatus(),
    };
  }

  const maxSyncMs = Math.min(
    45_000,
    Math.max(3_000, options?.maxSyncMs ?? 20_000),
  );
  const started = startLatestExamsBackfillJob("FULL_ACTIVE");
  if (!started.started || !activeScanPromise) {
    return {
      purgedAttempted,
      syncRan: false,
      status: started.status,
    };
  }

  const timeoutHandle = setTimeout(() => {
    activeScanAbort?.abort();
  }, maxSyncMs);
  try {
    await activeScanPromise;
  } finally {
    clearTimeout(timeoutHandle);
  }

  return {
    purgedAttempted,
    syncRan: true,
    status: getLatestExamsScanStatus(),
  };
}

export async function getCycleSlugMap(): Promise<Map<string, string>> {
  if (
    cachedCycleSlugMap &&
    Date.now() - cachedCycleSlugMap.loadedAtMs < CYCLE_SLUG_MAP_TTL_MS
  ) {
    return cachedCycleSlugMap.map;
  }
  const db = getDb();
  if (!db) return new Map();
  const rows = await db
    .select({ id: schema.examCycles.id, slug: schema.examCycles.slug })
    .from(schema.examCycles)
    .orderBy(desc(schema.examCycles.createdAt));
  const map = new Map(rows.map((r) => [r.id, r.slug]));
  cachedCycleSlugMap = { map, loadedAtMs: Date.now() };
  return map;
}
