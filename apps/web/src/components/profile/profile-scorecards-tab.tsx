"use client";

import type { MeSubmissionSummaryDto } from "@repo/shared";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileSearch,
  GitCompareArrows,
  Link2,
  Plus,
  Search,
  Share2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ProfileInsightsPanel } from "./profile-insights-panel";

function formatScore(val: string | null): string {
  if (!val) return "—";
  const num = Number(val);
  if (!Number.isFinite(num)) return val;
  return num.toFixed(2).replace(/\.00$/, "");
}

function getBoardMonogram(examName: string): string {
  const upper = examName.toUpperCase();
  if (upper.includes("SSC")) return "SSC";
  if (upper.includes("RRB") || upper.includes("RAIL")) return "RRB";
  if (upper.includes("IBPS") || upper.includes("SBI")) return "BNK";
  if (upper.includes("UP ")) return "UP";
  return (
    upper
      .replace(/[^A-Z0-9\s]/g, "")
      .trim()
      .slice(0, 3) || "EXM"
  );
}

export function ProfileScorecardsTab({
  submissions,
  loading,
  onOpenClaim,
}: {
  submissions: MeSubmissionSummaryDto[];
  loading: boolean;
  onOpenClaim: () => void;
}) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "score" | "percentile">(
    "newest",
  );
  const [copiedRollId, setCopiedRollId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? submissions.filter(
          (s) =>
            s.examCycleName.toLowerCase().includes(q) ||
            s.rollNumber.toLowerCase().includes(q) ||
            s.candidateName.toLowerCase().includes(q) ||
            s.shiftKey.toLowerCase().includes(q),
        )
      : submissions;

    if (sortBy === "score") {
      return [...list].sort(
        (a, b) => Number(b.rawScore ?? 0) - Number(a.rawScore ?? 0),
      );
    }
    if (sortBy === "percentile") {
      return [...list].sort(
        (a, b) =>
          Number(b.overallPercentile ?? -1) - Number(a.overallPercentile ?? -1),
      );
    }
    return list;
  }, [submissions, search, sortBy]);

  const shareScorecard = async (token: string, examName: string) => {
    const full = `${window.location.origin}/s/${token}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${examName} Scorecard Preview`,
          url: full,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(full);
      toast.success("Privacy-safe share link copied!");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const copyRoll = async (id: string, roll: string) => {
    try {
      await navigator.clipboard.writeText(roll);
      setCopiedRollId(id);
      toast.success(`Copied Roll ${roll}`);
      window.setTimeout(() => setCopiedRollId(null), 1500);
    } catch {
      toast.error("Could not copy roll number.");
    }
  };

  if (loading) {
    return (
      <div className="space-y-3.5">
        <div className="grid gap-3.5 lg:grid-cols-12">
          <div className="h-52 animate-pulse rounded-2xl bg-surface-muted lg:col-span-7" />
          <div className="grid gap-3.5 lg:col-span-5">
            <div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
            <div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
          </div>
        </div>
        <div className="h-36 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (submissions.length === 0) {
    return (
      <section className="rounded-2xl border border-border bg-surface px-6 py-14 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
          <FileSearch className="h-6 w-6" />
        </div>
        <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
          Your exam dashboard is ready
        </h2>
        <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
          Check any official answer-key link while signed in to auto-save
          scores, ranks, and final key updates here.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button size="sm" asChild>
            <Link href="/">
              <Plus className="h-3.5 w-3.5" />
              Check an Exam
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenClaim}
          >
            <Link2 className="h-3.5 w-3.5" />
            Claim Guest Sheet
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <ProfileInsightsPanel submissions={submissions} />

      <section className="space-y-2.5">
        {/* Section Header + Conditional Search/Sort */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight text-foreground">
              Saved Scorecards
            </h2>
            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10.5px] font-semibold text-muted-foreground tabular-nums">
              {submissions.length}
            </span>
          </div>

          {submissions.length > 1 && (
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-52 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search exams or roll..."
                  className="h-8.5 pr-7 pl-8 text-xs"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <Select
                value={sortBy}
                onValueChange={(v) =>
                  setSortBy(v as "newest" | "score" | "percentile")
                }
              >
                <SelectTrigger
                  aria-label="Sort scorecards"
                  className="h-8.5 w-[138px] text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest</SelectItem>
                  <SelectItem value="score">Highest Score</SelectItem>
                  <SelectItem value="percentile">Best Percentile</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Unified Linear/Stripe-Style List Container */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-xs text-muted-foreground">
            <p>No scorecards match &ldquo;{search}&rdquo;.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setSearch("")}
            >
              Clear Search
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
            {/* Subtle desktop column headers aligned identically with rows */}
            <div className="hidden grid-cols-[minmax(0,1fr)_96px_84px_108px_164px] items-center gap-4 bg-surface-muted/45 px-5 py-2.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase md:grid">
              <span>Exam &amp; Candidate</span>
              <span className="text-right">Raw</span>
              <span className="text-right">Norm</span>
              <span className="text-right">Rank</span>
              <span className="text-right">Actions</span>
            </div>

            {filtered.map((s) => {
              const delta =
                s.deltaVsOverallAvg !== null
                  ? Number(s.deltaVsOverallAvg)
                  : null;
              return (
                <div
                  key={s.id}
                  className="grid grid-cols-1 gap-3.5 px-4 py-4 transition-colors hover:bg-surface-muted/35 sm:px-5 md:grid-cols-[minmax(0,1fr)_96px_84px_108px_164px] md:items-center md:gap-4"
                >
                  {/* Exam & Candidate */}
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted font-mono text-[10.5px] font-extrabold text-foreground">
                      {getBoardMonogram(s.examCycleName)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/scorecard/${s.id}`}
                          className="truncate text-sm font-bold tracking-tight text-foreground hover:text-accent-text hover:underline"
                        >
                          {s.examCycleName}
                        </Link>
                        <span
                          title={
                            s.isQuarantined
                              ? "Quarantined"
                              : s.isPartial
                                ? "Loading parts"
                                : s.isVerified
                                  ? "Verified"
                                  : "Unverified"
                          }
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            s.isQuarantined
                              ? "bg-danger"
                              : s.isPartial
                                ? "bg-warning"
                                : s.isVerified
                                  ? "bg-success"
                                  : "bg-muted-foreground/40",
                          )}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => void copyRoll(s.id, s.rollNumber)}
                          title="Copy roll number"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-foreground/85 tabular-nums hover:text-accent-text"
                        >
                          {s.rollNumber}
                          {copiedRollId === s.id ? (
                            <Check className="h-2.5 w-2.5 text-success" />
                          ) : (
                            <Copy className="h-2.5 w-2.5 opacity-55" />
                          )}
                        </button>
                        <span>·</span>
                        <span>{s.verticalCategory}</span>
                        <span className="hidden truncate sm:inline">
                          · {s.shiftKey.replace("|", " · ")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Mobile 3-up metrics strip */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-muted/45 px-3 py-2 text-xs tabular-nums md:hidden">
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase">
                        Raw
                      </div>
                      <div className="font-mono font-bold text-foreground">
                        {formatScore(s.rawScore)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase">
                        Norm
                      </div>
                      <div className="font-mono font-semibold text-foreground">
                        {s.normalizedScore
                          ? formatScore(s.normalizedScore)
                          : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase">
                        Rank
                      </div>
                      <div className="font-mono font-bold text-foreground">
                        {s.overallRank
                          ? `#${s.overallRank}/${s.overallTotal}`
                          : "—"}
                      </div>
                    </div>
                  </div>

                  {/* Desktop aligned numeric columns */}
                  <div className="hidden text-right tabular-nums md:block">
                    <div className="font-mono text-sm font-bold text-foreground">
                      {formatScore(s.rawScore)}
                    </div>
                    {delta !== null && Number.isFinite(delta) && (
                      <div
                        className={cn(
                          "font-mono text-[10px] font-semibold",
                          delta >= 0
                            ? "text-success-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {delta >= 0 ? "+" : ""}
                        {formatScore(s.deltaVsOverallAvg)} avg
                      </div>
                    )}
                  </div>

                  <div className="hidden text-right tabular-nums md:block">
                    {s.normalizedScore ? (
                      <span className="font-mono text-sm font-bold text-accent-text">
                        {formatScore(s.normalizedScore)}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Pending
                      </span>
                    )}
                  </div>

                  <div className="hidden text-right tabular-nums md:block">
                    {s.overallRank ? (
                      <>
                        <div className="font-mono text-sm font-bold text-foreground">
                          #{s.overallRank}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            /{s.overallTotal}
                          </span>
                        </div>
                        {s.shiftRank && (
                          <div className="text-[10px] text-muted-foreground">
                            #{s.shiftRank} shift
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-1">
                    {s.shareToken && (
                      <>
                        <ActionTooltip content="Share privacy-safe preview link">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Share ${s.examCycleName}`}
                            className="h-8 w-8 px-0 text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              void shareScorecard(
                                s.shareToken as string,
                                s.examCycleName,
                              )
                            }
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </Button>
                        </ActionTooltip>
                        <ActionTooltip content="Compare with friends">
                          <Button
                            variant="ghost"
                            size="sm"
                            asChild
                            aria-label={`Compare ${s.examCycleName}`}
                            className="h-8 w-8 px-0 text-muted-foreground hover:text-foreground"
                          >
                            <Link
                              href={`/compare?t=${encodeURIComponent(s.shareToken)}`}
                            >
                              <GitCompareArrows className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </ActionTooltip>
                      </>
                    )}
                    <Button size="sm" variant="outline" asChild className="h-8">
                      <Link href={`/scorecard/${s.id}`}>
                        Open
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
