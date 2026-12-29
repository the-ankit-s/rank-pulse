"use client";

import {
  formatBoardDisplayLabel,
  formatPostCount,
  type LatestExamLifecycle,
  type LatestExamListItemDto,
} from "@repo/shared";
import { ArrowRight, Briefcase, CalendarDays, Users } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { usePrefetchLatestExam } from "@/components/use-prefetch-latest-exam";

function formatShortDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function lifecycleMeta(lifecycle: LatestExamLifecycle): {
  label: string;
  variant: "safe" | "info" | "warning" | "neutral";
} {
  if (lifecycle === "CLOSING_SOON") {
    return { label: "Closing soon", variant: "warning" };
  }
  if (lifecycle === "UPCOMING") {
    return { label: "Upcoming", variant: "info" };
  }
  if (lifecycle === "CLOSED") {
    return { label: "Closed", variant: "neutral" };
  }
  return { label: "Open", variant: "safe" };
}

export function HomeLatestExams({ items }: { items: LatestExamListItemDto[] }) {
  const prefetch = usePrefetchLatestExam();
  if (items.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-info-border bg-info-soft text-info-foreground">
            <Briefcase className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Latest Released Exams
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Newest published notifications with dates, fees, vacancies &amp;
              official links
            </p>
          </div>
        </div>
        <Link
          href="/exams"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-accent-text transition-colors hover:border-accent-border hover:bg-accent-soft/40"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-4 divide-y divide-border/70 rounded-xl border border-border/80 bg-background/40">
        {items.map((item) => {
          const lc = lifecycleMeta(item.lifecycle);
          const lastDateLabel = formatShortDate(item.lastDateApply);
          const beginLabel = formatShortDate(item.applicationBeginAt);
          return (
            <Link
              key={item.id}
              href={`/exams/${encodeURIComponent(item.slug)}`}
              onMouseEnter={() => prefetch(item.slug)}
              onFocus={() => prefetch(item.slug)}
              className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-muted/50"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="neutral" className="text-[10px]">
                    {formatBoardDisplayLabel(
                      item.examBody,
                      item.stateTags,
                      item.title,
                    )}
                  </Badge>
                  <Badge variant={lc.variant} className="text-[10px]">
                    {lc.label}
                  </Badge>
                  {item.hasZeroFee && (
                    <Badge variant="safe" className="text-[10px]">
                      Free
                    </Badge>
                  )}
                  {item.isRecentlyUpdated && (
                    <Badge variant="info" className="text-[10px]">
                      Updated
                    </Badge>
                  )}
                  {item.advertisementNo && (
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {item.advertisementNo}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs font-semibold text-foreground group-hover:text-accent-text">
                  {item.title}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                {item.totalVacancies !== null && item.totalVacancies > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                    {formatPostCount(item.totalVacancies)}
                  </span>
                )}
                {(lastDateLabel || beginLabel) && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {item.lifecycle === "UPCOMING" && beginLabel
                      ? `Opens ${beginLabel}`
                      : lastDateLabel
                        ? `Last ${lastDateLabel}`
                        : beginLabel}
                  </span>
                )}
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
