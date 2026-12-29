"use client";

import { Info } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Compact inline info icon tooltip for explaining KPIs, jargon, and admin
 * configuration controls without adding visual clutter.
 */
export function HelpTooltip({
  content,
  side = "top",
  label = "More info",
  className,
}: {
  content: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  label?: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "inline-flex shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground/75 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} className="font-normal leading-relaxed">
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
