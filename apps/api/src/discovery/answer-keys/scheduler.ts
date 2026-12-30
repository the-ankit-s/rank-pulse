import {
  type DiscoveryLastScanSummary,
  type DiscoveryScheduleConfig,
  type DiscoveryScheduleMode,
  type DiscoverySettingsDto,
  type DiscoverySourceKey,
  type DiscoverySourceState,
  type DiscoverySourceStrategy,
  discoveryScheduleConfigSchema,
  discoverySourceStateSchema,
} from "@repo/shared";
import { ofetch } from "ofetch";
import { getResolvedTelegramConfig } from "../../lib/alerts/telegram-settings";
import { desc, eq, getDb, schema } from "../../lib/infra/db";
import { sha256Hex } from "../../lib/storage/capture-storage";
import { logger } from "../../logger";
import {
  applyBlueprintToDiscoveryPayload,
  listEnabledExamBlueprints,
  matchExamBlueprint,
} from "../blueprints/blueprints";
import { runLatestExamsMaintenanceTick } from "../latest-exams/maintenance";
import {
  runLatestExamsFromRssXml,
  stopLatestExamsScan,
} from "../latest-exams/sync";
import {
  fetchSarkariAnswerKeys,
  fetchSarkariRssFeed,
  fetchTelegramPublicChannel,
  type RawDiscoveredItem,
} from "../sources/sources";
import {
  buildCanonicalExamKey,
  classifyDiscoveredExam,
  inferBoardAndRegion,
  mergeOfficialLinks,
} from "./classifier";
import {
  computeBaseIntervalMs,
  computeNextRunAtMs,
  DEFAULT_SCHEDULE_CONFIG,
  isFastWatchActive,
  isSourceDue,
  rollSourceStats24h,
} from "./schedule";

const RUNTIME_SETTINGS_ID = 1;
const TICK_MS = 60_000;

let scanInFlight = false;
let activeAbort: AbortController | null = null;

function parseSourceStrategy(val: unknown): DiscoverySourceStrategy {
  if (
    val === "RSS_ONLY" ||
    val === "TELEGRAM_ONLY" ||
    val === "BOTH_MERGED" ||
    val === "PRIMARY_WITH_FALLBACK"
  ) {
    return val;
  }
  return "PRIMARY_WITH_FALLBACK";
}

function parseScheduleMode(val: unknown): DiscoveryScheduleMode {
  if (val === "FIXED" || val === "FAST_WATCH" || val === "AUTO_ADAPTIVE") {
    return val;
  }
  return "AUTO_ADAPTIVE";
}

function parseScheduleConfig(raw: unknown): DiscoveryScheduleConfig {
  const parsed = discoveryScheduleConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_SCHEDULE_CONFIG };
}

function parseSourceStates(
  raw: unknown,
): Partial<Record<DiscoverySourceKey, DiscoverySourceState>> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<Record<DiscoverySourceKey, DiscoverySourceState>> = {};
  for (const key of ["sarkari_rss", "sarkari_html", "telegram_web"] as const) {
    const parsed = discoverySourceStateSchema.safeParse(obj[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  return out;
}

export async function getDiscoverySettings(): Promise<DiscoverySettingsDto> {
  const db = getDb();
  if (!db) {
    return {
      enabled: false,
      sourceStrategy: "PRIMARY_WITH_FALLBACK",
      scheduleMode: "AUTO_ADAPTIVE",
      intervalMs: 1_800_000,
      sarkariUrl: "https://www.sarkariresult.com/answerkey/",
      sarkariRssUrl: "https://www.sarkariresult.com/feed/",
      telegramHandle: "SarkariResult2012",
      supportedOnly: true,
      fastWatchUntil: null,
      scheduleConfig: { ...DEFAULT_SCHEDULE_CONFIG },
      sourceStates: {},
      lastScanSummary: null,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
    };
  }
  const [row] = await db
    .select({
      enabled: schema.runtimeSettings.examDiscoveryEnabled,
      sourceStrategy: schema.runtimeSettings.examDiscoverySourceStrategy,
      scheduleMode: schema.runtimeSettings.examDiscoveryScheduleMode,
      intervalMs: schema.runtimeSettings.examDiscoveryIntervalMs,
      sarkariUrl: schema.runtimeSettings.examDiscoverySarkariUrl,
      sarkariRssUrl: schema.runtimeSettings.examDiscoverySarkariRssUrl,
      telegramHandle: schema.runtimeSettings.examDiscoveryTelegramHandle,
      supportedOnly: schema.runtimeSettings.examDiscoverySupportedOnly,
      fastWatchUntil: schema.runtimeSettings.examDiscoveryFastWatchUntil,
      configJson: schema.runtimeSettings.examDiscoveryConfigJson,
      sourceStatesJson: schema.runtimeSettings.examDiscoverySourceStates,
      lastScanSummaryJson: schema.runtimeSettings.examDiscoveryLastScanSummary,
      lastRunAt: schema.runtimeSettings.examDiscoveryLastRunAt,
      lastStatus: schema.runtimeSettings.examDiscoveryLastStatus,
      lastError: schema.runtimeSettings.examDiscoveryLastError,
    })
    .from(schema.runtimeSettings)
    .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID))
    .limit(1);

  const nowMs = Date.now();
  const fastWatchIso = row?.fastWatchUntil
    ? row.fastWatchUntil.toISOString()
    : null;
  const rawMode = parseScheduleMode(row?.scheduleMode);
  const effectiveMode: DiscoveryScheduleMode =
    rawMode === "FAST_WATCH" && !isFastWatchActive(fastWatchIso, nowMs)
      ? "AUTO_ADAPTIVE"
      : rawMode;

  return {
    enabled: row?.enabled ?? false,
    sourceStrategy: parseSourceStrategy(row?.sourceStrategy),
    scheduleMode: effectiveMode,
    intervalMs: row?.intervalMs ?? 1_800_000,
    sarkariUrl: row?.sarkariUrl ?? "https://www.sarkariresult.com/answerkey/",
    sarkariRssUrl: row?.sarkariRssUrl ?? "https://www.sarkariresult.com/feed/",
    telegramHandle: row?.telegramHandle ?? "SarkariResult2012",
    supportedOnly: row?.supportedOnly ?? true,
    fastWatchUntil: effectiveMode === "FAST_WATCH" ? fastWatchIso : null,
    scheduleConfig: parseScheduleConfig(row?.configJson),
    sourceStates: parseSourceStates(row?.sourceStatesJson),
    lastScanSummary:
      (row?.lastScanSummaryJson as DiscoveryLastScanSummary | null) ?? null,
    lastRunAt: row?.lastRunAt ? row.lastRunAt.toISOString() : null,
    lastStatus:
      row?.lastStatus === "OK" ||
      row?.lastStatus === "BLOCKED" ||
      row?.lastStatus === "ERROR"
        ? row.lastStatus
        : null,
    lastError: row?.lastError ?? null,
  };
}

async function sendDiscoveryTelegramPing(text: string): Promise<void> {
  const cfg = await getResolvedTelegramConfig();
  if (!cfg.alertsEnabled || !cfg.botToken || !cfg.chatId) return;
  try {
    await ofetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: "POST",
      timeout: 5_000,
      retry: 0,
      body: {
        chat_id: cfg.chatId,
        text,
        disable_notification: false,
        disable_web_page_preview: true,
      },
    });
  } catch (err) {
    logger.warn({ err }, "Failed to send discovery Telegram notification");
  }
}

export interface PersistDiscoveredResult {
  inserted: number;
  merged: number;
  skippedExisting: number;
  titles: string[];
}

export async function persistDiscoveredItems(
  rawItems: RawDiscoveredItem[],
  supportedOnly: boolean,
): Promise<PersistDiscoveredResult> {
  const db = getDb();
  if (!db || rawItems.length === 0) {
    return { inserted: 0, merged: 0, skippedExisting: 0, titles: [] };
  }

  const [existingCycles, existingRows, enabledBlueprints] = await Promise.all([
    db
      .select({
        id: schema.examCycles.id,
        slug: schema.examCycles.slug,
        name: schema.examCycles.name,
      })
      .from(schema.examCycles),
    db
      .select({
        id: schema.examDiscoveryItems.id,
        sourceType: schema.examDiscoveryItems.sourceType,
        sourceUrl: schema.examDiscoveryItems.sourceUrl,
        sourceUrlSha256: schema.examDiscoveryItems.sourceUrlSha256,
        canonicalExamKey: schema.examDiscoveryItems.canonicalExamKey,
        officialLinks: schema.examDiscoveryItems.officialLinks,
        detectedHosts: schema.examDiscoveryItems.detectedHosts,
        alsoSeenIn: schema.examDiscoveryItems.alsoSeenIn,
        publishedAtSource: schema.examDiscoveryItems.publishedAtSource,
        status: schema.examDiscoveryItems.status,
      })
      .from(schema.examDiscoveryItems)
      .orderBy(desc(schema.examDiscoveryItems.createdAt))
      .limit(500),
    listEnabledExamBlueprints(),
  ]);

  const byUrlHash = new Map(existingRows.map((r) => [r.sourceUrlSha256, r]));
  const byCanonicalKey = new Map<string, (typeof existingRows)[number]>();
  for (const r of existingRows) {
    const key = r.canonicalExamKey || buildCanonicalExamKey(r.sourceUrl);
    if (
      !byCanonicalKey.has(key) &&
      (r.status === "PENDING" || r.status === "APPROVED")
    ) {
      byCanonicalKey.set(key, r);
    }
  }

  let inserted = 0;
  let merged = 0;
  let skippedExisting = 0;
  const titles: string[] = [];

  // Insert oldest-first so created_at DESC naturally mirrors release order when pubDate is null.
  for (let i = rawItems.length - 1; i >= 0; i--) {
    const item = rawItems[i];
    if (!item) continue;

    const baseClassified = classifyDiscoveredExam({
      rawTitle: item.rawTitle,
      links: item.links,
      existingCycles,
    });
    const matchedBlueprint = matchExamBlueprint(
      item.rawTitle,
      baseClassified.detectedHosts,
      enabledBlueprints,
    );
    const classified = matchedBlueprint
      ? {
          ...baseClassified,
          suggestedPayload: applyBlueprintToDiscoveryPayload(
            baseClassified.suggestedPayload,
            baseClassified.detectedHosts,
            matchedBlueprint,
          ),
        }
      : baseClassified;
    if (
      supportedOnly &&
      item.sourceType !== "MANUAL_URL" &&
      !classified.suggestedPayload.isSupportedBoard
    ) {
      continue;
    }

    const urlHash = sha256Hex(item.sourceUrl.trim());
    const exactMatch = byUrlHash.get(urlHash);
    if (exactMatch) {
      // Backfill official links/release date if the stored row was previously bare.
      if (
        (exactMatch.officialLinks.length === 0 &&
          classified.officialLinks.length > 0) ||
        (!exactMatch.publishedAtSource && item.publishedAtSource)
      ) {
        const mergedLinks = mergeOfficialLinks(
          exactMatch.officialLinks,
          classified.officialLinks,
        );
        await db
          .update(schema.examDiscoveryItems)
          .set({
            officialLinks: mergedLinks.officialLinks,
            detectedHosts: mergedLinks.detectedHosts,
            publishedAtSource:
              exactMatch.publishedAtSource ?? item.publishedAtSource,
            canonicalExamKey:
              exactMatch.canonicalExamKey ?? classified.canonicalExamKey,
            updatedAt: new Date(),
          })
          .where(eq(schema.examDiscoveryItems.id, exactMatch.id));
        exactMatch.officialLinks = mergedLinks.officialLinks;
        exactMatch.detectedHosts = mergedLinks.detectedHosts;
        merged++;
      } else {
        skippedExisting++;
      }
      continue;
    }

    // Cross-source canonical merge (prevents Sarkari Web + Telegram duplicate cards).
    const keyMatch = byCanonicalKey.get(classified.canonicalExamKey);
    if (keyMatch && item.sourceType !== "MANUAL_URL") {
      const mergedLinks = mergeOfficialLinks(
        keyMatch.officialLinks,
        classified.officialLinks,
      );
      const alreadySeen = keyMatch.alsoSeenIn.some(
        (s) => s.sourceUrl === item.sourceUrl.trim(),
      );
      const nextAlsoSeen = alreadySeen
        ? keyMatch.alsoSeenIn
        : [
            ...keyMatch.alsoSeenIn,
            {
              sourceType: item.sourceType,
              sourceUrl: item.sourceUrl.trim(),
              publishedAt: item.publishedAtSource
                ? item.publishedAtSource.toISOString()
                : null,
            },
          ].slice(0, 6);

      await db
        .update(schema.examDiscoveryItems)
        .set({
          officialLinks: mergedLinks.officialLinks,
          detectedHosts: mergedLinks.detectedHosts,
          alsoSeenIn: nextAlsoSeen,
          publishedAtSource:
            keyMatch.publishedAtSource ?? item.publishedAtSource,
          updatedAt: new Date(),
        })
        .where(eq(schema.examDiscoveryItems.id, keyMatch.id));

      keyMatch.officialLinks = mergedLinks.officialLinks;
      keyMatch.detectedHosts = mergedLinks.detectedHosts;
      keyMatch.alsoSeenIn = nextAlsoSeen;
      if (!keyMatch.publishedAtSource && item.publishedAtSource) {
        keyMatch.publishedAtSource = item.publishedAtSource;
      }
      merged++;
      continue;
    }

    const [row] = await db
      .insert(schema.examDiscoveryItems)
      .values({
        sourceType: item.sourceType,
        sourceUrl: item.sourceUrl.trim(),
        sourceUrlSha256: urlHash,
        canonicalExamKey: classified.canonicalExamKey,
        alsoSeenIn: [],
        sourceRank: item.sourceRank,
        rawTitle: item.rawTitle.trim(),
        publishedAtSource: item.publishedAtSource,
        seenAt: null,
        officialLinks: classified.officialLinks,
        detectedHosts: classified.detectedHosts,
        suggestedPayload: classified.suggestedPayload,
        duplicateCycleId: classified.duplicateCycleId,
        status: "PENDING",
      })
      .onConflictDoNothing()
      .returning({ id: schema.examDiscoveryItems.id });

    if (row?.id) {
      inserted++;
      titles.push(classified.suggestedPayload.name);
      const synthetic = {
        id: row.id,
        sourceType: item.sourceType,
        sourceUrl: item.sourceUrl.trim(),
        sourceUrlSha256: urlHash,
        canonicalExamKey: classified.canonicalExamKey,
        officialLinks: classified.officialLinks,
        detectedHosts: classified.detectedHosts,
        alsoSeenIn: [],
        publishedAtSource: item.publishedAtSource,
        status: "PENDING",
      };
      byUrlHash.set(urlHash, synthetic);
      byCanonicalKey.set(classified.canonicalExamKey, synthetic);
    }
  }

  // Return newest-first titles for Telegram alert ordering.
  return { inserted, merged, skippedExisting, titles: titles.reverse() };
}

export interface DiscoveryScanSummary {
  status: "OK" | "NOT_MODIFIED" | "BLOCKED" | "ERROR";
  inserted: number;
  merged: number;
  skippedExisting: number;
  scannedCount: number;
  notModifiedSources: DiscoverySourceKey[];
  ranFallback: boolean;
  errors: string[];
}

export async function runExamDiscoveryScan(options?: {
  reason?: string;
  deep?: boolean;
}): Promise<DiscoveryScanSummary> {
  if (scanInFlight) {
    return {
      status: "OK",
      inserted: 0,
      merged: 0,
      skippedExisting: 0,
      scannedCount: 0,
      notModifiedSources: [],
      ranFallback: false,
      errors: ["Scan already in progress"],
    };
  }
  const db = getDb();
  if (!db) {
    return {
      status: "ERROR",
      inserted: 0,
      merged: 0,
      skippedExisting: 0,
      scannedCount: 0,
      notModifiedSources: [],
      ranFallback: false,
      errors: ["Database unavailable"],
    };
  }

  scanInFlight = true;
  const controller = new AbortController();
  activeAbort = controller;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const isManual = options?.reason === "manual";

  try {
    const settings = await getDiscoverySettings();
    const nextStates: Partial<
      Record<DiscoverySourceKey, DiscoverySourceState>
    > = { ...settings.sourceStates };

    // Prefetch known hashes & keys so we only fetch detail pages for unseen supported items.
    const existingRows = await db
      .select({
        sourceUrlSha256: schema.examDiscoveryItems.sourceUrlSha256,
        canonicalExamKey: schema.examDiscoveryItems.canonicalExamKey,
        officialLinks: schema.examDiscoveryItems.officialLinks,
      })
      .from(schema.examDiscoveryItems)
      .orderBy(desc(schema.examDiscoveryItems.createdAt))
      .limit(500);

    const knownWithLinks = new Set<string>();
    const knownKeys = new Set<string>();
    for (const r of existingRows) {
      if (r.officialLinks.length > 0) {
        knownWithLinks.add(r.sourceUrlSha256);
      }
      if (r.canonicalExamKey && r.officialLinks.length > 0) {
        knownKeys.add(r.canonicalExamKey);
      }
    }

    const shouldFetchDetail = (title: string, detailUrl: string): boolean => {
      if (settings.supportedOnly) {
        const { isSupportedBoard } = inferBoardAndRegion(title, []);
        if (!isSupportedBoard) return false;
      }
      const hash = sha256Hex(detailUrl.trim());
      if (knownWithLinks.has(hash)) return false;
      const canonical = buildCanonicalExamKey(title);
      if (knownKeys.has(canonical)) return false;
      return true;
    };

    const collected: RawDiscoveredItem[] = [];
    const errors: string[] = [];
    const notModifiedSources: DiscoverySourceKey[] = [];
    let blockedReason: string | null = null;
    let newlyBlockedMsg: string | null = null;
    let ranFallback = false;

    const recordSourceResult = (
      source: DiscoverySourceKey,
      status: "OK" | "NOT_MODIFIED" | "BLOCKED" | "ERROR",
      meta: {
        error?: string | null;
        etag?: string | null;
        lastModified?: string | null;
        bodySha256?: string | null;
        inserted?: number;
      },
    ) => {
      const prev = nextStates[source];
      const wasBlocked = prev?.lastStatus === "BLOCKED";
      const consecutiveFailures =
        status === "OK" || status === "NOT_MODIFIED"
          ? 0
          : (prev?.consecutiveFailures ?? 0) + 1;
      const baseIntervalMs = computeBaseIntervalMs({
        source,
        scheduleMode: settings.scheduleMode,
        fixedIntervalMs: settings.intervalMs,
        scheduleConfig: settings.scheduleConfig,
        fastWatchUntil: settings.fastWatchUntil,
        nowMs,
      });

      nextStates[source] = {
        lastAttemptAt: nowIso,
        lastSuccessAt:
          status === "OK" || status === "NOT_MODIFIED"
            ? nowIso
            : (prev?.lastSuccessAt ?? null),
        lastStatus: status,
        lastError: meta.error ?? null,
        etag: meta.etag !== undefined ? meta.etag : (prev?.etag ?? null),
        lastModified:
          meta.lastModified !== undefined
            ? meta.lastModified
            : (prev?.lastModified ?? null),
        lastContentSha256:
          meta.bodySha256 !== undefined
            ? meta.bodySha256
            : (prev?.lastContentSha256 ?? null),
        consecutiveFailures,
        nextRunAt: new Date(
          computeNextRunAtMs({
            nowMs,
            baseIntervalMs,
            status,
            consecutiveFailures,
          }),
        ).toISOString(),
        stats24h: rollSourceStats24h(prev?.stats24h, nowMs, {
          notModified: status === "NOT_MODIFIED",
          inserted: meta.inserted ?? 0,
        }),
      };

      if (status === "BLOCKED" && !wasBlocked && meta.error) {
        newlyBlockedMsg = meta.error;
      }
    };

    const runRss =
      settings.sourceStrategy !== "TELEGRAM_ONLY" &&
      (isManual || isSourceDue(settings.sourceStates.sarkari_rss, nowMs));
    let rssFailed = false;

    if (runRss) {
      const prevRss = settings.sourceStates.sarkari_rss;
      const rssRes = await fetchSarkariRssFeed(settings.sarkariRssUrl, {
        etag: isManual ? prevRss?.etag : prevRss?.etag,
        lastModified: prevRss?.lastModified,
        lastContentSha256: prevRss?.lastContentSha256,
        maxDetailFetches: 5,
        shouldFetchDetail,
        onRawFeedXml: async (xml) => {
          await runLatestExamsFromRssXml(xml, {
            maxDetailFetches: 3,
            signal: controller.signal,
          }).catch((err) =>
            logger.warn({ err }, "Latest exams RSS pass failed softly"),
          );
        },
        signal: controller.signal,
      });
      if (rssRes.kind === "OK") {
        collected.push(...rssRes.items);
        recordSourceResult("sarkari_rss", "OK", {
          etag: rssRes.meta?.etag,
          lastModified: rssRes.meta?.lastModified,
          bodySha256: rssRes.meta?.bodySha256,
        });
      } else if (rssRes.kind === "NOT_MODIFIED") {
        notModifiedSources.push("sarkari_rss");
        recordSourceResult("sarkari_rss", "NOT_MODIFIED", {
          etag: rssRes.meta?.etag,
          lastModified: rssRes.meta?.lastModified,
          bodySha256: rssRes.meta?.bodySha256,
        });
      } else if (rssRes.kind === "BLOCKED") {
        rssFailed = true;
        blockedReason = `Sarkari RSS: ${rssRes.reason}`;
        errors.push(blockedReason);
        recordSourceResult("sarkari_rss", "BLOCKED", { error: blockedReason });
      } else {
        rssFailed = true;
        const msg = `Sarkari RSS: ${rssRes.reason}`;
        errors.push(msg);
        recordSourceResult("sarkari_rss", "ERROR", { error: msg });
      }
    }

    const shouldRunTelegram =
      Boolean(settings.telegramHandle) &&
      (settings.sourceStrategy === "TELEGRAM_ONLY"
        ? isManual || isSourceDue(settings.sourceStates.telegram_web, nowMs)
        : settings.sourceStrategy === "BOTH_MERGED"
          ? isManual || isSourceDue(settings.sourceStates.telegram_web, nowMs)
          : settings.sourceStrategy === "PRIMARY_WITH_FALLBACK" && rssFailed);

    if (shouldRunTelegram && settings.telegramHandle) {
      if (settings.sourceStrategy === "PRIMARY_WITH_FALLBACK") {
        ranFallback = true;
      }
      const prevTg = settings.sourceStates.telegram_web;
      const tgRes = await fetchTelegramPublicChannel(
        settings.telegramHandle,
        controller.signal,
        { lastContentSha256: prevTg?.lastContentSha256 },
      );
      if (tgRes.kind === "OK") {
        collected.push(...tgRes.items);
        recordSourceResult("telegram_web", "OK", {
          bodySha256: tgRes.meta?.bodySha256,
        });
      } else if (tgRes.kind === "NOT_MODIFIED") {
        notModifiedSources.push("telegram_web");
        recordSourceResult("telegram_web", "NOT_MODIFIED", {
          bodySha256: tgRes.meta?.bodySha256,
        });
      } else if (tgRes.kind === "BLOCKED") {
        const msg = `Telegram @${settings.telegramHandle}: ${tgRes.reason}`;
        blockedReason = blockedReason ? `${blockedReason} | ${msg}` : msg;
        errors.push(msg);
        recordSourceResult("telegram_web", "BLOCKED", { error: msg });
      } else {
        const msg = `Telegram @${settings.telegramHandle}: ${tgRes.reason}`;
        errors.push(msg);
        recordSourceResult("telegram_web", "ERROR", { error: msg });
      }
    }

    const shouldRunHtmlBackfill =
      settings.sourceStrategy !== "TELEGRAM_ONLY" &&
      (Boolean(options?.deep) ||
        (!isManual && isSourceDue(settings.sourceStates.sarkari_html, nowMs)));

    if (shouldRunHtmlBackfill) {
      const prevHtml = settings.sourceStates.sarkari_html;
      const webRes = await fetchSarkariAnswerKeys(settings.sarkariUrl, {
        maxDetailFetches: 5,
        lastContentSha256: options?.deep ? null : prevHtml?.lastContentSha256,
        shouldFetchDetail,
        signal: controller.signal,
      });
      if (webRes.kind === "OK") {
        collected.push(...webRes.items);
        recordSourceResult("sarkari_html", "OK", {
          bodySha256: webRes.meta?.bodySha256,
        });
      } else if (webRes.kind === "NOT_MODIFIED") {
        notModifiedSources.push("sarkari_html");
        recordSourceResult("sarkari_html", "NOT_MODIFIED", {
          bodySha256: webRes.meta?.bodySha256,
        });
      } else if (webRes.kind === "BLOCKED") {
        const msg = `Sarkari HTML: ${webRes.reason}`;
        blockedReason = blockedReason ? `${blockedReason} | ${msg}` : msg;
        errors.push(msg);
        recordSourceResult("sarkari_html", "BLOCKED", { error: msg });
      } else {
        const msg = `Sarkari HTML: ${webRes.reason}`;
        errors.push(msg);
        recordSourceResult("sarkari_html", "ERROR", { error: msg });
      }
    }

    const persisted = await persistDiscoveredItems(
      collected,
      settings.supportedOnly,
    );

    const status: DiscoveryScanSummary["status"] =
      collected.length > 0
        ? "OK"
        : notModifiedSources.length > 0 && errors.length === 0
          ? "NOT_MODIFIED"
          : blockedReason
            ? "BLOCKED"
            : errors.length > 0
              ? "ERROR"
              : "OK";

    const legacyStatus: "OK" | "BLOCKED" | "ERROR" =
      status === "NOT_MODIFIED" ? "OK" : status;

    const lastScanSummary: DiscoveryLastScanSummary = {
      at: nowIso,
      status,
      inserted: persisted.inserted,
      merged: persisted.merged,
      skippedExisting: persisted.skippedExisting,
      notModifiedSources,
      ranFallback,
      errors,
    };

    const expiredFastWatch =
      settings.scheduleMode === "AUTO_ADAPTIVE" &&
      Boolean(settings.fastWatchUntil);

    await db
      .update(schema.runtimeSettings)
      .set({
        examDiscoveryLastRunAt: new Date(nowMs),
        examDiscoveryLastStatus: legacyStatus,
        examDiscoveryLastError: errors.length > 0 ? errors.join(" | ") : null,
        examDiscoverySourceStates: nextStates,
        examDiscoveryLastScanSummary: lastScanSummary,
        ...(expiredFastWatch
          ? {
              examDiscoveryScheduleMode: "AUTO_ADAPTIVE",
              examDiscoveryFastWatchUntil: null,
            }
          : {}),
        updatedAt: new Date(nowMs),
      })
      .where(eq(schema.runtimeSettings.id, RUNTIME_SETTINGS_ID));

    if (persisted.inserted > 0) {
      await sendDiscoveryTelegramPing(
        [
          `🆕 ${persisted.inserted} New Exam Answer Key${persisted.inserted === 1 ? "" : "s"} Discovered · RankPulse`,
          ...persisted.titles.slice(0, 6).map((t) => `• ${t}`),
          `Review & publish in /admin/exam-cycles?tab=discovered`,
        ].join("\n"),
      );
    } else if (newlyBlockedMsg) {
      await sendDiscoveryTelegramPing(
        `⚠️ Exam Discovery Source Paused (Anti-Bot Gate) · RankPulse\n${newlyBlockedMsg}\n${ranFallback ? "Auto-fallback to Telegram ran cleanly." : "Use manual Import URL inside /admin/exam-cycles."}`,
      );
    }

    logger.info(
      {
        reason: options?.reason ?? "scheduled",
        deep: Boolean(options?.deep),
        strategy: settings.sourceStrategy,
        status,
        scannedCount: collected.length,
        inserted: persisted.inserted,
        merged: persisted.merged,
        skippedExisting: persisted.skippedExisting,
        notModifiedSources,
        ranFallback,
        errors,
      },
      "Exam discovery scan completed",
    );

    return {
      status,
      inserted: persisted.inserted,
      merged: persisted.merged,
      skippedExisting: persisted.skippedExisting,
      scannedCount: collected.length,
      notModifiedSources,
      ranFallback,
      errors,
    };
  } finally {
    scanInFlight = false;
    activeAbort = null;
  }
}

export function startExamDiscoveryScheduler(): () => void {
  const timer = setInterval(() => {
    void (async () => {
      try {
        await runLatestExamsMaintenanceTick();
        const settings = await getDiscoverySettings();
        if (!settings.enabled) return;
        const nowMs = Date.now();
        const dueRss =
          settings.sourceStrategy !== "TELEGRAM_ONLY" &&
          isSourceDue(settings.sourceStates.sarkari_rss, nowMs);
        const dueTg =
          Boolean(settings.telegramHandle) &&
          (settings.sourceStrategy === "TELEGRAM_ONLY" ||
            settings.sourceStrategy === "BOTH_MERGED") &&
          isSourceDue(settings.sourceStates.telegram_web, nowMs);
        const dueHtml =
          settings.sourceStrategy !== "TELEGRAM_ONLY" &&
          isSourceDue(settings.sourceStates.sarkari_html, nowMs);
        if (!dueRss && !dueTg && !dueHtml) return;
        await runExamDiscoveryScan({ reason: "scheduled" });
      } catch (err) {
        logger.warn({ err }, "Exam discovery tick failed");
      }
    })();
  }, TICK_MS);
  timer.unref?.();

  return () => {
    clearInterval(timer);
    activeAbort?.abort();
    stopLatestExamsScan();
  };
}
