import { INDIAN_STATES_UTS, PAPER_LANGUAGES, RRB_ZONES } from "@repo/shared";
import type { BadgeVariant } from "@/components/ui/badge";

const REGION_LABEL_MAP = new Map<string, string>([
  ...INDIAN_STATES_UTS.map((s) => [s.code, s.label] as const),
  ...RRB_ZONES.map((z) => [z.code, `RRB ${z.label}`] as const),
]);

const LANGUAGE_LABEL_MAP = new Map<string, string>(
  PAPER_LANGUAGES.map((l) => [l.code, l.label] as const),
);

const HORIZONTAL_LABELS: Record<string, string> = {
  NONE: "None",
  EX_SM: "Ex-Serviceman",
  OH: "OH (PwD)",
  VH: "VH (PwD)",
  HH: "HH (PwD)",
  OTHER_PWD: "Other PwD",
};

const GENDER_LABELS: Record<string, string> = {
  NONE: "Not specified",
  MALE: "Male",
  FEMALE: "Female",
};

export function formatRegionLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return REGION_LABEL_MAP.get(code) ?? code;
}

export function formatLanguageLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return LANGUAGE_LABEL_MAP.get(code) ?? code;
}

export function formatHorizontalLabel(
  code: string | null | undefined,
): string | null {
  if (!code || code === "NONE") return null;
  return HORIZONTAL_LABELS[code] ?? code;
}

export function formatGenderLabel(
  code: string | null | undefined,
): string | null {
  if (!code || code === "NONE") return null;
  return GENDER_LABELS[code] ?? code;
}

export function formatShiftParts(shiftKey: string): {
  date: string;
  time: string;
} {
  const [datePart, timePart] = shiftKey.split("|");
  return {
    date: datePart?.trim() || shiftKey,
    time: timePart?.trim() || "",
  };
}

export function formatScoreShort(raw: string | null | undefined): string {
  if (!raw) return "—";
  const trimmed = raw.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  return trimmed;
}

export function formatSourceLabel(sourceType: string): string {
  if (sourceType === "URL") return "Portal URL";
  if (sourceType === "HTML_UPLOAD") return "HTML File";
  return "Manual";
}

export function questionStatusBadgeVariant(status: string): BadgeVariant {
  switch (status.toUpperCase()) {
    case "RIGHT":
      return "safe";
    case "WRONG":
      return "reach";
    case "BONUS":
    case "DROPPED":
      return "borderline";
    default:
      return "neutral";
  }
}

export function formatFlipLabel(flipState: string): string {
  return flipState
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
