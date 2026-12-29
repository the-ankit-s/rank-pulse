"use client";

import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface ActionTooltipProps {
  content: ReactNode;
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
  disabled?: boolean;
  children: ReactNode;
}

/**
 * Lightweight Radix tooltip wrapper for raw `<button>` icon controls, pills,
 * copy triggers, and disabled interactive elements.
 */
export function ActionTooltip({
  content,
  shortcut,
  side = "top",
  disabled = false,
  children,
}: ActionTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled ? (
          <span className="inline-flex cursor-not-allowed">{children}</span>
        ) : (
          children
        )}
      </TooltipTrigger>
      <TooltipContent side={side}>
        <span className="inline-flex items-center gap-1.5">
          <span>{content}</span>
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
