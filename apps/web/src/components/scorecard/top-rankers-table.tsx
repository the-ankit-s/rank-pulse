"use client";

import {
  type Gender,
  type HorizontalCategory,
  type PaperLanguage,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Crown, Loader2, Search, Trophy, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type LeaderboardRowDto,
  useInfinitePublicLeaderboard,
} from "@/lib/public-api";
import { cn } from "@/lib/utils";

export interface LiveRankerRow {
  rank: number;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode: string;
  paperLanguage: PaperLanguage;
  rawScore: string;
  normalizedScore: string | null;
  isCurrentCandidate: boolean;
}

const PAGE_SIZE = 25;

function medalStyle(rank: number): string {
  if (rank === 1)
    return "bg-warning-soft text-warning-foreground ring-1 ring-warning-border";
  if (rank === 2) return "bg-surface-hover text-foreground ring-1 ring-border";
  if (rank === 3)
    return "bg-accent-soft text-accent-text ring-1 ring-accent-border";
  return "bg-surface-muted text-muted-foreground";
}

function renderRowContent(
  row: LiveRankerRow | LeaderboardRowDto,
  rank: number,
  displayView: "raw" | "normalized",
) {
  const primaryScore =
    displayView === "normalized" && row.normalizedScore
      ? row.normalizedScore
      : row.rawScore;
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums",
            medalStyle(rank),
          )}
        >
          {rank}
        </span>
        <div className="min-w-0">
          <p className="truncate font-bold text-foreground">
            {row.candidateName}
            {row.isCurrentCandidate ? " (You)" : ""}
          </p>
          <p className="truncate text-[10.5px] text-muted-foreground">
            {row.shiftKey.replace("|", " · ")} · {row.verticalCategory}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-mono text-sm font-extrabold text-foreground tabular-nums">
          {Number(primaryScore).toFixed(2)}
        </p>
        {displayView === "normalized" && row.normalizedScore && (
          <p className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
            Raw {Number(row.rawScore).toFixed(2)}
          </p>
        )}
      </div>
    </>
  );
}

/**
 * Isolated modal body mounted ONLY when the Dialog opens, using reactive callback
 * ref state so @tanstack/react-virtual renders immediately on frame 1 (zero blank modal bug).
 * Uses infinite scrolling (useInfiniteQuery, 25 rows/batch) over cached in-memory snapshots.
 */
function LeaderboardModalBody({
  examSlug,
  initialView,
  selfSubmissionId,
  currentUserRank,
  currentUserScore,
}: {
  examSlug: string;
  initialView: "raw" | "normalized";
  selfSubmissionId?: string;
  currentUserRank?: { rank: number; total: number } | null;
  currentUserScore?: string | null;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState<"ALL" | VerticalCategory>("ALL");
  const [shift, setShift] = useState("ALL");
  const [view, setView] = useState<"raw" | "normalized">(initialView);
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const query = useInfinitePublicLeaderboard(
    examSlug,
    {
      limit: PAGE_SIZE,
      category,
      shift,
      q: debouncedQuery,
      view,
      selfId: selfSubmissionId,
    },
    true,
  );

  // Scroll back to top cleanly whenever filters change.
  const filterKey = `${category}|${shift}|${view}|${debouncedQuery}`;
  useEffect(() => {
    if (filterKey && scrollEl) {
      scrollEl.scrollTop = 0;
    }
  }, [filterKey, scrollEl]);

  const firstPage = query.data?.pages[0];
  const rows = useMemo(() => {
    const seen = new Set<string>();
    const merged: LeaderboardRowDto[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const row of page.rows) {
        const key = `${row.rank}-${row.rollNumber}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(row);
      }
    }
    return merged;
  }, [query.data?.pages]);

  const totalCount = firstPage?.total ?? 0;
  const remainingCount = Math.max(0, totalCount - rows.length);
  const hasNormalized = Boolean(firstPage?.hasNormalized);
  const effectiveView =
    view === "normalized" && hasNormalized ? "normalized" : "raw";
  const shiftOptions = firstPage?.availableShifts ?? [];
  const showPodium = rows.length >= 3 && debouncedQuery.length === 0;
  const listRows = showPodium ? rows.slice(3) : rows;
  const listOffset = showPodium ? 3 : 0;

  const rowVirtualizer = useVirtualizer({
    count: listRows.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 60,
    overscan: 8,
  });

  // Auto-load next cached batch when user scrolls within 140px of the bottom.
  const handleScroll = (e: React.UIEvent<HTMLElement>) => {
    if (!query.hasNextPage || query.isFetchingNextPage) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) {
      void query.fetchNextPage();
    }
  };

  const podiumOrder = showPodium
    ? [
        { row: rows[1], rank: 2 },
        { row: rows[0], rank: 1 },
        { row: rows[2], rank: 3 },
      ]
    : [];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="flex max-h-[92dvh] flex-col sm:max-h-[86vh]"
    >
      {/* Mobile drag-handle indicator */}
      <div
        aria-hidden="true"
        className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden"
      />

      {/* Modal Header */}
      <div className="border-b border-border/80 px-3.5 pt-2.5 pb-3 pr-11 sm:px-5 sm:pt-5 sm:pb-4 sm:pr-12">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning ring-1 ring-warning-border">
            <Trophy className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-sm font-bold text-foreground sm:text-base">
                Full Leaderboard
              </DialogTitle>
              <Badge variant="neutral" className="text-[10px] tabular-nums">
                {firstPage
                  ? `${rows.length} of ${totalCount} shown`
                  : "Loading…"}
              </Badge>
            </div>
            <DialogDescription className="mt-0.5 text-[11px] text-muted-foreground sm:text-xs">
              Top 100 cached rankers · names masked for privacy
            </DialogDescription>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="space-y-2 border-b border-border/70 bg-background/50 px-3.5 py-2.5 sm:space-y-2.5 sm:px-5 sm:py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[180px]">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-muted-foreground sm:top-2" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, shift, or category..."
              className="h-9 pl-8 pr-8 text-xs sm:h-8 sm:pr-7"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear leaderboard search"
                onClick={() => setSearchInput("")}
                className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground sm:top-2 sm:right-2"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {(shiftOptions.length > 1 || hasNormalized) && (
            <div className="flex items-center gap-2">
              {shiftOptions.length > 1 && (
                <Select value={shift} onValueChange={setShift}>
                  <SelectTrigger className="h-9 min-w-0 flex-1 text-xs sm:h-8 sm:w-44 sm:flex-none">
                    <SelectValue placeholder="All shifts" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Shifts</SelectItem>
                    {shiftOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s.replace("|", " · ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {hasNormalized && (
                <div className="inline-flex shrink-0 rounded-lg border border-border bg-surface p-0.5 text-[11px] font-semibold">
                  {(["raw", "normalized"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setView(mode)}
                      className={cn(
                        "rounded-md px-2.5 py-1.5 capitalize transition-colors sm:py-1",
                        effectiveView === mode
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {mode === "raw" ? "Raw" : "Norm"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", ...VERTICAL_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:py-0.5",
                category === cat
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground",
              )}
            >
              {cat === "ALL" ? "All" : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Scrollable Body — Podium scrolls with rows so short phones get full room */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-5 sm:py-4">
        {query.isError ? (
          <QueryErrorState
            error={query.error}
            onRetry={() => void query.refetch()}
            title="Could not load leaderboard"
          />
        ) : query.isLoading ? (
          <div className="space-y-2">
            {["s1", "s2", "s3", "s4", "s5"].map((k) => (
              <div
                key={k}
                className="h-12 animate-pulse rounded-xl bg-surface-muted"
              />
            ))}
          </div>
        ) : firstPage?.paused ? (
          <p className="py-10 text-center text-xs text-warning-foreground">
            Top Rankers board is paused temporarily during peak traffic.
          </p>
        ) : rows.length === 0 ? (
          <p className="py-12 text-center text-xs text-muted-foreground">
            No rankers match these filters.
          </p>
        ) : (
          <section
            ref={setScrollEl}
            onScroll={handleScroll}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-border bg-background"
            aria-label="Full leaderboard infinite scroll list"
          >
            {showPodium && (
              <div className="border-b border-border/70 bg-surface-muted/20 p-2.5 sm:p-3.5">
                {/* Mobile Top-3 Compact Rows (zero truncation) */}
                <div className="space-y-1.5 sm:hidden">
                  {[rows[0], rows[1], rows[2]].map((row, idx) => {
                    if (!row) return null;
                    const rank = idx + 1;
                    const primaryScore =
                      effectiveView === "normalized" && row.normalizedScore
                        ? row.normalizedScore
                        : row.rawScore;
                    const isFirst = rank === 1;
                    return (
                      <div
                        key={`mpodium-${rank}-${row.rollNumber}`}
                        className={cn(
                          "flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs",
                          isFirst
                            ? "border-warning-border bg-warning-soft/70"
                            : rank === 2
                              ? "border-border bg-surface-muted/70"
                              : "border-accent-border bg-accent-soft/55",
                          row.isCurrentCandidate &&
                            "ring-2 ring-success-border",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums",
                              medalStyle(rank),
                            )}
                          >
                            {isFirst ? (
                              <Crown className="h-3.5 w-3.5 text-warning" />
                            ) : (
                              rank
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">
                              {row.candidateName}
                              {row.isCurrentCandidate ? " (You)" : ""}
                            </p>
                            <p className="truncate text-[10.5px] text-muted-foreground">
                              {row.shiftKey.replace("|", " · ")} ·{" "}
                              {row.verticalCategory}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-sm font-extrabold text-foreground tabular-nums">
                            {Number(primaryScore).toFixed(2)}
                          </p>
                          {effectiveView === "normalized" &&
                            row.normalizedScore && (
                              <p className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
                                Raw {Number(row.rawScore).toFixed(2)}
                              </p>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop 3-Column Olympic Podium */}
                <div className="hidden grid-cols-3 items-end gap-3 pt-1 sm:grid">
                  {podiumOrder.map(({ row, rank }) => {
                    if (!row) return null;
                    const primaryScore =
                      effectiveView === "normalized" && row.normalizedScore
                        ? row.normalizedScore
                        : row.rawScore;
                    const isFirst = rank === 1;
                    const isSecond = rank === 2;
                    return (
                      <motion.div
                        key={`podium-${rank}-${row.rollNumber}`}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: isFirst ? 0.06 : isSecond ? 0.12 : 0.16,
                          duration: 0.25,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className={cn(
                          "relative flex flex-col items-center rounded-2xl border px-2.5 py-3 text-center",
                          isFirst
                            ? "order-2 min-h-[120px] border-warning-border bg-warning-soft/75 pb-4 pt-3.5 shadow-sm"
                            : isSecond
                              ? "order-1 min-h-[104px] border-border bg-surface-muted/65"
                              : "order-3 min-h-[100px] border-accent-border bg-accent-soft/55",
                          row.isCurrentCandidate &&
                            "ring-2 ring-success-border",
                        )}
                      >
                        <div className="flex items-center gap-1">
                          {isFirst && (
                            <Crown className="h-3.5 w-3.5 text-warning" />
                          )}
                          <span
                            className={cn(
                              "flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums",
                              medalStyle(rank),
                            )}
                          >
                            {rank}
                          </span>
                        </div>
                        <p className="mt-2 w-full truncate text-[11.5px] font-bold text-foreground">
                          {row.candidateName}
                          {row.isCurrentCandidate ? " (You)" : ""}
                        </p>
                        <p className="w-full truncate text-[10px] text-muted-foreground">
                          {row.verticalCategory} ·{" "}
                          {row.shiftKey.split("|")[0] ?? row.shiftKey}
                        </p>
                        <p className="mt-1.5 font-mono text-base font-extrabold text-foreground tabular-nums">
                          {Number(primaryScore).toFixed(2)}
                        </p>
                        {effectiveView === "normalized" &&
                          row.normalizedScore && (
                            <p className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
                              Raw {Number(row.rawScore).toFixed(2)}
                            </p>
                          )}
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {listRows.length === 0 ? (
              <p className="py-5 text-center text-xs text-muted-foreground">
                All matching rankers are highlighted above.
              </p>
            ) : (
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  position: "relative",
                  width: "100%",
                }}
              >
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = listRows[virtualRow.index];
                  if (!row) return null;
                  const rank =
                    row.displayRank ?? virtualRow.index + 1 + listOffset;
                  return (
                    <div
                      key={`${rank}-${row.rollNumber}`}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        height: `${virtualRow.size}px`,
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                      className={cn(
                        "flex items-center justify-between gap-2.5 border-b border-border/70 px-3 text-xs transition-colors hover:bg-surface-muted/40 sm:gap-3 sm:px-4",
                        row.isCurrentCandidate &&
                          "bg-success-soft/65 font-semibold",
                      )}
                    >
                      {renderRowContent(row, rank, effectiveView)}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Infinite Scroll Tail: Spinner / Accessible Fallback / End Cap */}
            <div className="flex items-center justify-center border-t border-border/60 px-4 py-3 text-xs">
              {query.isFetchingNextPage ? (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  Loading more rankers…
                </span>
              ) : query.hasNextPage ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void query.fetchNextPage()}
                  className="h-8 px-3 text-[11px] font-semibold"
                >
                  Load more ({remainingCount} remaining)
                </Button>
              ) : (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  All {rows.length} cached rankers loaded
                </span>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Pinned Your Position Footer */}
      {currentUserRank && currentUserRank.total > 0 && (
        <div className="shrink-0 border-t border-border/80 bg-surface-muted/35 px-3.5 py-2.5 sm:px-5 sm:py-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-success-border bg-success-soft/75 px-3 py-2 text-xs text-success-foreground tabular-nums sm:px-3.5">
            <span className="font-semibold">
              Your position: Rank #{currentUserRank.rank.toLocaleString()} of{" "}
              {currentUserRank.total.toLocaleString()}
            </span>
            {currentUserScore && (
              <span className="font-mono font-extrabold">
                {Number(currentUserScore).toFixed(2)} marks
              </span>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}

export function TopRankersTable({
  rows,
  view,
  examSlug,
  selfSubmissionId,
  totalCount,
  currentUserRank,
  currentUserScore,
}: {
  rows: LiveRankerRow[];
  view: "raw" | "normalized";
  examSlug: string;
  selfSubmissionId?: string;
  totalCount?: number;
  currentUserRank?: { rank: number; total: number } | null;
  currentUserScore?: string | null;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const hasNormalized = useMemo(
    () => rows.some((r) => r.normalizedScore !== null),
    [rows],
  );
  const activeView =
    view === "normalized" && hasNormalized ? "normalized" : "raw";

  const userInTopSeven = rows.slice(0, 7).some((r) => r.isCurrentCandidate);
  const previewRows = userInTopSeven ? rows.slice(0, 7) : rows.slice(0, 6);
  const showYourPositionStrip =
    !userInTopSeven &&
    Boolean(currentUserRank && currentUserRank.total > 0) &&
    previewRows.length > 0;
  const displayTotal = totalCount ?? rows.length;

  return (
    <>
      <section className="flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">Top rankers</h2>
              <p className="text-[11px] text-muted-foreground">
                Highest {activeView === "normalized" ? "normalised" : "raw"}{" "}
                scores across filtered shifts
              </p>
            </div>
            <Badge variant="neutral" className="text-[10px]">
              {activeView === "normalized" ? "Normalised" : "Raw marks"}
            </Badge>
          </div>

          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
              No clean candidates match the selected filter yet.
            </div>
          ) : (
            <div className="space-y-2">
              {previewRows.map((row, idx) => {
                const rank = idx + 1;
                return (
                  <div
                    key={`${rank}-${row.rollNumber}`}
                    className={cn(
                      "flex items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-background/60 px-3 py-2.5 text-xs transition-colors sm:gap-3 sm:px-3.5",
                      row.isCurrentCandidate &&
                        "border-success-border bg-success-soft/60",
                    )}
                  >
                    {renderRowContent(row, rank, activeView)}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {showYourPositionStrip && currentUserRank && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-success-border bg-success-soft/65 px-3.5 py-2 text-xs text-success-foreground tabular-nums">
              <span className="font-semibold">
                Your position:{" "}
                <strong className="font-mono">
                  #{currentUserRank.rank.toLocaleString()}
                </strong>{" "}
                / {currentUserRank.total.toLocaleString()}
              </span>
              {currentUserScore && (
                <span className="font-mono font-extrabold">
                  {Number(currentUserScore).toFixed(2)}
                </span>
              )}
            </div>
          )}

          {displayTotal > 0 && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => setDrawerOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background py-2 text-xs font-semibold text-foreground transition-colors hover:border-accent-border hover:bg-surface-muted"
            >
              <Trophy className="h-3.5 w-3.5 text-warning" />
              View full leaderboard ({displayTotal})
            </motion.button>
          )}
        </div>
      </section>

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent className="flex max-h-[86vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-2xl max-sm:top-auto max-sm:right-0 max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0">
          {drawerOpen && (
            <LeaderboardModalBody
              examSlug={examSlug}
              initialView={activeView}
              selfSubmissionId={selfSubmissionId}
              currentUserRank={currentUserRank}
              currentUserScore={currentUserScore}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
