"use client";

import { ArrowRight, CheckCircle2, GitCompareArrows, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn, interactivePressClass } from "@/lib/utils";

interface SavedEntry {
  examId: string;
  examName: string;
  submissionId: string;
  candidateName?: string;
  rollNumber?: string;
  shareToken?: string;
}

function getCandidateInitials(name?: string): string | null {
  if (!name?.trim()) return null;
  const parts = name.trim().split(/\s+/);
  const init = parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return init || null;
}

export function HomeRecentScorecard({ cycles }: { cycles: PublicExamCycle[] }) {
  const [saved, setSaved] = useState<SavedEntry | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    try {
      for (const cycle of cycles) {
        const raw = window.localStorage.getItem(`rm-last-result:${cycle.id}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          submissionId?: string;
          candidateName?: string;
          rollNumber?: string;
        };
        if (!parsed.submissionId) continue;
        const shareToken =
          window.localStorage.getItem(`rm-last-share-token:${cycle.id}`) ??
          undefined;
        setSaved({
          examId: cycle.id,
          examName: cycle.name,
          submissionId: parsed.submissionId,
          candidateName: parsed.candidateName,
          rollNumber: parsed.rollNumber,
          shareToken: shareToken?.trim() || undefined,
        });
        return;
      }
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }, [cycles]);

  return (
    <AnimatePresence>
      {saved && !dismissed && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success-border/90 bg-gradient-to-r from-success-soft via-surface to-success-soft/60 px-4 py-3 text-xs text-success-foreground shadow-xs"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {getCandidateInitials(saved.candidateName) ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-success-border bg-surface font-mono text-[11px] font-extrabold text-success-foreground">
                {getCandidateInitials(saved.candidateName)}
              </span>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-bold text-foreground">
                Continue where you left off
                {saved.candidateName ? ` — ${saved.candidateName}` : ""}
              </p>
              <p className="truncate text-[11px] text-success-foreground/85 tabular-nums">
                {saved.examName}
                {saved.rollNumber ? ` · Roll ${saved.rollNumber}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/scorecard/${saved.submissionId}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg bg-success px-3.5 py-2 text-[11.5px] font-bold text-on-solid shadow-2xs hover:opacity-90",
                interactivePressClass,
              )}
            >
              Open My Scorecard
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {saved.shareToken && (
              <Link
                href={`/compare?t=${encodeURIComponent(saved.shareToken)}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border border-success-border bg-surface px-3 py-2 text-[11.5px] font-semibold text-foreground hover:bg-surface-muted",
                  interactivePressClass,
                )}
              >
                <GitCompareArrows className="h-3.5 w-3.5 text-success" />
                Compare
              </Link>
            )}
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss recent scorecard shortcut"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-success-foreground/75 transition-colors hover:bg-success/15 hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
