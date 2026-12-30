import {
  computeLatestExamExpiresAt,
  extractAdmitCardInfo,
  extractLatestExamFilterFacets,
  formatReadableNoticeDate,
  type LatestExamScanMode,
  type LatestExamStatus,
  type LatestExamsScanStatusDto,
} from "@repo/shared";
import { eq, getDb, schema } from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import { sha256Hex } from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import {
  buildCanonicalExamKey,
  slugifyExamTitle,
} from "../answer-keys/classifier";
import { fetchPublicHtml, parseSarkariRssAllItems } from "../sources/sources";
import {
  classifyNoticeBoard,
  cleanJobHeadline,
  isLatestJobTitle,
  parseLatestJobDetailHtml,
  parseLatestJobListingHtml,
} from "./parser";
import {
  getLatestExamSettings,
  type LatestExamRow,
  POLITE_DELAY_MS,
  RECHECK_PLACEHOLDER_INTERVAL_MS,
  RUNTIME_SETTINGS_ID,
} from "./settings";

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

export function getActiveScanPromise(): Promise<void> | null {
  return activeScanPromise;
}

export function abortActiveScan(): void {
  activeScanAbort?.abort();
}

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

function rowHasPendingPlaceholders(row: LatestExamRow): boolean {
  if (!row.detailLoaded) return false;
  if (!row.examDateIso) return true;
  if (row.officialLinks.some((l) => !l.url && Boolean(l.statusText))) {
    return true;
  }
  return row.extraTables.length === 0 && row.categoryVacancies.length === 0;
}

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
