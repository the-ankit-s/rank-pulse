import type { MarkingScheme } from "@repo/shared";

export type DetectedPortal =
  "EMPTY" | "INVALID" | "TCS_ION" | "EDUQUITY" | "SSC_PORTAL" | "OTHER";

export interface PortalDetectionResult {
  valid: boolean;
  portal: DetectedPortal;
  label: string;
  hint: string;
}

/**
 * Pure client-side hostname/path detector for pasted answer-key URLs.
 * Makes zero network requests.
 */
export function detectPortalHost(rawUrl: string): PortalDetectionResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      portal: "EMPTY",
      label: "",
      hint: "Paste the official answer-key link from your exam portal.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      portal: "INVALID",
      label: "Invalid URL",
      hint: "Make sure you copied the full link starting with https:// or http://",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      portal: "INVALID",
      label: "Invalid protocol",
      hint: "Only http:// and https:// response-sheet URLs are supported.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();

  if (
    host.includes("cbexams") ||
    host.includes("eduquity") ||
    path.includes("viewcandresponse")
  ) {
    return {
      valid: true,
      portal: "EDUQUITY",
      label: "SSC Eduquity",
      hint: "Multi-part link detected — all sections (PART-A..D) load automatically.",
    };
  }

  if (host.includes("digialm.com") || host.includes("tcsion")) {
    return {
      valid: true,
      portal: "TCS_ION",
      label: "TCS iON",
      hint: "Single-page response sheet URL detected.",
    };
  }

  if (
    host === "ssc.gov.in" ||
    host === "ssc.nic.in" ||
    host.endsWith(".ssc.gov.in") ||
    host.startsWith("ssc.")
  ) {
    return {
      valid: true,
      portal: "SSC_PORTAL",
      label: "SSC Portal",
      hint: "Official SSC domain detected.",
    };
  }

  return {
    valid: true,
    portal: "OTHER",
    label: "Valid URL",
    hint: `Host: ${parsed.hostname}`,
  };
}

/**
 * Strips trailing zeroes from decimal strings without using floating-point math.
 */
export function trimDecimalZeroes(raw: string): string {
  const s = raw.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (!s.includes(".")) return s;
  return s.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function formatMarkingLabel(markingScheme: MarkingScheme): string {
  const right = trimDecimalZeroes(markingScheme.rightMarks);
  const wrongRaw = markingScheme.wrongMarks.trim().replace(/^-/, "");
  const wrong = trimDecimalZeroes(wrongRaw);
  return `+${right} / −${wrong}`;
}

export function formatExamDateRange(
  startAt: string | null,
  endAt: string | null,
): string | null {
  if (!startAt && !endAt) return null;
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };
  const s = startAt ? fmt(startAt) : null;
  const e = endAt ? fmt(endAt) : null;
  if (s && e) return s === e ? s : `${s} – ${e}`;
  return s ?? e;
}

export interface UniversalCalcPreset {
  id: string;
  label: string;
  tag: string;
  rightMarks: string;
  wrongMarks: string;
  sampleRight: string;
  sampleWrong: string;
  sampleUnattempted: string;
}

export const UNIVERSAL_CALC_PRESETS: readonly UniversalCalcPreset[] = [
  {
    id: "ssc-cgl",
    label: "SSC CGL",
    tag: "+2 / −0.5",
    rightMarks: "2",
    wrongMarks: "0.5",
    sampleRight: "75",
    sampleWrong: "13",
    sampleUnattempted: "12",
  },
  {
    id: "ssc-cpo",
    label: "SSC CPO",
    tag: "+1 / −0.25",
    rightMarks: "1",
    wrongMarks: "0.25",
    sampleRight: "140",
    sampleWrong: "24",
    sampleUnattempted: "36",
  },
  {
    id: "rrb-ntpc",
    label: "RRB NTPC",
    tag: "+1 / −1/3",
    rightMarks: "1",
    wrongMarks: "0.33333",
    sampleRight: "72",
    sampleWrong: "15",
    sampleUnattempted: "13",
  },
  {
    id: "banking",
    label: "Banking",
    tag: "+1 / −0.25",
    rightMarks: "1",
    wrongMarks: "0.25",
    sampleRight: "68",
    sampleWrong: "12",
    sampleUnattempted: "20",
  },
  {
    id: "custom",
    label: "Custom",
    tag: "Your rules",
    rightMarks: "1",
    wrongMarks: "0",
    sampleRight: "0",
    sampleWrong: "0",
    sampleUnattempted: "0",
  },
] as const;

export function normalizeDecimalInput(val: string): string {
  return val.trim().replace(/^\+/, "");
}
