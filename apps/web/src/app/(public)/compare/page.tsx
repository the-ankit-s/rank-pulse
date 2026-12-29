"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CompareEmptyState,
  CompareLoadingSkeleton,
} from "@/components/compare/compare-empty-state";
import { downloadComparisonPng } from "@/components/compare/compare-export-png";
import { CompareHeroAndSlots } from "@/components/compare/compare-hero-and-slots";
import type { CompareScoreMode } from "@/components/compare/compare-math";
import { CompareMatrix } from "@/components/compare/compare-matrix";
import { ComparePodium } from "@/components/compare/compare-podium";
import { CompareSubjectArena } from "@/components/compare/compare-subject-arena";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { extractShareToken, publicApi } from "@/lib/public-api";

function CompareContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [inputVal, setInputVal] = useState("");
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [scoreMode, setScoreMode] = useState<CompareScoreMode>("raw");
  const [downloadingPng, setDownloadingPng] = useState(false);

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

  const handleAddFriend = (rawOverride?: string) => {
    const source = rawOverride ?? inputVal;
    if (tokens.length >= 4) {
      toast.info("You can compare up to 4 friends at a time.");
      return;
    }
    const extracted = extractShareToken(source);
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

  const handleRemoveFriend = (token: string) => {
    if (activeToken === token) setActiveToken(null);
    updateTokens(tokens.filter((t) => t !== token));
  };

  const handleCopyComparisonLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Comparison link copied! Share it with your friends.");
    } catch {
      toast.error("Could not copy comparison link");
    }
  };

  const handleDownloadPng = async () => {
    if (!data) return;
    setDownloadingPng(true);
    try {
      await downloadComparisonPng(data, scoreMode);
      toast.success("Comparison PNG downloaded!");
    } catch {
      toast.error("Could not generate comparison PNG");
    } finally {
      setDownloadingPng(false);
    }
  };

  const participants = data?.participants ?? [];

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        <CompareHeroAndSlots
          tokens={tokens}
          participants={participants}
          examCycleName={data?.examCycle.name}
          snapshotBuiltAt={participants[0]?.snapshotBuiltAt}
          invalidCount={data?.invalidCount ?? 0}
          inputVal={inputVal}
          onInputChange={setInputVal}
          onAddToken={handleAddFriend}
          onRemoveToken={handleRemoveFriend}
          onCopyLink={() => void handleCopyComparisonLink()}
          onDownloadPng={() => void handleDownloadPng()}
          downloadingPng={downloadingPng}
          activeToken={activeToken}
          onHoverToken={setActiveToken}
        />

        <AnimatePresence mode="wait">
          {tokens.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <CompareEmptyState />
            </motion.div>
          ) : isLoading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <CompareLoadingSkeleton />
            </motion.div>
          ) : isError || !data ? (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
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
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Links
                </Button>
              </Card>
            </motion.div>
          ) : (
            <motion.div
              key="ready"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <ComparePodium
                participants={participants}
                subjectOrder={data.subjectOrder}
                subjectLabels={data.subjectLabels}
                maxMarks={data.examCycle.maxMarks}
                scoreMode={scoreMode}
                onScoreModeChange={setScoreMode}
                activeToken={activeToken}
                onHoverToken={setActiveToken}
              />

              <CompareSubjectArena
                participants={participants}
                subjectOrder={data.subjectOrder}
                subjectLabels={data.subjectLabels}
                activeToken={activeToken}
                onHoverToken={setActiveToken}
              />

              <CompareMatrix
                participants={participants}
                maxMarks={data.examCycle.maxMarks}
                activeToken={activeToken}
                onHoverToken={setActiveToken}
                onRemoveToken={handleRemoveFriend}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}

export default function CompareScorecardsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
          <div className="h-44 animate-pulse rounded-3xl bg-surface-muted" />
          <CompareLoadingSkeleton />
        </div>
      }
    >
      <CompareContent />
    </Suspense>
  );
}
