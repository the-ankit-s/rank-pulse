import { type CutoffLabel, cmpDecimal, parseDecimal } from "@repo/shared";
import type { CutoffPreferenceItem } from "./types";

export function evaluateCutoffLabel(
  candidateMidScore: string,
  pref: CutoffPreferenceItem,
): CutoffLabel {
  const score = parseDecimal(candidateMidScore);
  const high = parseDecimal(pref.cutoffHigh);
  const low = parseDecimal(pref.cutoffLow);
  if (cmpDecimal(score, high) >= 0) return "SAFE";
  if (cmpDecimal(score, low) >= 0) return "BORDERLINE";
  return "REACH";
}

/** Extracts a signed `v1.<payload>.<sig>` token from either a full `/s/...` URL or raw code. */
export function extractShareToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /(?:\/s\/)?(v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(trimmed);
  return match?.[1] ?? null;
}
