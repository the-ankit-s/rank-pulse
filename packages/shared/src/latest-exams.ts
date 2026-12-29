import { z } from "zod";

export const LATEST_EXAM_STATUSES = ["DRAFT", "PUBLISHED", "HIDDEN"] as const;
export const latestExamStatusSchema = z.enum(LATEST_EXAM_STATUSES);
export type LatestExamStatus = z.infer<typeof latestExamStatusSchema>;

export const LATEST_EXAM_LIFECYCLES = [
  "UPCOMING",
  "OPEN",
  "CLOSING_SOON",
  "CLOSED",
] as const;
export const latestExamLifecycleSchema = z.enum(LATEST_EXAM_LIFECYCLES);
export type LatestExamLifecycle = z.infer<typeof latestExamLifecycleSchema>;

export const LATEST_EXAM_SCAN_MODES = [
  "RSS",
  "FULL_ACTIVE",
  "REFRESH_PENDING",
] as const;
export const latestExamScanModeSchema = z.enum(LATEST_EXAM_SCAN_MODES);
export type LatestExamScanMode = z.infer<typeof latestExamScanModeSchema>;

export const LATEST_EXAM_QUALIFICATIONS = [
  "10TH",
  "12TH",
  "ITI",
  "DIPLOMA",
  "GRADUATE",
  "ENGINEERING",
  "POST_GRAD",
  "MEDICAL",
  "TEACHING",
] as const;
export const latestExamQualificationSchema = z.enum(LATEST_EXAM_QUALIFICATIONS);
export type LatestExamQualification = z.infer<
  typeof latestExamQualificationSchema
>;

export const LATEST_EXAM_QUALIFICATION_LABELS: Record<
  LatestExamQualification,
  string
> = {
  "10TH": "10th Pass",
  "12TH": "12th Pass",
  ITI: "ITI",
  DIPLOMA: "Diploma",
  GRADUATE: "Graduate",
  ENGINEERING: "B.Tech / BE",
  POST_GRAD: "Post Grad",
  MEDICAL: "Medical / Nursing",
  TEACHING: "B.Ed / TET",
};

export const LATEST_EXAM_SORT_OPTIONS = [
  "NEWEST_PUBLISHED",
  "CLOSING_SOONEST",
  "MOST_VACANCIES",
  "RECENTLY_UPDATED",
  "EXAM_DATE_SOONEST",
] as const;
export const latestExamSortSchema = z.enum(LATEST_EXAM_SORT_OPTIONS);
export type LatestExamSortOption = z.infer<typeof latestExamSortSchema>;

export const LATEST_EXAM_FEE_FILTERS = [
  "ALL",
  "FREE",
  "FEMALE_FREE",
  "LTE_100",
  "LTE_500",
] as const;
export const latestExamFeeFilterSchema = z.enum(LATEST_EXAM_FEE_FILTERS);
export type LatestExamFeeFilter = z.infer<typeof latestExamFeeFilterSchema>;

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

export type LatestExamsPresetKey = "BALANCED" | "LIVE_PEAK" | "MANUAL";

export interface LatestExamsSettingsPreset {
  key: LatestExamsPresetKey;
  label: string;
  description: string;
  values: {
    enabled: boolean;
    autoPublish: boolean;
    supportedOnly: boolean;
    topListSyncEnabled: boolean;
    topListIntervalHours: number;
    postExamGraceDays: number;
    awaitingExamGraceDays: number;
    backfillClosedWindowDays: number;
    keepLinkedCycles: boolean;
  };
}

export const LATEST_EXAMS_SETTINGS_PRESETS: readonly LatestExamsSettingsPreset[] =
  [
    {
      key: "BALANCED",
      label: "Balanced (Recommended)",
      description: "Checks every 6h, publishes live, keeps 15d after exam",
      values: {
        enabled: true,
        autoPublish: true,
        supportedOnly: false,
        topListSyncEnabled: true,
        topListIntervalHours: 6,
        postExamGraceDays: 15,
        awaitingExamGraceDays: 120,
        backfillClosedWindowDays: 60,
        keepLinkedCycles: true,
      },
    },
    {
      key: "LIVE_PEAK",
      label: "Live Peak",
      description: "Checks every 2h, longer 30d post-exam retention",
      values: {
        enabled: true,
        autoPublish: true,
        supportedOnly: false,
        topListSyncEnabled: true,
        topListIntervalHours: 2,
        postExamGraceDays: 30,
        awaitingExamGraceDays: 180,
        backfillClosedWindowDays: 90,
        keepLinkedCycles: true,
      },
    },
    {
      key: "MANUAL",
      label: "Manual / Quiet",
      description: "Auto-sync paused, new imports held in Draft",
      values: {
        enabled: false,
        autoPublish: false,
        supportedOnly: false,
        topListSyncEnabled: false,
        topListIntervalHours: 12,
        postExamGraceDays: 15,
        awaitingExamGraceDays: 120,
        backfillClosedWindowDays: 30,
        keepLinkedCycles: true,
      },
    },
  ] as const;

export function matchLatestExamsPreset(
  values: LatestExamsSettingsPreset["values"],
): LatestExamsPresetKey | "CUSTOM" {
  for (const preset of LATEST_EXAMS_SETTINGS_PRESETS) {
    const p = preset.values;
    if (
      values.enabled === p.enabled &&
      values.autoPublish === p.autoPublish &&
      values.supportedOnly === p.supportedOnly &&
      values.topListSyncEnabled === p.topListSyncEnabled &&
      values.topListIntervalHours === p.topListIntervalHours &&
      values.postExamGraceDays === p.postExamGraceDays &&
      values.awaitingExamGraceDays === p.awaitingExamGraceDays &&
      values.backfillClosedWindowDays === p.backfillClosedWindowDays &&
      values.keepLinkedCycles === p.keepLinkedCycles
    ) {
      return preset.key;
    }
  }
  return "CUSTOM";
}

/** Computes live application lifecycle from ISO YYYY-MM-DD dates in IST (+05:30). */
export function computeLatestExamLifecycle(
  applicationBeginAt: string | null | undefined,
  lastDateApply: string | null | undefined,
  nowMs: number = Date.now(),
): LatestExamLifecycle {
  const istToday = new Date(nowMs + 5.5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  if (lastDateApply && istToday > lastDateApply) {
    return "CLOSED";
  }
  if (applicationBeginAt && istToday < applicationBeginAt) {
    return "UPCOMING";
  }
  if (lastDateApply) {
    const todayMs = Date.parse(`${istToday}T00:00:00Z`);
    const endMs = Date.parse(`${lastDateApply}T00:00:00Z`);
    const daysLeft = Math.round((endMs - todayMs) / 86_400_000);
    if (daysLeft >= 0 && daysLeft <= 5) {
      return "CLOSING_SOON";
    }
  }
  return "OPEN";
}

function addDaysIsoUtc(isoDate: string, days: number): Date {
  const baseMs = Date.parse(`${isoDate}T18:29:59.000Z`);
  return new Date(baseMs + days * 86_400_000);
}

/**
 * Computes automatic zero-maintenance expiry timestamp for a recruitment notice:
 * - Announced exam date -> examDate + postExamGraceDays (default 15d)
 * - No exam date yet -> lastDateApply + awaitingExamGraceDays (default 120d)
 * - Neither date known -> publishedAtSource (or now) + 90d
 */
export function computeLatestExamExpiresAt(params: {
  examDateIso?: string | null;
  lastDateApply?: string | null;
  publishedAtSource?: Date | null;
  postExamGraceDays?: number;
  awaitingExamGraceDays?: number;
  nowMs?: number;
}): Date {
  const postExamDays = Math.max(3, params.postExamGraceDays ?? 15);
  const awaitingDays = Math.max(14, params.awaitingExamGraceDays ?? 120);

  if (params.examDateIso && /^\d{4}-\d{2}-\d{2}$/.test(params.examDateIso)) {
    return addDaysIsoUtc(params.examDateIso, postExamDays);
  }
  if (
    params.lastDateApply &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.lastDateApply)
  ) {
    return addDaysIsoUtc(params.lastDateApply, awaitingDays);
  }
  const baseMs =
    params.publishedAtSource &&
    Number.isFinite(params.publishedAtSource.getTime())
      ? params.publishedAtSource.getTime()
      : (params.nowMs ?? Date.now());
  return new Date(baseMs + 90 * 86_400_000);
}

export interface LatestExamExtractedFacets {
  qualifications: LatestExamQualification[];
  minAgeYears: number | null;
  maxAgeYears: number | null;
  feeGeneralInr: number | null;
  hasZeroFee: boolean;
  femaleExempt: boolean;
  stateTags: string[];
}

const STATE_PATTERNS: Array<{ code: string; re: RegExp }> = [
  {
    code: "UP",
    re: /\b(?:uttar\s*pradesh|uppsc|upsssc|upessc|upsrtc|allahabad|lucknow|agra|mathura|firozabad|mainpuri|unnao)\b|\bup\s+(?:police|basic|special|tgt|pgt|si|constable|home|board)/i,
  },
  { code: "BR", re: /\b(?:bihar|bpsc|bssc|patna)\b/i },
  { code: "MP", re: /\b(?:madhya\s*pradesh|mppsc|mpesb|bhopal)\b/i },
  { code: "RJ", re: /\b(?:rajasthan|rpsc|rsmssb|jaipur|rvunl)\b/i },
  { code: "HR", re: /\b(?:haryana|hssc|hpsc|chandigarh)\b/i },
  { code: "DL", re: /\b(?:delhi|dsssb|delhi\s*university|\bdu\b)\b/i },
  { code: "MH", re: /\b(?:maharashtra|mpsc|mumbai|pune|nagpur)\b/i },
  {
    code: "UK",
    re: /\b(?:uttarakhand|ukpsc|uksssc|haldwani|haridwar|dehradun)\b/i,
  },
  { code: "WB", re: /\b(?:west\s*bengal|wbpsc|kolkata)\b/i },
  { code: "TN", re: /\b(?:tamil\s*nadu|tnpsc|chennai|madurai)\b/i },
  { code: "KA", re: /\b(?:karnataka|kpsc|bengaluru|bangalore)\b/i },
  { code: "GJ", re: /\b(?:gujarat|gpsc|ahmedabad|gandhinagar)\b/i },
  { code: "PB", re: /\b(?:punjab|ppsc)\b/i },
  { code: "JH", re: /\b(?:jharkhand|jpsc|jssc|ranchi)\b/i },
  { code: "CG", re: /\b(?:chhattisgarh|cgpsc|raipur)\b/i },
  { code: "OD", re: /\b(?:odisha|opsc|bhubaneswar)\b/i },
  { code: "AP", re: /\b(?:andhra\s*pradesh|appsc|visakhapatnam)\b/i },
  { code: "TS", re: /\b(?:telangana|tspsc|hyderabad)\b/i },
  { code: "AS", re: /\b(?:assam|apsc|guwahati)\b/i },
  { code: "HP", re: /\b(?:himachal\s*pradesh|hppsc|shimla)\b/i },
  { code: "JK", re: /\b(?:jammu|kashmir|jkpsc|jkssb)\b/i },
];

export const LATEST_EXAM_STATE_LABELS: Record<string, string> = {
  ALL_INDIA: "All India",
  UP: "Uttar Pradesh",
  BR: "Bihar",
  MP: "Madhya Pradesh",
  RJ: "Rajasthan",
  HR: "Haryana / Chandigarh",
  DL: "Delhi",
  MH: "Maharashtra",
  UK: "Uttarakhand",
  WB: "West Bengal",
  TN: "Tamil Nadu",
  KA: "Karnataka",
  GJ: "Gujarat",
  PB: "Punjab",
  JH: "Jharkhand",
  CG: "Chhattisgarh",
  OD: "Odisha",
  AP: "Andhra Pradesh",
  TS: "Telangana",
  AS: "Assam",
  HP: "Himachal Pradesh",
  JK: "Jammu & Kashmir",
};

const NATIONAL_BOARDS = new Set([
  "SSC",
  "RRB",
  "UPSC",
  "IBPS",
  "SBI",
  "RBI",
  "LIC",
  "INSURANCE",
  "DEFENCE",
  "NTA",
  "ESIC",
  "DRDO",
  "ISRO",
]);

function parseNumericAge(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /\b(1[4-9]|[2-6]\d)\b/.exec(raw);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1], 10);
  return Number.isFinite(val) && val >= 14 && val <= 65 ? val : null;
}

function parseInrAmount(raw: string): number | null {
  if (/\b(?:free|nil|exempt|no\s+fee|0\s*\/-)\b/i.test(raw)) return 0;
  const m = /(?:rs\.?|₹|inr)?\s*([\d,]{1,6})(?:\s*\/-)?/i.exec(raw);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1].replace(/,/g, ""), 10);
  return Number.isFinite(val) && val >= 0 && val <= 25_000 ? val : null;
}

/**
 * Extracts compact indexed filter facets from a parsed exam notice (or card title when lazy).
 */
export function extractLatestExamFilterFacets(input: {
  title: string;
  examBody?: string;
  vacancyRows?: LatestExamVacancyRow[];
  applicationFees?: LatestExamFeeItem[];
  ageLimit?: LatestExamAge;
  extraTables?: LatestExamExtraTable[];
}): LatestExamExtractedFacets {
  const eligText = (input.vacancyRows ?? [])
    .map((v) => `${v.postName} ${v.eligibility.join(" ")}`)
    .join(" ");
  const qualHaystack = `${input.title} ${eligText}`.toLowerCase();

  const qualifications: LatestExamQualification[] = [];
  const pushIf = (q: LatestExamQualification, re: RegExp) => {
    if (re.test(qualHaystack)) qualifications.push(q);
  };
  pushIf("10TH", /10th|matric|high\s*school|sslc/);
  pushIf("12TH", /12th|intermediate|10\+2|higher\s*secondary/);
  pushIf("ITI", /\biti\b|ncvt|scvt|trade\s*certificate|apprentice/);
  pushIf("DIPLOMA", /diploma|polytechnic/);
  pushIf(
    "GRADUATE",
    /bachelor|graduat|degree\s+in\s+any|\bb\.a\b|\bb\.sc\b|\bb\.com\b|\bbba\b|\bbca\b/,
  );
  pushIf("ENGINEERING", /b\.?tech|\bb\.?e\b|engineering/);
  pushIf(
    "POST_GRAD",
    /master|m\.?sc|m\.?tech|\bm\.a\b|\bmba\b|\bmca\b|post\s*graduat|pg\s+degree/,
  );
  pushIf(
    "MEDICAL",
    /\bmbbs\b|\bbds\b|nursing|\bgnm\b|\banm\b|b\.?pharma|d\.?pharma|paramedical|medical\s+officer/,
  );
  pushIf(
    "TEACHING",
    /b\.?ed|d\.?el\.?ed|\bctet\b|\btet\b|special\s*educator|teacher|\btgt\b|\bpgt\b/,
  );

  const minAgeYears = parseNumericAge(input.ageLimit?.minAge);
  const maxAgeYears = parseNumericAge(input.ageLimit?.maxAge);

  const fees = input.applicationFees ?? [];
  let feeGeneralInr: number | null = null;
  let hasZeroFee = false;
  let femaleExempt = false;

  for (const f of fees) {
    const combined = `${f.label} ${f.value}`;
    if (/no\s+application\s+fee|\bfree\b|\bnil\b|\b0\s*\/-/i.test(combined)) {
      if (
        /general|\bur\b|no\s+application\s+fee|all\s+categor/i.test(f.label) ||
        /\b0\s*\/-/i.test(f.value)
      ) {
        hasZeroFee = true;
      }
    }
    if (
      /female/i.test(f.label) &&
      /\b0\s*\/-|\bfree\b|\bnil\b|exempt/i.test(f.value)
    ) {
      femaleExempt = true;
    }
    if (
      feeGeneralInr === null &&
      /general|\bur\b|all\s*categor/i.test(f.label)
    ) {
      const amt = parseInrAmount(f.value);
      if (amt !== null) {
        feeGeneralInr = amt;
        if (amt === 0) hasZeroFee = true;
      }
    }
  }

  const stateHaystack = [
    input.title,
    ...(input.extraTables ?? []).flatMap((t) =>
      t.headers.some((h) => /state/i.test(h))
        ? t.rows.map((r) => r[0] ?? "")
        : [],
    ),
  ].join(" ");

  const stateTags: string[] = [];
  for (const st of STATE_PATTERNS) {
    if (st.re.test(stateHaystack)) {
      stateTags.push(st.code);
    }
  }
  if (
    stateTags.length === 0 &&
    input.examBody &&
    NATIONAL_BOARDS.has(input.examBody.toUpperCase())
  ) {
    stateTags.push("ALL_INDIA");
  }

  return {
    qualifications,
    minAgeYears,
    maxAgeYears,
    feeGeneralInr,
    hasZeroFee,
    femaleExempt,
    stateTags: [...new Set(stateTags)].slice(0, 12),
  };
}

/** Pure client helper checking candidate age/DOB eligibility against notice bounds. */
export function checkAgeEligibility(params: {
  ageYears?: number | null;
  dobIso?: string | null;
  ageLimit: LatestExamAge;
}): {
  status: "ELIGIBLE" | "BELOW_MIN" | "ABOVE_MAX" | "UNKNOWN";
  computedAge: number | null;
  minAge: number | null;
  maxAge: number | null;
  referenceDate: string | null;
} {
  const minAge = parseNumericAge(params.ageLimit.minAge);
  const maxAge = parseNumericAge(params.ageLimit.maxAge);
  const refRaw = params.ageLimit.asOnDate;

  let refDate = new Date();
  let refLabel: string | null = null;
  if (refRaw) {
    const m = /(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/.exec(refRaw);
    if (m?.[1] && m[2] && m[3]) {
      const parsed = new Date(
        Date.UTC(
          Number.parseInt(m[3], 10),
          Number.parseInt(m[2], 10) - 1,
          Number.parseInt(m[1], 10),
        ),
      );
      if (Number.isFinite(parsed.getTime())) {
        refDate = parsed;
        refLabel = refRaw;
      }
    }
  }

  let computedAge: number | null = null;
  if (params.dobIso && /^\d{4}-\d{2}-\d{2}$/.test(params.dobIso)) {
    const dob = new Date(`${params.dobIso}T00:00:00Z`);
    if (Number.isFinite(dob.getTime())) {
      let yrs = refDate.getUTCFullYear() - dob.getUTCFullYear();
      const mDiff = refDate.getUTCMonth() - dob.getUTCMonth();
      if (
        mDiff < 0 ||
        (mDiff === 0 && refDate.getUTCDate() < dob.getUTCDate())
      ) {
        yrs--;
      }
      computedAge = Math.max(0, yrs);
    }
  } else if (
    typeof params.ageYears === "number" &&
    Number.isFinite(params.ageYears) &&
    params.ageYears > 0
  ) {
    computedAge = Math.floor(params.ageYears);
  }

  if (computedAge === null || (minAge === null && maxAge === null)) {
    return {
      status: "UNKNOWN",
      computedAge,
      minAge,
      maxAge,
      referenceDate: refLabel,
    };
  }
  if (minAge !== null && computedAge < minAge) {
    return {
      status: "BELOW_MIN",
      computedAge,
      minAge,
      maxAge,
      referenceDate: refLabel,
    };
  }
  if (maxAge !== null && computedAge > maxAge) {
    return {
      status: "ABOVE_MAX",
      computedAge,
      minAge,
      maxAge,
      referenceDate: refLabel,
    };
  }
  return {
    status: "ELIGIBLE",
    computedAge,
    minAge,
    maxAge,
    referenceDate: refLabel,
  };
}

function formatReadableIsoDate(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (!Number.isFinite(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats DD/MM/YYYY, DD/MM/YYYY (05:00 PM), or YYYY-MM-DD consistently into
 * "17 Dec 2026" / "03 Jan 2027 · 5:00 PM", leaving non-date phrases intact.
 */
export function formatReadableNoticeDate(
  raw: string | null | undefined,
): string {
  if (!raw) return "—";
  const text = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (isoMatch?.[1] && isoMatch[2] && isoMatch[3]) {
    const mIdx = Number.parseInt(isoMatch[2], 10) - 1;
    const month = SHORT_MONTHS[mIdx];
    if (month) return `${isoMatch[3]} ${month} ${isoMatch[1]}`;
  }
  const inMatch =
    /(\d{1,2})[/-](\d{1,2})[/-](20\d{2})(?:\s*\(?(\d{1,2}:\d{2}\s*(?:AM|PM))\)?)?/i.exec(
      text,
    );
  if (inMatch?.[1] && inMatch[2] && inMatch[3]) {
    const mIdx = Number.parseInt(inMatch[2], 10) - 1;
    const month = SHORT_MONTHS[mIdx];
    if (month) {
      const day = inMatch[1].padStart(2, "0");
      const time = inMatch[4]
        ? ` · ${inMatch[4].toUpperCase().replace(/^0/, "")}`
        : "";
      return `${day} ${month} ${inMatch[3]}${time}`;
    }
  }
  return text.replace(/\s*\.\s*$/, "");
}

/** Formats vacancy post counts with proper singular/plural ("1 post" vs "2 posts"). */
export function formatPostCount(
  raw: string | number | null | undefined,
): string {
  if (raw === null || raw === undefined) return "—";
  const cleaned = String(raw).trim();
  if (!cleaned) return "—";
  const parsed = Number.parseInt(cleaned.replace(/,/g, ""), 10);
  if (Number.isFinite(parsed) && /^[\d,]+$/.test(cleaned)) {
    return `${parsed.toLocaleString("en-IN")} ${parsed === 1 ? "post" : "posts"}`;
  }
  return cleaned;
}

export type LatestExamApplicationMode =
  "ONLINE" | "OFFLINE" | "ONLINE_AND_OFFLINE";

/** Detects whether a recruitment accepts Online, Offline/Hard Copy, or both. */
export function detectApplicationMode(input: {
  rawTitle?: string | null;
  shortSummary?: string | null;
  importantDates?: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
}): LatestExamApplicationMode {
  const hay = [
    input.rawTitle ?? "",
    input.shortSummary ?? "",
    ...(input.importantDates ?? []).map((d) => d.label),
  ].join(" ");
  const hasOffline = /\boffline\b|hard\s*copy|by\s*post|speed\s*post/i.test(
    hay,
  );
  const hasApplyOnlineLink = (input.officialLinks ?? []).some(
    (l) => l.kind === "APPLY",
  );
  const hasOnline =
    hasApplyOnlineLink || /\bapply\s+online\b|\bonline\s+form\b/i.test(hay);
  if (hasOffline && hasOnline) return "ONLINE_AND_OFFLINE";
  if (hasOffline) return "OFFLINE";
  return "ONLINE";
}

/** Replaces generic "OTHER" board codes with clean student-facing labels. */
export function formatBoardDisplayLabel(
  examBody: string,
  stateTags?: string[],
  title?: string,
): string {
  const upper = examBody.toUpperCase();
  if (upper === "STATE_SCHOOL") {
    const st = stateTags?.find((s) => s !== "ALL_INDIA");
    return st ? `${st} School` : "State School";
  }
  if (upper === "HIGH_COURT") return "High Court";
  if (upper === "INSTITUTE") return "University / Inst.";
  if (upper === "MEDICAL") return "Medical";
  if (upper === "INSURANCE") return "Insurance";
  if (upper === "DEFENCE") return "Defence";
  if (upper === "POLICE") {
    const st = stateTags?.find((s) => s !== "ALL_INDIA");
    return st ? `${st} Police` : "Police";
  }
  if (upper !== "OTHER") return examBody;

  const t = (title ?? "").toLowerCase();
  const st = stateTags?.find((s) => s !== "ALL_INDIA");
  if (/school|kgbv|shiksha|educator|basic\s+education/.test(t)) {
    return st ? `${st} School` : "Education";
  }
  if (/university|\biim\b|\biit\b|\biiit\b|\bnit\b|college/.test(t)) {
    return "University / Inst.";
  }
  if (/hospital|pgimer|aiims|niper|medical|clinic/.test(t)) {
    return "Medical";
  }
  if (
    /\biocl\b|\bnlc\b|\bnpc\b|refinery|dockyard|limited|corporation/.test(t)
  ) {
    return "PSU / Apprentice";
  }
  if (st) return `${st} State`;
  return "All India";
}

const QUAL_RANK_ORDER: LatestExamQualification[] = [
  "10TH",
  "ITI",
  "12TH",
  "DIPLOMA",
  "GRADUATE",
  "ENGINEERING",
  "TEACHING",
  "MEDICAL",
  "POST_GRAD",
];

/** Produces a concise qualification range/summary instead of truncating the lowest 3 tags. */
export function summarizeQualifications(
  quals: LatestExamQualification[],
): string | null {
  if (quals.length === 0) return null;
  const sorted = [...new Set(quals)].sort(
    (a, b) => QUAL_RANK_ORDER.indexOf(a) - QUAL_RANK_ORDER.indexOf(b),
  );
  if (sorted.length <= 2) {
    return sorted.map((q) => LATEST_EXAM_QUALIFICATION_LABELS[q]).join(" · ");
  }
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return null;
  const short = (q: LatestExamQualification) =>
    q === "10TH"
      ? "10th"
      : q === "12TH"
        ? "12th"
        : q === "ENGINEERING"
          ? "B.Tech"
          : q === "POST_GRAD"
            ? "Post Grad"
            : q === "TEACHING"
              ? "B.Ed/TET"
              : q === "MEDICAL"
                ? "Medical"
                : LATEST_EXAM_QUALIFICATION_LABELS[q];
  return `${short(first)} – ${short(last)}`;
}

const ADMIT_CARD_LABEL_RE = /admit\s*card|hall\s*ticket|call\s*letter/i;
const ADMIT_CARD_PLACEHOLDER_RE =
  /^(?:before\s+exam\.?|as\s+per\s+schedule\.?|soon|tba|notify\s+soon|available\s+soon|to\s+be\s+announced\.?|release\s+soon\.?)$/i;
const EXAM_DATE_PLACEHOLDER_RE =
  /^(?:as\s+per\s+schedule\.?|soon|tba|notify\s+soon|to\s+be\s+announced\.?|notified\s+soon\.?|will\s+be\s+(?:notified|updated|announced)\.?)$/i;

const NOTICE_MONTH_MAP: Record<string, { num: number; short: string }> = {
  jan: { num: 1, short: "Jan" },
  january: { num: 1, short: "Jan" },
  feb: { num: 2, short: "Feb" },
  february: { num: 2, short: "Feb" },
  mar: { num: 3, short: "Mar" },
  march: { num: 3, short: "Mar" },
  apr: { num: 4, short: "Apr" },
  april: { num: 4, short: "Apr" },
  may: { num: 5, short: "May" },
  jun: { num: 6, short: "Jun" },
  june: { num: 6, short: "Jun" },
  jul: { num: 7, short: "Jul" },
  july: { num: 7, short: "Jul" },
  aug: { num: 8, short: "Aug" },
  august: { num: 8, short: "Aug" },
  sep: { num: 9, short: "Sep" },
  sept: { num: 9, short: "Sep" },
  september: { num: 9, short: "Sep" },
  oct: { num: 10, short: "Oct" },
  october: { num: 10, short: "Oct" },
  nov: { num: 11, short: "Nov" },
  november: { num: 11, short: "Nov" },
  dec: { num: 12, short: "Dec" },
  december: { num: 12, short: "Dec" },
};

function parseDateValueToIso(raw: string): string | null {
  const isoMatch = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(raw);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const inMatch = /(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/.exec(raw);
  if (!inMatch) return null;
  const day = Number.parseInt(inMatch[1] ?? "", 10);
  const month = Number.parseInt(inMatch[2] ?? "", 10);
  const year = Number.parseInt(inMatch[3] ?? "", 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Parses numeric dates (`10/10/2026`), textual dates (`25 January 2027`),
 * and day ranges (`10 – 11 October 2026`, `26-27 February 2027`) into an ISO
 * start date (`YYYY-MM-DD`). Month-only strings like `"December 2026"` return
 * `null` so we never fabricate an exact day.
 */
export function parseFlexibleNoticeDateToIso(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const numeric = parseDateValueToIso(cleaned);
  if (numeric) return numeric;

  const rangeOrTextMatch =
    /\b(\d{1,2})(?:\s*(?:[-–—&/,]|to)\s*\d{1,2})?\s+([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(
      cleaned,
    );
  if (!rangeOrTextMatch) return null;
  const day = Number.parseInt(rangeOrTextMatch[1] ?? "", 10);
  const monthKey = (rangeOrTextMatch[2] ?? "").toLowerCase();
  const year = Number.parseInt(rangeOrTextMatch[3] ?? "", 10);
  const monthEntry = NOTICE_MONTH_MAP[monthKey];
  if (!monthEntry || day < 1 || day > 31) return null;
  return `${year}-${String(monthEntry.num).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseFlexibleEndDateIso(raw: string): string | null {
  const rangeMatch =
    /\b\d{1,2}\s*(?:[-–—&/,]|to)\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(
      raw.trim(),
    );
  if (rangeMatch) {
    const endDay = Number.parseInt(rangeMatch[1] ?? "", 10);
    const monthEntry = NOTICE_MONTH_MAP[(rangeMatch[2] ?? "").toLowerCase()];
    const year = Number.parseInt(rangeMatch[3] ?? "", 10);
    if (monthEntry && endDay >= 1 && endDay <= 31) {
      return `${year}-${String(monthEntry.num).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;
    }
  }
  return parseFlexibleNoticeDateToIso(raw);
}

/** Formats textual exam dates & ranges concisely (e.g. `"10 – 11 October 2026"` → `"10–11 Oct 2026"`). */
export function formatExamDateRangeDisplay(raw: string): string {
  const cleaned = raw.trim().replace(/\s*\.+\s*$/, "");
  if (!cleaned) return "TBA";
  if (parseDateValueToIso(cleaned)) return formatReadableNoticeDate(cleaned);

  const rangeMatch =
    /\b(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(
      cleaned,
    );
  if (rangeMatch) {
    const monthEntry = NOTICE_MONTH_MAP[(rangeMatch[3] ?? "").toLowerCase()];
    if (monthEntry) {
      return `${rangeMatch[1]}–${rangeMatch[2]} ${monthEntry.short} ${rangeMatch[4]}`;
    }
  }

  const singleTextMatch = /\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(
    cleaned,
  );
  if (singleTextMatch) {
    const monthEntry =
      NOTICE_MONTH_MAP[(singleTextMatch[2] ?? "").toLowerCase()];
    if (monthEntry) {
      return `${String(singleTextMatch[1]).padStart(2, "0")} ${monthEntry.short} ${singleTextMatch[3]}`;
    }
  }

  const monthSlashMatch =
    /\b([A-Za-z]{3,9})\s*\/\s*([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(cleaned);
  if (monthSlashMatch) {
    const m1 = NOTICE_MONTH_MAP[(monthSlashMatch[1] ?? "").toLowerCase()];
    const m2 = NOTICE_MONTH_MAP[(monthSlashMatch[2] ?? "").toLowerCase()];
    if (m1 && m2) {
      return `${m1.short} / ${m2.short} ${monthSlashMatch[3]}`;
    }
  }

  const monthYearMatch = /\b([A-Za-z]{3,9})\s+(20\d{2})\b/i.exec(cleaned);
  if (monthYearMatch) {
    const m = NOTICE_MONTH_MAP[(monthYearMatch[1] ?? "").toLowerCase()];
    if (m) return `${m.short} ${monthYearMatch[2]}`;
  }

  return cleaned.slice(0, 32);
}

export interface ExamScheduleInfo {
  label: string;
  displayDate: string;
  isoDate: string | null;
  endIsoDate: string | null;
  hasConcreteDate: boolean;
  mainsDisplayDate: string | null;
  mainsIsoDate: string | null;
}

/**
 * Extracts Pre/Primary and optional Mains exam schedule info from `importantDates`
 * + `examDateIso`, preserving textual ranges (`"10–11 Oct 2026"`) and month-only
 * schedules (`"Dec 2026"`) so notices never falsely display `"TBA"`.
 */
export function extractExamScheduleInfo(params: {
  importantDates?: LatestExamDateItem[];
  examDateIso?: string | null;
}): ExamScheduleInfo {
  const dates = params.importantDates ?? [];
  const isExamDateLabel = (label: string) =>
    /exam\s*date|cbt\s*date|written\s*exam|prelims?\s*exam|preliminary\s*exam/i.test(
      label,
    ) && !/admit\s*card|hall\s*ticket|fee|city|result|score/i.test(label);

  const primaryRow = dates.find(
    (d) =>
      isExamDateLabel(d.label) &&
      !/\bmains?\b/i.test(d.label) &&
      d.value.trim().length > 0 &&
      !EXAM_DATE_PLACEHOLDER_RE.test(d.value.trim()),
  );
  const mainsRow = dates.find(
    (d) =>
      isExamDateLabel(d.label) &&
      /\bmains?\b/i.test(d.label) &&
      d.value.trim().length > 0 &&
      !EXAM_DATE_PLACEHOLDER_RE.test(d.value.trim()),
  );

  const mainsDisplayDate = mainsRow
    ? formatExamDateRangeDisplay(mainsRow.value)
    : null;
  const mainsIsoDate = mainsRow
    ? parseFlexibleNoticeDateToIso(mainsRow.value)
    : null;

  if (primaryRow) {
    const isPre = /\bpre\b|prelim/i.test(primaryRow.label);
    const isoDate =
      parseFlexibleNoticeDateToIso(primaryRow.value) ??
      params.examDateIso ??
      null;
    return {
      label: isPre || mainsRow ? "Pre Exam" : "Exam Date",
      displayDate: formatExamDateRangeDisplay(primaryRow.value),
      isoDate,
      endIsoDate: parseFlexibleEndDateIso(primaryRow.value) ?? isoDate,
      hasConcreteDate: true,
      mainsDisplayDate,
      mainsIsoDate,
    };
  }

  if (mainsRow) {
    return {
      label: "Mains Exam",
      displayDate: mainsDisplayDate ?? "TBA",
      isoDate: mainsIsoDate,
      endIsoDate: parseFlexibleEndDateIso(mainsRow.value) ?? mainsIsoDate,
      hasConcreteDate: true,
      mainsDisplayDate: null,
      mainsIsoDate: null,
    };
  }

  if (params.examDateIso) {
    return {
      label: "Exam Date",
      displayDate: formatReadableNoticeDate(params.examDateIso),
      isoDate: params.examDateIso,
      endIsoDate: params.examDateIso,
      hasConcreteDate: true,
      mainsDisplayDate: null,
      mainsIsoDate: null,
    };
  }

  return {
    label: "Exam Date",
    displayDate: "TBA",
    isoDate: null,
    endIsoDate: null,
    hasConcreteDate: false,
    mainsDisplayDate: null,
    mainsIsoDate: null,
  };
}

/**
 * Extracts normalized Result / Score Card status from `officialLinks` + `importantDates`.
 */
export function extractResultInfo(params: {
  importantDates?: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
}): ResultInfo {
  const dates = params.importantDates ?? [];
  const links = params.officialLinks ?? [];

  const scoreLink = links.find(
    (l) =>
      Boolean(l.url) &&
      (l.kind === "SCORE_CARD" || /score\s*card/i.test(l.label)),
  );
  const resultLink = links.find(
    (l) =>
      Boolean(l.url) && (l.kind === "RESULT" || /\bresult\b/i.test(l.label)),
  );
  const scoreDateRow = dates.find((d) => /score\s*card/i.test(d.label));
  const resultDateRow = dates.find((d) => /\bresult\b/i.test(d.label));

  const chosenDateRow = scoreDateRow ?? resultDateRow;
  const rawValue = chosenDateRow?.value?.trim().replace(/\s*\.+\s*$/, "") ?? "";
  const isoDate = rawValue ? parseFlexibleNoticeDateToIso(rawValue) : null;
  const displayDate = isoDate ? formatReadableNoticeDate(isoDate) : null;
  const liveLink = scoreLink ?? resultLink;
  const label: "Score Card" | "Result" =
    scoreLink || (scoreDateRow && isoDate) ? "Score Card" : "Result";

  if (liveLink?.url) {
    return {
      status: "LIVE_LINK",
      label,
      displayDate,
      isoDate,
      rawText: rawValue || liveLink.label,
      url: liveLink.url,
      host: liveLink.host ?? null,
    };
  }
  if (!chosenDateRow) {
    return {
      status: "NONE",
      label,
      displayDate: null,
      isoDate: null,
      rawText: null,
      url: null,
      host: null,
    };
  }
  if (isoDate) {
    return {
      status: "DATED",
      label,
      displayDate,
      isoDate,
      rawText: rawValue,
      url: null,
      host: null,
    };
  }
  if (!rawValue || ADMIT_CARD_PLACEHOLDER_RE.test(rawValue)) {
    return {
      status: "PLACEHOLDER",
      label,
      displayDate: null,
      isoDate: null,
      rawText: rawValue || "Soon",
      url: null,
      host: null,
    };
  }
  return {
    status: "NONE",
    label,
    displayDate: null,
    isoDate: null,
    rawText: null,
    url: null,
    host: null,
  };
}

/**
 * Extracts normalized Admit Card status from `officialLinks` + `importantDates`.
 * Prefers the latest stage (`Mains` > `Pre` / latest dated row) when multiple
 * admit cards exist, and keeps generic placeholders calm inside the timeline.
 */
export function extractAdmitCardInfo(params: {
  importantDates?: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
}): AdmitCardInfo {
  const dates = params.importantDates ?? [];
  const links = params.officialLinks ?? [];

  const liveLinks = links.filter(
    (l) =>
      Boolean(l.url) &&
      (l.kind === "ADMIT_CARD" || ADMIT_CARD_LABEL_RE.test(l.label)),
  );
  const liveLink =
    liveLinks.find((l) => /\bmains?\b/i.test(l.label)) ?? liveLinks[0];

  const matchingDateRows = dates.filter((d) =>
    ADMIT_CARD_LABEL_RE.test(d.label),
  );
  const datedRows = matchingDateRows
    .map((row) => ({
      row,
      isoDate: parseDateValueToIso(row.value.trim()),
    }))
    .filter((x): x is { row: LatestExamDateItem; isoDate: string } =>
      Boolean(x.isoDate),
    );
  const latestDated =
    datedRows.find((x) => /\bmains?\b/i.test(x.row.label)) ??
    datedRows.sort((a, b) => b.isoDate.localeCompare(a.isoDate))[0];

  const dateRow = latestDated?.row ?? matchingDateRows[0];
  const rawValue = dateRow?.value?.trim().replace(/\s*\.+\s*$/, "") ?? "";
  const isoDate =
    latestDated?.isoDate ?? (rawValue ? parseDateValueToIso(rawValue) : null);
  const displayDate = isoDate ? formatReadableNoticeDate(isoDate) : null;

  if (liveLink?.url) {
    return {
      status: "LIVE_LINK",
      displayDate,
      isoDate,
      rawText: rawValue || liveLink.label,
      url: liveLink.url,
      host: liveLink.host ?? null,
    };
  }
  if (!dateRow) {
    return {
      status: "NONE",
      displayDate: null,
      isoDate: null,
      rawText: null,
      url: null,
      host: null,
    };
  }
  if (isoDate) {
    return {
      status: "DATED",
      displayDate,
      isoDate,
      rawText: rawValue,
      url: null,
      host: null,
    };
  }
  if (!rawValue || ADMIT_CARD_PLACEHOLDER_RE.test(rawValue)) {
    return {
      status: "PLACEHOLDER",
      displayDate: null,
      isoDate: null,
      rawText: rawValue || "Soon",
      url: null,
      host: null,
    };
  }
  return {
    status: "RELATIVE",
    displayDate: null,
    isoDate: null,
    rawText: rawValue,
    url: null,
    host: null,
  };
}

export function formatAdmitCardDateValue(raw: string): string {
  const cleaned = raw.trim().replace(/\s*\.+\s*$/, "");
  if (!cleaned) return "Soon (will be updated)";
  if (/^before\s+exam$/i.test(cleaned)) return "Before Exam (soon)";
  if (/^as\s+per\s+schedule$/i.test(cleaned)) return "As per schedule (soon)";
  return formatReadableNoticeDate(cleaned);
}

/**
 * Generates clean, factual FAQs strictly from extracted recruitment metadata
 * without copying any third-party aggregator text.
 */
export function generateFactualExamFaqs(input: {
  title: string;
  rawTitle?: string | null;
  shortSummary?: string | null;
  applicationBeginAt?: string | null;
  lastDateApply?: string | null;
  examDateIso?: string | null;
  totalVacancies?: number | null;
  importantDates?: LatestExamDateItem[];
  applicationFees?: LatestExamFeeItem[];
  ageLimit?: LatestExamAge;
  vacancyRows?: LatestExamVacancyRow[];
  officialLinks?: LatestExamActionLink[];
}): LatestExamFaqItem[] {
  const faqs: LatestExamFaqItem[] = [];
  const mode = detectApplicationMode(input);
  const isOffline = mode === "OFFLINE";
  const startLabel = formatReadableIsoDate(input.applicationBeginAt);
  const lastLabel = formatReadableIsoDate(input.lastDateApply);

  if (startLabel) {
    faqs.push({
      question: isOffline
        ? `When does the offline application process start for ${input.title}?`
        : `When does the online application process start for ${input.title}?`,
      answer: isOffline
        ? `Offline applications open on ${startLabel}${lastLabel ? ` and must reach the office by ${lastLabel}` : ""}.`
        : `Online applications begin on ${startLabel}${lastLabel ? ` and stay open until ${lastLabel}` : ""}.`,
    });
  }
  if (lastLabel) {
    faqs.push({
      question: `What is the last date to apply for ${input.title}?`,
      answer: isOffline
        ? `The last date for offline / hard-copy submission is ${lastLabel}. Send your completed application ahead of the closing time.`
        : `The last date to submit the application form is ${lastLabel}. Candidates should finish submission ahead of the closing deadline to avoid last-minute portal traffic.`,
    });
  }

  const schedule = extractExamScheduleInfo({
    importantDates: input.importantDates,
    examDateIso: input.examDateIso,
  });
  const resultInfo = extractResultInfo({
    importantDates: input.importantDates,
    officialLinks: input.officialLinks,
  });
  const examDateItem = input.importantDates?.find((d) =>
    /exam\s*date|cbt\s*date|written\s*exam/i.test(d.label),
  );
  const examAnswer = schedule.hasConcreteDate
    ? `${schedule.label} is scheduled for ${schedule.displayDate}${
        schedule.mainsDisplayDate
          ? `, and the Mains Exam is listed as ${schedule.mainsDisplayDate}`
          : ""
      }.${
        resultInfo.status === "LIVE_LINK" || resultInfo.status === "DATED"
          ? ` ${resultInfo.label}${resultInfo.displayDate ? ` was released on ${resultInfo.displayDate}` : " is now available"}.`
          : " Verify shift timing and venue details on the official portal."
      }`
    : examDateItem?.value
      ? `The official notice lists the exam date as "${examDateItem.value}". Check back here for updates once the board publishes the schedule.`
      : "The exam date has not been announced yet. Check the official board portal or this notice for updates.";
  faqs.push({
    question: `What is the exam date for ${input.title}?`,
    answer: examAnswer,
  });

  if (input.totalVacancies && input.totalVacancies > 0) {
    faqs.push({
      question: `How many total vacancies are announced in ${input.title}?`,
      answer: `A total of ${input.totalVacancies.toLocaleString("en-IN")} ${input.totalVacancies === 1 ? "post has" : "posts have"} been announced in this recruitment notice.`,
    });
  }

  if (input.ageLimit?.minAge || input.ageLimit?.maxAge) {
    const parts: string[] = [];
    if (input.ageLimit.minAge) {
      parts.push(`Minimum age: ${input.ageLimit.minAge}`);
    }
    if (input.ageLimit.maxAge) {
      parts.push(`Maximum age: ${input.ageLimit.maxAge}`);
    }
    faqs.push({
      question: `What is the age limit for ${input.title}?`,
      answer: `${parts.join(". ")}${input.ageLimit.asOnDate ? ` (calculated as on ${input.ageLimit.asOnDate})` : ""}. Category-wise age relaxation applies as per official recruitment rules.`,
    });
  }

  const feeLine = (input.applicationFees ?? [])
    .filter((f) => f.label && f.value)
    .slice(0, 4)
    .map((f) => `${f.label}: ${f.value}`)
    .join("; ");
  if (feeLine) {
    faqs.push({
      question: `What is the application fee for ${input.title}?`,
      answer: `${feeLine}. Always confirm fee exemptions and accepted payment modes inside the official notification PDF.`,
    });
  }

  const notifLink = input.officialLinks?.find((l) => l.kind === "NOTIFICATION");
  const websiteLink = input.officialLinks?.find((l) => l.kind === "WEBSITE");
  faqs.push({
    question: `Where can I read the official notification for ${input.title}?`,
    answer: notifLink?.url
      ? `You can open the official notification directly from Official Links on this page (${notifLink.host ?? "official portal"}).`
      : websiteLink?.url
        ? `Check the official website (${websiteLink.host ?? websiteLink.url}) listed in Official Links for the full advertisement.`
        : "Use the official links listed on this page to verify the full advertisement and syllabus before applying.",
  });

  return faqs.slice(0, 7);
}
