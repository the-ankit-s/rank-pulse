"use client";

import {
  Archive,
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  Radio,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn, interactivePressClass } from "@/lib/utils";
import {
  classifyExamBoard,
  type ExamBoardFilter,
  type ExamFamilyTone,
  type ExamSortOption,
  type ExamViewMode,
  filterExamCycles,
  formatLanguagesBadge,
  formatMarkingBadge,
  formatMaxMarksBadge,
  getBoardMonogram,
  getCycleYearStatus,
  getExamVisualIdentity,
  isNewlyActivatedExam,
  listExamYears,
  summarizeCycles,
} from "./home-helpers";

const BOARD_TABS: Array<{ key: ExamBoardFilter; label: string }> = [
  { key: "ALL", label: "All Exams" },
  { key: "SSC", label: "SSC" },
  { key: "RRB", label: "Railway RRB" },
  { key: "STATE", label: "State PSC" },
];

const GRID_INITIAL_COUNT = 8;
const GRID_STEP_COUNT = 12;
const LIST_INITIAL_COUNT = 12;
const LIST_STEP_COUNT = 20;

function formatCompactRegion(regionType: string): string {
  return regionType === "RRB_ZONES_21" ? "21 Zones" : "36 States";
}

function getBoardPillClass(kind: Exclude<ExamBoardFilter, "ALL">): string {
  if (kind === "RRB") {
    return "border border-warning-border/80 bg-warning-soft text-warning-foreground";
  }
  if (kind === "STATE") {
    return "border border-info-border/80 bg-info-soft text-info-foreground";
  }
  return "border border-accent-border/80 bg-accent-soft text-accent-text";
}

/** Semantic short-code emblem palette (rose is strictly reserved for NEW). */
function getFamilyTileClass(tone: ExamFamilyTone): string {
  switch (tone) {
    case "info":
      return "border-info-border bg-info-soft text-info-foreground";
    case "success":
      return "border-success-border bg-success-soft text-success-foreground";
    case "warning":
      return "border-warning-border bg-warning-soft text-warning-foreground";
    case "neutral":
      return "border-border bg-surface-muted text-foreground";
    default:
      return "border-accent-border bg-accent-soft text-accent-text";
  }
}

export function HomeExamDirectory({
  cycles,
  apiOnline,
  referenceNowMs,
}: {
  cycles: PublicExamCycle[];
  apiOnline: boolean;
  referenceNowMs: number;
}) {
  const [query, setQuery] = useState("");
  const [board, setBoard] = useState<ExamBoardFilter>("ALL");
  const [year, setYear] = useState<string>("ALL");
  const [sort, setSort] = useState<ExamSortOption>("popular");
  const [viewModeOverride, setViewModeOverride] = useState<ExamViewMode | null>(
    null,
  );
  const viewMode: ExamViewMode =
    viewModeOverride ?? (cycles.length > 12 ? "list" : "grid");

  const initialCap =
    viewMode === "list" ? LIST_INITIAL_COUNT : GRID_INITIAL_COUNT;
  const stepCap = viewMode === "list" ? LIST_STEP_COUNT : GRID_STEP_COUNT;
  const [visibleLimit, setVisibleLimit] = useState<number>(initialCap);
  const [archiveOpenOverride, setArchiveOpenOverride] = useState<
    boolean | null
  >(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const summary = useMemo(() => summarizeCycles(cycles), [cycles]);
  const availableYears = useMemo(() => listExamYears(cycles), [cycles]);
  const filtered = useMemo(
    () => filterExamCycles(cycles, query, board, { year, sort }),
    [cycles, query, board, year, sort],
  );

  // Split filtered results cleanly into Live (current/upcoming) vs Past Archive (prior years).
  const { liveItems, archiveItems } = useMemo(() => {
    const live: PublicExamCycle[] = [];
    const archive: PublicExamCycle[] = [];
    for (const exam of filtered) {
      if (getCycleYearStatus(exam, referenceNowMs).isArchive) {
        archive.push(exam);
      } else {
        live.push(exam);
      }
    }
    return { liveItems: live, archiveItems: archive };
  }, [filtered, referenceNowMs]);

  const currentYear = new Date(referenceNowMs).getUTCFullYear();
  const effectiveLiveLimit = Math.max(initialCap, visibleLimit);
  const shownLive = liveItems.slice(0, effectiveLiveLimit);
  const liveRemaining = Math.max(0, liveItems.length - shownLive.length);
  const isLiveExpanded =
    effectiveLiveLimit > initialCap && liveItems.length > initialCap;

  const hasFilters =
    query.trim().length > 0 || board !== "ALL" || year !== "ALL";
  const showOddCompanionCard =
    viewMode === "grid" &&
    shownLive.length > 0 &&
    shownLive.length % 2 === 1 &&
    liveRemaining === 0;

  // Auto-open archive when <= 6 live exams exist, when searching/filtering, or when user toggles it open.
  const isArchiveOpen =
    archiveOpenOverride ??
    (hasFilters || liveItems.length === 0 || liveItems.length <= 6);

  const resetPagination = (nextView: ExamViewMode = viewMode) => {
    setVisibleLimit(
      nextView === "list" ? LIST_INITIAL_COUNT : GRID_INITIAL_COUNT,
    );
  };

  const clearFilters = () => {
    setQuery("");
    setBoard("ALL");
    setYear("ALL");
    setArchiveOpenOverride(null);
    resetPagination();
  };

  const renderGridCard = (
    exam: PublicExamCycle,
    idx: number,
    isArchiveSection: boolean,
  ) => {
    const boardKind = classifyExamBoard(exam.examBody);
    const identity = getExamVisualIdentity(exam);
    const yearStatus = getCycleYearStatus(exam, referenceNowMs);
    const isNew =
      !yearStatus.isArchive && isNewlyActivatedExam(exam, referenceNowMs);
    const marking = formatMarkingBadge(
      exam.markingScheme.rightMarks,
      exam.markingScheme.wrongMarks,
    );
    const maxMarksLabel = formatMaxMarksBadge(exam.markingScheme.maxMarks);
    const langsLabel = formatLanguagesBadge(exam.supportedLanguages);

    return (
      <motion.div
        key={exam.id}
        className="min-w-0"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.22,
          delay: prefersReducedMotion ? 0 : Math.min(idx * 0.03, 0.16),
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        <Link
          href={`/exam/${exam.slug}`}
          className={cn(
            "group flex h-full min-w-0 flex-col justify-between rounded-2xl border p-4 transition-all duration-200 hover:border-accent-border hover:bg-accent-soft/15 sm:p-4.5",
            isArchiveSection
              ? "border-border/80 bg-background/60 opacity-85 hover:bg-surface hover:opacity-100"
              : "border-border bg-surface",
            interactivePressClass,
          )}
        >
          <div className="space-y-2.5">
            {/* Row 1: Single flush baseline for Family Code + Board + Status + NEW */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center rounded-md border px-2 font-mono text-[10.5px] font-extrabold tracking-tight",
                    isArchiveSection
                      ? "border-border bg-surface-muted text-muted-foreground"
                      : getFamilyTileClass(identity.tone),
                  )}
                >
                  {identity.code}
                </span>
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center rounded-md px-2 text-[10px] font-bold tracking-wide uppercase",
                    getBoardPillClass(boardKind),
                  )}
                >
                  {boardKind === "STATE"
                    ? getBoardMonogram(exam.examBody)
                    : boardKind}
                </span>
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center rounded-full px-2.5 text-[10px] font-semibold tabular-nums",
                    yearStatus.isArchive
                      ? "bg-surface-muted text-muted-foreground"
                      : "bg-success-soft text-success-foreground",
                  )}
                >
                  {yearStatus.label}
                </span>
              </div>

              {isNew && (
                <span className="inline-flex h-[22px] shrink-0 items-center rounded-md border border-danger-border/75 bg-danger-soft px-2 text-[10px] font-extrabold tracking-wide text-danger-foreground uppercase">
                  New
                </span>
              )}
            </div>

            {/* Row 2: Title flush with Row 1 & Row 3 left edge */}
            <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-foreground transition-colors group-hover:text-accent-text">
              {exam.name}
            </h3>

            {/* Row 3: Clean metadata chips flush left */}
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums">
              <span className="rounded-lg border border-border bg-surface px-2 py-0.5 font-mono font-semibold text-foreground">
                {marking}
              </span>
              {maxMarksLabel && (
                <span className="rounded-lg bg-surface-muted/85 px-2 py-0.5 font-medium text-muted-foreground">
                  {maxMarksLabel}
                </span>
              )}
              <span className="rounded-lg bg-surface-muted/85 px-2 py-0.5 font-medium text-muted-foreground">
                {formatCompactRegion(exam.regionType)}
              </span>
              {langsLabel && (
                <span className="rounded-lg bg-surface-muted/85 px-2 py-0.5 font-medium text-muted-foreground">
                  {langsLabel}
                </span>
              )}
            </div>
          </div>

          {/* Hairline footer */}
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-[11.5px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground tabular-nums">
              {exam.candidateCount > 0 ? (
                <>
                  <Users className="h-3.5 w-3.5" />
                  {exam.candidateCount.toLocaleString()} checked
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  Be the first to check
                </>
              )}
            </span>

            <span className="inline-flex items-center gap-1 font-bold text-accent-text">
              Check Rank
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </div>
        </Link>
      </motion.div>
    );
  };

  const renderListRow = (exam: PublicExamCycle, isArchiveSection: boolean) => {
    const boardKind = classifyExamBoard(exam.examBody);
    const identity = getExamVisualIdentity(exam);
    const yearStatus = getCycleYearStatus(exam, referenceNowMs);
    const isNew =
      !yearStatus.isArchive && isNewlyActivatedExam(exam, referenceNowMs);
    const marking = formatMarkingBadge(
      exam.markingScheme.rightMarks,
      exam.markingScheme.wrongMarks,
    );

    return (
      <Link
        key={exam.id}
        href={`/exam/${exam.slug}`}
        className={cn(
          "group flex min-w-0 items-center justify-between gap-3 px-3.5 py-3.5 transition-colors hover:bg-accent-soft/20 sm:gap-4 sm:px-4",
          isArchiveSection && "opacity-80 hover:opacity-100",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* Distinct short-code badge (CPO, CGL, NTPC, GRP-D) */}
          <span
            className={cn(
              "hidden h-8 min-w-[44px] shrink-0 items-center justify-center rounded-lg border px-1 font-mono text-[10px] font-extrabold tracking-tight sm:inline-flex",
              isArchiveSection
                ? "border-border bg-surface-muted text-muted-foreground"
                : getFamilyTileClass(identity.tone),
            )}
          >
            {identity.code}
          </span>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="line-clamp-2 text-[13.5px] font-bold leading-snug text-foreground transition-colors group-hover:text-accent-text sm:truncate sm:text-sm">
                {exam.name}
              </span>
              {isNew && (
                <span className="shrink-0 rounded border border-danger-border/75 bg-danger-soft px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wide text-danger-foreground uppercase">
                  New
                </span>
              )}
              <span
                className={cn(
                  "shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase",
                  getBoardPillClass(boardKind),
                )}
              >
                {boardKind === "STATE"
                  ? getBoardMonogram(exam.examBody)
                  : boardKind}
              </span>
            </div>

            <p className="truncate text-[11.5px] text-muted-foreground tabular-nums">
              <span>Marking: </span>
              <span className="font-mono font-medium text-foreground/80">
                {marking}
              </span>
              <span className="mx-1.5">&bull;</span>
              <span>
                {exam.candidateCount > 0
                  ? `${exam.candidateCount.toLocaleString()} checked`
                  : "Be the first to check"}
              </span>
            </p>
          </div>
        </div>

        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent" />
      </Link>
    );
  };

  return (
    <section
      id="exam-directory"
      className="min-w-0 scroll-mt-20 overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-xs sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-warning-border/70 bg-warning-soft text-warning">
            <Zap className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-foreground">
              Active Exam Calculators
            </h2>
            <p className="text-xs text-muted-foreground">
              Pick your exam to calculate raw marks, shift difficulty, and
              normalized rank
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[11.5px] font-bold text-success-foreground tabular-nums">
            <Radio className="h-3.5 w-3.5 text-success" />
            {hasFilters
              ? `${filtered.length} of ${cycles.length}`
              : `${liveItems.length || cycles.length} Live`}
          </span>

          {apiOnline && cycles.length > 0 && (
            <fieldset
              aria-label="Exam layout view"
              className="inline-flex rounded-full border border-border bg-background p-0.5"
            >
              {(
                [
                  { key: "grid", label: "Grid", Icon: LayoutGrid },
                  { key: "list", label: "List", Icon: List },
                ] as const
              ).map(({ key, label, Icon }) => {
                const active = viewMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`${label} view`}
                    aria-pressed={active}
                    onClick={() => {
                      setViewModeOverride(key);
                      resetPagination(key);
                    }}
                    className={cn(
                      "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors",
                      active
                        ? "bg-surface text-accent-text shadow-2xs ring-1 ring-border/70"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </fieldset>
          )}
        </div>
      </div>

      {/* Filter Pills + Search Controls */}
      {apiOnline && cycles.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Filter exams by board"
              className="flex flex-wrap items-center gap-1.5"
            >
              {BOARD_TABS.map((tab) => {
                const active = board === tab.key;
                const count = summary.boardCounts[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setBoard(tab.key);
                      resetPagination();
                    }}
                    className={cn(
                      "relative cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                      active
                        ? "text-accent-foreground"
                        : cn(
                            "border border-border bg-surface hover:border-accent-border hover:text-foreground",
                            count === 0
                              ? "text-muted-foreground/75"
                              : "text-foreground/85",
                          ),
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="home-board-pill"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 520, damping: 34 }
                        }
                        className="absolute inset-0 rounded-full bg-accent shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold text-accent-text hover:bg-accent-soft"
              >
                <X className="h-3 w-3" />
                Clear filters
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  resetPagination();
                }}
                placeholder="Search exam, board, or year (e.g. SSC CPO, CGL, RRB)..."
                aria-label="Search exam cycles"
                className="h-9.5 rounded-full bg-background pr-10 pl-9 text-xs"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    resetPagination();
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground sm:flex">
                  /
                </kbd>
              )}
            </div>

            <div className="flex items-center gap-2">
              {availableYears.length > 1 && (
                <Select
                  value={year}
                  onValueChange={(v) => {
                    setYear(v);
                    resetPagination();
                  }}
                >
                  <SelectTrigger
                    aria-label="Filter by exam year"
                    className="h-9.5 min-w-0 flex-1 rounded-full bg-surface px-3.5 text-xs font-medium sm:w-[112px] sm:flex-none"
                  >
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Years</SelectItem>
                    {availableYears.map((yr) => (
                      <SelectItem key={yr} value={yr}>
                        {yr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select
                value={sort}
                onValueChange={(v) => setSort(v as ExamSortOption)}
              >
                <SelectTrigger
                  aria-label="Sort exams"
                  className="h-9.5 min-w-0 flex-1 rounded-full bg-surface px-3.5 text-xs font-medium sm:w-[138px] sm:flex-none"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="popular">Most Checked</SelectItem>
                  <SelectItem value="newest">Newest</SelectItem>
                  <SelectItem value="alpha">Name A–Z</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="mt-4 space-y-5">
        {!apiOnline ? (
          <div className="rounded-2xl border border-warning-border bg-warning-soft/75 px-5 py-8 text-center">
            <p className="text-sm font-bold text-warning-foreground">
              Exam list is temporarily refreshing
            </p>
            <p className="mt-1 text-xs text-warning-foreground/85">
              Please try again in a moment, or use the Universal Calculator to
              compute your raw marks right away.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-warning px-4 py-2 text-xs font-bold text-on-solid hover:opacity-90",
                  interactivePressClass,
                )}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Page
              </button>
              <Link
                href="/exam/universal"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-surface px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-muted",
                  interactivePressClass,
                )}
              >
                Open Universal Calculator
              </Link>
            </div>
          </div>
        ) : cycles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-background/60 px-5 py-10 text-center text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">
              No active exams published yet
            </p>
            <p className="mt-1">
              Check back soon when the next answer key goes live.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-background/60 px-5 py-10 text-center text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">
              No exams match your current search or filter
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-2.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-3.5 py-1.5 text-[11px] font-bold text-accent-text hover:bg-accent-soft/80"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {/* Section 1: Live Exams (current & upcoming) */}
            {liveItems.length > 0 && (
              <div className="space-y-3">
                {archiveItems.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-success"
                    />
                    <span>Live Exams ({currentYear})</span>
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground tabular-nums">
                      {liveItems.length}
                    </span>
                  </div>
                )}

                {viewMode === "list" ? (
                  <div
                    className={cn(
                      "divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-surface",
                      isLiveExpanded && "max-h-[540px] overflow-y-auto",
                    )}
                  >
                    {shownLive.map((exam) => renderListRow(exam, false))}
                  </div>
                ) : (
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {shownLive.map((exam, idx) =>
                      renderGridCard(exam, idx, false),
                    )}
                    {showOddCompanionCard && (
                      <motion.div
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, y: 8 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.22,
                          delay: prefersReducedMotion ? 0 : 0.08,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      >
                        <Link
                          href="/exam/universal"
                          className={cn(
                            "group flex h-full flex-col justify-between rounded-2xl border border-dashed border-border bg-background/40 p-4.5 transition-colors duration-200 hover:border-accent-border hover:bg-accent-soft/20",
                            interactivePressClass,
                          )}
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md border border-accent-border/70 bg-accent-soft px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-accent-text uppercase">
                                Any Exam
                              </span>
                              <Calculator className="h-4 w-4 text-accent-text/80 transition-transform duration-200 group-hover:scale-110" />
                            </div>

                            <div className="space-y-1.5">
                              <h3 className="text-[14.5px] font-extrabold leading-snug tracking-tight text-foreground">
                                Don&apos;t see your exam?
                              </h3>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                Score any TCS iON, Eduquity, or state response
                                sheet using custom +/- marking.
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 border-t border-dashed border-border/80 pt-3 text-[11.5px] font-bold text-accent-text">
                            <span>Open Universal Calculator</span>
                            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                          </div>
                        </Link>
                      </motion.div>
                    )}
                  </div>
                )}

                {liveItems.length > initialCap && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      Showing{" "}
                      <strong className="text-foreground">
                        {shownLive.length}
                      </strong>{" "}
                      of{" "}
                      <strong className="text-foreground">
                        {liveItems.length}
                      </strong>{" "}
                      live exams
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {isLiveExpanded && (
                        <button
                          type="button"
                          onClick={() => resetPagination()}
                          className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                        >
                          Show top {initialCap}
                        </button>
                      )}
                      {liveRemaining > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleLimit((prev) =>
                                Math.min(
                                  liveItems.length,
                                  Math.max(initialCap, prev) + stepCap,
                                ),
                              )
                            }
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3.5 py-1.5 text-[11px] font-bold text-foreground hover:border-accent-border hover:bg-accent-soft/50 hover:text-accent-text",
                              interactivePressClass,
                            )}
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                            Show {Math.min(liveRemaining, stepCap)} more
                          </button>
                          {liveRemaining > stepCap && (
                            <button
                              type="button"
                              onClick={() => setVisibleLimit(liveItems.length)}
                              className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-bold text-accent-text hover:bg-accent-soft"
                            >
                              Show all {liveItems.length}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Collapsible Past Archive (so prior years never confuse live picks) */}
            {archiveItems.length > 0 && (
              <div className="rounded-2xl border border-border/80 bg-background/45 p-3.5 sm:p-4">
                <button
                  type="button"
                  aria-expanded={isArchiveOpen}
                  onClick={() => setArchiveOpenOverride(!isArchiveOpen)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-[11.5px] font-bold tracking-wider text-muted-foreground uppercase">
                    <Archive className="h-3.5 w-3.5" />
                    <span>Past Archive</span>
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground tabular-nums">
                      {archiveItems.length}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                    <span>{isArchiveOpen ? "Hide" : "Show"}</span>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 transition-transform duration-200",
                        isArchiveOpen && "rotate-180",
                      )}
                    />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isArchiveOpen && (
                    <motion.div
                      initial={
                        prefersReducedMotion ? false : { opacity: 0, height: 0 }
                      }
                      animate={{ opacity: 1, height: "auto" }}
                      exit={
                        prefersReducedMotion
                          ? undefined
                          : { opacity: 0, height: 0 }
                      }
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-3">
                        {viewMode === "list" ? (
                          <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-surface/80">
                            {archiveItems.map((exam) =>
                              renderListRow(exam, true),
                            )}
                          </div>
                        ) : (
                          <div className="grid gap-3.5 sm:grid-cols-2">
                            {archiveItems.map((exam, idx) =>
                              renderGridCard(exam, idx, true),
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Slim Universal Calculator Strip when companion card isn't shown */}
            {!showOddCompanionCard && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-background/50 px-3.5 py-2.5 text-[11.5px]">
                <span className="text-muted-foreground">
                  Don&apos;t see your exam? Score any sheet with custom +/-
                  marks.
                </span>
                <Link
                  href="/exam/universal"
                  className="inline-flex items-center gap-1 font-bold text-accent-text hover:underline"
                >
                  Open Universal Calculator
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
