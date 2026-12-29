import type { PublicExamCycle } from "@/lib/public-api";

export type ExamBoardFilter = "ALL" | "SSC" | "RRB" | "STATE";
export type ExamSortOption = "popular" | "newest" | "alpha";
export type ExamViewMode = "grid" | "list";

export const NEW_EXAM_WINDOW_DAYS = 7;

/**
 * Marks an active exam cycle as NEW when created within the past 7 days.
 * Uses an explicit reference timestamp so SSR and hydration always agree.
 */
export function isNewlyActivatedExam(
  cycle: Pick<PublicExamCycle, "status" | "createdAt">,
  referenceNowMs: number,
  windowDays: number = NEW_EXAM_WINDOW_DAYS,
): boolean {
  if (cycle.status.trim().toUpperCase() !== "ACTIVE") return false;
  if (!cycle.createdAt) return false;
  const createdMs = Date.parse(cycle.createdAt);
  if (!Number.isFinite(createdMs)) return false;
  const ageMs = referenceNowMs - createdMs;
  return ageMs >= -60_000 && ageMs <= windowDays * 24 * 60 * 60 * 1000;
}

export function formatMaxMarksBadge(
  maxMarks: string | undefined,
): string | null {
  if (!maxMarks) return null;
  const n = Number(maxMarks);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `${Number.isInteger(n) ? n : n.toFixed(1)} Marks`;
}

export function formatLanguagesBadge(
  supportedLanguages: readonly string[],
): string | null {
  if (supportedLanguages.length <= 1) return null;
  if (supportedLanguages.length <= 3) {
    return supportedLanguages.map((c) => c.toUpperCase()).join(" / ");
  }
  return `${supportedLanguages.length} langs`;
}

export type ExamFamilyTone =
  "accent" | "info" | "success" | "warning" | "neutral";

const KNOWN_EXAM_CODES: ReadonlyArray<
  readonly [RegExp, string, ExamFamilyTone]
> = [
  [/\bCPO\b/i, "CPO", "info"],
  [/\bCGL\b/i, "CGL", "accent"],
  [/\bCHSL\b/i, "CHSL", "success"],
  [/\bGD\b/i, "GD", "warning"],
  [/\bMTS\b/i, "MTS", "neutral"],
  [/\bSTENO/i, "STN", "info"],
  [
    /\bSELECTION\s+POST\b|\bPHASE[- ]?(?:IX|X|XI|XII|XIII|XIV|XV|\d+)/i,
    "SEL",
    "success",
  ],
  [/\bNTPC\b/i, "NTPC", "warning"],
  [/\bGROUP[- ]?D\b/i, "GRP-D", "warning"],
  [/\bALP\b/i, "ALP", "info"],
  [/\bTECHNICIAN\b|\bTECH\b/i, "TECH", "warning"],
  [/\bRPF\b/i, "RPF", "success"],
  [/\bJE\b/i, "JE", "info"],
  [/\bPOLICE\b/i, "POL", "info"],
];

/**
 * Extracts a crisp, scannable short-code & semantic color tone (never rose,
 * reserving rose strictly for the NEW badge) so sibling exams like SSC CPO
 * vs SSC CGL vs SSC GD are visually unmistakable in 0.3 seconds.
 */
export function getExamVisualIdentity(
  cycle: Pick<PublicExamCycle, "name" | "examBody">,
): { code: string; tone: ExamFamilyTone } {
  for (const [pattern, code, tone] of KNOWN_EXAM_CODES) {
    if (pattern.test(cycle.name)) {
      return { code, tone };
    }
  }
  const boardKind = classifyExamBoard(cycle.examBody);
  const stopWords = new Set([
    "SSC",
    "RRB",
    "EXAM",
    "TIER",
    "CBT",
    "PRE",
    "MAINS",
    "AND",
    "THE",
    "FOR",
    "OF",
  ]);
  const tokens = cycle.name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^\d{4}$/.test(t) && !stopWords.has(t));
  const fallbackCode = (tokens[0] ?? getBoardMonogram(cycle.examBody)).slice(
    0,
    4,
  );
  const fallbackTone: ExamFamilyTone =
    boardKind === "RRB" ? "warning" : boardKind === "SSC" ? "accent" : "info";
  return { code: fallbackCode, tone: fallbackTone };
}

export function getCycleYearStatus(
  cycle: Pick<PublicExamCycle, "name" | "slug" | "examStartAt" | "status">,
  referenceNowMs: number,
): { label: string; isArchive: boolean } {
  const yearStr = extractExamYear(cycle);
  const currentYear = new Date(referenceNowMs).getUTCFullYear();
  if (cycle.status.trim().toUpperCase() !== "ACTIVE") {
    return { label: formatCycleStatusLabel(cycle.status), isArchive: true };
  }
  if (yearStr && Number(yearStr) < currentYear) {
    return { label: `${yearStr} Archive`, isArchive: true };
  }
  if (yearStr) {
    return { label: `Live · ${yearStr}`, isArchive: false };
  }
  return { label: "Live", isArchive: false };
}

export function getBoardMonogram(examBody: string): string {
  const kind = classifyExamBoard(examBody);
  if (kind === "SSC") return "SSC";
  if (kind === "RRB") return "RRB";
  const cleaned = examBody
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim()
    .toUpperCase();
  if (!cleaned) return "EX";
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.slice(0, 3);
  }
  return cleaned.slice(0, 3);
}

export function extractExamYear(
  cycle: Pick<PublicExamCycle, "examStartAt" | "name" | "slug">,
): string | null {
  if (cycle.examStartAt) {
    const yr = new Date(cycle.examStartAt).getUTCFullYear();
    if (Number.isFinite(yr) && yr >= 2000 && yr <= 2100) return String(yr);
  }
  const match = /\b(20\d{2})\b/.exec(`${cycle.name} ${cycle.slug}`);
  return match?.[1] ?? null;
}

export function listExamYears(cycles: PublicExamCycle[]): string[] {
  const years = new Set<string>();
  for (const cycle of cycles) {
    const yr = extractExamYear(cycle);
    if (yr) years.add(yr);
  }
  return [...years].sort((a, b) => Number(b) - Number(a));
}

export function classifyExamBoard(
  examBody: string,
): Exclude<ExamBoardFilter, "ALL"> {
  const upper = examBody.trim().toUpperCase();
  if (upper.includes("RRB") || upper.includes("RAILWAY")) return "RRB";
  if (upper.includes("SSC") || upper.includes("STAFF SELECTION")) return "SSC";
  return "STATE";
}

export function formatMarkingBadge(
  rightMarks: string,
  wrongMarks: string,
): string {
  const right = Number(rightMarks);
  const wrong = Math.abs(Number(wrongMarks));
  const rText = Number.isFinite(right) ? String(right) : rightMarks;
  const wText = Number.isFinite(wrong) ? String(wrong) : wrongMarks;
  return `+${rText} / -${wText}`;
}

export function formatRegionModeLabel(regionType: string): string {
  return regionType === "RRB_ZONES_21" ? "21 RRB Zones" : "36 States / UTs";
}

export function formatCycleStatusLabel(status: string): string {
  const upper = status.trim().toUpperCase();
  if (upper === "ACTIVE" || upper === "LIVE") return "Live";
  if (upper === "FINAL" || upper === "FINAL_KEY") return "Final Key";
  if (upper === "PAUSED") return "Paused";
  if (upper === "DRAFT") return "Draft";
  return status;
}

export function filterExamCycles(
  cycles: PublicExamCycle[],
  query: string,
  board: ExamBoardFilter,
  options?: { year?: string; sort?: ExamSortOption },
): PublicExamCycle[] {
  const needle = query.trim().toLowerCase();
  const year = options?.year && options.year !== "ALL" ? options.year : null;
  const sort = options?.sort ?? "popular";

  const filtered = cycles.filter((cycle) => {
    if (board !== "ALL" && classifyExamBoard(cycle.examBody) !== board) {
      return false;
    }
    if (year && extractExamYear(cycle) !== year) {
      return false;
    }
    if (!needle) return true;
    return (
      cycle.name.toLowerCase().includes(needle) ||
      cycle.examBody.toLowerCase().includes(needle) ||
      cycle.slug.toLowerCase().includes(needle)
    );
  });

  if (sort === "newest") {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    if (sort === "alpha") {
      return a.name.localeCompare(b.name);
    }
    const diff =
      (Number(b.candidateCount) || 0) - (Number(a.candidateCount) || 0);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

export function summarizeCycles(cycles: PublicExamCycle[]): {
  totalCycles: number;
  totalEvaluated: number;
  boardCounts: Record<ExamBoardFilter, number>;
} {
  const boardCounts: Record<ExamBoardFilter, number> = {
    ALL: cycles.length,
    SSC: 0,
    RRB: 0,
    STATE: 0,
  };
  let totalEvaluated = 0;

  for (const cycle of cycles) {
    const board = classifyExamBoard(cycle.examBody);
    boardCounts[board] += 1;
    const count = Number(cycle.candidateCount);
    if (Number.isFinite(count) && count > 0) {
      totalEvaluated += count;
    }
  }

  return {
    totalCycles: cycles.length,
    totalEvaluated,
    boardCounts,
  };
}
