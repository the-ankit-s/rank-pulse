"use client";

import { Slot } from "@radix-ui/react-slot";
import { Check, Loader2 } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  variant?: "default" | "outline" | "ghost" | "danger";
  size?: "sm" | "md";
  /** Radix tooltip shown on hover/focus — automatically works even when disabled. */
  tooltip?: ReactNode;
  tooltipSide?: "top" | "right" | "bottom" | "left";
  /** Optional keyboard shortcut pill shown beside tooltip text (e.g. "Ctrl+Enter"). */
  shortcut?: string;
  /** Disables button and displays a spinner while async work runs. */
  loading?: boolean;
  loadingText?: string;
  /** Briefly swaps icon to emerald Check for tactile confirmation after async success. */
  successFlash?: boolean;
  /** Opt-in mobile haptic pulse via navigator.vibrate(8). Default false (pure visual feel). */
  haptic?: boolean;
}

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  default:
    "bg-accent text-accent-foreground shadow-xs hover:opacity-90 hover:shadow-sm disabled:opacity-50",
  outline:
    "border border-border bg-surface text-foreground shadow-2xs hover:border-accent/40 hover:bg-surface-muted disabled:opacity-50",
  ghost: "text-foreground hover:bg-surface-muted disabled:opacity-50",
  danger:
    "bg-danger text-accent-foreground shadow-xs hover:opacity-90 hover:shadow-sm disabled:opacity-50",
};

const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-8 rounded-md px-3 text-xs",
  md: "h-9 rounded-lg px-4 text-sm",
};

export function Button({
  className,
  variant = "default",
  size = "md",
  asChild = false,
  type = "button",
  tooltip,
  tooltipSide = "top",
  shortcut,
  loading = false,
  loadingText,
  successFlash = false,
  haptic = false,
  disabled,
  onClick,
  children,
  ...props
}: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isDisabled = Boolean(disabled || loading);

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    setPressed(false);
    // Restart CSS pulse keyframe cleanly across rapid consecutive clicks.
    window.requestAnimationFrame(() => {
      setPressed(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setPressed(false), 280);
    });
    if (haptic && typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(8);
      } catch {
        // Ignore unsupported haptic failures.
      }
    }
    onClick?.(e);
  };

  const Comp = asChild ? Slot : "button";
  const buttonEl = (
    <Comp
      type={asChild ? undefined : type}
      disabled={asChild ? undefined : isDisabled}
      aria-busy={loading || undefined}
      data-pressed={pressed ? "true" : undefined}
      onClick={asChild ? onClick : handleClick}
      className={cn(
        "rm-btn-pulse inline-flex cursor-pointer select-none items-center justify-center gap-2 font-medium transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-[var(--duration-press)] ease-[var(--ease-snappy)] active:translate-y-[0.5px] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45 disabled:pointer-events-none motion-reduce:transition-none motion-reduce:active:translate-y-0 motion-reduce:active:scale-100",
        variantClasses[variant],
        sizeClasses[size],
        successFlash &&
          "border-success-border/80 ring-2 ring-success/25 transition-all",
        className,
      )}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          ) : successFlash ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-success" />
          ) : null}
          {loading && loadingText ? loadingText : children}
        </>
      )}
    </Comp>
  );

  if (!tooltip) {
    return buttonEl;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {isDisabled ? (
          <span
            className="inline-flex cursor-not-allowed rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            {buttonEl}
          </span>
        ) : (
          buttonEl
        )}
      </TooltipTrigger>
      <TooltipContent side={tooltipSide}>
        <span className="inline-flex items-center gap-1.5">
          <span>{tooltip}</span>
          {shortcut && (
            <kbd className="rounded border border-border bg-surface-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
              {shortcut}
            </kbd>
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
