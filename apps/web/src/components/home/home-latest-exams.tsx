"use client";

import {
  formatBoardDisplayLabel,
  formatPostCount,
  type LatestExamLifecycle,
  type LatestExamListItemDto,
} from "@repo/shared";
import {
  ArrowRight,
  Briefcase,
  CalendarDays,
  RefreshCw,
  Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { usePrefetchLatestExam } from "@/components/use-prefetch-latest-exam";
import { cn } from "@/lib/utils";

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

export function HomeLatestExams({
  items,
  updatedItems = [],
}: {
  items: LatestExamListItemDto[];
  updatedItems?: LatestExamListItemDto[];
}) {
  const prefetch = usePrefetchLatestExam();
  const prefersReducedMotion = useReducedMotion();
  const [tab, setTab] = useState<"new" | "updated">("new");

  if (items.length === 0 && updatedItems.length === 0) return null;

  const hasUpdates = updatedItems.length > 0;
  const activeTab = hasUpdates ? tab : "new";
  const visible = activeTab === "updated" ? updatedItems : items;

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-info-border bg-info-soft text-info-foreground">
            <Briefcase className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground">
              Latest Released Exams
            </h2>
            <p className="text-[11px] leading-snug text-muted-foreground">
              {activeTab === "updated"
                ? "Material date, vacancy, or link updates (won't push down new releases)"
                : "Locked in original release order with dates, fees & official links"}
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
          {hasUpdates && (
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              {(
                [
                  { key: "new", label: "New" },
                  { key: "updated", label: `Updated (${updatedItems.length})` },
                ] as const
              ).map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "relative rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors",
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="home-latest-exams-tab"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 450, damping: 32 }
                        }
                        className="absolute inset-0 rounded-md bg-accent-soft shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <Link
            href={activeTab === "updated" ? "/exams?updated=1" : "/exams"}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-accent-text transition-colors hover:border-accent-border hover:bg-accent-soft/40"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="mt-4 min-w-0 divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-background/40"
        >
          {visible.map((item) => {
            const lc = lifecycleMeta(item.lifecycle);
            const lastDateLabel = formatShortDate(item.lastDateApply);
            const beginLabel = formatShortDate(item.applicationBeginAt);
            return (
              <Link
                key={item.id}
                href={`/exams/${encodeURIComponent(item.slug)}`}
                onMouseEnter={() => prefetch(item.slug)}
                onFocus={() => prefetch(item.slug)}
                className="group flex min-w-0 flex-col gap-2 px-3.5 py-3 transition-colors hover:bg-surface-muted/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4"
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
                    {item.resultInfo?.status === "LIVE_LINK" && (
                      <Badge variant="safe" className="text-[10px]">
                        {item.resultInfo.label} Live
                      </Badge>
                    )}
                    {item.resultInfo?.status !== "LIVE_LINK" &&
                      item.admitCard?.status === "LIVE_LINK" && (
                        <Badge variant="safe" className="text-[10px]">
                          Admit Card Live
                        </Badge>
                      )}
                    {item.resultInfo?.status !== "LIVE_LINK" &&
                      item.admitCard?.status === "DATED" &&
                      item.admitCard.displayDate && (
                        <Badge variant="info" className="text-[10px]">
                          Admit · {item.admitCard.displayDate}
                        </Badge>
                      )}
                    {item.advertisementNo && (
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {item.advertisementNo}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-foreground group-hover:text-accent-text sm:truncate">
                    {item.title}
                  </p>
                  {activeTab === "updated" && item.updateNote && (
                    <p className="flex min-w-0 items-center gap-1 text-[10.5px] font-medium text-info-foreground">
                      <RefreshCw className="h-3 w-3 shrink-0" />
                      <span className="truncate">{item.updateNote}</span>
                    </p>
                  )}
                </div>

                <div className="flex w-full items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground tabular-nums sm:w-auto sm:shrink-0 sm:justify-end sm:gap-3 sm:border-t-0 sm:pt-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {item.totalVacancies !== null &&
                      item.totalVacancies > 0 && (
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
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
                </div>
              </Link>
            );
          })}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
