import { SCORECARD_CANVAS_THEME } from "@/lib/canvas-theme";
import type { CompareScorecardsResponse } from "@/lib/public-api";
import {
  type CompareScoreMode,
  getParticipantScore,
  rankParticipants,
  resolveCompareSubjectLabel,
} from "./compare-math";

const SERIES_COLORS = [
  SCORECARD_CANVAS_THEME.accent,
  SCORECARD_CANVAS_THEME.success,
  SCORECARD_CANVAS_THEME.warning,
  SCORECARD_CANVAS_THEME.accentText,
] as const;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function downloadComparisonPng(
  data: CompareScorecardsResponse,
  mode: CompareScoreMode,
): Promise<void> {
  const t = SCORECARD_CANVAS_THEME;
  const participants = data.participants;
  const ranked = rankParticipants(participants, mode);
  const subjects = data.subjectOrder;

  const width = 1080;
  const rowH = 34;
  const subjectBlockH = subjects.length * (28 + participants.length * 16 + 14);
  const height = Math.max(540, 290 + ranked.length * rowH + subjectBlockH + 80);

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = t.background;
  ctx.fillRect(0, 0, width, height);

  // Header gradient card
  const hdrGrad = ctx.createLinearGradient(40, 32, width - 40, 148);
  hdrGrad.addColorStop(0, t.brandYellow);
  hdrGrad.addColorStop(0.55, t.navy);
  hdrGrad.addColorStop(1, t.accent);
  drawRoundedRect(ctx, 40, 32, width - 80, 118, 22);
  ctx.fillStyle = hdrGrad;
  ctx.fill();

  ctx.fillStyle = t.cardBg;
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  ctx.fillText("RankPulse · Compare with Friends", 72, 82);
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = t.cardBg;
  ctx.font = "600 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${data.examCycle.name}  •  ${mode === "normalized" ? "Normalised Score" : "Raw Score"}  •  Privacy-Safe`,
    72,
    114,
  );
  ctx.restore();

  // Standings panel
  let y = 176;
  const standH = 74 + ranked.length * rowH;
  drawRoundedRect(ctx, 40, y, width - 80, standH, 18);
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = t.ink;
  ctx.font = "700 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("Standings Summary", 68, y + 34);

  ranked.forEach((entry, idx) => {
    const ry = y + 64 + idx * rowH;
    const color =
      SERIES_COLORS[entry.originalIndex % SERIES_COLORS.length] ?? t.accent;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(76, ry - 5, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = t.ink;
    ctx.font = "700 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `#${entry.placement}  ${entry.participant.candidate.displayName}`,
      94,
      ry,
    );

    ctx.fillStyle = t.mutedLight;
    ctx.font = "500 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `${entry.participant.candidate.category} · Acc ${(Number(entry.participant.score.accuracyPct) || 0).toFixed(1)}% · ${entry.participant.score.rightCount}R / ${entry.participant.score.wrongCount}W`,
      380,
      ry,
    );

    const scoreVal = getParticipantScore(entry.participant, mode);
    ctx.fillStyle = idx === 0 ? t.successText : t.ink;
    ctx.font = "800 15px monospace";
    ctx.textAlign = "right";
    ctx.fillText(
      `${scoreVal.toFixed(2)} / ${Number(data.examCycle.maxMarks).toFixed(0)}`,
      width - 68,
      ry,
    );
    ctx.textAlign = "left";
  });

  // Section bars panel
  y += standH + 24;
  drawRoundedRect(ctx, 40, y, width - 80, subjectBlockH + 62, 18);
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.stroke();

  ctx.fillStyle = t.ink;
  ctx.font = "700 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("Section-by-Section Marks", 68, y + 34);

  let sy = y + 64;
  for (const subjectKey of subjects) {
    const label = resolveCompareSubjectLabel(subjectKey, data.subjectLabels);
    ctx.fillStyle = t.inkSecondary;
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(label, 68, sy);
    sy += 16;

    const maxVal = Math.max(
      1,
      ...participants.map(
        (p) =>
          Number(
            p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0,
          ) || 0,
      ),
    );
    participants.forEach((p, idx) => {
      const val =
        Number(p.subjects.find((s) => s.subject === subjectKey)?.marks ?? 0) ||
        0;
      const barX = 240;
      const barMaxW = width - 390;
      const w = Math.max(6, Math.min(barMaxW, (val / maxVal) * barMaxW));

      ctx.fillStyle = t.muted;
      ctx.font = "600 11px system-ui, -apple-system, sans-serif";
      ctx.fillText(p.candidate.displayName.slice(0, 20), 68, sy + 10);

      drawRoundedRect(ctx, barX, sy + 2, barMaxW, 8, 4);
      ctx.fillStyle = t.surfaceMuted;
      ctx.fill();

      drawRoundedRect(ctx, barX, sy + 2, w, 8, 4);
      ctx.fillStyle = SERIES_COLORS[idx % SERIES_COLORS.length] ?? t.accent;
      ctx.fill();

      ctx.fillStyle = t.ink;
      ctx.font = "700 11px monospace";
      ctx.textAlign = "right";
      ctx.fillText(val.toFixed(2), width - 68, sy + 10);
      ctx.textAlign = "left";
      sy += 16;
    });
    sy += 18;
  }

  // Footer
  ctx.fillStyle = t.mutedLight;
  ctx.font = "500 11px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    "Generated by RankPulse — Roll numbers, DOB & exam venues stay hidden.",
    68,
    height - 26,
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rankpulse-compare-${data.examCycle.slug}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
