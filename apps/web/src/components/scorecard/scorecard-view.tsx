"use client";

import {
  type ProfileDetailsSnapshot,
  type RegionCode,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import {
  AlertCircle,
  CheckCircle2,
  GitCompareArrows,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { QuickAuthModal } from "@/components/auth/quick-auth-modal";
import { ErrorBoundary } from "@/components/error-boundary";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type CutoffPreferenceItem,
  extractShareToken,
  useLiveScorecard,
  usePublicSiteConfig,
} from "@/lib/public-api";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { CutoffSimulator } from "./cutoff-simulator";
import { ProfileChangeDialog } from "./profile-change-dialog";
import { QuestionDiffTable } from "./question-diff-table";
import { ScorecardActions } from "./scorecard-actions";
import {
  DistributionCurveCard,
  ShiftDifficultyBentoCard,
  SubjectEdgeCard,
} from "./scorecard-analytics-cards";
import { scorecardFilterParsers } from "./scorecard-filters";
import {
  CandidateHeroBentoCard,
  CandidateMetadataStrip,
  NormalisedGaugeBentoCard,
  RankBreakdownBentoRow,
  ScorecardActionBar,
} from "./scorecard-hero-cards";
import { ScorecardRefreshKeyButton } from "./scorecard-refresh-key-button";
import { computeCategoryCutoffBand } from "./scorecard-visual-math";
import { SubjectBreakdown } from "./subject-breakdown";
import { TopRankersTable } from "./top-rankers-table";
import { WhatIfPanel } from "./what-if-panel";

export function ScorecardView({ scorecardId }: { scorecardId?: string }) {
  const router = useRouter();
  const activeSubmission = useDiagnosticsStore((s) => s.activeSubmission);
  const resolvedId = scorecardId ?? activeSubmission?.submissionId ?? "";

  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [friendInput, setFriendInput] = useState("");

  const [filters] = useQueryStates(scorecardFilterParsers);
  const [histCategory, setHistCategory] = useQueryState(
    "histCat",
    parseAsStringLiteral(["ALL", ...VERTICAL_CATEGORIES] as const)
      .withDefault("ALL")
      .withOptions({ shallow: true }),
  );
  const [histGender, setHistGender] = useQueryState(
    "histGender",
    parseAsStringLiteral(["ALL", "MALE", "FEMALE"] as const)
      .withDefault("ALL")
      .withOptions({ shallow: true }),
  );
  const [changeDialogOpen, setChangeDialogOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [changeDraft, setChangeDraft] = useState<ProfileDetailsSnapshot | null>(
    null,
  );
  const [dismissedResolvedId, setDismissedResolvedId] = useState<string | null>(
    null,
  );
  const { data: siteConfig } = usePublicSiteConfig();
  const tgHandle = siteConfig?.telegramHandle ?? "@RankPulse";
  const tgUrl = siteConfig?.telegramUrl ?? "https://t.me/RankPulse";

  const { data, isLoading, isError, error, refetch } = useLiveScorecard(
    resolvedId,
    {
      view: filters.view,
    },
  );

  const latestResolvedChange = data?.latestResolvedProfileChange ?? null;

  useEffect(() => {
    if (!latestResolvedChange?.id) return;
    try {
      if (
        window.localStorage.getItem(
          `rm-dismissed-change:${latestResolvedChange.id}`,
        ) === "1"
      ) {
        setDismissedResolvedId(latestResolvedChange.id);
      }
    } catch {
      // Ignore storage errors.
    }
  }, [latestResolvedChange?.id]);

  // Fire live toast when a PENDING profile change transitions to APPROVED / REJECTED.
  const prevPendingChangeIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const currentPendingId = data?.pendingProfileChangeRequest?.id ?? null;
    const prevPendingId = prevPendingChangeIdRef.current;
    if (
      prevPendingId &&
      currentPendingId === null &&
      data?.latestResolvedProfileChange?.id === prevPendingId
    ) {
      const status = data.latestResolvedProfileChange.status;
      if (status === "APPROVED") {
        toast.success(
          "Your requested profile change was approved by an admin!",
        );
      } else if (status === "REJECTED") {
        toast.error("Your profile change request was declined by an admin.");
      }
      setDismissedResolvedId(null);
    }
    prevPendingChangeIdRef.current = currentPendingId;
  }, [
    data?.pendingProfileChangeRequest?.id,
    data?.latestResolvedProfileChange,
  ]);

  // Load any draft details left by a duplicate-URL resubmit (Option B).
  useEffect(() => {
    if (!resolvedId) return;
    try {
      const raw = window.sessionStorage.getItem(
        `rm-change-draft:${resolvedId}`,
      );
      if (raw) {
        setChangeDraft(JSON.parse(raw) as ProfileDetailsSnapshot);
      }
    } catch {
      // Ignore storage errors.
    }
  }, [resolvedId]);

  // Save latest result pointer (+ privacy-safe share token) only when unclaimed or owned by this viewer.
  useEffect(() => {
    if (!data?.examCycle.id || !data?.submission.submissionId) return;
    if (data.viewerAccess?.isClaimed && !data.viewerAccess.isOwner) {
      return;
    }
    try {
      window.localStorage.setItem(
        `rm-last-result:${data.examCycle.id}`,
        JSON.stringify({
          submissionId: data.submission.submissionId,
          shareToken: data.submission.shareToken ?? null,
          candidateName: data.submission.metadata.candidateName,
          rollNumber: data.submission.metadata.rollNumber,
        }),
      );
      if (data.submission.shareToken) {
        window.localStorage.setItem(
          `rm-last-share-token:${data.examCycle.id}`,
          data.submission.shareToken,
        );
      }
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }, [
    data?.examCycle.id,
    data?.submission.submissionId,
    data?.submission.shareToken,
    data?.submission.metadata.candidateName,
    data?.submission.metadata.rollNumber,
    data?.viewerAccess?.isClaimed,
    data?.viewerAccess?.isOwner,
  ]);

  // Notify live when a partial multi-part scorecard finishes loading all remaining sections.
  const prevPartialRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    const isNowPartial = data?.submission.isPartial;
    if (prevPartialRef.current === true && isNowPartial === false) {
      toast.success("All sections loaded! Official ranks are now unlocked.");
    }
    if (typeof isNowPartial === "boolean") {
      prevPartialRef.current = isNowPartial;
    }
  }, [data?.submission.isPartial]);

  const vacancyCatalog: CutoffPreferenceItem[] = useMemo(() => {
    if (!data) return [];
    return data.vacancies
      .filter((v) => v.cutoffLow && v.cutoffMid && v.cutoffHigh)
      .map((v) => ({
        id: v.id,
        label: `${v.postName} (${v.regionCode} · ${v.verticalCategory})`,
        group: v.postCode,
        vacancies: v.vacancies,
        cutoffLow: v.cutoffLow as string,
        cutoffMid: v.cutoffMid as string,
        cutoffHigh: v.cutoffHigh as string,
      }));
  }, [data]);

  const filteredRankers = useMemo(() => {
    if (!data) return [];
    return data.topRankers.filter((row) => {
      if (filters.shift !== "ALL" && row.shiftKey !== filters.shift) {
        return false;
      }
      if (histCategory !== "ALL" && row.verticalCategory !== histCategory) {
        return false;
      }
      if (filters.region !== "ALL" && row.regionCode !== filters.region) {
        return false;
      }
      if (
        filters.language !== "ALL" &&
        row.paperLanguage !== filters.language
      ) {
        return false;
      }
      if (
        filters.horizontal !== "NONE" &&
        row.horizontalCategory !== filters.horizontal
      ) {
        return false;
      }
      if (filters.gender !== "NONE" && row.gender !== filters.gender) {
        return false;
      }
      return true;
    });
  }, [
    data,
    filters.shift,
    histCategory,
    filters.region,
    filters.language,
    filters.horizontal,
    filters.gender,
  ]);

  const activeHistogram = useMemo(() => {
    if (!data) return { buckets: [], totalCandidates: 0 };
    const { byCategory, byCategoryGender, buckets, totalCandidates } =
      data.histogram;
    const picked =
      histGender !== "ALL"
        ? (byCategoryGender?.[`${histCategory}||${histGender}`] ?? [])
        : (byCategory?.[histCategory] ?? byCategory?.ALL ?? buckets);
    const total = picked.reduce((sum, b) => sum + b.count, 0);
    return {
      buckets: picked,
      totalCandidates: byCategory || byCategoryGender ? total : totalCandidates,
    };
  }, [data, histCategory, histGender]);

  const cutoffBand = useMemo(() => {
    if (!data) return null;
    return computeCategoryCutoffBand(
      data.vacancies,
      data.submission.verticalCategory,
    );
  }, [data]);

  const shiftPositionNote = useMemo(() => {
    if (!data || data.shifts.length <= 1) return null;
    const idx = data.shifts.findIndex(
      (s) => s.shiftKey === data.submission.shiftKey,
    );
    if (idx < 0) return null;
    return idx < data.shifts.length / 2
      ? "Harder than most"
      : "Easier than most";
  }, [data]);

  if (!resolvedId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-surface p-8 shadow-xs">
          <h1 className="text-lg font-bold text-foreground">
            No Scorecard Selected
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            Submit an official response-sheet URL or saved HTML file, or log in
            with your Roll Number to load a real scorecard from PostgreSQL.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-lg bg-accent px-4 py-2 text-xs font-bold text-on-solid hover:opacity-90"
          >
            Browse Active Exams
          </Link>
        </div>
      </div>
    );
  }

  if (!data && isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6">
        <div className="h-12 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="h-64 min-w-0 animate-pulse rounded-2xl bg-surface-muted lg:col-span-7" />
          <div className="h-64 min-w-0 animate-pulse rounded-2xl bg-surface-muted lg:col-span-5" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="h-36 animate-pulse rounded-2xl bg-surface-muted" />
          <div className="h-36 animate-pulse rounded-2xl bg-surface-muted" />
          <div className="h-36 animate-pulse rounded-2xl bg-surface-muted" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-surface p-8 shadow-xs">
          <h1 className="text-lg font-bold text-foreground">
            Scorecard Not Found
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            {error instanceof Error
              ? error.message
              : "Could not load this scorecard ID."}
          </p>
          <div className="mt-5 flex justify-center">
            <BackLink href="/">Back to Home</BackLink>
          </div>
        </div>
      </div>
    );
  }

  const { submission, examCycle, ranks, averages } = data;
  const activeScore =
    filters.view === "normalized"
      ? (submission.normalizedScore ?? submission.score.rawScore)
      : submission.score.rawScore;

  const flaggedObjections = data.objections.filter(
    (item) => item.priority === "HIGH_OBJECTION_PRIORITY",
  );

  const exportOutcome = {
    submissionId: submission.submissionId,
    quarantineId: null,
    isQuarantined: submission.isQuarantined,
    isVerified: submission.isVerified !== false,
    quarantineReasons: [],
    metadata: submission.metadata,
    score: submission.score,
    subjectBreakdown: submission.subjectBreakdown,
    parserProfileVersion: submission.parserProfileVersion,
  };

  const handleStartCompare = () => {
    const myToken = submission.shareToken;
    const friendToken = extractShareToken(friendInput);
    if (friendInput.trim() && !friendToken) {
      toast.error(
        "Paste a valid RankPulse share link (/s/v1...) or share code.",
      );
      return;
    }
    const tokens = [myToken, friendToken].filter((t): t is string =>
      Boolean(t),
    );
    if (tokens.length === 0) {
      toast.error("Share token is not ready yet. Please refresh.");
      return;
    }
    setCompareOpen(false);
    setFriendInput("");
    router.push(`/compare?t=${encodeURIComponent(tokens.join(","))}`);
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-6xl space-y-3.5 px-3 py-4 sm:space-y-4 sm:px-6 sm:py-6"
      >
        {/* Slim Scorecard Action Bar */}
        <ScorecardActionBar
          examName={examCycle.name}
          examSlug={examCycle.slug}
          stage={submission.snapshotStage}
          snapshotBuiltAt={data.snapshotBuiltAt}
          onOpenWhatIf={() => setWhatIfOpen(true)}
          onOpenCompare={() => setCompareOpen(true)}
          refreshKeyAction={
            submission.isVerified !== false ? (
              <ScorecardRefreshKeyButton
                submissionId={submission.submissionId}
                examCycleId={examCycle.id}
                examName={examCycle.name}
                viewerAccess={data.viewerAccess}
              />
            ) : undefined
          }
          exportActions={
            <ScorecardActions
              compact
              shareToken={submission.shareToken ?? undefined}
              examName={examCycle.name}
              subjectLabels={submission.subjectLabels}
              maxMarks={examCycle.markingScheme.maxMarks}
              normalizedScore={submission.normalizedScore}
              ranks={{
                overall: ranks.overall,
                shift: ranks.shift,
                category: ranks.category,
              }}
              submission={exportOutcome}
            />
          }
        />

        {/* Contextual Status & Moderation Banners */}
        {data.viewerAccess && !data.viewerAccess.canMutate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent-border bg-accent-soft/55 px-4 py-2.5 text-xs text-accent-text">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!data.viewerAccess.isAuthenticated ? (
                <span>
                  Privacy-protected view (name, roll no., DOB &amp; venue
                  hidden). Sign in to view full details, check final key
                  updates, or edit this scorecard.
                </span>
              ) : !data.viewerAccess.isClaimed ? (
                <span>
                  This guest scorecard isn&apos;t linked to an account yet.
                  Claim it on your profile to unlock full details and edits.
                </span>
              ) : (
                <span>
                  Read-only privacy view — personal details are hidden for
                  non-owners.
                </span>
              )}
            </div>
            {!data.viewerAccess.isAuthenticated ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="shrink-0 rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-accent-foreground hover:opacity-90"
              >
                Sign In
              </button>
            ) : !data.viewerAccess.isClaimed ? (
              <button
                type="button"
                onClick={() => setClaimModalOpen(true)}
                className="shrink-0 rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-accent-foreground hover:opacity-90"
              >
                Claim Now
              </button>
            ) : null}
          </div>
        )}
        {submission.isPartial ? (
          <div className="space-y-2 rounded-2xl border border-accent-border bg-accent-soft/90 px-4 py-3 text-xs text-accent-text">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-text" />
                <span>
                  Showing {submission.partialProgress?.loadedParts ?? 1} of{" "}
                  {submission.partialProgress?.totalParts ?? 4} sections —
                  loading the rest automatically
                </span>
              </div>
              <Badge
                variant="info"
                className="font-mono text-[10px] tabular-nums"
              >
                {submission.partialProgress?.loadedParts ?? 1}/
                {submission.partialProgress?.totalParts ?? 4} Loaded
              </Badge>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-accent-border/70">
              <div
                className="h-full rounded-full bg-accent transition-all duration-500"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((submission.partialProgress?.loadedParts ?? 1) /
                        Math.max(
                          1,
                          submission.partialProgress?.totalParts ?? 4,
                        )) *
                        100,
                    ),
                  )}%`,
                }}
              />
            </div>
            <p className="text-[11px] opacity-90">
              SSC&apos;s server is slow right now, so we showed your parsed
              sections immediately. Official ranks &amp; normalisation unlock
              once all sections finish.
            </p>
          </div>
        ) : (
          submission.isVerified === false && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-warning-border bg-warning-soft px-4 py-3 text-xs text-warning-foreground">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div>
                <p className="font-bold">
                  Unverified Score (Uploaded HTML Fallback)
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Your marks are calculated immediately, but this score is
                  excluded from official ranks, shift averages, and
                  normalization until verified via an official SSC
                  response-sheet link.
                </p>
              </div>
            </div>
          )
        )}

        {changeDraft && !data.pendingProfileChangeRequest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning-border bg-warning-soft px-4 py-3 text-xs text-warning-foreground">
            <span>
              <strong>Already submitted:</strong> We kept your original saved
              details. Want to switch to{" "}
              <strong className="font-mono">
                {changeDraft.verticalCategory} · {changeDraft.gender}
                {changeDraft.regionCode ? ` · ${changeDraft.regionCode}` : ""}
              </strong>
              ?
            </span>
            <button
              type="button"
              onClick={() => setChangeDialogOpen(true)}
              className="rounded-lg bg-warning px-3 py-1.5 text-[11px] font-bold text-on-solid hover:opacity-90"
            >
              Update / Ask Admin
            </button>
          </div>
        )}

        {data.pendingProfileChangeRequest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent-border bg-accent-soft/80 px-4 py-2.5 text-xs text-accent-text">
            <span>
              <strong>Change request pending admin review:</strong>{" "}
              {
                data.pendingProfileChangeRequest.requestedDetails
                  .verticalCategory
              }{" "}
              · {data.pendingProfileChangeRequest.requestedDetails.gender}
              {data.pendingProfileChangeRequest.requestedDetails.regionCode
                ? ` · ${data.pendingProfileChangeRequest.requestedDetails.regionCode}`
                : ""}{" "}
              <span className="opacity-75">
                (checks automatically every 15s)
              </span>
            </span>
            <Badge variant="info">Pending</Badge>
          </div>
        )}

        {!data.pendingProfileChangeRequest &&
          latestResolvedChange &&
          dismissedResolvedId !== latestResolvedChange.id &&
          (() => {
            const isRejected = latestResolvedChange.status === "REJECTED";
            const isAuto = latestResolvedChange.status === "AUTO_APPROVED";
            const cur = latestResolvedChange.currentDetails;
            const req = latestResolvedChange.requestedDetails;
            const diffs: Array<{ label: string; from: string; to: string }> =
              [];
            if (cur.verticalCategory !== req.verticalCategory) {
              diffs.push({
                label: "Category",
                from: cur.verticalCategory,
                to: req.verticalCategory,
              });
            }
            if (cur.horizontalCategory !== req.horizontalCategory) {
              diffs.push({
                label: "Horizontal",
                from: cur.horizontalCategory,
                to: req.horizontalCategory,
              });
            }
            if (cur.gender !== req.gender) {
              diffs.push({ label: "Gender", from: cur.gender, to: req.gender });
            }
            if ((cur.regionCode ?? "") !== (req.regionCode ?? "")) {
              diffs.push({
                label: "Region",
                from: cur.regionCode ?? "—",
                to: req.regionCode ?? "—",
              });
            }
            if (cur.paperLanguage !== req.paperLanguage) {
              diffs.push({
                label: "Language",
                from: cur.paperLanguage,
                to: req.paperLanguage,
              });
            }
            const dismissBanner = () => {
              setDismissedResolvedId(latestResolvedChange.id);
              try {
                window.localStorage.setItem(
                  `rm-dismissed-change:${latestResolvedChange.id}`,
                  "1",
                );
              } catch {
                // Ignore storage errors.
              }
            };
            return (
              <div
                className={
                  isRejected
                    ? "space-y-2 rounded-2xl border border-danger-border bg-danger-soft/90 px-4 py-3 text-xs text-danger-foreground"
                    : "space-y-2 rounded-2xl border border-success-border bg-success-soft/90 px-4 py-3 text-xs text-success-foreground"
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {isRejected ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    )}
                    <div>
                      <p className="font-bold">
                        {isRejected
                          ? "Your profile change request was declined by an admin"
                          : isAuto
                            ? "Your profile details were updated automatically"
                            : "Your profile change request was approved by an admin"}
                      </p>
                      <p className="text-[11px] opacity-80 tabular-nums">
                        Updated{" "}
                        {new Date(
                          latestResolvedChange.reviewedAt,
                        ).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isRejected && (
                      <button
                        type="button"
                        onClick={() => setChangeDialogOpen(true)}
                        className="rounded-lg bg-danger px-2.5 py-1 text-[11px] font-bold text-on-solid hover:opacity-90"
                      >
                        Submit New Request
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={dismissBanner}
                      aria-label="Dismiss update banner"
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-current/15 bg-surface/60 px-2 text-[11px] font-semibold hover:bg-surface"
                    >
                      <X className="h-3 w-3" />
                      Got it
                    </button>
                  </div>
                </div>
                {diffs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pl-6">
                    {diffs.map((d) => (
                      <span
                        key={d.label}
                        className="rounded-md border border-current/15 bg-surface/70 px-2 py-0.5 font-mono text-[11px]"
                      >
                        <span className="font-sans opacity-75">
                          {d.label}:{" "}
                        </span>
                        <span className="line-through opacity-65">
                          {d.from}
                        </span>
                        <span className="mx-1">→</span>
                        <span className="font-bold">{d.to}</span>
                      </span>
                    ))}
                  </div>
                )}
                {latestResolvedChange.resolutionNote && (
                  <p className="pl-6 text-[11px]">
                    <strong>Moderator note:</strong>{" "}
                    {latestResolvedChange.resolutionNote}
                  </p>
                )}
              </div>
            );
          })()}

        {/* Row 1: Top Bento Hero (7/5 Split) */}
        <div className="grid items-stretch gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <CandidateHeroBentoCard
              metadata={submission.metadata}
              score={submission.score}
              markingScheme={examCycle.markingScheme}
              category={submission.verticalCategory}
              regionCode={submission.regionCode || "—"}
              gender={submission.gender}
              shiftKey={submission.shiftKey}
              totalChecked={ranks.overall.total}
              overallDelta={averages.all.delta}
              normalizedScore={submission.normalizedScore}
              scoreDiffFromPrevious={submission.scoreDiffFromPrevious}
              cutoffBand={cutoffBand}
              shiftPositionNote={shiftPositionNote}
              isPartial={submission.isPartial}
            />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <NormalisedGaugeBentoCard
              score={submission.score}
              maxMarks={examCycle.markingScheme.maxMarks}
              category={submission.verticalCategory}
              overallRank={ranks.overall}
              normalizedScore={submission.normalizedScore}
              primaryFormulaLabel={submission.primaryFormulaLabel}
              primaryFormulaMeta={data.primaryFormulaMeta}
              secondaryNormalizedScores={submission.secondaryNormalizedScores}
              normalizedRanks={data.normalizedRanks}
              minShiftSamplesForNorm={data.minShiftSamplesForNorm}
              shiftSampleCount={data.shiftSampleCount}
              eligibleShiftCount={data.eligibleShiftCount}
              totalShiftCount={data.totalShiftCount}
              userShiftPercentileInclusive={data.userShiftPercentileInclusive}
              cutoffBand={cutoffBand}
              overallAvg={averages.all.avg}
              normScheduleSummary={data.normScheduleSummary}
            />
          </div>
        </div>

        {/* Slim Unstripped Candidate Metadata Strip */}
        <CandidateMetadataStrip
          metadata={submission.metadata}
          category={submission.verticalCategory}
          horizontal={submission.horizontalCategory}
          gender={submission.gender}
          regionCode={submission.regionCode || "—"}
          language={submission.paperLanguage}
          isPreview={false}
          isQuarantined={submission.isQuarantined}
          onRequestChange={
            submission.isVerified !== false &&
            !submission.isQuarantined &&
            data.viewerAccess?.canMutate
              ? () => setChangeDialogOpen(true)
              : undefined
          }
        />

        <ProfileChangeDialog
          open={changeDialogOpen}
          onOpenChange={setChangeDialogOpen}
          submissionId={submission.submissionId}
          regionType={examCycle.regionType}
          hasPasscode={Boolean(data.hasPasscode)}
          usedCorrections={data.usedProfileCorrections ?? 0}
          lastResolution={
            latestResolvedChange
              ? {
                  status: latestResolvedChange.status,
                  reviewedAt: latestResolvedChange.reviewedAt,
                  resolutionNote: latestResolvedChange.resolutionNote,
                }
              : null
          }
          draft={changeDraft}
          current={{
            verticalCategory: submission.verticalCategory,
            horizontalCategory: submission.horizontalCategory,
            gender: submission.gender,
            regionCode: submission.regionCode
              ? (submission.regionCode as RegionCode)
              : null,
            paperLanguage: submission.paperLanguage,
            extraFields: {},
          }}
          onResolved={() => {
            setChangeDraft(null);
            void refetch();
          }}
        />

        {/* Row 2: 3-Column Raw Rank Cards */}
        <RankBreakdownBentoRow
          ranks={ranks}
          normalizedRanks={data.normalizedRanks}
          averages={averages}
          category={submission.verticalCategory}
          shiftKey={submission.shiftKey}
          minSampleThreshold={data.minShiftSamplesForNorm ?? 30}
        />

        {/* Row 3: Subject Breakdown (7) + Your Edge vs. Average (5) */}
        <div className="grid items-stretch gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <SubjectBreakdown
              subjects={submission.subjectBreakdown}
              subjectLabels={submission.subjectLabels}
              bonusMarks={submission.score.bonusMarks}
              bonusIncludedInTotal={submission.score.bonusIncludedInTotal}
              pendingSections={
                submission.isPartial
                  ? (submission.partialProgress?.pendingSections ?? [])
                  : []
              }
              subjectAverages={data.subjectAverages}
              maxMarks={examCycle.markingScheme.maxMarks}
              overallRank={ranks.overall.total > 0 ? ranks.overall.rank : null}
            />
          </div>
          <div className="min-w-0 lg:col-span-5">
            {data.flags?.chartsEnabled !== false ? (
              <ErrorBoundary
                scopeLabel="Subject Edge Chart"
                compact
                resetKeys={[resolvedId]}
              >
                <SubjectEdgeCard
                  subjects={submission.subjectBreakdown}
                  subjectLabels={submission.subjectLabels}
                  subjectAverages={data.subjectAverages}
                  subjectAccuracyAverages={data.subjectAccuracyAverages}
                  seriousCandidateCount={data.seriousCandidateCount}
                  seriousFallbackUsed={data.seriousFallbackUsed}
                />
              </ErrorBoundary>
            ) : (
              <section className="flex h-full items-center justify-center rounded-2xl border border-warning-border bg-warning-soft p-6 text-center text-xs text-warning-foreground">
                Subject comparison charts are paused during peak load.
              </section>
            )}
          </div>
        </div>

        {/* Row 4: Full-Width Distribution Curve */}
        {data.flags?.chartsEnabled !== false ? (
          <ErrorBoundary
            scopeLabel="Marks Distribution Curve"
            compact
            resetKeys={[resolvedId]}
          >
            <DistributionCurveCard
              buckets={activeHistogram.buckets}
              stepSize={data.histogram.stepSize}
              totalCandidates={activeHistogram.totalCandidates}
              userScore={activeScore}
              exactMeanScore={
                histCategory === "ALL" && histGender === "ALL"
                  ? averages.all.avg
                  : histCategory !== "ALL" && histGender === "ALL"
                    ? (data.categoryStats?.find(
                        (c) => c.category === histCategory,
                      )?.avgRawScore ?? null)
                    : histCategory === "ALL" && histGender !== "ALL"
                      ? (data.genderStats?.find((g) => g.gender === histGender)
                          ?.avgRawScore ?? null)
                      : null
              }
              exactOverallAtOrAbove={data.exactOverallAtOrAbove}
              exactOverallBelow={data.exactOverallBelow}
              exactOverallBand={data.exactOverallBand}
              cutoffBand={cutoffBand}
              userCategory={submission.verticalCategory}
              activeCategory={histCategory}
              activeGender={histGender}
              snapshotBuiltAt={data.snapshotBuiltAt}
              onCategoryChange={(cat: "ALL" | VerticalCategory) =>
                void setHistCategory(cat)
              }
              onGenderChange={(g) => void setHistGender(g)}
            />
          </ErrorBoundary>
        ) : (
          <section className="rounded-2xl border border-warning-border bg-warning-soft px-5 py-4 text-center text-xs text-warning-foreground">
            Distribution, subject, and shift charts are{" "}
            <strong>temporarily paused during peak traffic</strong> to keep
            scorecards fast. Your ranks and scores remain live.
          </section>
        )}

        {/* Row 5: Shift Difficulty (7) + Top Rankers (5) */}
        <div className="grid items-stretch gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            {data.flags?.chartsEnabled !== false ? (
              <ErrorBoundary
                scopeLabel="Shift Difficulty Analysis"
                compact
                resetKeys={[resolvedId]}
              >
                <ShiftDifficultyBentoCard
                  shifts={data.shifts}
                  userShiftKey={submission.shiftKey}
                  overallAvgRaw={averages.all.avg}
                  overallUnweightedShiftAvgRaw={
                    data.overallUnweightedShiftAvgRaw
                  }
                  eligibleShiftCount={data.eligibleShiftCount}
                  totalShiftCount={data.totalShiftCount}
                  minShiftSamplesForNorm={data.minShiftSamplesForNorm}
                  primaryFormulaMeta={data.primaryFormulaMeta}
                  categoryStats={data.categoryStats}
                  userCategory={submission.verticalCategory}
                  genderStats={data.genderStats}
                  userGender={submission.gender}
                />
              </ErrorBoundary>
            ) : (
              <section className="flex h-full items-center justify-center rounded-2xl border border-warning-border bg-warning-soft p-6 text-center text-xs text-warning-foreground">
                Shift analysis is paused during peak load.
              </section>
            )}
          </div>
          <div className="min-w-0 lg:col-span-5">
            {data.flags?.championsEnabled !== false ? (
              <ErrorBoundary
                scopeLabel="Top Rankers Board"
                compact
                resetKeys={[resolvedId]}
              >
                <TopRankersTable
                  rows={filteredRankers}
                  view={filters.view}
                  examSlug={examCycle.slug}
                  selfSubmissionId={submission.submissionId}
                  totalCount={data.topRankersTotal ?? filteredRankers.length}
                  currentUserRank={ranks.overall}
                  currentUserScore={activeScore}
                />
              </ErrorBoundary>
            ) : (
              <section className="flex h-full items-center justify-center rounded-2xl border border-warning-border bg-warning-soft p-6 text-center text-xs text-warning-foreground">
                Top Rankers board is paused during peak traffic.
              </section>
            )}
          </div>
        </div>

        {/* Row 6: Preserved Diagnostic & Interactive Tools */}
        <div className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
              Diagnostics, Objections &amp; Cut-Off Tools
            </h2>
            {submission.rankMetrics && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Tie-breaker:{" "}
                <strong className="font-mono text-foreground">
                  {submission.rankMetrics.decidingRule ?? "—"}
                </strong>{" "}
                (shared {submission.rankMetrics.sharedScoreRank ?? "—"} → final{" "}
                {submission.rankMetrics.tieBrokenRank ?? "—"})
              </span>
            )}
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-7">
              <ErrorBoundary
                scopeLabel="Cutoff Simulator"
                compact
                resetKeys={[resolvedId]}
              >
                <CutoffSimulator
                  candidateScore={activeScore}
                  catalog={vacancyCatalog}
                />
              </ErrorBoundary>
              <QuestionDiffTable rows={data.questionDiffs} />
            </div>

            <div className="min-w-0 space-y-4 lg:col-span-5">
              {/* High Objection Priority */}
              <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-warning" />
                    <h3 className="text-xs font-bold text-foreground">
                      High Objection Priority
                    </h3>
                  </div>
                  {examCycle.challengeFeeInr !== null && (
                    <Badge
                      variant="neutral"
                      className="text-[10px] tabular-nums"
                    >
                      Challenge Fee: ₹{examCycle.challengeFeeInr}
                    </Badge>
                  )}
                </div>

                <div className="space-y-2.5 p-3.5 text-xs sm:p-4">
                  {flaggedObjections.length === 0 ? (
                    <p className="py-2 text-center text-muted-foreground sm:py-4">
                      No questions currently meet the high-confidence objection
                      threshold for this shift.
                    </p>
                  ) : (
                    flaggedObjections.map((item) => (
                      <div
                        key={item.questionId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-border bg-warning-soft/70 p-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-foreground">
                              {item.questionId}
                            </span>
                            <Badge variant="warning">High Priority</Badge>
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                            <strong>{item.leadingRivalSharePct}%</strong> picked{" "}
                            <span className="font-mono">
                              {item.leadingRivalKey}
                            </span>{" "}
                            ({item.leadMultiple ?? "—"}× lead,{" "}
                            {item.topCohortAttempts} attempts)
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Real Broadcast-Driven Telegram Channel Card */}
              <section className="overflow-hidden rounded-2xl border border-info-border bg-surface shadow-xs">
                <div className="flex items-center justify-between gap-2 bg-info px-4 py-2.5 text-on-solid">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-[11px] font-extrabold text-info">
                      RP
                    </span>
                    <div>
                      <p className="flex items-center gap-1 text-xs font-extrabold">
                        RankPulse{" "}
                        <CheckCircle2 className="h-3.5 w-3.5 text-on-solid" />
                      </p>
                      <p className="text-[10px] text-on-solid/80">
                        Telegram channel
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-2.5 bg-info-soft/45 p-4">
                  {data.recentBroadcasts && data.recentBroadcasts.length > 0 ? (
                    data.recentBroadcasts.map((post) => (
                      <div
                        key={post.id}
                        className="rounded-xl rounded-tl-none border border-info-border bg-surface px-3 py-2 text-xs shadow-2xs"
                      >
                        <p className="font-bold text-foreground">
                          {post.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {post.body}
                        </p>
                        <p className="mt-1 text-right text-[9.5px] text-muted-foreground tabular-nums">
                          {new Date(post.publishedAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-info-border bg-surface px-3 py-2.5 text-xs text-muted-foreground">
                      Join{" "}
                      <strong className="text-foreground">{tgHandle}</strong>{" "}
                      for verified shift-wise analysis PDFs, cutoff updates, and
                      final answer-key alerts.
                    </div>
                  )}
                  <a
                    href={tgUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-info px-4 text-xs font-bold text-on-solid shadow-xs transition-opacity hover:opacity-90"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Join Channel
                  </a>
                </div>
              </section>
            </div>
          </div>
        </div>

        {/* Centered Floating What-If Score Simulator Modal */}
        <Dialog open={whatIfOpen} onOpenChange={setWhatIfOpen}>
          <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border bg-surface p-0 shadow-2xl">
            <DialogTitle className="sr-only">
              What-If Score Simulator
            </DialogTitle>
            <DialogDescription className="sr-only">
              Test skipping guesses or fixing silly mistakes without modifying
              your saved marks.
            </DialogDescription>
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <ErrorBoundary
                scopeLabel="What-If Score Simulator"
                compact
                resetKeys={[resolvedId]}
              >
                <WhatIfPanel
                  embedded
                  score={submission.score}
                  rightMarks={examCycle.markingScheme.rightMarks}
                  wrongMarks={examCycle.markingScheme.wrongMarks}
                  baseOverallRank={ranks.overall.rank}
                  totalCandidates={ranks.overall.total}
                  allBuckets={
                    data.histogram.byCategory?.ALL ?? data.histogram.buckets
                  }
                  stepSize={data.histogram.stepSize}
                />
              </ErrorBoundary>
            </motion.div>
          </DialogContent>
        </Dialog>

        {/* Compare with Friends Launcher Modal */}
        <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
          <DialogContent className="max-w-md">
            <DialogTitle className="flex items-center gap-2">
              <GitCompareArrows className="h-4 w-4 text-success" />
              Compare with Friends
            </DialogTitle>
            <DialogDescription>
              Paste a friend&apos;s privacy-safe RankPulse share link (or leave
              blank to open the comparison page with your link preloaded). You
              can compare up to 4 friends side by side.
            </DialogDescription>

            <div className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="friend-share-input" className="text-xs">
                  Friend&apos;s Share Link or Code
                </Label>
                <Input
                  id="friend-share-input"
                  placeholder="https://.../s/v1... (optional)"
                  value={friendInput}
                  onChange={(e) => setFriendInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleStartCompare();
                  }}
                />
              </div>

              {submission.shareToken && (
                <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
                  Your privacy-safe link (hides roll no., DOB &amp; venue) is
                  automatically included.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCompareOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={handleStartCompare}>
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  Open Comparison
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <QuickAuthModal
          open={authModalOpen}
          onOpenChange={setAuthModalOpen}
          nextPath={`/scorecard/${submission.submissionId}`}
          title="Sign in to view full scorecard"
          description="Sign in once with Google or email to unlock full details, final key updates, and edits."
        />

        <ClaimScorecardDialog
          open={claimModalOpen}
          onOpenChange={setClaimModalOpen}
          examCycleId={examCycle.id}
          examName={examCycle.name}
          lockExamCycle
          onClaimed={() => {
            void refetch();
          }}
        />
      </motion.div>
    </MotionConfig>
  );
}
