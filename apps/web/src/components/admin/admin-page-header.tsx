"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface AdminPageHeaderProps {
  title: string;
  description?: string;
  badge?: ReactNode;
  secondaryAction?: ReactNode;
  primaryAction?: ReactNode;
  className?: string;
}

/**
 * Consistent sticky sub-page header positioned directly beneath the h-14 admin top bar.
 */
export function AdminPageHeader({
  title,
  description,
  badge,
  secondaryAction,
  primaryAction,
  className,
}: AdminPageHeaderProps) {
  return (
    <div
      className={cn(
        "sticky top-14 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-slate-50/90 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6 dark:bg-slate-950/90",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {(secondaryAction || primaryAction) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {secondaryAction}
          {primaryAction}
        </div>
      )}
    </div>
  );
}
