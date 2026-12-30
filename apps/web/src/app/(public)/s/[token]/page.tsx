"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  Share2,
  ShieldCheck,
  Target,
  XCircle,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { shortenSubjectLabel } from "@/components/scorecard/scorecard-visual-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { publicApi } from "@/lib/public-api";

export default function SharedScorecardPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params?.token ?? "";
  const [claimOpen, setClaimOpen] = useState(false);

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Privacy-safe share link copied!");
    } catch {
      toast.error("Could not copy share link.");
    }
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["public", "shared-scorecard", token],
    queryFn: () => publicApi.getSharedScorecard(token),
    enabled: Boolean(token),
    staleTime: 0,
  });

  const handleCompareWithMine = () => {
    const tokens: string[] = [];
    if (data?.examCycle.id) {
      try {
        const mine = window.localStorage.getItem(
          `rm-last-share-token:${data.examCycle.id}`,
        );
        if (mine && mine !== token) tokens.push(mine);
      } catch {
        // Ignore storage read errors.
      }
    }
    tokens.push(token);
    router.push(`/compare?t=${encodeURIComponent(tokens.join(","))}`);
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        <div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="h-32 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="h-56 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Card className="space-y-3 p-8">
          <h1 className="text-lg font-bold text-foreground">
            Share Link Not Found
          </h1>
          <p className="text-xs text-muted-foreground">
            {error instanceof Error
              ? error.message
              : "This shared scorecard link is invalid or unavailable."}
          </p>
          <Button asChild size="sm">
            <Link href="/">Check Your Own Marks</Link>
          </Button>
        </Card>
      </div>
    );
  }

  const { examCycle, candidate, score, ranks, subjects, viewerAccess } = data;
  const isClaimed = Boolean(viewerAccess?.isClaimed);
  const isOwner = Boolean(viewerAccess?.isOwner);
  const maxMarks = Math.max(1, Number(examCycle.maxMarks) || 100);
  const rawPct = Math.max(
    0,
    Math.min(100, ((Number(score.rawScore) || 0) / maxMarks) * 100),
  );

  return (
    <MotionConfig reducedMotion="user">
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6 sm:py-8"
      >
        {/* Top contextual ownership banner:
            - Owner: Open Full Scorecard
            - Unclaimed: Claim Full Scorecard
            - Claimed by someone else: hidden completely */}
        {isOwner && viewerAccess?.ownerSubmissionId ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-success-border bg-success-soft/75 px-4 py-3 text-xs text-success-foreground">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              <span>This scorecard is linked to your account.</span>
            </div>
            <Button size="sm" asChild className="shrink-0">
              <Link href={`/scorecard/${viewerAccess.ownerSubmissionId}`}>
                Open Full Scorecard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        ) : !isClaimed ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-accent-border bg-accent-soft/60 px-4 py-3 text-xs text-accent-text">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-bold">Is this your scorecard?</p>
              <p className="text-[11px] opacity-90">
                Sign in and claim it with your saved link,{" "}
                <code className="font-mono">enckey</code>, or passcode for full
                details &amp; final key updates.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              onClick={() => setClaimOpen(true)}
            >
              Claim Full Scorecard
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-[11px] font-semibold text-success-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacy-safe shared scorecard (roll no., DOB &amp; venue hidden)
          </div>
          <Badge
            variant={
              candidate.snapshotStage === "FINAL" ? "safe" : "borderline"
            }
          >
            {candidate.snapshotStage === "FINAL" ? "Final Key" : "Provisional"}
          </Badge>
        </div>

        {/* Shared Summary Hero */}
        <Card className="overflow-hidden p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-accent-text">
                {examCycle.name}
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                {candidate.displayName}
              </h1>
              <p className="text-xs text-muted-foreground">
                {candidate.category}
                {candidate.regionCode ? ` · ${candidate.regionCode}` : ""} ·{" "}
                {candidate.shiftKey.replace("|", " · ")}
              </p>
            </div>

            <div className="rounded-xl border border-accent-border bg-accent-soft px-4 py-3 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-accent-text">
                Raw Score
              </p>
              <p className="font-mono text-2xl font-extrabold text-foreground tabular-nums">
                {Number(score.rawScore).toFixed(2)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  / {Number(examCycle.maxMarks).toFixed(0)}
                </span>
              </p>
              {score.normalizedScore !== null && (
                <p className="mt-0.5 text-[11px] font-semibold text-success-foreground tabular-nums">
                  Est. Norm: {Number(score.normalizedScore).toFixed(2)}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-hover">
            <motion.div
              className="h-full rounded-full bg-success"
              initial={{ width: 0 }}
              animate={{ width: `${rawPct}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-background/70 p-3 text-center">
              <p className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <CheckCircle2 className="h-3 w-3 text-success" />
                Right
              </p>
              <p className="font-mono text-lg font-extrabold text-success-foreground tabular-nums">
                {score.rightCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/70 p-3 text-center">
              <p className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <XCircle className="h-3 w-3 text-danger" />
                Wrong
              </p>
              <p className="font-mono text-lg font-extrabold text-danger-foreground tabular-nums">
                {score.wrongCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/70 p-3 text-center">
              <p className="text-[10.5px] text-muted-foreground">Skipped</p>
              <p className="font-mono text-lg font-extrabold text-foreground tabular-nums">
                {score.unattemptedCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/70 p-3 text-center">
              <p className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <Target className="h-3 w-3 text-accent" />
                Accuracy
              </p>
              <p className="font-mono text-lg font-extrabold text-accent-text tabular-nums">
                {Number(score.accuracyPct).toFixed(0)}%
              </p>
            </div>
          </div>
        </Card>

        {/* Compact Ranks */}
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Overall Rank", stat: ranks.overall },
            { label: "Shift Rank", stat: ranks.shift },
            { label: `${candidate.category} Rank`, stat: ranks.category },
          ].map((item) => (
            <Card key={item.label} className="p-4 text-center">
              <p className="text-[11px] font-medium text-muted-foreground">
                {item.label}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-foreground tabular-nums">
                {item.stat.total > 0 ? item.stat.rank.toLocaleString() : "—"}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  / {item.stat.total.toLocaleString()}
                </span>
              </p>
              {item.stat.total > 0 && (
                <Badge
                  variant="safe"
                  className="mt-1.5 text-[10px] tabular-nums"
                >
                  {Number(item.stat.percentile).toFixed(2)}%ile
                </Badge>
              )}
            </Card>
          ))}
        </div>

        {/* Section Summary */}
        <Card className="overflow-hidden">
          <div className="border-b border-border/80 px-5 py-3">
            <h2 className="text-sm font-bold text-foreground">
              Section Breakdown
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border bg-surface-muted/40 text-[10.5px] text-muted-foreground">
                  <th className="px-5 py-2.5">Section</th>
                  <th className="px-3 py-2.5 text-center">R / W</th>
                  <th className="px-3 py-2.5 text-center">Accuracy</th>
                  <th className="px-3 py-2.5 text-right">Marks</th>
                  <th className="px-5 py-2.5 text-right">Rank</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {subjects.map((sub) => (
                  <tr key={sub.subject}>
                    <td className="px-5 py-3 font-semibold text-foreground">
                      {shortenSubjectLabel(sub.subject)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono">
                      <span className="font-bold text-success-foreground">
                        {sub.right}
                      </span>
                      <span className="mx-1 text-muted-foreground">/</span>
                      <span className="font-bold text-danger-foreground">
                        {sub.wrong}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-muted-foreground">
                      {sub.accuracyPct}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-foreground">
                      {Number(sub.marks).toFixed(2)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-muted-foreground">
                      {sub.subjectRank ? sub.subjectRank.toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Actions */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Button
            type="button"
            className="h-10 w-full gap-2 font-bold"
            onClick={handleCompareWithMine}
          >
            <GitCompareArrows className="h-4 w-4" />
            Compare with mine
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full gap-2 font-bold"
            onClick={() => void handleShare()}
          >
            <Share2 className="h-4 w-4" />
            Share Preview
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-10 w-full gap-2 font-bold"
          >
            <Link href={`/exam/${examCycle.slug}`}>
              Check your marks
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        <ClaimScorecardDialog
          open={claimOpen}
          onOpenChange={setClaimOpen}
          examCycleId={examCycle.id}
          examName={examCycle.name}
          lockExamCycle
          onClaimed={(subId) => {
            void refetch();
            router.push(`/scorecard/${subId}`);
          }}
        />
      </motion.main>
    </MotionConfig>
  );
}
