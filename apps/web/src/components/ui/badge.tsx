import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  "neutral" | "safe" | "borderline" | "reach" | "warning" | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: "bg-surface-muted text-foreground border border-border/60",
  safe: "bg-success-soft text-success-foreground border border-success-border/70",
  borderline:
    "bg-warning-soft text-warning-foreground border border-warning-border/70",
  reach: "bg-danger-soft text-danger-foreground border border-danger-border/70",
  warning:
    "bg-warning-soft text-warning-foreground border border-warning-border/70",
  info: "bg-info-soft text-info-foreground border border-info-border/70",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
