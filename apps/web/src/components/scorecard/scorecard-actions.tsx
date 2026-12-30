"use client";

import type { SubmissionOutcome } from "@repo/shared";
import { Check, Download, Share2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SCORECARD_CANVAS_THEME } from "@/lib/canvas-theme";
import { cn } from "@/lib/utils";

export interface ScorecardExportRanks {
  overall: { rank: number; total: number; percentile: string };
  shift: { rank: number; total: number; percentile: string };
  category: { rank: number; total: number; percentile: string };
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function drawScorecardPng(params: {
  examName: string;
  submission: SubmissionOutcome;
  subjectLabels?: Record<string, string>;
  maxMarks?: string;
  normalizedScore?: string | null;
  ranks?: ScorecardExportRanks;
}) {
  const {
    examName,
    submission,
    subjectLabels,
    maxMarks,
    normalizedScore,
    ranks,
  } = params;
  const T = SCORECARD_CANVAS_THEME;
  const width = 960;
  const dpr = 2;
  const outer = 28;
  const cardX = outer;
  const cardW = width - outer * 2;
  const cx = outer + 28;
  const cw = cardW - 56;
  const rowH = 48;
  const subjCount = Math.max(1, submission.subjectBreakdown.length);

  const headerH = 104;
  const heroH = 112;
  const normH = normalizedScore ? 64 : 0;
  const normGap = normalizedScore ? 16 : 0;
  const kpiH = 80;
  const ranksH = ranks ? 104 : 0;
  const ranksGap = ranks ? 20 : 0;
  const tableHeaderH = 38;
  const tableTotalsH = 46;
  const footerH = 54;

  const height =
    outer +
    headerH +
    20 +
    heroH +
    18 +
    normH +
    normGap +
    kpiH +
    18 +
    ranksH +
    ranksGap +
    tableHeaderH +
    subjCount * rowH +
    tableTotalsH +
    18 +
    footerH +
    outer;

  const canvas = document.createElement("canvas");
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);

  // Canvas backdrop
  ctx.fillStyle = T.background;
  ctx.fillRect(0, 0, width, height);

  // Card shell
  ctx.save();
  ctx.fillStyle = T.cardBg;
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX, outer, cardW, height - outer * 2, 20);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Clip inner card for gradient header & watermark
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, outer, cardW, height - outer * 2, 20);
  ctx.clip();

  // Header Indigo → Navy → Cobalt gradient band
  const headerGrad = ctx.createLinearGradient(
    cardX,
    outer,
    cardX + cardW,
    outer + headerH,
  );
  headerGrad.addColorStop(0, T.brandYellow);
  headerGrad.addColorStop(0.55, T.navy);
  headerGrad.addColorStop(1, T.accent);
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, outer, cardW, headerH);

  // Drawn geometric RankPulse emblem tile
  const ex = cx;
  const ey = outer + 28;
  ctx.save();
  ctx.fillStyle = T.cardBg;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.roundRect(ex, ey, 48, 48, 12);
  ctx.fill();
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = T.cardBg;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3 ascending podium bars inside emblem
  ctx.fillStyle = T.cardBg;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.roundRect(ex + 10, ey + 28, 7, 11, 2);
  ctx.fill();
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.roundRect(ex + 20.5, ey + 21, 7, 18, 2);
  ctx.fill();
  ctx.globalAlpha = 0.96;
  ctx.beginPath();
  ctx.roundRect(ex + 31, ey + 14, 7, 25, 2);
  ctx.fill();

  // Emerald pulse trajectory + peak beacon
  ctx.globalAlpha = 1;
  ctx.strokeStyle = T.success;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(ex + 9, ey + 26);
  ctx.lineTo(ex + 18, ey + 21);
  ctx.lineTo(ex + 24, ey + 25);
  ctx.lineTo(ex + 37, ey + 10);
  ctx.stroke();

  ctx.fillStyle = T.cardBg;
  ctx.beginPath();
  ctx.arc(ex + 37, ey + 10, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Wordmark + Exam Title
  ctx.fillStyle = T.cardBg;
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("RankPulse", ex + 62, outer + 48);

  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = T.accentBorder;
  ctx.font = "600 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(examName.slice(0, 58), ex + 62, outer + 70);
  ctx.restore();

  // Header right stamp pill
  const stampDate = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const pillW = 192;
  const pillX = cardX + cardW - 28 - pillW;
  ctx.save();
  ctx.fillStyle = T.cardBg;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.roundRect(pillX, outer + 30, pillW, 44, 10);
  ctx.fill();
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = T.cardBg;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = T.successBorder;
  ctx.font = "700 10px system-ui, -apple-system, sans-serif";
  ctx.fillText("PROVISIONAL SCORECARD", pillX + pillW / 2, outer + 48);
  ctx.fillStyle = T.cardBg;
  ctx.font = "600 11.5px ui-monospace, monospace";
  ctx.fillText(stampDate, pillX + pillW / 2, outer + 65);
  ctx.textAlign = "left";

  // Subtle diagonal watermark across body
  ctx.save();
  ctx.translate(width / 2, height / 2 + 30);
  ctx.rotate(-0.2);
  ctx.fillStyle = T.watermark;
  ctx.font = "800 62px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("RankPulse", 0, 0);
  ctx.restore();

  // Candidate Hero Row
  let y = outer + headerH + 20;
  const avatarX = cx;
  const avatarY = y + 14;
  ctx.fillStyle = T.accentSoft;
  ctx.strokeStyle = T.accentBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(avatarX, avatarY, 54, 54, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = T.accentText;
  ctx.font = "800 19px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(
    getInitials(submission.metadata.candidateName || "?"),
    avatarX + 27,
    avatarY + 34,
  );
  ctx.textAlign = "left";

  const infoX = avatarX + 70;
  ctx.fillStyle = T.ink;
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    (submission.metadata.candidateName || "Candidate").slice(0, 34),
    infoX,
    y + 34,
  );

  ctx.fillStyle = T.muted;
  ctx.font = "600 12px system-ui, -apple-system, sans-serif";
  const metaParts = [
    `Roll ${submission.metadata.rollNumber || "—"}`,
    submission.metadata.examDate || "",
    submission.metadata.examTime || "",
  ].filter(Boolean);
  ctx.fillText(metaParts.join("  ·  ").slice(0, 74), infoX, y + 58);

  // Subtle status badge under metadata
  const verified = submission.isVerified !== false && !submission.isQuarantined;
  const badgeLabel = submission.isQuarantined
    ? "Quarantined Review"
    : verified
      ? "Verified Official Link"
      : "Unverified HTML Upload";
  const badgeW = 148;
  ctx.fillStyle = submission.isQuarantined
    ? T.warningSoft
    : verified
      ? T.successSoft
      : T.warningSoft;
  ctx.strokeStyle = submission.isQuarantined
    ? T.warning
    : verified
      ? T.successBorder
      : T.warning;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(infoX, y + 70, badgeW, 22, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = submission.isQuarantined
    ? T.warningText
    : verified
      ? T.successText
      : T.warningText;
  ctx.font = "700 10px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(badgeLabel, infoX + badgeW / 2, y + 84.5);
  ctx.textAlign = "left";

  // Right: Semi-circle Raw Score Gauge Arc
  const rawNum = Number(submission.score.rawScore) || 0;
  const maxNum = maxMarks ? Math.max(1, Number(maxMarks) || 100) : 100;
  const gaugePct = Math.max(0, Math.min(1, rawNum / maxNum));
  const gaugeCx = cx + cw - 92;
  const gaugeCy = y + 74;
  const gaugeR = 54;

  // Soft gauge housing
  ctx.fillStyle = T.background;
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(cx + cw - 184, y + 4, 184, 98, 16);
  ctx.fill();
  ctx.stroke();

  // Track arc
  ctx.strokeStyle = T.surfaceMuted;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, gaugeR, Math.PI, Math.PI * 2, false);
  ctx.stroke();

  // Filled progress arc
  if (gaugePct > 0.005) {
    const arcGrad = ctx.createLinearGradient(
      gaugeCx - gaugeR,
      gaugeCy,
      gaugeCx + gaugeR,
      gaugeCy,
    );
    arcGrad.addColorStop(0, T.accent);
    arcGrad.addColorStop(1, T.success);
    ctx.strokeStyle = arcGrad;
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(
      gaugeCx,
      gaugeCy,
      gaugeR,
      Math.PI,
      Math.PI + gaugePct * Math.PI,
      false,
    );
    ctx.stroke();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = T.ink;
  ctx.font = "800 22px ui-monospace, monospace";
  ctx.fillText(rawNum.toFixed(2), gaugeCx, gaugeCy - 10);
  ctx.fillStyle = T.mutedLight;
  ctx.font = "600 10px ui-monospace, monospace";
  ctx.fillText(
    maxMarks ? `of ${Number(maxMarks).toFixed(0)} marks` : "RAW SCORE",
    gaugeCx,
    gaugeCy + 6,
  );
  ctx.fillStyle = T.accentText;
  ctx.font = "700 9.5px system-ui, -apple-system, sans-serif";
  ctx.fillText("RAW SCORE", gaugeCx, gaugeCy + 21);
  ctx.textAlign = "left";

  y += heroH + 18;

  // Optional Normalised Score Strip
  if (normalizedScore) {
    ctx.fillStyle = T.accentSoft;
    ctx.strokeStyle = T.accentBorder;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(cx, y, cw, normH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = T.accentText;
    ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
    ctx.fillText("ESTIMATED NORMALISED SCORE", cx + 20, y + 24);
    ctx.fillStyle = T.navy;
    ctx.font = "800 24px ui-monospace, monospace";
    ctx.fillText(Number(normalizedScore).toFixed(2), cx + 20, y + 50);

    // Bonus note (center)
    const bonusNum = Number(submission.score.bonusMarks) || 0;
    ctx.fillStyle = T.borderStrong;
    ctx.fillRect(cx + 260, y + 14, 1, normH - 28);
    ctx.fillStyle = T.muted;
    ctx.font = "600 10.5px system-ui, -apple-system, sans-serif";
    ctx.fillText("BONUS MARKS", cx + 284, y + 24);
    ctx.fillStyle = bonusNum > 0 ? T.successText : T.inkSecondary;
    ctx.font = "800 16px ui-monospace, monospace";
    ctx.fillText(
      `${bonusNum >= 0 ? "+" : ""}${bonusNum.toFixed(2)}`,
      cx + 284,
      y + 47,
    );

    // Percentile summary (right)
    if (ranks && ranks.overall.total > 0) {
      ctx.fillStyle = T.borderStrong;
      ctx.fillRect(cx + cw - 280, y + 14, 1, normH - 28);
      ctx.textAlign = "right";
      ctx.fillStyle = T.muted;
      ctx.font = "600 10.5px system-ui, -apple-system, sans-serif";
      ctx.fillText("OVERALL / CATEGORY STANDING", cx + cw - 20, y + 24);
      ctx.fillStyle = T.ink;
      ctx.font = "800 15px ui-monospace, monospace";
      ctx.fillText(
        `${Number(ranks.overall.percentile).toFixed(2)}%ile · ${Number(ranks.category.percentile).toFixed(2)}%ile`,
        cx + cw - 20,
        y + 47,
      );
      ctx.textAlign = "left";
    }

    y += normH + normGap;
  }

  // 4 Bordered KPI Tiles with semantic top accent strips
  const attemptedTotal =
    submission.score.rightCount + submission.score.wrongCount;
  const kpis = [
    {
      label: "Right",
      val: String(submission.score.rightCount),
      sub: "Correct answers",
      accent: T.success,
      valColor: T.successText,
    },
    {
      label: "Wrong",
      val: String(submission.score.wrongCount),
      sub: "Incorrect answers",
      accent: T.danger,
      valColor: T.dangerText,
    },
    {
      label: "Skipped",
      val: String(submission.score.unattemptedCount),
      sub: `${attemptedTotal} attempted`,
      accent: T.mutedLight,
      valColor: T.inkSecondary,
    },
    {
      label: "Accuracy",
      val: `${Number(submission.score.accuracyPct).toFixed(1)}%`,
      sub: `${submission.score.rightCount} of ${attemptedTotal} right`,
      accent: T.accent,
      valColor: T.accentText,
    },
  ];
  const kw = Math.floor((cw - 36) / 4);
  kpis.forEach((k, i) => {
    const x = cx + i * (kw + 12);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, kw, kpiH, 12);
    ctx.fillStyle = T.cardBg;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = k.accent;
    ctx.fillRect(x, y, kw, 4);
    ctx.restore();

    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(x, y, kw, kpiH, 12);
    ctx.stroke();

    ctx.fillStyle = T.muted;
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.fillText(k.label, x + 16, y + 26);

    ctx.fillStyle = k.valColor;
    ctx.font = "800 22px ui-monospace, monospace";
    ctx.fillText(k.val, x + 16, y + 52);

    ctx.fillStyle = T.mutedLight;
    ctx.font = "500 10.5px system-ui, -apple-system, sans-serif";
    ctx.fillText(k.sub, x + 16, y + 69);
  });
  y += kpiH + 18;

  // 3 Rank Cards with progress tracks
  if (ranks) {
    const rTiles = [
      { label: "Overall Rank", r: ranks.overall, barColor: T.success },
      { label: "Shift Rank", r: ranks.shift, barColor: T.accent },
      { label: "Category Rank", r: ranks.category, barColor: T.success },
    ];
    const rw = Math.floor((cw - 24) / 3);
    rTiles.forEach((t, i) => {
      const x = cx + i * (rw + 12);
      ctx.fillStyle = T.background;
      ctx.strokeStyle = T.border;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(x, y, rw, ranksH, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = T.inkSecondary;
      ctx.font = "700 11.5px system-ui, -apple-system, sans-serif";
      ctx.fillText(t.label, x + 16, y + 26);

      // Percentile pill on right
      const pctNum = t.r.total > 0 ? Number(t.r.percentile) || 0 : 0;
      const pctText = t.r.total > 0 ? `${pctNum.toFixed(2)}%ile` : "Pending";
      const pw = 78;
      ctx.fillStyle = t.r.total > 0 ? T.successSoft : T.surfaceMuted;
      ctx.strokeStyle = t.r.total > 0 ? T.successBorder : T.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x + rw - 16 - pw, y + 12, pw, 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = t.r.total > 0 ? T.successText : T.mutedLight;
      ctx.font = "700 10px ui-monospace, monospace";
      ctx.fillText(pctText, x + rw - 16 - pw / 2, y + 26.5);
      ctx.textAlign = "left";

      // Rank fraction
      ctx.fillStyle = T.ink;
      ctx.font = "800 22px ui-monospace, monospace";
      const rankMain = t.r.total > 0 ? t.r.rank.toLocaleString() : "—";
      ctx.fillText(rankMain, x + 16, y + 60);
      const mainWidth = ctx.measureText(rankMain).width;
      ctx.fillStyle = T.mutedLight;
      ctx.font = "600 12px ui-monospace, monospace";
      ctx.fillText(
        ` / ${t.r.total.toLocaleString()}`,
        x + 16 + mainWidth,
        y + 60,
      );

      // Mini progress track
      const trackX = x + 16;
      const trackW = rw - 32;
      const trackY = y + 78;
      ctx.fillStyle = T.surfaceMuted;
      ctx.beginPath();
      ctx.roundRect(trackX, trackY, trackW, 8, 4);
      ctx.fill();
      if (t.r.total > 0) {
        const fillW = Math.max(8, (Math.min(100, pctNum) / 100) * trackW);
        ctx.fillStyle = t.barColor;
        ctx.beginPath();
        ctx.roundRect(trackX, trackY, fillW, 8, 4);
        ctx.fill();
      }
    });
    y += ranksH + ranksGap;
  }

  // Editorial Subject Table (clipped rounded frame)
  const tableH = tableHeaderH + subjCount * rowH + tableTotalsH;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx, y, cw, tableH, 14);
  ctx.clip();

  // Table header
  ctx.fillStyle = T.navy;
  ctx.fillRect(cx, y, cw, tableHeaderH);
  ctx.fillStyle = T.border;
  ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
  ctx.fillText("SECTION", cx + 18, y + 23);
  ctx.textAlign = "center";
  ctx.fillText("R / W", cx + 448, y + 23);
  ctx.fillText("ACCURACY", cx + 590, y + 23);
  ctx.textAlign = "right";
  ctx.fillText("MARKS", cx + cw - 110, y + 23);
  ctx.fillText("RANK", cx + cw - 18, y + 23);
  ctx.textAlign = "left";
  y += tableHeaderH;

  submission.subjectBreakdown.forEach((sub, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? T.cardBg : T.background;
    ctx.fillRect(cx, y, cw, rowH);
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, y + rowH);
    ctx.lineTo(cx + cw, y + rowH);
    ctx.stroke();

    // Subject label + skipped count subtext
    ctx.textAlign = "left";
    ctx.fillStyle = T.ink;
    ctx.font = "700 12.5px system-ui, -apple-system, sans-serif";
    const subLabel = subjectLabels?.[sub.subject] ?? sub.subject;
    ctx.fillText(subLabel.slice(0, 44), cx + 18, y + 22);
    ctx.fillStyle = T.mutedLight;
    ctx.font = "500 10.5px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `${sub.attempted} attempted · ${sub.unattempted} skipped`,
      cx + 18,
      y + 37,
    );

    // R / W
    ctx.textAlign = "center";
    ctx.font = "700 12px ui-monospace, monospace";
    const rwCenter = cx + 448;
    ctx.fillStyle = T.successText;
    const rText = String(sub.right);
    const wText = String(sub.wrong);
    ctx.fillText(`${rText}  /  ${wText}`, rwCenter, y + 28);

    // Mini accuracy bar + pct
    const subAcc = sub.attempted > 0 ? (sub.right / sub.attempted) * 100 : 0;
    const barX = cx + 528;
    const barW = 82;
    const barY = y + 20;
    ctx.fillStyle = T.surfaceMuted;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 8, 4);
    ctx.fill();
    if (subAcc > 0) {
      ctx.fillStyle =
        subAcc >= 75 ? T.success : subAcc >= 50 ? T.accent : T.danger;
      ctx.beginPath();
      ctx.roundRect(barX, barY, Math.max(6, (subAcc / 100) * barW), 8, 4);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = T.inkSecondary;
    ctx.font = "700 11px ui-monospace, monospace";
    ctx.fillText(`${Math.round(subAcc)}%`, barX + barW + 8, y + 28);

    // Marks & rank
    ctx.textAlign = "right";
    ctx.fillStyle = T.ink;
    ctx.font = "800 13px ui-monospace, monospace";
    ctx.fillText(Number(sub.marks).toFixed(2), cx + cw - 110, y + 28);
    ctx.fillStyle = T.muted;
    ctx.font = "600 12px ui-monospace, monospace";
    ctx.fillText(
      sub.subjectRank ? sub.subjectRank.toLocaleString() : "—",
      cx + cw - 18,
      y + 28,
    );
    y += rowH;
  });

  // Totals footer row
  ctx.fillStyle = T.surfaceMuted;
  ctx.fillRect(cx, y, cw, tableTotalsH);
  ctx.textAlign = "left";
  ctx.fillStyle = T.ink;
  ctx.font = "800 12.5px system-ui, -apple-system, sans-serif";
  ctx.fillText("Total Summary", cx + 18, y + 27);

  ctx.textAlign = "center";
  ctx.fillStyle = T.ink;
  ctx.font = "800 12px ui-monospace, monospace";
  ctx.fillText(
    `${submission.score.rightCount}  /  ${submission.score.wrongCount}`,
    cx + 448,
    y + 27,
  );
  ctx.fillStyle = T.accentText;
  ctx.fillText(
    `${Number(submission.score.accuracyPct).toFixed(1)}% accuracy`,
    cx + 590,
    y + 27,
  );

  ctx.textAlign = "right";
  ctx.fillStyle = T.ink;
  ctx.font = "800 13.5px ui-monospace, monospace";
  ctx.fillText(
    `${rawNum.toFixed(2)}${maxMarks ? ` / ${Number(maxMarks).toFixed(0)}` : ""}`,
    cx + cw - 110,
    y + 27,
  );
  ctx.fillStyle = T.inkSecondary;
  ctx.font = "700 12px ui-monospace, monospace";
  ctx.fillText(
    ranks && ranks.overall.total > 0
      ? `#${ranks.overall.rank.toLocaleString()}`
      : "—",
    cx + cw - 18,
    y + 27,
  );
  ctx.restore();

  // Outer stroke for rounded subject table
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(cx, y - tableHeaderH - subjCount * rowH, cw, tableH, 14);
  ctx.stroke();

  y += tableTotalsH + 22;

  // Footer disclaimer line
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(cx + cw, y);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = T.mutedLight;
  ctx.font = "500 10.5px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Generated on ${new Date().toLocaleString("en-IN")} · RankPulse Fixed-Point Engine · Provisional estimate, not affiliated with SSC, RRB, or any government board.`,
    width / 2,
    y + 24,
  );
  ctx.fillStyle = T.muted;
  ctx.font = "700 10px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    "rankpulse.in  ·  Live marks, fair normalisation, instant rank",
    width / 2,
    y + 40,
  );

  ctx.restore();
  return canvas;
}

export function ScorecardActions({
  submission,
  subjectLabels,
  examName = "RankPulse Exam",
  maxMarks,
  normalizedScore,
  ranks,
  shareToken,
  compact = false,
}: {
  submission: SubmissionOutcome;
  subjectLabels?: Record<string, string>;
  examName?: string;
  maxMarks?: string;
  normalizedScore?: string | null;
  ranks?: ScorecardExportRanks;
  shareToken?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const downloadedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      if (downloadedTimerRef.current !== null) {
        window.clearTimeout(downloadedTimerRef.current);
      }
    };
  }, []);

  async function handleShareLink() {
    if (!shareToken) {
      toast.error(
        "Share link is unavailable while this scorecard is under review.",
      );
      return;
    }
    const shareUrl = `${window.location.origin}/s/${shareToken}`;
    const isTouchDevice =
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: coarse)").matches;
    if (
      isTouchDevice &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: `${examName} — RankPulse Scorecard`,
          text: "Check out my provisional scorecard on RankPulse (privacy-safe — no roll no., DOB, or venue).",
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
      toast.success(
        "Privacy-safe share link copied (hides roll no., DOB & venue)",
      );
    } catch {
      toast.error("Could not copy share link");
    }
  }

  function handleDownloadPng() {
    const canvas = drawScorecardPng({
      examName,
      submission,
      subjectLabels,
      maxMarks,
      normalizedScore,
      ranks,
    });
    if (!canvas) {
      toast.error("Could not generate scorecard image");
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Could not encode PNG image");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rankpulse-scorecard-${submission.metadata.rollNumber || "sheet"}.png`;
      link.click();
      URL.revokeObjectURL(url);
      setDownloaded(true);
      if (downloadedTimerRef.current !== null) {
        window.clearTimeout(downloadedTimerRef.current);
      }
      downloadedTimerRef.current = window.setTimeout(
        () => setDownloaded(false),
        1800,
      );
      toast.success("Scorecard PNG downloaded");
    }, "image/png");
  }

  if (compact) {
    return (
      <div className="col-span-3 grid w-full grid-cols-2 gap-1.5 sm:contents sm:w-auto">
        <motion.div
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: "spring", stiffness: 520, damping: 28 }}
          className="min-w-0"
        >
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "group h-8.5 w-full justify-center gap-1.5 px-2.5 text-xs font-semibold transition-colors duration-200 sm:h-8 sm:w-auto sm:px-3",
              copied
                ? "border-success-border bg-success-soft/80 text-success-foreground"
                : "hover:border-accent-border hover:bg-accent-soft/45 hover:text-accent-text",
            )}
            tooltip="Share a privacy-safe link showing only scores, ranks & sections (no roll no., DOB, or venue)"
            onClick={() => void handleShareLink()}
          >
            <AnimatePresence mode="wait" initial={false}>
              {copied ? (
                <motion.span
                  key="copied-icon"
                  initial={{ scale: 0.4, rotate: -25, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 560, damping: 22 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Check className="h-3.5 w-3.5 text-success" />
                  <span>Link Copied</span>
                </motion.span>
              ) : (
                <motion.span
                  key="copy-icon"
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.85, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Share2 className="h-3.5 w-3.5 transition-transform duration-200 group-hover:scale-110" />
                  <span>Share</span>
                </motion.span>
              )}
            </AnimatePresence>
          </Button>
        </motion.div>
        <motion.div
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: "spring", stiffness: 520, damping: 28 }}
          className="min-w-0"
        >
          <Button
            variant="default"
            size="sm"
            className={cn(
              "group relative h-8.5 w-full justify-center gap-1.5 overflow-hidden px-2.5 text-xs font-semibold shadow-sm transition-colors duration-200 sm:h-8 sm:w-auto sm:px-3",
              downloaded && "bg-success text-on-solid hover:bg-success",
            )}
            tooltip="Download high-resolution PNG summary card"
            onClick={handleDownloadPng}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-on-solid/20 to-transparent transition-transform duration-500 ease-out group-hover:translate-x-full"
            />
            <AnimatePresence mode="wait" initial={false}>
              {downloaded ? (
                <motion.span
                  key="saved-icon"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 560, damping: 22 }}
                  className="relative z-10 inline-flex items-center gap-1.5"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Saved PNG</span>
                </motion.span>
              ) : (
                <motion.span
                  key="dl-icon"
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.85, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="relative z-10 inline-flex items-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
                  <span className="sm:hidden">Save PNG</span>
                  <span className="hidden sm:inline">Download scorecard</span>
                </motion.span>
              )}
            </AnimatePresence>
          </Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <motion.div
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: "spring", stiffness: 520, damping: 28 }}
      >
        <Button
          variant="outline"
          size="sm"
          className={cn(
            "group h-9 w-full font-bold transition-colors duration-200",
            copied
              ? "border-success-border bg-success-soft/80 text-success-foreground"
              : "border-accent-border text-accent-text hover:bg-accent-soft",
          )}
          onClick={() => void handleShareLink()}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-success" />
              Link Copied!
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5 transition-transform duration-200 group-hover:scale-110" />
              Share Scorecard
            </>
          )}
        </Button>
      </motion.div>
      <motion.div
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: "spring", stiffness: 520, damping: 28 }}
      >
        <Button
          variant="default"
          size="sm"
          className={cn(
            "group relative h-9 w-full overflow-hidden font-bold transition-colors duration-200",
            downloaded
              ? "bg-success text-on-solid hover:bg-success"
              : "bg-accent text-accent-foreground hover:bg-accent/90",
          )}
          onClick={handleDownloadPng}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-on-solid/20 to-transparent transition-transform duration-500 ease-out group-hover:translate-x-full"
          />
          {downloaded ? (
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" />
              Saved PNG
            </span>
          ) : (
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
              Download Scorecard
            </span>
          )}
        </Button>
      </motion.div>
    </div>
  );
}
