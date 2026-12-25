import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  "neutral" | "safe" | "borderline" | "reach" | "warning" | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: "bg-surface-muted text-foreground",
  safe: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  borderline: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  reach: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  warning: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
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
