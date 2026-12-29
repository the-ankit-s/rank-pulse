/**
 * Dedicated hex palette for 2D <canvas> PNG export (scorecard download),
 * synced with RankPulse's Deep Indigo + Electric Cobalt + Crisp Emerald identity.
 */
export const SCORECARD_CANVAS_THEME = {
  background: "#f5f7fb",
  cardBg: "#ffffff",
  surfaceMuted: "#eef2f7",
  border: "#dde3ec",
  borderStrong: "#cbd5e1",
  ink: "#0f172a",
  inkSecondary: "#334155",
  muted: "#475569",
  mutedLight: "#64748b",
  brandYellow: "#1e1b4b",
  navy: "#1e295d",
  accent: "#2563eb",
  accentSoft: "#eff6ff",
  accentBorder: "#bfdbfe",
  accentText: "#1d4ed8",
  success: "#10b981",
  successSoft: "#ecfdf5",
  successBorder: "#a7f3d0",
  successText: "#047857",
  danger: "#e11d48",
  dangerSoft: "#fff1f2",
  dangerText: "#be123c",
  warning: "#d97706",
  warningSoft: "#fffbeb",
  warningText: "#b45309",
  watermark: "rgba(30, 41, 93, 0.055)",
} as const;

export const DOM_INSPECTOR_THEME = {
  hoverOutline: "#2563EB",
  selectedOutline: "#10B981",
} as const;
