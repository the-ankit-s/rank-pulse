import { APP_NAME, APP_TAGLINE } from "@repo/shared";
import { ImageResponse } from "next/og";
import { SCORECARD_CANVAS_THEME } from "@/lib/canvas-theme";

export const alt = `${APP_NAME} — Score Calculator & Rank Predictor`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 84px",
        background: `linear-gradient(135deg, ${SCORECARD_CANVAS_THEME.brandYellow} 0%, ${SCORECARD_CANVAS_THEME.navy} 55%, ${SCORECARD_CANVAS_THEME.accent} 100%)`,
        color: SCORECARD_CANVAS_THEME.cardBg,
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: 22,
            background: "rgba(255,255,255,0.14)",
            border: "2px solid rgba(255,255,255,0.28)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            width="54"
            height="54"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="4.5"
              y="17"
              width="4.2"
              height="6.5"
              rx="1.2"
              fill={SCORECARD_CANVAS_THEME.cardBg}
              fillOpacity="0.3"
            />
            <rect
              x="11.9"
              y="12.5"
              width="4.2"
              height="11"
              rx="1.2"
              fill={SCORECARD_CANVAS_THEME.cardBg}
              fillOpacity="0.45"
            />
            <rect
              x="19.3"
              y="7.5"
              width="4.2"
              height="16"
              rx="1.2"
              fill={SCORECARD_CANVAS_THEME.cardBg}
              fillOpacity="0.6"
            />
            <path
              d="M3.5 18.5H7.2L10.4 13.8L13.8 18L17.9 9.2L21.4 11.4L23.9 7.1"
              stroke={SCORECARD_CANVAS_THEME.success}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="23.9"
              cy="7.1"
              r="2.2"
              fill={SCORECARD_CANVAS_THEME.cardBg}
            />
          </svg>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 56,
            fontWeight: 800,
            letterSpacing: -1.5,
          }}
        >
          <span>{APP_NAME.slice(0, 4)}</span>
          <span style={{ color: SCORECARD_CANVAS_THEME.success }}>
            {APP_NAME.slice(4)}
          </span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            fontSize: 48,
            fontWeight: 800,
            lineHeight: 1.15,
            maxWidth: 920,
          }}
        >
          {APP_TAGLINE}
        </div>
        <div
          style={{
            fontSize: 24,
            color: SCORECARD_CANVAS_THEME.accentBorder,
            maxWidth: 880,
          }}
        >
          Exact fixed-point response-sheet scoring, shift normalization, and
          cutoff prediction for SSC, RRB, and State exams.
        </div>
      </div>

      <div style={{ display: "flex", gap: 16, fontSize: 18, fontWeight: 600 }}>
        {["SSC", "RRB", "UP Police", "Fixed-Point Math"].map((pill) => (
          <div
            key={pill}
            style={{
              padding: "10px 20px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.14)",
              border: "1px solid rgba(255,255,255,0.24)",
            }}
          >
            {pill}
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
