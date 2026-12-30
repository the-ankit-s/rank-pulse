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
