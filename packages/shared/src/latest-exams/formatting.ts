import {
  LATEST_EXAM_QUALIFICATION_LABELS,
  type LatestExamQualification,
} from "./enums";
import type {
  LatestExamActionLink,
  LatestExamAge,
  LatestExamDateItem,
} from "./schemas";

/** Parses a two-digit numeric age bound (14..65) from free-form notice text. */
export function parseNumericAge(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /\b(1[4-9]|[2-6]\d)\b/.exec(raw);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1], 10);
  return Number.isFinite(val) && val >= 14 && val <= 65 ? val : null;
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

export function formatReadableIsoDate(
  iso: string | null | undefined,
): string | null {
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

export function parseDateValueToIso(raw: string): string | null {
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

export function parseFlexibleEndDateIso(raw: string): string | null {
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
