import {
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type QuarantineDecisionReasonCode,
  type QuarantineReason,
  type QuarantineStatus,
  RRB_ZONES,
} from "@repo/shared";
import type { BadgeVariant } from "@/components/ui/badge";
import type { QuarantineRow } from "@/lib/admin-api";

export type QuarantineReasonTab = "ALL" | "PARSE" | "DUPLICATE" | "SUSPICIOUS";
export type QuarantineStatusFilter = "PENDING" | "RESOLVED" | "ALL";

export interface ReasonMeta {
  label: string;
  shortLabel: string;
  badgeVariant: BadgeVariant;
  bucket: Exclude<QuarantineReasonTab, "ALL">;
  diagnosisTitle: string;
  whatToCheck: string;
  bannerTone: "warning" | "info" | "danger";
}

export const QUARANTINE_REASON_META: Record<QuarantineReason, ReasonMeta> = {
  PARSE_FAILURE_CAPTURE: {
    label: "Could Not Read File",
    shortLabel: "Unreadable",
    badgeVariant: "warning",
    bucket: "PARSE",
    diagnosisTitle: "We could not read this answer sheet automatically.",
    whatToCheck:
      "Open the Visual HTML Preview tab to check if the student uploaded a login/error page, a blank file, or only one part of a multi-part SSC sheet. If it looks valid, click Retry Reading File or open it in Parser Sandbox.",
    bannerTone: "warning",
  },
  CONFLICTING_DUPLICATE_ROLL: {
    label: "Duplicate Roll No.",
    shortLabel: "Duplicate",
    badgeVariant: "info",
    bucket: "DUPLICATE",
    diagnosisTitle:
      "This roll number already has a saved scorecard with different answers.",
    whatToCheck:
      "Open the Compare Duplicate tab to view both scorecards side by side. Choose Keep Original if the new upload looks wrong, or Replace with New if the student re-uploaded the corrected sheet.",
    bannerTone: "info",
  },
  IMPOSSIBLE_SCORE_BOUNDS: {
    label: "Invalid Score",
    shortLabel: "Invalid Score",
    badgeVariant: "reach",
    bucket: "SUSPICIOUS",
    diagnosisTitle:
      "The calculated score falls outside the valid range for this exam.",
    whatToCheck:
      "Inspect the Visual HTML Preview and check if the answer key contains extra/corrupted questions, unusual marking rules, or edited HTML before deciding.",
    bannerTone: "danger",
  },
  TAMPERED_HTML_CHECKSUM: {
    label: "Edited File Detected",
    shortLabel: "Edited File",
    badgeVariant: "reach",
    bucket: "SUSPICIOUS",
    diagnosisTitle:
      "This file shows signs of manual editing or missing integrity markers.",
    whatToCheck:
      "Open the Visual HTML Preview to look for altered marks, missing portal headers, or script tags. Reject if tampered, or approve only if verified genuine.",
    bannerTone: "danger",
  },
};

export const QUARANTINE_STATUS_META: Record<
  QuarantineStatus,
  { label: string; badgeVariant: BadgeVariant }
> = {
  PENDING: { label: "Pending", badgeVariant: "warning" },
  ESCALATED: { label: "Escalated", badgeVariant: "borderline" },
  APPROVED: { label: "Approved", badgeVariant: "safe" },
  REJECTED: { label: "Rejected", badgeVariant: "reach" },
  DISMISSED: { label: "Dismissed", badgeVariant: "neutral" },
};

export const DISMISS_REASON_PRESETS: Array<{
  code: QuarantineDecisionReasonCode;
  label: string;
}> = [
  { code: "WRONG_FILE_UPLOADED", label: "Wrong file uploaded" },
  { code: "PORTAL_LOGIN_ERROR_PAGE", label: "Portal login/error page" },
  { code: "BLANK_CORRUPTED_FILE", label: "Blank/corrupted file" },
  { code: "NEEDS_PARSER_FIX", label: "Needs parser fix" },
];

export const REJECT_REASON_PRESETS: Array<{
  code: QuarantineDecisionReasonCode;
  label: string;
}> = [
  { code: "SUSPICIOUS_TAMPERING", label: "Edited or tampered file" },
  { code: "WRONG_FILE_UPLOADED", label: "Wrong file uploaded" },
  { code: "BLANK_CORRUPTED_FILE", label: "Blank/corrupted file" },
  { code: "OTHER", label: "Other reason" },
];

export const DECISION_REASON_LABELS: Record<
  QuarantineDecisionReasonCode,
  string
> = {
  WRONG_FILE_UPLOADED: "Wrong file uploaded",
  PORTAL_LOGIN_ERROR_PAGE: "Portal login/error page",
  BLANK_CORRUPTED_FILE: "Blank/corrupted file",
  NEEDS_PARSER_FIX: "Needs parser fix",
  VERIFIED_VALID: "Verified valid submission",
  CONFIRMED_DUPLICATE_KEEP_ORIGINAL: "Confirmed duplicate — kept original",
  CONFIRMED_DUPLICATE_REPLACE: "Confirmed duplicate — replaced with new",
  SUSPICIOUS_TAMPERING: "Suspicious or edited file confirmed",
  ESCALATED_ENGINEERING: "Escalated to engineering team",
  OTHER: "Other moderator decision",
};

const FAILED_FIELD_MAP: Record<string, string> = {
  "metadata.candidateName": "Candidate Name",
  "metadata.rollNumber": "Roll Number",
  "metadata.dob": "Date of Birth",
  "metadata.examDate": "Exam Date",
  "metadata.examTime": "Exam Time / Shift",
  "metadata.venue": "Exam Centre / Venue",
  "metadata.examSubject": "Exam Subject",
  "questionBlock.container": "Questions List",
  "questionBlock.questionId": "Question Numbers",
  "questionBlock.section": "Section Header",
  "questionBlock.optionRows": "Answer Options",
  "questionBlock.chosenOption": "Chosen Option",
  "questionBlock.officialKey": "Official Answer Key",
  "questionBlock.statusToken": "Question Status",
  questions: "Questions List",
  candidateName: "Candidate Name",
  rollNumber: "Roll Number",
  dob: "Date of Birth",
  examDate: "Exam Date",
  examTime: "Exam Time / Shift",
  venue: "Exam Centre / Venue",
  examSubject: "Exam Subject",
};

export function translateFailedField(raw: string): string {
  const direct = FAILED_FIELD_MAP[raw];
  if (direct) return direct;
  const tail = raw.split(".").pop() ?? raw;
  const tailMatch = FAILED_FIELD_MAP[tail];
  if (tailMatch) return tailMatch;
  return tail
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

const REGION_LABEL_MAP = new Map<string, string>([
  ...INDIAN_STATES_UTS.map((s) => [s.code, s.label] as const),
  ...RRB_ZONES.map((z) => [z.code, `RRB ${z.label}`] as const),
]);

const LANGUAGE_LABEL_MAP = new Map<string, string>(
  PAPER_LANGUAGES.map((l) => [l.code, l.label] as const),
);

const HORIZONTAL_LABEL_MAP: Record<string, string> = {
  NONE: "None",
  EX_SM: "Ex-Serviceman",
  OH: "OH (PwD)",
  VH: "VH (PwD)",
  HH: "HH (PwD)",
  OTHER_PWD: "Other PwD",
};

const GENDER_LABEL_MAP: Record<string, string> = {
  NONE: "Not specified",
  MALE: "Male",
  FEMALE: "Female",
};

export function formatRegionLabel(code: unknown): string | null {
  if (typeof code !== "string" || !code.trim()) return null;
  return REGION_LABEL_MAP.get(code) ?? code;
}

export function formatLanguageLabel(code: unknown): string | null {
  if (typeof code !== "string" || !code.trim()) return null;
  return LANGUAGE_LABEL_MAP.get(code) ?? code;
}

export function formatHorizontalLabel(code: unknown): string | null {
  if (typeof code !== "string" || !code.trim() || code === "NONE") return null;
  return HORIZONTAL_LABEL_MAP[code] ?? code;
}

export function formatGenderLabel(code: unknown): string | null {
  if (typeof code !== "string" || !code.trim() || code === "NONE") return null;
  return GENDER_LABEL_MAP[code] ?? code;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return null;
}

function getHostname(urlStr: string | null): string | null {
  if (!urlStr) return null;
  try {
    return new URL(urlStr).hostname;
  } catch {
    return null;
  }
}

export interface QuarantineStudentField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface FlaggedUploadSummary {
  candidateName: string | null;
  rollNumber: string | null;
  shiftKey: string | null;
  rawScore: string | null;
  bonusMarks: string | null;
  accuracyPct: string | null;
  rightCount: number | null;
  wrongCount: number | null;
  unattemptedCount: number | null;
  questionCount: number | null;
  sourceType: "URL" | "HTML_UPLOAD" | "UNKNOWN";
  sourceUrl: string | null;
}

export interface QuarantineDisplayInfo {
  primaryTitle: string;
  secondaryMeta: string;
  fileName: string | null;
  sourceType: "URL" | "HTML_UPLOAD" | "UNKNOWN";
  sourceLabel: string;
  sourceUrl: string | null;
  drawerTitle: string;
  profilePills: string[];
  issueSummary: string;
  failedFieldLabels: string[];
  diagnosisDetail: string;
  lastRetryError: string | null;
  lastRetryAt: string | null;
  lastRetryCode: string | null;
  studentDetails: QuarantineStudentField[];
  flaggedUpload: FlaggedUploadSummary;
  isUnresolved: boolean;
}

export function isQuarantineUnresolved(status: QuarantineStatus): boolean {
  return status === "PENDING" || status === "ESCALATED";
}

export function extractQuarantineDisplay(
  row: QuarantineRow,
): QuarantineDisplayInfo {
  const details = asRecord(row.details);
  const rawPayload = asRecord(row.rawPayload);
  const parsedMeta = asRecord(rawPayload.metadata);
  const formMeta = asRecord(rawPayload.meta);
  const scoreObj = asRecord(rawPayload.score);
  const parsedObj = asRecord(rawPayload.parsed);

  const candidateName = asNonEmptyString(parsedMeta.candidateName);
  const rollNumber =
    asNonEmptyString(row.rollNumber) ?? asNonEmptyString(parsedMeta.rollNumber);
  const dob = asNonEmptyString(parsedMeta.dob);
  const examDate = asNonEmptyString(parsedMeta.examDate);
  const examTime = asNonEmptyString(parsedMeta.examTime);
  const venue = asNonEmptyString(parsedMeta.venue);
  const examSubject = asNonEmptyString(parsedMeta.examSubject);

  const fileName =
    asNonEmptyString(details.fileName) ?? asNonEmptyString(rawPayload.fileName);
  const sourceUrl =
    asNonEmptyString(details.sourceUrl) ??
    asNonEmptyString(rawPayload.sourceUrl);
  const rawSource = details.sourceType ?? rawPayload.sourceType;
  const sourceType: "URL" | "HTML_UPLOAD" | "UNKNOWN" =
    rawSource === "URL"
      ? "URL"
      : rawSource === "HTML_UPLOAD"
        ? "HTML_UPLOAD"
        : fileName
          ? "HTML_UPLOAD"
          : sourceUrl
            ? "URL"
            : "UNKNOWN";

  const sourceLabel =
    sourceType === "URL"
      ? "Portal Link"
      : sourceType === "HTML_UPLOAD"
        ? "HTML Upload"
        : "Submission";

  const primaryTitle =
    candidateName ??
    fileName ??
    (rollNumber ? `Roll ${rollNumber}` : "Uploaded Response Sheet");
  const secondaryMeta = rollNumber
    ? `Roll ${rollNumber}`
    : sourceUrl
      ? (getHostname(sourceUrl) ?? "Answer key link")
      : fileName && candidateName
        ? fileName
        : "Roll number not extracted";

  const reasonMeta = QUARANTINE_REASON_META[row.reason];
  const drawerTitle =
    fileName && !candidateName
      ? `${reasonMeta.label} — ${fileName}`
      : rollNumber
        ? `${reasonMeta.label} — ${rollNumber}`
        : reasonMeta.label;

  const verticalCategory =
    asNonEmptyString(formMeta.verticalCategory) ??
    asNonEmptyString(rawPayload.verticalCategory);
  const horizontalLabel = formatHorizontalLabel(formMeta.horizontalCategory);
  const genderLabel = formatGenderLabel(formMeta.gender);
  const regionLabel = formatRegionLabel(formMeta.regionCode);
  const languageLabel = formatLanguageLabel(formMeta.paperLanguage);

  const profilePills = [
    verticalCategory,
    horizontalLabel,
    genderLabel,
    regionLabel,
    languageLabel,
  ].filter((p): p is string => Boolean(p));

  const rawFailedFields = Array.isArray(details.failedFields)
    ? details.failedFields.filter((f): f is string => typeof f === "string")
    : [];
  const lastRetryFailedFields = Array.isArray(details.lastRetryFailedFields)
    ? details.lastRetryFailedFields.filter(
        (f): f is string => typeof f === "string",
      )
    : [];
  const activeFailedFields =
    lastRetryFailedFields.length > 0 ? lastRetryFailedFields : rawFailedFields;
  const failedFieldLabels = [
    ...new Set(activeFailedFields.map(translateFailedField)),
  ];

  const lastRetryError = asNonEmptyString(details.lastRetryError);
  const lastRetryAt = asNonEmptyString(details.lastRetryAt);
  const lastRetryCode = asNonEmptyString(details.lastRetryCode);

  let issueSummary = reasonMeta.label;
  let diagnosisDetail = reasonMeta.diagnosisTitle;

  if (row.reason === "PARSE_FAILURE_CAPTURE") {
    if (lastRetryCode === "INCOMPLETE_PART_METADATA") {
      issueSummary = "Partial SSC sheet (missing candidate details)";
      diagnosisDetail =
        lastRetryError ??
        "Only one part of a multi-part SSC sheet was uploaded, leaving candidate details blank.";
    } else if (failedFieldLabels.length > 0) {
      const head = failedFieldLabels.slice(0, 2).join(", ");
      const extra = failedFieldLabels.length - 2;
      issueSummary =
        extra > 0 ? `Missing ${head} + ${extra} more` : `Missing ${head}`;
      diagnosisDetail = `Could not read: ${failedFieldLabels.join(", ")}.`;
    } else if (typeof details.failureRatePct === "string") {
      issueSummary = `Read failed (${details.failureRatePct}% error rate)`;
      diagnosisDetail = `Auto-captured during a ${details.failureRatePct}% parse error spike so support can inspect the original file.`;
    }
  } else if (row.reason === "CONFLICTING_DUPLICATE_ROLL") {
    const score = asNonEmptyString(scoreObj.rawScore);
    issueSummary = score
      ? `New upload scored ${score} vs existing scorecard`
      : "Different answers submitted for the same roll number";
    diagnosisDetail =
      "A scorecard with this roll number is already active in this exam cycle, and the newly uploaded answers do not match.";
  } else if (row.reason === "IMPOSSIBLE_SCORE_BOUNDS") {
    const score = asNonEmptyString(scoreObj.rawScore);
    issueSummary = score
      ? `Calculated score ${score} is outside valid bounds`
      : "Score falls outside allowed exam limits";
    diagnosisDetail =
      "The score computed from this sheet exceeded the exam cycle's maximum or minimum allowed marks.";
  } else if (row.reason === "TAMPERED_HTML_CHECKSUM") {
    const reasons = Array.isArray(details.allReasons)
      ? details.allReasons.filter((r): r is string => typeof r === "string")
      : [];
    issueSummary =
      reasons.length > 1
        ? `Integrity alert (${reasons.length} flags)`
        : "HTML markers or checksum did not match expected format";
    diagnosisDetail =
      "Integrity checks detected suspicious markup or missing official portal markers in the uploaded file.";
  }

  const studentDetails: QuarantineStudentField[] = [];
  if (candidateName)
    studentDetails.push({ label: "Candidate Name", value: candidateName });
  if (rollNumber)
    studentDetails.push({
      label: "Roll Number",
      value: rollNumber,
      mono: true,
    });
  if (dob) studentDetails.push({ label: "Date of Birth", value: dob });
  if (examDate) studentDetails.push({ label: "Exam Date", value: examDate });
  if (examTime)
    studentDetails.push({ label: "Exam Time / Shift", value: examTime });
  if (venue)
    studentDetails.push({ label: "Exam Centre / Venue", value: venue });
  if (examSubject)
    studentDetails.push({ label: "Exam Subject", value: examSubject });
  if (verticalCategory)
    studentDetails.push({ label: "Category", value: verticalCategory });
  if (horizontalLabel)
    studentDetails.push({
      label: "Horizontal Category",
      value: horizontalLabel,
    });
  if (genderLabel) studentDetails.push({ label: "Gender", value: genderLabel });
  if (regionLabel)
    studentDetails.push({ label: "State / RRB Zone", value: regionLabel });
  if (languageLabel)
    studentDetails.push({ label: "Paper Language", value: languageLabel });
  if (fileName)
    studentDetails.push({ label: "Uploaded File", value: fileName });
  studentDetails.push({ label: "Submission Source", value: sourceLabel });
  if (sourceUrl)
    studentDetails.push({ label: "Source Link", value: sourceUrl });

  const extraFields = asRecord(formMeta.extraFields);
  for (const [k, v] of Object.entries(extraFields)) {
    if (v !== null && v !== undefined && String(v).trim().length > 0) {
      studentDetails.push({
        label: translateFailedField(k),
        value: typeof v === "boolean" ? (v ? "Yes" : "No") : String(v),
      });
    }
  }

  const parsedQuestions = Array.isArray(parsedObj.questions)
    ? parsedObj.questions.length
    : null;

  const flaggedUpload: FlaggedUploadSummary = {
    candidateName,
    rollNumber,
    shiftKey:
      examDate && examTime
        ? `${examDate}|${examTime}`
        : (examDate ?? examTime ?? null),
    rawScore: asNonEmptyString(scoreObj.rawScore),
    bonusMarks: asNonEmptyString(scoreObj.bonusMarks),
    accuracyPct: asNonEmptyString(scoreObj.accuracyPct),
    rightCount:
      typeof scoreObj.rightCount === "number" ? scoreObj.rightCount : null,
    wrongCount:
      typeof scoreObj.wrongCount === "number" ? scoreObj.wrongCount : null,
    unattemptedCount:
      typeof scoreObj.unattemptedCount === "number"
        ? scoreObj.unattemptedCount
        : null,
    questionCount: parsedQuestions,
    sourceType,
    sourceUrl,
  };

  return {
    primaryTitle,
    secondaryMeta,
    fileName,
    sourceType,
    sourceLabel,
    sourceUrl,
    drawerTitle,
    profilePills,
    issueSummary,
    failedFieldLabels,
    diagnosisDetail,
    lastRetryError,
    lastRetryAt,
    lastRetryCode,
    studentDetails,
    flaggedUpload,
    isUnresolved: isQuarantineUnresolved(row.status),
  };
}
