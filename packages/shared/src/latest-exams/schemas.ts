import { z } from "zod";
import {
  latestExamLifecycleSchema,
  latestExamQualificationSchema,
  latestExamScanModeSchema,
  latestExamStatusSchema,
} from "./enums";

export const latestExamDateItemSchema = z.object({
  label: z.string(),
  value: z.string(),
});
export type LatestExamDateItem = z.infer<typeof latestExamDateItemSchema>;

export const latestExamFeeItemSchema = z.object({
  label: z.string(),
  value: z.string(),
});
export type LatestExamFeeItem = z.infer<typeof latestExamFeeItemSchema>;

export const latestExamAgeSchema = z.object({
  asOnDate: z.string().nullable(),
  minAge: z.string().nullable(),
  maxAge: z.string().nullable(),
  notes: z.array(z.string()),
});
export type LatestExamAge = z.infer<typeof latestExamAgeSchema>;

export const latestExamVacancyRowSchema = z.object({
  postName: z.string(),
  totalPost: z.string(),
  eligibility: z.array(z.string()),
});
export type LatestExamVacancyRow = z.infer<typeof latestExamVacancyRowSchema>;

export const latestExamCategoryVacancyRowSchema = z.object({
  postName: z.string(),
  ur: z.string(),
  obc: z.string(),
  ews: z.string(),
  sc: z.string(),
  st: z.string(),
  total: z.string(),
});
export type LatestExamCategoryVacancyRow = z.infer<
  typeof latestExamCategoryVacancyRowSchema
>;

export const latestExamExtraTableSchema = z.object({
  heading: z.string(),
  headers: z.array(z.string()),
  rows: z.array(z.array(z.string())),
});
export type LatestExamExtraTable = z.infer<typeof latestExamExtraTableSchema>;

export const latestExamFaqItemSchema = z.object({
  question: z.string(),
  answer: z.string(),
});
export type LatestExamFaqItem = z.infer<typeof latestExamFaqItemSchema>;

export const latestExamActionLinkSchema = z.object({
  label: z.string(),
  url: z.string().nullable(),
  host: z.string().nullable(),
  statusText: z.string().nullable(),
  kind: z.enum([
    "APPLY",
    "ADMIT_CARD",
    "RESULT",
    "SCORE_CARD",
    "NOTIFICATION",
    "WEBSITE",
    "SYLLABUS",
    "OTHER",
  ]),
});
export type LatestExamActionLink = z.infer<typeof latestExamActionLinkSchema>;

export const resultStatusSchema = z.enum([
  "LIVE_LINK",
  "DATED",
  "PLACEHOLDER",
  "NONE",
]);
export type ResultStatus = z.infer<typeof resultStatusSchema>;

export const resultInfoSchema = z.object({
  status: resultStatusSchema,
  label: z.enum(["Score Card", "Result"]),
  displayDate: z.string().nullable(),
  isoDate: z.string().nullable(),
  rawText: z.string().nullable(),
  url: z.string().nullable(),
  host: z.string().nullable(),
});
export type ResultInfo = z.infer<typeof resultInfoSchema>;

export const admitCardStatusSchema = z.enum([
  "LIVE_LINK",
  "DATED",
  "RELATIVE",
  "PLACEHOLDER",
  "NONE",
]);
export type AdmitCardStatus = z.infer<typeof admitCardStatusSchema>;

export const admitCardInfoSchema = z.object({
  status: admitCardStatusSchema,
  displayDate: z.string().nullable(),
  isoDate: z.string().nullable(),
  rawText: z.string().nullable(),
  url: z.string().nullable(),
  host: z.string().nullable(),
});
export type AdmitCardInfo = z.infer<typeof admitCardInfoSchema>;

export const latestExamListItemDtoSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  examBody: z.string(),
  advertisementNo: z.string().nullable(),
  totalVacancies: z.number().int().nullable(),
  applicationBeginAt: z.string().nullable(),
  lastDateApply: z.string().nullable(),
  examDateIso: z.string().nullable(),
  publishedAtSource: z.string().nullable(),
  lastSourceUpdateAt: z.string().nullable(),
  updateNote: z.string().nullable(),
  expiresAt: z.string().nullable(),
  detailLoaded: z.boolean(),
  qualifications: z.array(latestExamQualificationSchema),
  minAgeYears: z.number().int().nullable(),
  maxAgeYears: z.number().int().nullable(),
  feeGeneralInr: z.number().int().nullable(),
  hasZeroFee: z.boolean(),
  femaleExempt: z.boolean(),
  stateTags: z.array(z.string()),
  hasExamDate: z.boolean(),
  hasBreakdown: z.boolean(),
  hasLiveApplyLink: z.boolean(),
  admitCard: admitCardInfoSchema.optional(),
  resultInfo: resultInfoSchema.optional(),
  isRecentlyUpdated: z.boolean(),
  isExpiringSoon: z.boolean(),
  lifecycle: latestExamLifecycleSchema,
  status: latestExamStatusSchema,
  linkedExamCycleId: z.string().nullable(),
  linkedExamCycleSlug: z.string().nullable(),
  createdAt: z.string(),
});
export type LatestExamListItemDto = z.infer<typeof latestExamListItemDtoSchema>;

export const latestExamDetailDtoSchema = latestExamListItemDtoSchema.extend({
  sourceUrl: z.string(),
  rawTitle: z.string(),
  shortSummary: z.string().nullable(),
  importantDates: z.array(latestExamDateItemSchema),
  applicationFees: z.array(latestExamFeeItemSchema),
  ageLimit: latestExamAgeSchema,
  vacancyRows: z.array(latestExamVacancyRowSchema),
  categoryVacancies: z.array(latestExamCategoryVacancyRowSchema),
  extraTables: z.array(latestExamExtraTableSchema),
  faqs: z.array(latestExamFaqItemSchema),
  officialLinks: z.array(latestExamActionLinkSchema),
  detailFetchedAt: z.string().nullable(),
  lastCheckedAt: z.string().nullable(),
  updatedAt: z.string(),
});
export type LatestExamDetailDto = z.infer<typeof latestExamDetailDtoSchema>;

export const latestExamsFacetCountsSchema = z.object({
  qualifications: z.record(z.string(), z.number().int()),
  states: z.record(z.string(), z.number().int()),
  freeCount: z.number().int(),
  femaleFreeCount: z.number().int(),
  examDateCount: z.number().int(),
  breakdownCount: z.number().int(),
  liveApplyCount: z.number().int(),
  linkedCalculatorCount: z.number().int(),
  detailLoadedCount: z.number().int(),
  recentlyUpdatedCount: z.number().int().default(0),
  admitCardReadyCount: z.number().int().default(0),
});
export type LatestExamsFacetCountsDto = z.infer<
  typeof latestExamsFacetCountsSchema
>;

export const latestExamsScanStatusSchema = z.object({
  state: z.enum(["IDLE", "RUNNING", "STOPPING", "DONE", "BLOCKED", "ERROR"]),
  mode: latestExamScanModeSchema.nullable(),
  total: z.number().int().min(0),
  processed: z.number().int().min(0),
  inserted: z.number().int().min(0),
  updated: z.number().int().min(0),
  skipped: z.number().int().min(0),
  errors: z.array(z.string()),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastMessage: z.string().nullable(),
});
export type LatestExamsScanStatusDto = z.infer<
  typeof latestExamsScanStatusSchema
>;

export const latestExamsKpiCountsSchema = z.object({
  total: z.number().int(),
  published: z.number().int(),
  draft: z.number().int(),
  hidden: z.number().int(),
  open: z.number().int(),
  upcoming: z.number().int(),
  closingSoon: z.number().int(),
  closed: z.number().int(),
  updatedRecently: z.number().int(),
  expiringSoon: z.number().int(),
});
export type LatestExamsKpiCountsDto = z.infer<
  typeof latestExamsKpiCountsSchema
>;

export const latestExamsSettingsSchema = z.object({
  enabled: z.boolean(),
  autoPublish: z.boolean(),
  supportedOnly: z.boolean(),
  listingUrl: z.url().max(500),
  topListSyncEnabled: z.boolean(),
  topListIntervalHours: z.number().int().min(1).max(24),
  postExamGraceDays: z.number().int().min(3).max(90),
  awaitingExamGraceDays: z.number().int().min(14).max(365),
  backfillClosedWindowDays: z.number().int().min(0).max(180),
  keepLinkedCycles: z.boolean(),
  lastListSyncAt: z.string().nullable(),
  lastPurgeAt: z.string().nullable(),
  lastPurgeCount: z.number().int().min(0),
});
export type LatestExamsSettingsDto = z.infer<typeof latestExamsSettingsSchema>;

export const updateLatestExamsSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  autoPublish: z.boolean().optional(),
  supportedOnly: z.boolean().optional(),
  listingUrl: z.url().max(500).optional(),
  topListSyncEnabled: z.boolean().optional(),
  topListIntervalHours: z.number().int().min(1).max(24).optional(),
  postExamGraceDays: z.number().int().min(3).max(90).optional(),
  awaitingExamGraceDays: z.number().int().min(14).max(365).optional(),
  backfillClosedWindowDays: z.number().int().min(0).max(180).optional(),
  keepLinkedCycles: z.boolean().optional(),
});
export type UpdateLatestExamsSettingsInput = z.infer<
  typeof updateLatestExamsSettingsSchema
>;

export const latestExamScanRequestSchema = z.object({
  mode: latestExamScanModeSchema.optional(),
  deep: z.boolean().optional(),
});
export type LatestExamScanRequestInput = z.infer<
  typeof latestExamScanRequestSchema
>;

export const updateLatestExamSchema = z.object({
  title: z.string().trim().min(2).max(220).optional(),
  examBody: z.string().trim().min(1).max(80).optional(),
  advertisementNo: z.string().trim().max(80).nullable().optional(),
  shortSummary: z.string().trim().max(1_000).nullable().optional(),
  totalVacancies: z.number().int().min(0).max(5_000_000).nullable().optional(),
  applicationBeginAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  lastDateApply: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  examDateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  linkedExamCycleId: z.uuid().nullable().optional(),
  status: latestExamStatusSchema.optional(),
});
export type UpdateLatestExamInput = z.infer<typeof updateLatestExamSchema>;

export const latestExamBulkActionSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(200),
  action: z.enum(["PUBLISH", "HIDE", "DELETE"]),
});
export type LatestExamBulkActionInput = z.infer<
  typeof latestExamBulkActionSchema
>;
