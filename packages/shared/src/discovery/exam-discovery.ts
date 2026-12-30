import { z } from "zod";
import { createExamCycleSchema } from "../admin/exam-cycles";
import { markingSchemeSchema } from "../contracts";
import { paperLanguageSchema, regionTypeSchema } from "../core/enums";

export const DISCOVERY_SOURCE_TYPES = [
  "SARKARI_WEB",
  "TELEGRAM_WEB",
  "MANUAL_URL",
] as const;
export const discoverySourceTypeSchema = z.enum(DISCOVERY_SOURCE_TYPES);
export type DiscoverySourceType = z.infer<typeof discoverySourceTypeSchema>;

export const DISCOVERY_SOURCE_KEYS = [
  "sarkari_rss",
  "sarkari_html",
  "telegram_web",
] as const;
export const discoverySourceKeySchema = z.enum(DISCOVERY_SOURCE_KEYS);
export type DiscoverySourceKey = z.infer<typeof discoverySourceKeySchema>;

export const DISCOVERY_SOURCE_STRATEGIES = [
  "PRIMARY_WITH_FALLBACK",
  "RSS_ONLY",
  "TELEGRAM_ONLY",
  "BOTH_MERGED",
] as const;
export const discoverySourceStrategySchema = z.enum(
  DISCOVERY_SOURCE_STRATEGIES,
);
export type DiscoverySourceStrategy = z.infer<
  typeof discoverySourceStrategySchema
>;

export const DISCOVERY_SCHEDULE_MODES = [
  "AUTO_ADAPTIVE",
  "FAST_WATCH",
  "FIXED",
] as const;
export const discoveryScheduleModeSchema = z.enum(DISCOVERY_SCHEDULE_MODES);
export type DiscoveryScheduleMode = z.infer<typeof discoveryScheduleModeSchema>;

export const DISCOVERY_ITEM_STATUSES = [
  "PENDING",
  "APPROVED",
  "DISMISSED",
] as const;
export const discoveryItemStatusSchema = z.enum(DISCOVERY_ITEM_STATUSES);
export type DiscoveryItemStatus = z.infer<typeof discoveryItemStatusSchema>;

export const DISCOVERY_LIST_FILTERS = [
  "NEW",
  "PENDING",
  "APPROVED",
  "DISMISSED",
  "ALL",
] as const;
export const discoveryListFilterSchema = z.enum(DISCOVERY_LIST_FILTERS);
export type DiscoveryListFilter = z.infer<typeof discoveryListFilterSchema>;

export const discoveryOfficialLinkSchema = z.object({
  label: z.string(),
  url: z.string(),
  host: z.string(),
  category: z.enum(["PRIMARY", "NOTICE", "PORTAL", "OTHER"]).optional(),
});
export type DiscoveryOfficialLink = z.infer<typeof discoveryOfficialLinkSchema>;

export const discoveryAlsoSeenSchema = z.object({
  sourceType: discoverySourceTypeSchema,
  sourceUrl: z.string(),
  publishedAt: z.string().nullable(),
});
export type DiscoveryAlsoSeen = z.infer<typeof discoveryAlsoSeenSchema>;

export const discoverySuggestedPayloadSchema = z.object({
  name: z.string(),
  slug: z.string(),
  examBody: z.string(),
  regionType: regionTypeSchema,
  supportedLanguages: z.array(paperLanguageSchema),
  markingScheme: markingSchemeSchema,
  challengeFeeInr: z.number().int().min(0).max(50_000).nullable(),
  suggestedParserKey: z.string().nullable(),
  allowedHosts: z.array(z.string()),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
  verifyFlags: z.array(z.string()),
  isSupportedBoard: z.boolean(),
  blueprintId: z.string().nullable().optional(),
  blueprintName: z.string().nullable().optional(),
  normalizationPresetKey: z.string().nullable().optional(),
});
export type DiscoverySuggestedPayload = z.infer<
  typeof discoverySuggestedPayloadSchema
>;

export const discoverySourceStats24hSchema = z.object({
  checks: z.number().int().min(0),
  notModified: z.number().int().min(0),
  inserted: z.number().int().min(0),
  lastResetAt: z.string(),
});
export type DiscoverySourceStats24h = z.infer<
  typeof discoverySourceStats24hSchema
>;

export const discoverySourceStateSchema = z.object({
  lastAttemptAt: z.string().nullable().optional(),
  lastSuccessAt: z.string().nullable().optional(),
  lastStatus: z
    .enum(["OK", "NOT_MODIFIED", "BLOCKED", "ERROR"])
    .nullable()
    .optional(),
  lastError: z.string().nullable().optional(),
  etag: z.string().nullable().optional(),
  lastModified: z.string().nullable().optional(),
  lastContentSha256: z.string().nullable().optional(),
  consecutiveFailures: z.number().int().min(0).default(0),
  nextRunAt: z.string().nullable().optional(),
  stats24h: discoverySourceStats24hSchema.optional(),
});
export type DiscoverySourceState = z.infer<typeof discoverySourceStateSchema>;

export const discoveryScheduleConfigSchema = z.object({
  peakStartHourIst: z.number().int().min(0).max(23).default(9),
  peakEndHourIst: z.number().int().min(0).max(23).default(22),
  rssPeakIntervalMs: z
    .number()
    .int()
    .min(300_000)
    .max(86_400_000)
    .default(600_000),
  rssOffPeakIntervalMs: z
    .number()
    .int()
    .min(300_000)
    .max(86_400_000)
    .default(3_600_000),
  telegramPeakIntervalMs: z
    .number()
    .int()
    .min(300_000)
    .max(86_400_000)
    .default(900_000),
  telegramOffPeakIntervalMs: z
    .number()
    .int()
    .min(300_000)
    .max(86_400_000)
    .default(5_400_000),
  htmlBackfillIntervalMs: z
    .number()
    .int()
    .min(3_600_000)
    .max(604_800_000)
    .default(86_400_000),
});
export type DiscoveryScheduleConfig = z.infer<
  typeof discoveryScheduleConfigSchema
>;

export const discoveryLastScanSummarySchema = z.object({
  at: z.string(),
  status: z.enum(["OK", "NOT_MODIFIED", "BLOCKED", "ERROR"]),
  inserted: z.number().int().min(0),
  merged: z.number().int().min(0),
  skippedExisting: z.number().int().min(0),
  notModifiedSources: z.array(discoverySourceKeySchema),
  ranFallback: z.boolean(),
  errors: z.array(z.string()),
});
export type DiscoveryLastScanSummary = z.infer<
  typeof discoveryLastScanSummarySchema
>;

export const discoverySettingsSchema = z.object({
  enabled: z.boolean(),
  sourceStrategy: discoverySourceStrategySchema,
  scheduleMode: discoveryScheduleModeSchema,
  intervalMs: z.number().int().min(300_000).max(86_400_000),
  sarkariUrl: z.url().max(500),
  sarkariRssUrl: z.url().max(500),
  telegramHandle: z.string().trim().max(120).nullable(),
  supportedOnly: z.boolean(),
  fastWatchUntil: z.string().nullable().optional(),
  scheduleConfig: discoveryScheduleConfigSchema,
  sourceStates: z.partialRecord(
    discoverySourceKeySchema,
    discoverySourceStateSchema,
  ),
  lastScanSummary: discoveryLastScanSummarySchema.nullable().optional(),
  lastRunAt: z.string().nullable().optional(),
  lastStatus: z.enum(["OK", "BLOCKED", "ERROR"]).nullable().optional(),
  lastError: z.string().nullable().optional(),
});
export type DiscoverySettingsDto = z.infer<typeof discoverySettingsSchema>;

export const updateDiscoverySettingsSchema = z.object({
  enabled: z.boolean().optional(),
  sourceStrategy: discoverySourceStrategySchema.optional(),
  scheduleMode: discoveryScheduleModeSchema.optional(),
  intervalMs: z.number().int().min(300_000).max(86_400_000).optional(),
  sarkariUrl: z.url().max(500).optional(),
  sarkariRssUrl: z.url().max(500).optional(),
  telegramHandle: z.string().trim().max(120).nullable().optional(),
  supportedOnly: z.boolean().optional(),
  scheduleConfig: discoveryScheduleConfigSchema.partial().optional(),
});
export type UpdateDiscoverySettingsInput = z.infer<
  typeof updateDiscoverySettingsSchema
>;

export const importDiscoveryUrlSchema = z.object({
  url: z.url().max(1024),
  titleOverride: z.string().trim().min(2).max(200).optional(),
});
export type ImportDiscoveryUrlInput = z.infer<typeof importDiscoveryUrlSchema>;

export const scanDiscoveryInputSchema = z.object({
  deep: z.boolean().optional(),
});
export type ScanDiscoveryInput = z.infer<typeof scanDiscoveryInputSchema>;

export const markDiscoverySeenSchema = z.object({
  ids: z.array(z.uuid()).max(200).optional(),
});
export type MarkDiscoverySeenInput = z.infer<typeof markDiscoverySeenSchema>;

export const fastWatchDiscoverySchema = z.object({
  durationMinutes: z.number().int().min(0).max(720).default(120),
});
export type FastWatchDiscoveryInput = z.infer<typeof fastWatchDiscoverySchema>;

export const approveDiscoverySchema = createExamCycleSchema.extend({
  parserTemplateKey: z.string().trim().max(100).nullable().optional(),
});
export type ApproveDiscoveryInput = z.infer<typeof approveDiscoverySchema>;

export const dismissDiscoverySchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
export type DismissDiscoveryInput = z.infer<typeof dismissDiscoverySchema>;

export const discoveryItemDtoSchema = z.object({
  id: z.uuid(),
  sourceType: discoverySourceTypeSchema,
  sourceUrl: z.string(),
  canonicalExamKey: z.string().nullable(),
  alsoSeenIn: z.array(discoveryAlsoSeenSchema),
  sourceRank: z.number().int().nullable(),
  rawTitle: z.string(),
  publishedAtSource: z.string().nullable(),
  seenAt: z.string().nullable(),
  officialLinks: z.array(discoveryOfficialLinkSchema),
  detectedHosts: z.array(z.string()),
  suggestedPayload: discoverySuggestedPayloadSchema,
  duplicateCycleId: z.string().nullable(),
  status: discoveryItemStatusSchema,
  createdCycleId: z.string().nullable(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  dismissReason: z.string().nullable(),
  createdAt: z.string(),
});
export type DiscoveryItemDto = z.infer<typeof discoveryItemDtoSchema>;

/** Normalizes `@Handle`, `https://t.me/Handle`, or `t.me/s/Handle` -> `Handle`. */
export function normalizeTelegramChannelHandle(
  input: string | null | undefined,
): string | null {
  if (!input) return null;
  let cleaned = input.trim();
  if (!cleaned) return null;
  cleaned =
    cleaned
      .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?/i, "")
      .replace(/^@+/, "")
      .split(/[/?#]/)[0]
      ?.trim() ?? "";
  if (!cleaned || !/^[A-Za-z0-9_]{3,64}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}
