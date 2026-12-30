"use client";

import type { MeSubmissionSummaryDto } from "@repo/shared";
import {
  History,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { ClaimScorecardForm } from "@/components/auth/claim-scorecard-form";
import { Button } from "@/components/ui/button";
import { accountApi } from "@/lib/account-api";
import type { PublicExamCycle } from "@/lib/public-api";

interface LocalRecentEntry {
  cycleId: string;
  cycleName: string;
  submissionId: string;
  candidateName?: string;
  rollNumber?: string;
}

export function ProfileClaimTab({
  examCycles,
  ownedSubmissions,
  onClaimSuccess,
}: {
  examCycles: PublicExamCycle[];
  ownedSubmissions: MeSubmissionSummaryDto[];
  onClaimSuccess: () => void;
}) {
  const [localUnowned, setLocalUnowned] = useState<LocalRecentEntry[]>([]);
  const [dialogTarget, setDialogTarget] = useState<LocalRecentEntry | null>(
    null,
  );

  useEffect(() => {
    if (examCycles.length === 0) return;
    let cancelled = false;
    const ownedIds = new Set(ownedSubmissions.map((s) => s.id));
    const candidates: LocalRecentEntry[] = [];
    try {
      for (const ec of examCycles) {
        const raw = window.localStorage.getItem(`rm-last-result:${ec.id}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          submissionId?: string;
          candidateName?: string;
          rollNumber?: string;
        };
        if (parsed?.submissionId && !ownedIds.has(parsed.submissionId)) {
          candidates.push({
            cycleId: ec.id,
            cycleName: ec.name,
            submissionId: parsed.submissionId,
            candidateName: parsed.candidateName,
            rollNumber: parsed.rollNumber,
          });
        }
      }
    } catch {
      // Ignore storage access issues in private mode.
    }

    if (candidates.length === 0) {
      setLocalUnowned([]);
      return;
    }

    // Never display scorecards that the server already confirms are claimed by another account.
    void accountApi
      .checkLocalUnclaimed(candidates.map((c) => c.submissionId))
      .then((res) => {
        if (cancelled) return;
        const unclaimedSet = new Set(res.unclaimedIds);
        setLocalUnowned(
          candidates.filter((c) => unclaimedSet.has(c.submissionId)),
        );
      })
      .catch(() => {
        if (!cancelled) setLocalUnowned([]);
      });

    return () => {
      cancelled = true;
    };
  }, [examCycles, ownedSubmissions]);

  const dismissLocal = (entry: LocalRecentEntry) => {
    try {
      window.localStorage.removeItem(`rm-last-result:${entry.cycleId}`);
      window.localStorage.removeItem(`rm-last-share-token:${entry.cycleId}`);
    } catch {
      // Ignore storage errors.
    }
    setLocalUnowned((prev) =>
      prev.filter((item) => item.submissionId !== entry.submissionId),
    );
  };

  return (
    <div className="space-y-4">
      {/* Unclaimed local browser scorecards verified against server */}
      {localUnowned.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-accent-border bg-accent-soft/45 p-4 sm:p-5">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-bold text-accent-text">
              <Sparkles className="h-4 w-4 shrink-0" />
              Found on this browser ({localUnowned.length} unclaimed)
            </div>
            <p className="text-[11px] text-muted-foreground">
              Verified unclaimed on the server. Click{" "}
              <strong className="text-foreground">Claim</strong> on any card to
              link it safely to your account.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {localUnowned.map((entry) => (
              <div
                key={entry.submissionId}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-accent-border/60 bg-surface p-3.5 shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-foreground">
                    {entry.cycleName}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    {entry.candidateName && (
                      <span className="truncate">{entry.candidateName}</span>
                    )}
                    {entry.rollNumber && (
                      <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground tabular-nums">
                        {entry.rollNumber}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDialogTarget(entry)}
                  >
                    Claim
                  </Button>
                  <button
                    type="button"
                    aria-label={`Dismiss ${entry.cycleName} reminder`}
                    onClick={() => dismissLocal(entry)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Split Grid: Single Claim Form + Helpful 3-Step Guide */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6 lg:col-span-8">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold tracking-tight text-foreground">
              Claim a Guest Scorecard
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Link a scorecard you submitted before signing in to unlock final
              key updates, profile edits, and cross-device sync.
            </p>
          </div>

          <ClaimScorecardForm
            examCycles={examCycles}
            onSuccess={() => onClaimSuccess()}
          />
        </section>

        <aside className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-xs lg:col-span-4">
          <h3 className="text-sm font-bold text-foreground">
            Where to find your link
          </h3>
          <div className="space-y-2.5 text-xs text-muted-foreground">
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background/70 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                <History className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-semibold text-foreground">
                  1. Browser History
                </p>
                <p className="mt-0.5 text-[11px] leading-snug">
                  Search <code className="font-mono">cbexams</code> or{" "}
                  <code className="font-mono">digialm</code> in history — even
                  expired links work.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background/70 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-foreground">
                <MessageSquareText className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-semibold text-foreground">
                  2. WhatsApp / Telegram
                </p>
                <p className="mt-0.5 text-[11px] leading-snug">
                  Copy the full link or just the{" "}
                  <code className="font-mono">enckey=</code> code you saved.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background/70 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-foreground">
                <KeyRound className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-semibold text-foreground">
                  3. Roll + Passcode
                </p>
                <p className="mt-0.5 text-[11px] leading-snug">
                  If you set a passcode during submit, use the second tab to
                  claim instantly.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-success-border/70 bg-success-soft/50 px-3 py-2.5 text-[11px] leading-snug text-success-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              One student account per roll number in each exam — keeps your
              scorecard protected from fake claims.
            </span>
          </div>
        </aside>
      </div>

      <ClaimScorecardDialog
        open={Boolean(dialogTarget)}
        onOpenChange={(open) => {
          if (!open) setDialogTarget(null);
        }}
        examCycleId={dialogTarget?.cycleId}
        examName={dialogTarget?.cycleName}
        rollNumber={dialogTarget?.rollNumber}
        lockExamCycle={Boolean(dialogTarget?.cycleId)}
        onClaimed={() => {
          setDialogTarget(null);
          onClaimSuccess();
        }}
      />
    </div>
  );
}
