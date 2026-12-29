import { shortenSubjectLabel } from "@/components/scorecard/scorecard-visual-math";
import type { SharedScorecardSummary } from "@/lib/public-api";

export type CompareScoreMode = "raw" | "normalized";

export interface RankedParticipant {
  participant: SharedScorecardSummary;
  originalIndex: number;
  score: number;
  gapToLeader: number;
  gapToNext: number | null;
  placement: number;
}

export interface CompareInsight {
  key: string;
  label: string;
  detail: string;
  tone: "safe" | "info" | "accent";
}

export const COMPARE_PALETTE = [
  {
    bar: "bg-accent",
    ring: "ring-accent/40",
    border: "border-accent",
    dot: "bg-accent",
    text: "text-accent-text",
    soft: "bg-accent-soft",
    svgStroke: "var(--accent)",
    svgFill: "var(--accent)",
    label: "Cobalt",
  },
  {
    bar: "bg-success",
    ring: "ring-success/40",
    border: "border-success",
    dot: "bg-success",
    text: "text-success-foreground",
    soft: "bg-success-soft",
    svgStroke: "var(--success)",
    svgFill: "var(--success)",
    label: "Emerald",
  },
  {
    bar: "bg-warning",
    ring: "ring-warning/40",
    border: "border-warning",
    dot: "bg-warning",
    text: "text-warning-foreground",
    soft: "bg-warning-soft",
    svgStroke: "var(--warning)",
    svgFill: "var(--warning)",
    label: "Amber",
  },
  {
    bar: "bg-info",
    ring: "ring-info/40",
    border: "border-info",
    dot: "bg-info",
    text: "text-info-foreground",
    soft: "bg-info-soft",
    svgStroke: "var(--info)",
    svgFill: "var(--info)",
    label: "Sky",
  },
] as const;

export function getComparePalette(idx: number) {
  return COMPARE_PALETTE[idx % COMPARE_PALETTE.length] ?? COMPARE_PALETTE[0];
}

export function getParticipantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}

export function getParticipantScore(
  p: SharedScorecardSummary,
  mode: CompareScoreMode,
): number {
  if (mode === "normalized" && p.score.normalizedScore !== null) {
    return Number(p.score.normalizedScore) || 0;
  }
  return Number(p.score.rawScore) || 0;
}

export function hasAnyNormalizedScore(
  participants: SharedScorecardSummary[],
): boolean {
  return participants.some((p) => p.score.normalizedScore !== null);
}

export function rankParticipants(
  participants: SharedScorecardSummary[],
  mode: CompareScoreMode,
): RankedParticipant[] {
  const entries = participants.map((participant, originalIndex) => ({
    participant,
    originalIndex,
    score: getParticipantScore(participant, mode),
  }));

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const accA = Number(a.participant.score.accuracyPct) || 0;
    const accB = Number(b.participant.score.accuracyPct) || 0;
    return accB - accA;
  });

  const bestScore = entries[0]?.score ?? 0;
  let currentPlacement = 1;
  return entries.map((entry, idx) => {
    if (idx > 0) {
      const prev = entries[idx - 1];
      if (prev && Math.abs(prev.score - entry.score) > 0.0001) {
        currentPlacement = idx + 1;
      }
    }
    const next = entries[idx + 1];
    return {
      participant: entry.participant,
      originalIndex: entry.originalIndex,
      score: entry.score,
      gapToLeader: entry.score - bestScore,
      gapToNext: next ? entry.score - next.score : null,
      placement: currentPlacement,
    };
  });
}

export function formatSignedDelta(delta: number): string {
  const rounded = Math.round(delta * 100) / 100;
  if (Math.abs(rounded) < 0.005) return "0.00";
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)}`;
}

export function resolveCompareSubjectLabel(
  subjectKey: string,
  subjectLabels?: Record<string, string>,
): string {
  const mapped = subjectLabels?.[subjectKey];
  if (mapped?.trim()) return shortenSubjectLabel(mapped.trim());
  return shortenSubjectLabel(subjectKey);
}

export function shortRadarAxisLabel(raw: string): string {
  const cleaned = raw
    .replace(/^PART-[A-Z]\s*[·:–-]?\s*/i, "")
    .replace(/[()]/g, "")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 2) {
    return cleaned.length > 14 ? `${cleaned.slice(0, 12)}…` : cleaned;
  }
  const firstTwo = `${words[0]} ${words[1]}`;
  return firstTwo.length > 14 ? (words[0]?.slice(0, 12) ?? cleaned) : firstTwo;
}

export function computeCompareInsights(
  participants: SharedScorecardSummary[],
  subjectOrder: string[],
  subjectLabels?: Record<string, string>,
): CompareInsight[] {
  if (participants.length < 2) return [];
  const insights: CompareInsight[] = [];

  // 1. Biggest single-section lead
  let topLead: {
    subject: string;
    winner: string;
    gap: number;
  } | null = null;
  let closest: {
    subject: string;
    gap: number;
  } | null = null;

  for (const subjectKey of subjectOrder) {
    const scores = participants
      .map((p) => ({
        name: p.candidate.displayName,
        val:
          Number(
            p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0,
          ) || 0,
      }))
      .sort((a, b) => b.val - a.val);
    const first = scores[0];
    const second = scores[1];
    if (!first || !second) continue;
    const gap = first.val - second.val;
    const label = resolveCompareSubjectLabel(subjectKey, subjectLabels);
    if (gap > 0 && (!topLead || gap > topLead.gap)) {
      topLead = { subject: label, winner: first.name, gap };
    }
    if (!closest || gap < closest.gap) {
      closest = { subject: label, gap };
    }
  }

  if (topLead) {
    insights.push({
      key: "biggest-edge",
      label: "Biggest Edge",
      detail: `${topLead.winner} leads ${topLead.subject} by +${topLead.gap.toFixed(2)} marks`,
      tone: "safe",
    });
  }

  // 2. Sharpest accuracy
  const byAcc = [...participants].sort(
    (a, b) =>
      (Number(b.score.accuracyPct) || 0) - (Number(a.score.accuracyPct) || 0),
  );
  const sharpest = byAcc[0];
  if (sharpest) {
    insights.push({
      key: "accuracy-king",
      label: "Sharpest Accuracy",
      detail: `${sharpest.candidate.displayName} (${(Number(sharpest.score.accuracyPct) || 0).toFixed(1)}%, ${sharpest.score.wrongCount} wrong)`,
      tone: "info",
    });
  }

  // 3. Closest battle section
  if (closest && (!topLead || closest.subject !== topLead.subject)) {
    insights.push({
      key: "closest-section",
      label: "Closest Section",
      detail: `${closest.subject} (${closest.gap.toFixed(2)} mark gap)`,
      tone: "accent",
    });
  }

  return insights.slice(0, 3);
}

export function buildRadarPoint(
  ratio: number,
  angleIdx: number,
  totalAxes: number,
  radius: number,
  cx: number,
  cy: number,
): { x: number; y: number } {
  const safeRatio = Number.isFinite(ratio)
    ? Math.max(0, Math.min(1, ratio))
    : 0;
  const angle =
    -Math.PI / 2 + (angleIdx / Math.max(1, totalAxes)) * Math.PI * 2;
  return {
    x: cx + Math.cos(angle) * radius * safeRatio,
    y: cy + Math.sin(angle) * radius * safeRatio,
  };
}

export function buildRadarPolygonPoints(
  values: number[],
  maxVal: number,
  radius: number,
  cx: number,
  cy: number,
): string {
  const safeMax = maxVal > 0 ? maxVal : 1;
  return values
    .map((val, idx) => {
      const clamped = Number.isFinite(val) ? Math.max(0, val) : 0;
      const pt = buildRadarPoint(
        clamped / safeMax,
        idx,
        values.length,
        radius,
        cx,
        cy,
      );
      return `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
    })
    .join(" ");
}
