"use client";

import {
  formatBoardDisplayLabel,
  formatPostCount,
  LATEST_EXAM_QUALIFICATION_LABELS,
  LATEST_EXAM_QUALIFICATIONS,
  LATEST_EXAM_STATE_LABELS,
  type LatestExamFeeFilter,
  type LatestExamLifecycle,
  type LatestExamListItemDto,
  type LatestExamQualification,
  type LatestExamSortOption,
  type LatestExamsFacetCountsDto,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowRight,
  Briefcase,
  CalendarDays,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePrefetchLatestExam } from "@/components/use-prefetch-latest-exam";
import { apiHttp } from "@/lib/http";
import { cn } from "@/lib/utils";

const BOARD_FILTERS = [
  { key: "ALL", label: "All Boards" },
  { key: "SSC", label: "SSC" },
  { key: "RRB", label: "Railway RRB" },
  { key: "BANKING", label: "Banking & LIC" },
  { key: "PSC", label: "UPSC / PSC" },
  { key: "DEFENCE", label: "Defence & PSU" },
  { key: "STATE", label: "State & Others" },
] as const;

const LIFECYCLE_FILTERS: Array<{
  key: "ALL" | LatestExamLifecycle;
  label: string;
}> = [
  { key: "ALL", label: "All Status" },
  { key: "OPEN", label: "Open" },
  { key: "UPCOMING", label: "Upcoming" },
  { key: "CLOSING_SOON", label: "Closing Soon" },
  { key: "CLOSED", label: "Closed" },
];

const SORT_LABELS: Record<LatestExamSortOption, string> = {
  NEWEST_PUBLISHED: "Newest Published",
  CLOSING_SOONEST: "Closing Soonest",
  MOST_VACANCIES: "Most Vacancies",
  RECENTLY_UPDATED: "Recently Updated",
  EXAM_DATE_SOONEST: "Exam Date Soonest",
};

const FEE_OPTIONS: Array<{ key: LatestExamFeeFilter; label: string }> = [
  { key: "ALL", label: "Any Fee" },
  { key: "FREE", label: "Free / ₹0" },
  { key: "FEMALE_FREE", label: "Female Exempt" },
  { key: "LTE_100", label: "≤ ₹100" },
  { key: "LTE_500", label: "≤ ₹500" },
];

const MIN_VAC_OPTIONS = [
  { val: "", label: "Any Posts" },
  { val: "100", label: "100+" },
  { val: "1000", label: "1,000+" },
  { val: "5000", label: "5,000+" },
] as const;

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

function lifecycleBadge(lifecycle: LatestExamLifecycle): {
  label: string;
  variant: "safe" | "info" | "warning" | "neutral";
} {
  if (lifecycle === "CLOSING_SOON") {
    return { label: "Closing Soon", variant: "warning" };
  }
  if (lifecycle === "UPCOMING") {
    return { label: "Upcoming", variant: "info" };
  }
  if (lifecycle === "CLOSED") {
    return { label: "Closed", variant: "neutral" };
  }
  return { label: "Open Now", variant: "safe" };
}

export function LatestExamsDirectory({
  initialItems,
}: {
  initialItems: LatestExamListItemDto[];
}) {
  const prefetch = usePrefetchLatestExam();
  const [board, setBoard] = useQueryState("board", { defaultValue: "ALL" });
  const [lifecycle, setLifecycle] = useQueryState("status", {
    defaultValue: "ALL",
  });
  const [sort, setSort] = useQueryState("sort", {
    defaultValue: "NEWEST_PUBLISHED",
  });
  const [q, setQ] = useQueryState("q", { defaultValue: "" });
  const [qualRaw, setQualRaw] = useQueryState("qual", { defaultValue: "" });
  const [fee, setFee] = useQueryState("fee", { defaultValue: "ALL" });
  const [age, setAge] = useQueryState("age", { defaultValue: "" });
  const [minVac, setMinVac] = useQueryState("minVac", { defaultValue: "" });
  const [stateFilter, setStateFilter] = useQueryState("state", {
    defaultValue: "ALL",
  });
  const [hasExamDate, setHasExamDate] = useQueryState("examDate", {
    defaultValue: "",
  });
  const [hasBreakdown, setHasBreakdown] = useQueryState("breakdown", {
    defaultValue: "",
  });
  const [liveOnly, setLiveOnly] = useQueryState("live", { defaultValue: "" });
  const [linkedOnly, setLinkedOnly] = useQueryState("calc", {
    defaultValue: "",
  });
  const [updatedOnly, setUpdatedOnly] = useQueryState("updated", {
    defaultValue: "",
  });
  const [admitCardOnly, setAdmitCardOnly] = useQueryState("admitCard", {
    defaultValue: "",
  });

  const selectedQuals = qualRaw
    ? (qualRaw.split(",").filter(Boolean) as LatestExamQualification[])
    : [];

  const advancedCount =
    selectedQuals.length +
    (fee !== "ALL" ? 1 : 0) +
    (age.trim() ? 1 : 0) +
    (minVac ? 1 : 0) +
    (stateFilter !== "ALL" ? 1 : 0) +
    (hasExamDate ? 1 : 0) +
    (hasBreakdown ? 1 : 0) +
    (liveOnly ? 1 : 0) +
    (linkedOnly ? 1 : 0) +
    (updatedOnly ? 1 : 0) +
    (admitCardOnly ? 1 : 0);

  const [showAdvanced, setShowAdvanced] = useState(advancedCount > 0);

  const isDefaultQuery =
    board === "ALL" &&
    lifecycle === "ALL" &&
    sort === "NEWEST_PUBLISHED" &&
    !q.trim() &&
    advancedCount === 0;

  const query = useQuery({
    queryKey: [
      "public",
      "latest-exams",
      board,
      lifecycle,
      sort,
      q,
      qualRaw,
      fee,
      age,
      minVac,
      stateFilter,
      hasExamDate,
      hasBreakdown,
      liveOnly,
      linkedOnly,
      updatedOnly,
      admitCardOnly,
    ],
    queryFn: () =>
      apiHttp<{
        items: LatestExamListItemDto[];
        total: number;
        catalogTotal?: number;
        facetCounts?: LatestExamsFacetCountsDto;
      }>("/api/public/latest-exams", {
        query: {
          board,
          lifecycle,
          sort,
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(qualRaw ? { qual: qualRaw } : {}),
          ...(fee !== "ALL" ? { fee } : {}),
          ...(age.trim() ? { age: age.trim() } : {}),
          ...(minVac ? { minVacancies: minVac } : {}),
          ...(stateFilter !== "ALL" ? { state: stateFilter } : {}),
          ...(hasExamDate ? { hasExamDate: "1" } : {}),
          ...(hasBreakdown ? { hasBreakdown: "1" } : {}),
          ...(liveOnly ? { liveOnly: "1" } : {}),
          ...(linkedOnly ? { linkedOnly: "1" } : {}),
          ...(updatedOnly ? { recentlyUpdated: "1" } : {}),
          ...(admitCardOnly ? { admitCard: "1" } : {}),
          limit: "150",
        },
        credentials: undefined,
      }),
    initialData: isDefaultQuery
      ? {
          items: initialItems,
          total: initialItems.length,
          catalogTotal: initialItems.length,
        }
      : undefined,
    staleTime: 60_000,
  });

  const items = query.data?.items ?? [];
  const facets = query.data?.facetCounts;
  const catalogTotal = query.data?.catalogTotal ?? items.length;

  const toggleQual = (code: LatestExamQualification) => {
    const next = selectedQuals.includes(code)
      ? selectedQuals.filter((c) => c !== code)
      : [...selectedQuals, code];
    void setQualRaw(next.length > 0 ? next.join(",") : null);
  };

  const resetAll = () => {
    void setBoard("ALL");
    void setLifecycle("ALL");
    void setSort("NEWEST_PUBLISHED");
    void setQ(null);
    void setQualRaw(null);
    void setFee("ALL");
    void setAge(null);
    void setMinVac(null);
    void setStateFilter("ALL");
    void setHasExamDate(null);
    void setHasBreakdown(null);
    void setLiveOnly(null);
    void setLinkedOnly(null);
    void setUpdatedOnly(null);
    void setAdmitCardOnly(null);
  };

  const stateOptions = Object.keys(facets?.states ?? {}).sort((a, b) => {
    if (a === "ALL_INDIA") return -1;
    if (b === "ALL_INDIA") return 1;
    return (facets?.states[b] ?? 0) - (facets?.states[a] ?? 0);
  });

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        {/* Search + Sort + More Filters */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[210px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search latest exams"
              placeholder="Search exam, board, qualification, state, or advt no..."
              className="h-10 pl-9 text-sm sm:h-9"
              value={q}
              onChange={(e) => void setQ(e.target.value || null)}
            />
          </div>

          <div className="flex items-center gap-2">
            <Select value={sort} onValueChange={(v) => void setSort(v)}>
              <SelectTrigger
                aria-label="Sort exams"
                className="h-10 min-w-0 flex-1 text-xs font-medium sm:h-9 sm:w-[178px] sm:flex-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SORT_LABELS) as LatestExamSortOption[]).map(
                  (k) => (
                    <SelectItem key={k} value={k}>
                      {SORT_LABELS[k]}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant={
                showAdvanced || advancedCount > 0 ? "default" : "outline"
              }
              size="sm"
              className="h-10 shrink-0 gap-1.5 text-xs sm:h-9"
              onClick={() => setShowAdvanced((prev) => !prev)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              More Filters
              {advancedCount > 0 && (
                <span className="rounded-full bg-on-solid/20 px-1.5 py-0.5 text-[10px] font-bold">
                  {advancedCount}
                </span>
              )}
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  showAdvanced && "rotate-180",
                )}
              />
            </Button>
          </div>
        </div>

        {/* Board + Lifecycle Rows */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {BOARD_FILTERS.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => void setBoard(b.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  board === b.key
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LIFECYCLE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => void setLifecycle(f.key)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  lifecycle === f.key
                    ? "border-info-border bg-info-soft text-info-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={updatedOnly === "1"}
              onClick={() => {
                const next = updatedOnly === "1" ? null : "1";
                void setUpdatedOnly(next);
                void setSort(next ? "RECENTLY_UPDATED" : "NEWEST_PUBLISHED");
              }}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors",
                updatedOnly === "1"
                  ? "border-info-border bg-info-soft text-info-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              Recently Updated
              {facets?.recentlyUpdatedCount
                ? ` (${facets.recentlyUpdatedCount})`
                : ""}
            </button>
            {(facets?.admitCardReadyCount ?? 0) > 0 && (
              <button
                type="button"
                aria-pressed={admitCardOnly === "1"}
                onClick={() =>
                  void setAdmitCardOnly(admitCardOnly === "1" ? null : "1")
                }
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors",
                  admitCardOnly === "1"
                    ? "border-success-border bg-success-soft text-success-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                Admit Card ({facets?.admitCardReadyCount})
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Unique Advanced Filters */}
        <AnimatePresence initial={false}>
          {showAdvanced && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div className="space-y-3.5 border-t border-border/70 pt-3.5">
                {/* Qualification Multi-Select */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Qualification
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {LATEST_EXAM_QUALIFICATIONS.map((code) => {
                      const active = selectedQuals.includes(code);
                      const count = facets?.qualifications[code];
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleQual(code)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                            active
                              ? "border-accent bg-accent text-accent-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {LATEST_EXAM_QUALIFICATION_LABELS[code]}
                          {count !== undefined ? (
                            <span className="ml-1 opacity-75 tabular-nums">
                              ({count})
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fee, My Age, State, Minimum Vacancies */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="filter-fee"
                      className="text-[11px] font-semibold text-muted-foreground"
                    >
                      Application Fee
                    </label>
                    <Select value={fee} onValueChange={(v) => void setFee(v)}>
                      <SelectTrigger id="filter-fee" className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FEE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.key} value={opt.key}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="filter-age"
                      className="text-[11px] font-semibold text-muted-foreground"
                    >
                      My Age (Eligible Only)
                    </label>
                    <Input
                      id="filter-age"
                      type="number"
                      min={14}
                      max={65}
                      placeholder="e.g. 24"
                      className="h-8 text-xs tabular-nums"
                      value={age}
                      onChange={(e) => void setAge(e.target.value || null)}
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="filter-state"
                      className="text-[11px] font-semibold text-muted-foreground"
                    >
                      State / Region
                    </label>
                    <Select
                      value={stateFilter}
                      onValueChange={(v) => void setStateFilter(v)}
                    >
                      <SelectTrigger id="filter-state" className="h-8 text-xs">
                        <SelectValue placeholder="All Regions" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Regions</SelectItem>
                        {stateOptions.map((st) => (
                          <SelectItem key={st} value={st}>
                            {LATEST_EXAM_STATE_LABELS[st] ?? st} (
                            {facets?.states[st] ?? 0})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="filter-vac"
                      className="text-[11px] font-semibold text-muted-foreground"
                    >
                      Min Vacancies
                    </label>
                    <Select
                      value={minVac || "ANY"}
                      onValueChange={(v) =>
                        void setMinVac(v === "ANY" ? null : v)
                      }
                    >
                      <SelectTrigger id="filter-vac" className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MIN_VAC_OPTIONS.map((opt) => (
                          <SelectItem
                            key={opt.val || "ANY"}
                            value={opt.val || "ANY"}
                          >
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Smart Differentiator Toggles */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {[
                    {
                      active: Boolean(liveOnly),
                      label: "Live Apply Link",
                      count: facets?.liveApplyCount,
                      toggle: () => void setLiveOnly(liveOnly ? null : "1"),
                    },
                    {
                      active: Boolean(hasExamDate),
                      label: "Exam Date Announced",
                      count: facets?.examDateCount,
                      toggle: () =>
                        void setHasExamDate(hasExamDate ? null : "1"),
                    },
                    {
                      active: Boolean(hasBreakdown),
                      label: "State / Zone Table",
                      count: facets?.breakdownCount,
                      toggle: () =>
                        void setHasBreakdown(hasBreakdown ? null : "1"),
                    },
                    {
                      active: Boolean(linkedOnly),
                      label: "Rank Calculator Live",
                      count: facets?.linkedCalculatorCount,
                      toggle: () => void setLinkedOnly(linkedOnly ? null : "1"),
                    },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={chip.toggle}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        chip.active
                          ? "border-success-border bg-success-soft text-success-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {chip.label}
                      {chip.count !== undefined ? (
                        <span className="ml-1 opacity-75 tabular-nums">
                          ({chip.count})
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Summary & Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
          <span className="tabular-nums">
            Showing <strong className="text-foreground">{items.length}</strong>{" "}
            of {catalogTotal} exams · Sorted by{" "}
            <strong className="text-foreground">
              {SORT_LABELS[sort as LatestExamSortOption] ?? "Newest Published"}
            </strong>
          </span>
          {(advancedCount > 0 ||
            board !== "ALL" ||
            lifecycle !== "ALL" ||
            q.trim() ||
            sort !== "NEWEST_PUBLISHED") && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              Reset all
            </button>
          )}
        </div>
      </Card>

      {/* Active Removable Filter Pills */}
      {advancedCount > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedQuals.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => toggleQual(code)}
              className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-text"
            >
              {LATEST_EXAM_QUALIFICATION_LABELS[code]}
              <X className="h-3 w-3" />
            </button>
          ))}
          {age.trim() && (
            <button
              type="button"
              onClick={() => void setAge(null)}
              className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-text"
            >
              Age: {age} yrs
              <X className="h-3 w-3" />
            </button>
          )}
          {fee !== "ALL" && (
            <button
              type="button"
              onClick={() => void setFee("ALL")}
              className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-text"
            >
              {FEE_OPTIONS.find((f) => f.key === fee)?.label ?? fee}
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {query.isError ? (
        <QueryErrorState
          error={query.error}
          onRetry={() => query.refetch()}
          isRetrying={query.isFetching}
          title="Could not load latest exams"
        />
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-sm font-semibold">
            No matching exams found
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing one or more filters. Notices loaded lazily gain full
            fee/age details once opened.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-4"
            onClick={resetAll}
          >
            Reset Filters
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item, idx) => {
            const lc = lifecycleBadge(item.lifecycle);
            const beginLabel = formatShortDate(item.applicationBeginAt);
            const lastLabel = formatShortDate(item.lastDateApply);
            const pubLabel = item.publishedAtSource
              ? format(new Date(item.publishedAtSource), "dd MMM yyyy")
              : null;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.18,
                  delay: Math.min(idx * 0.015, 0.15),
                }}
              >
                <Link
                  href={`/exams/${encodeURIComponent(item.slug)}`}
                  onMouseEnter={() => prefetch(item.slug)}
                  onFocus={() => prefetch(item.slug)}
                  className="group flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-xs transition-colors hover:border-accent-border hover:bg-surface-muted/30"
                >
                  <div className="space-y-2">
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
                      {item.hasExamDate && (
                        <Badge variant="info" className="text-[10px]">
                          Exam Date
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
                      {item.resultInfo?.status !== "LIVE_LINK" &&
                        item.admitCard?.status === "RELATIVE" &&
                        item.admitCard.rawText && (
                          <Badge variant="neutral" className="text-[10px]">
                            Admit · {item.admitCard.rawText}
                          </Badge>
                        )}
                    </div>
                    <h3 className="text-sm font-bold leading-snug text-foreground group-hover:text-accent-text">
                      {item.title}
                    </h3>
                    {item.isRecentlyUpdated && item.updateNote && (
                      <p className="text-[11px] font-medium text-info-foreground">
                        Updated: {item.updateNote}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted-foreground">
                      {pubLabel && <span>Published {pubLabel}</span>}
                      {item.qualifications.slice(0, 2).map((qCode) => (
                        <span
                          key={qCode}
                          className="rounded border border-border/80 bg-surface-muted/50 px-1.5 py-0.5 font-medium"
                        >
                          {LATEST_EXAM_QUALIFICATION_LABELS[qCode]}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-[11px] text-muted-foreground tabular-nums">
                    <div className="flex flex-wrap items-center gap-3">
                      {item.totalVacancies !== null &&
                        item.totalVacancies > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                            <Users className="h-3.5 w-3.5 text-muted-foreground" />
                            {formatPostCount(item.totalVacancies)}
                          </span>
                        )}
                      {(lastLabel || beginLabel) && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {item.lifecycle === "UPCOMING" && beginLabel
                            ? `Opens ${beginLabel}`
                            : lastLabel
                              ? `Last ${lastLabel}`
                              : beginLabel}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-accent-text">
                      Details
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
