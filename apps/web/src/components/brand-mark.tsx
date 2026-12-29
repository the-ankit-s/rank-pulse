import { APP_NAME, APP_TAGLINE } from "@repo/shared";
import { useId } from "react";
import { cn } from "@/lib/utils";

export interface BrandMarkProps {
  variant?: "onDark" | "default";
  compact?: boolean;
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: {
    box: "h-7 w-7 rounded-lg",
    svg: 16,
    word: "text-[14px]",
    dot: "h-1.5 w-1.5",
  },
  md: {
    box: "h-9 w-9 rounded-xl",
    svg: 22,
    word: "text-[16px]",
    dot: "h-1.5 w-1.5",
  },
  lg: {
    box: "h-11 w-11 rounded-2xl",
    svg: 26,
    word: "text-[20px]",
    dot: "h-2 w-2",
  },
} as const;

/**
 * Signature RankPulse geometric logo mark:
 * Layered indigo-to-cobalt emblem housing three ascending rank podium bars
 * intersected by a live ascending emerald-white pulse vector and peak beacon.
 */
export function BrandMark({
  variant = "onDark",
  compact = false,
  size = "md",
  subtitle,
  showTagline = false,
  className,
}: BrandMarkProps) {
  const gradId = useId();
  const s = SIZE_MAP[size];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 select-none tracking-tight",
        className,
      )}
    >
      <span
        className={cn(
          "relative flex shrink-0 items-center justify-center overflow-hidden shadow-sm ring-1",
          s.box,
          variant === "onDark"
            ? "bg-gradient-to-br from-brand-bar-end via-accent to-brand-bar ring-on-solid/25"
            : "bg-gradient-to-br from-brand-bar via-brand-bar-end to-accent ring-border",
        )}
      >
        {/* Subtle inner top sheen for crisp optical depth */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-on-solid/15 to-transparent"
        />
        <svg
          width={s.svg}
          height={s.svg}
          viewBox="0 0 28 28"
          fill="none"
          aria-hidden="true"
          className="relative"
        >
          <defs>
            <linearGradient
              id={gradId}
              x1="4"
              y1="20"
              x2="24"
              y2="7"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--success)" />
              <stop offset="65%" stopColor="var(--on-brand)" />
              <stop offset="100%" stopColor="var(--success)" />
            </linearGradient>
          </defs>
          {/* Ascending rank podium bars (shift normalization + standing motif) */}
          <rect
            x="4.5"
            y="17"
            width="4.2"
            height="6.5"
            rx="1.2"
            fill="var(--on-brand)"
            fillOpacity="0.28"
          />
          <rect
            x="11.9"
            y="12.5"
            width="4.2"
            height="11"
            rx="1.2"
            fill="var(--on-brand)"
            fillOpacity="0.4"
          />
          <rect
            x="19.3"
            y="7.5"
            width="4.2"
            height="16"
            rx="1.2"
            fill="var(--on-brand)"
            fillOpacity="0.54"
          />
          {/* Live ascending pulse trajectory */}
          <path
            d="M3.5 18.5H7.2L10.4 13.8L13.8 18L17.9 9.2L21.4 11.4L23.9 7.1"
            stroke={`url(#${gradId})`}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Peak signal dot */}
          <circle cx="23.9" cy="7.1" r="2.2" fill="var(--success)" />
          <circle cx="23.9" cy="7.1" r="1.05" fill="var(--on-brand)" />
        </svg>
      </span>

      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "inline-flex items-baseline font-extrabold tracking-[-0.03em]",
              s.word,
            )}
          >
            <span
              className={
                variant === "onDark" ? "text-on-solid" : "text-foreground"
              }
            >
              {APP_NAME.slice(0, 4)}
            </span>
            <span
              className={variant === "onDark" ? "text-success" : "text-accent"}
            >
              {APP_NAME.slice(4)}
            </span>
            <span
              aria-hidden="true"
              className={cn("ml-1 mb-0.5 rounded-full bg-success", s.dot)}
            />
          </span>
          {(subtitle || showTagline) && (
            <span
              className={cn(
                "mt-1 text-[10px] font-medium tracking-[0.02em]",
                variant === "onDark"
                  ? "text-on-solid/70"
                  : "text-muted-foreground",
              )}
            >
              {subtitle ?? APP_TAGLINE}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
