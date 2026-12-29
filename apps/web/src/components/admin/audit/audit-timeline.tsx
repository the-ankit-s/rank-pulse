"use client";

import { format, isToday, isYesterday } from "date-fns";
import { Bot, ExternalLink, Eye } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AuditLogRow } from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import {
  extractAuditReason,
  formatActionTitle,
  formatActorDisplay,
  getActionBadgeVariant,
  resolveTargetHref,
  summarizeAuditChange,
} from "./json-diff";

function dayLabel(date: Date): string {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "dd MMM yyyy");
}

function dotColorClass(action: string): string {
  const variant = getActionBadgeVariant(action);
  if (variant === "safe") return "bg-success";
  if (variant === "reach") return "bg-danger";
  if (variant === "warning") return "bg-warning";
  if (variant === "info") return "bg-info";
  return "bg-muted-foreground";
}

export function AuditTimeline({
  logs,
  isFetching,
  onSelect,
}: {
  logs: AuditLogRow[];
  isFetching: boolean;
  onSelect: (id: string) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, AuditLogRow[]>();
    for (const log of logs) {
      const label = dayLabel(new Date(log.createdAt));
      const existing = map.get(label);
      if (existing) existing.push(log);
      else map.set(label, [log]);
    }
    return [...map.entries()];
  }, [logs]);

  if (logs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface py-12 text-center text-xs text-muted-foreground">
        {isFetching
          ? "Loading audit timeline..."
          : "No audit log entries match the current filters."}
      </div>
    );
  }

  return (
    <div className="space-y-6 rounded-xl border border-border bg-surface p-4 sm:p-5">
      {groups.map(([label, entries]) => (
        <section key={label} className="space-y-3">
          <div className="flex items-center gap-2">
            <Badge variant="neutral" className="font-semibold">
              {label}
            </Badge>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {entries.length} event{entries.length === 1 ? "" : "s"}
            </span>
            <div className="h-px flex-1 bg-border/80" />
          </div>

          <div className="relative ml-2 space-y-2.5 border-l border-border pl-5">
            {entries.map((l) => {
              const actor = formatActorDisplay(l);
              const reason = extractAuditReason(l.afterJson);
              const summary = summarizeAuditChange(
                l.action,
                l.beforeJson,
                l.afterJson,
              );
              const href = resolveTargetHref(
                l.targetType,
                l.targetId,
                l.action,
              );

              return (
                <article
                  key={l.id}
                  className="group relative rounded-xl border border-border bg-background p-3 transition-colors hover:border-accent-border hover:bg-surface-muted/40"
                >
                  <span
                    className={cn(
                      "absolute top-4 -left-[25px] h-2.5 w-2.5 rounded-full ring-4 ring-surface",
                      dotColorClass(l.action),
                    )}
                  />
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {format(new Date(l.createdAt), "HH:mm:ss")}
                        </span>
                        <Badge
                          variant={getActionBadgeVariant(l.action)}
                          className="text-[10px]"
                        >
                          {formatActionTitle(l.action)}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
                          {actor.isSystem && (
                            <Bot className="h-3 w-3 text-muted-foreground" />
                          )}
                          {actor.label}
                        </span>
                        <Badge
                          variant="neutral"
                          className="px-1.5 py-0 text-[9px]"
                        >
                          {l.actorRole}
                        </Badge>
                      </div>

                      <p className="font-mono text-[11px] text-foreground">
                        {summary}
                      </p>
                      {reason && (
                        <p className="text-[11px] text-muted-foreground italic">
                          &ldquo;{reason}&rdquo;
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px]">
                        {href ? (
                          <Link
                            href={href}
                            className="inline-flex items-center gap-1 font-mono text-accent-text hover:underline"
                          >
                            {l.targetType}:{l.targetId.slice(0, 8)}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </Link>
                        ) : (
                          <span className="font-mono text-muted-foreground">
                            {l.targetType}:{l.targetId.slice(0, 8)}
                          </span>
                        )}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 shrink-0 text-[11px]"
                      onClick={() => onSelect(l.id)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
