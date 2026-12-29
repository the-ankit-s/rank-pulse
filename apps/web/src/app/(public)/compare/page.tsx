"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Crown,
  GitCompareArrows,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { shortenSubjectLabel } from "@/components/scorecard/scorecard-visual-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { extractShareToken, publicApi } from "@/lib/public-api";
import { cn } from "@/lib/utils";

const BAR_COLORS = [
  "bg-accent",
  "bg-success",
  "bg-warning",
  "bg-info",
] as const;

function CompareContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [inputVal, setInputVal] = useState("");

  const tokens = useMemo(() => {
    const raw = searchParams.get("t") ?? "";
    const parsed = raw
      .split(",")
      .map((s) => extractShareToken(s))
      .filter((t): t is string => Boolean(t));
    return [...new Set(parsed)].slice(0, 4);
  }, [searchParams]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["public", "compare", tokens.join(",")],
    queryFn: () => publicApi.compareSharedScorecards(tokens),
    enabled: tokens.length > 0,
  });

  const updateTokens = (next: string[]) => {
    const clean = [...new Set(next)].slice(0, 4);
    router.replace(
      clean.length > 0
        ? `/compare?t=${encodeURIComponent(clean.join(","))}`
        : "/compare",
    );
  };

  const handleAddFriend = () => {
    if (tokens.length >= 4) {
      toast.info("You can compare up to 4 friends at a time.");
      return;
    }
    const extracted = extractShareToken(inputVal);
    if (!extracted) {
      toast.error("Paste a valid RankPulse share link (/s/v1...) or token.");
      return;
    }
    if (tokens.includes(extracted)) {
      toast.info("This scorecard is already added.");
      setInputVal("");
      return;
    }
    updateTokens([...tokens, extracted]);
    setInputVal("");
  };

  const handleCopyComparisonLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Comparison link copied! Share it with your friends.");
    } catch {
      toast.error("Could not copy comparison link");
    }
  };

  const participants = data?.participants ?? [];
  const bestScore = useMemo(
    () =>
      participants.length > 0
        ? Math.max(...participants.map((p) => Number(p.score.rawScore) || 0))
        : 0,
    [participants],
  );
  const leader = participants.find(
    (p) => (Number(p.score.rawScore) || 0) === bestScore,
  );
  const runnerUpScore = useMemo(() => {
    const sorted = participants
      .map((p) => Number(p.score.rawScore) || 0)
      .sort((a, b) => b - a);
    return sorted[1] ?? null;
  }, [participants]);

  const distinctShifts = new Set(participants.map((p) => p.candidate.shiftKey));
  const bestAcc = Math.max(
    0,
    ...participants.map((p) => Number(p.score.accuracyPct) || 0),
  );
  const bestOverallRank = Math.min(
    ...participants.map((p) =>
      p.ranks.overall.total > 0 ? p.ranks.overall.rank : Infinity,
    ),
  );

  return (
    <MotionConfig reducedMotion="user">
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-foreground">
              <GitCompareArrows className="h-5 w-5 text-accent" />
              Compare with Friends
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Paste up to 4 privacy-safe RankPulse share links from the same
              exam cycle (roll numbers, DOB &amp; venues stay hidden).
            </p>
          </div>
          {participants.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-semibold"
              onClick={() => void handleCopyComparisonLink()}
            >
              <Link2 className="h-3.5 w-3.5" />
              Copy comparison link
            </Button>
          )}
        </div>

        {/* Add Friend Bar */}
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddFriend();
              }}
              placeholder="Paste friend's share link (https://.../s/v1...) or share code"
              className="min-w-[240px] flex-1 text-xs"
            />
            <Button
              type="button"
              size="sm"
              disabled={tokens.length >= 4 || !inputVal.trim()}
              onClick={handleAddFriend}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Friend ({tokens.length}/4)
            </Button>
          </div>
        </Card>

        {tokens.length === 0 ? (
          <Card className="space-y-2 p-12 text-center">
            <GitCompareArrows className="mx-auto h-8 w-8 text-muted-foreground" />
            <h2 className="text-sm font-bold text-foreground">
              Add a scorecard link to begin
            </h2>
            <p className="mx-auto max-w-md text-xs text-muted-foreground">
              Open your scorecard and click <strong>Copy link</strong> or{" "}
              <strong>Compare</strong>, then paste a friend&apos;s share link
              above.
            </p>
            <Button asChild size="sm" className="mt-2">
              <Link href="/">Browse Active Exams</Link>
            </Button>
          </Card>
        ) : isLoading ? (
          <div className="space-y-4">
            <div className="h-20 animate-pulse rounded-2xl bg-surface-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
          </div>
        ) : isError || !data ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 border-danger-border bg-danger-soft/70 p-5 text-xs text-danger-foreground">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {error instanceof Error
                  ? error.message
                  : "Could not load comparison. Make sure all links are valid and from the same exam."}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateTokens([])}
            >
              Clear Links
            </Button>
          </Card>
        ) : (
          <>
            {/* Head-to-Head Summary Banner */}
            {leader && (
              <Card className="flex flex-wrap items-center justify-between gap-3 border-success-border bg-success-soft/65 p-4 text-xs">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 font-extrabold text-success-foreground">
                    <Crown className="h-4 w-4" />
                    {participants.length === 1
                      ? "Add at least one friend link above to compare side by side"
                      : `${leader.candidate.displayName} leads ${data.examCycle.name}`}
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    {participants.length > 1 && runnerUpScore !== null
                      ? `+${(bestScore - runnerUpScore).toFixed(2)} marks ahead of 2nd place`
                      : `Raw score: ${bestScore.toFixed(2)} / ${Number(data.examCycle.maxMarks).toFixed(0)}`}
                    {distinctShifts.size > 1 &&
                      " · Different shifts — compare normalised scores once available."}
                  </p>
                </div>
                <Badge variant="neutral">{data.examCycle.name}</Badge>
              </Card>
            )}

            {/* Side-by-Side Comparison Matrix */}
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/45">
                      <th className="w-44 px-5 py-3 text-[11px] font-semibold text-muted-foreground">
                        Metric
                      </th>
                      {participants.map((p, idx) => (
                        <th key={p.token} className="px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    "h-2.5 w-2.5 shrink-0 rounded-full",
                                    BAR_COLORS[idx % BAR_COLORS.length],
                                  )}
                                />
                                <span className="truncate font-bold text-foreground">
                                  {p.candidate.displayName}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[10px] font-normal text-muted-foreground">
                                {p.candidate.category} ·{" "}
                                {p.candidate.shiftKey.replace("|", " · ")}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove ${p.candidate.displayName}`}
                              onClick={() =>
                                updateTokens(
                                  tokens.filter((t) => t !== p.token),
                                )
                              }
                              className="rounded p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Raw Score
                      </td>
                      {participants.map((p) => {
                        const val = Number(p.score.rawScore) || 0;
                        const isBest =
                          participants.length > 1 && val === bestScore;
                        return (
                          <td key={p.token} className="px-4 py-3">
                            <span
                              className={cn(
                                "font-mono text-sm font-extrabold",
                                isBest
                                  ? "text-success-foreground"
                                  : "text-foreground",
                              )}
                            >
                              {val.toFixed(2)}
                            </span>
                            {isBest && (
                              <Badge
                                variant="safe"
                                className="ml-1.5 px-1.5 py-0 text-[9px]"
                              >
                                Lead
                              </Badge>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Est. Normalised
                      </td>
                      {participants.map((p) => (
                        <td
                          key={p.token}
                          className="px-4 py-3 font-mono font-bold text-foreground"
                        >
                          {p.score.normalizedScore !== null
                            ? Number(p.score.normalizedScore).toFixed(2)
                            : "Pending"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Accuracy
                      </td>
                      {participants.map((p) => {
                        const acc = Number(p.score.accuracyPct) || 0;
                        const isBest =
                          participants.length > 1 && acc === bestAcc;
                        return (
                          <td
                            key={p.token}
                            className={cn(
                              "px-4 py-3 font-mono font-bold",
                              isBest
                                ? "text-success-foreground"
                                : "text-foreground",
                            )}
                          >
                            {acc.toFixed(1)}%
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Right / Wrong / Skip
                      </td>
                      {participants.map((p) => (
                        <td
                          key={p.token}
                          className="px-4 py-3 font-mono text-[11.5px]"
                        >
                          <span className="font-bold text-success-foreground">
                            {p.score.rightCount}R
                          </span>{" "}
                          ·{" "}
                          <span className="font-bold text-danger-foreground">
                            {p.score.wrongCount}W
                          </span>{" "}
                          ·{" "}
                          <span className="text-muted-foreground">
                            {p.score.unattemptedCount}S
                          </span>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Overall Rank
                      </td>
                      {participants.map((p) => {
                        const isBest =
                          participants.length > 1 &&
                          p.ranks.overall.total > 0 &&
                          p.ranks.overall.rank === bestOverallRank;
                        return (
                          <td
                            key={p.token}
                            className={cn(
                              "px-4 py-3 font-mono font-bold",
                              isBest
                                ? "text-success-foreground"
                                : "text-foreground",
                            )}
                          >
                            {p.ranks.overall.total > 0
                              ? `#${p.ranks.overall.rank.toLocaleString()} / ${p.ranks.overall.total.toLocaleString()}`
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-medium text-muted-foreground">
                        Shift / Category Rank
                      </td>
                      {participants.map((p) => (
                        <td
                          key={p.token}
                          className="px-4 py-3 font-mono text-[11.5px] text-muted-foreground"
                        >
                          Shift:{" "}
                          <strong className="text-foreground">
                            {p.ranks.shift.total > 0
                              ? `#${p.ranks.shift.rank.toLocaleString()}`
                              : "—"}
                          </strong>{" "}
                          · Cat:{" "}
                          <strong className="text-foreground">
                            {p.ranks.category.total > 0
                              ? `#${p.ranks.category.rank.toLocaleString()}`
                              : "—"}
                          </strong>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Section-by-Section Animated Bar Comparison */}
            <Card className="space-y-4 p-5">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Section-by-Section Marks
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Animated head-to-head comparison across every section.
                </p>
              </div>

              <div className="space-y-4">
                {data.subjectOrder.map((subjectName) => {
                  const sectionMax = Math.max(
                    1,
                    ...participants.map(
                      (p) =>
                        Number(
                          p.subjects.find((s) => s.subject === subjectName)
                            ?.marks ?? 0,
                        ) || 0,
                    ),
                  );
                  return (
                    <div key={subjectName} className="space-y-2">
                      <p className="text-xs font-bold text-foreground">
                        {shortenSubjectLabel(subjectName)}
                      </p>
                      <div className="space-y-1.5">
                        {participants.map((p, idx) => {
                          const sub = p.subjects.find(
                            (s) => s.subject === subjectName,
                          );
                          const val = sub ? Number(sub.marks) || 0 : 0;
                          const pct = Math.max(
                            3,
                            Math.min(100, (val / sectionMax) * 100),
                          );
                          return (
                            <div
                              key={p.token}
                              className="grid grid-cols-[110px_1fr_56px] items-center gap-2.5 text-[11px] tabular-nums"
                            >
                              <span className="truncate text-muted-foreground">
                                {p.candidate.displayName}
                              </span>
                              <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                                <motion.div
                                  className={cn(
                                    "h-full rounded-full",
                                    BAR_COLORS[idx % BAR_COLORS.length],
                                  )}
                                  initial={{ width: 0 }}
                                  whileInView={{ width: `${pct}%` }}
                                  viewport={{ once: true, amount: 0.2 }}
                                  transition={{
                                    duration: 0.55,
                                    delay: idx * 0.05,
                                    ease: [0.22, 1, 0.36, 1],
                                  }}
                                />
                              </div>
                              <span className="text-right font-mono font-bold text-foreground">
                                {val.toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </>
        )}
      </motion.main>
    </MotionConfig>
  );
}

export default function CompareScorecardsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-xs text-muted-foreground">
          Loading friend comparison...
        </div>
      }
    >
      <CompareContent />
    </Suspense>
  );
}
