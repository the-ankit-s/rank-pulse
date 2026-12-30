"use client";

import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  History,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  UserMinus,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminApi, type CandidateLookupRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";
import {
  formatFlipLabel,
  formatGenderLabel,
  formatHorizontalLabel,
  formatLanguageLabel,
  formatRegionLabel,
  formatScoreShort,
  formatShiftParts,
  formatSourceLabel,
  questionStatusBadgeVariant,
} from "./candidate-labels";

type QuestionFilter = "ALL" | "WRONG" | "UNATTEMPTED" | "FLIPPED" | "OBJECTION";

export interface CandidateInspectionDrawerProps {
  candidateId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  positionLabel: string | null;
  canEdit: boolean;
  canModerate: boolean;
  canUnclaim?: boolean;
  onEditProfile: (candidate: CandidateLookupRow) => void;
  onResetPasscode: (target: {
    id: string;
    rollNumber: string;
    candidateName: string;
  }) => void;
  onUnclaim?: (target: {
    id: string;
    rollNumber: string;
    candidateName: string;
    ownerEmail: string;
  }) => void;
  onToggleQuarantine: (target: {
    id: string;
    rollNumber: string;
    candidateName: string;
    isQuarantined: boolean;
  }) => void;
  onRescore: (id: string) => void;
  rescoring: boolean;
  onDelete: (target: {
    id: string;
    rollNumber: string;
    candidateName: string;
  }) => void;
}

function copyToClipboard(label: string, value: string) {
  if (!navigator.clipboard) {
    toast.error("Clipboard unavailable");
    return;
  }
  void navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copied`),
    () => toast.error("Failed to copy"),
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CandidateInspectionDrawer({
  candidateId,
  open,
  onOpenChange,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  positionLabel,
  canEdit,
  canModerate,
  canUnclaim = false,
  onEditProfile,
  onResetPasscode,
  onUnclaim,
  onToggleQuarantine,
  onRescore,
  rescoring,
  onDelete,
}: CandidateInspectionDrawerProps) {
  const [activeTab, setActiveTab] = useState("profile");
  const [qFilter, setQFilter] = useState<QuestionFilter>("ALL");
  const qScrollRef = useRef<HTMLDivElement>(null);

  const inspectQuery = useQuery({
    queryKey: ["admin", "candidates", "inspect", candidateId],
    queryFn: () => adminApi.inspectCandidate(candidateId ?? ""),
    enabled: Boolean(open && candidateId),
    staleTime: 15_000,
  });

  const detail = inspectQuery.data ?? null;
  const candidate = detail?.candidate ?? null;

  const previewQuery = useQuery({
    queryKey: ["admin", "candidates", "html-preview", candidateId],
    queryFn: () => adminApi.previewCandidateHtml(candidateId ?? ""),
    enabled: Boolean(
      open &&
        candidateId &&
        canModerate &&
        candidate?.hasHtmlCapture &&
        activeTab === "html",
    ),
    staleTime: 60_000,
    retry: false,
  });

  const questions = detail?.questions ?? [];
  const qCounts = useMemo(
    () => ({
      ALL: questions.length,
      WRONG: questions.filter((q) => q.status === "WRONG").length,
      UNATTEMPTED: questions.filter((q) => q.status === "UNATTEMPTED").length,
      FLIPPED: questions.filter((q) => Boolean(q.flipState)).length,
      OBJECTION: questions.filter((q) => Boolean(q.objectionDecision)).length,
    }),
    [questions],
  );

  const filteredQuestions = useMemo(() => {
    switch (qFilter) {
      case "WRONG":
        return questions.filter((q) => q.status === "WRONG");
      case "UNATTEMPTED":
        return questions.filter((q) => q.status === "UNATTEMPTED");
      case "FLIPPED":
        return questions.filter((q) => Boolean(q.flipState));
      case "OBJECTION":
        return questions.filter((q) => Boolean(q.objectionDecision));
      default:
        return questions;
    }
  }, [questions, qFilter]);

  const qVirtualizer = useVirtualizer({
    count: filteredQuestions.length,
    getScrollElement: () => qScrollRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  const shiftParts = candidate ? formatShiftParts(candidate.shiftKey) : null;
  const publicUrl = candidate
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/scorecard/${candidate.id}`
    : "";

  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={candidate?.candidateName ?? "Candidate Inspection"}
      description={
        candidate && shiftParts
          ? `Roll ${candidate.rollNumber} · ${shiftParts.date}${shiftParts.time ? ` (${shiftParts.time})` : ""}`
          : "Loading candidate dossier..."
      }
      badge={
        candidate ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={candidate.isQuarantined ? "warning" : "safe"}>
              {candidate.isQuarantined ? "Quarantined" : "Active"}
            </Badge>
            {candidate.hasPasscode && (
              <Badge variant="info" className="text-[10px]">
                <KeyRound className="h-2.5 w-2.5" />
                Passcode Set
              </Badge>
            )}
            {positionLabel && (
              <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                {positionLabel}
              </span>
            )}
          </div>
        ) : undefined
      }
      widthClassName="max-w-4xl"
      footer={
        candidate ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={!hasPrev}
                onClick={onPrev}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!hasNext}
                onClick={onNext}
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="outline" asChild>
                <Link href={`/scorecard/${candidate.id}`} target="_blank">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Public Scorecard
                </Link>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => copyToClipboard("Scorecard link", publicUrl)}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {inspectQuery.isLoading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Loading 360° candidate dossier...
        </div>
      ) : inspectQuery.isError ? (
        <div className="flex h-52 flex-col items-center justify-center gap-2 text-xs text-danger">
          <AlertTriangle className="h-5 w-5" />
          <p>{extractApiError(inspectQuery.error).message}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void inspectQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : detail && candidate ? (
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="text-xs"
        >
          <TabsList className="w-full flex-wrap justify-start">
            <TabsTrigger value="profile">Profile & Actions</TabsTrigger>
            <TabsTrigger value="scores">Scores & Diff</TabsTrigger>
            <TabsTrigger value="questions">
              Questions ({questions.length})
            </TabsTrigger>
            <TabsTrigger value="html" className="gap-1">
              <Eye className="h-3 w-3" />
              Original HTML
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1">
              <History className="h-3 w-3" />
              Audit History ({detail.auditLogs.length})
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Profile & Actions */}
          <TabsContent value="profile" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-muted/40 p-3">
              {canEdit && (
                <Button
                  size="sm"
                  onClick={() =>
                    onEditProfile({
                      ...candidate,
                      dob: candidate.dob,
                      examDate: candidate.examDate,
                    })
                  }
                >
                  <Tag className="h-3.5 w-3.5" />
                  Edit Profile / Tags
                </Button>
              )}
              {canEdit && candidate.hasPasscode && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onResetPasscode({
                      id: candidate.id,
                      rollNumber: candidate.rollNumber,
                      candidateName: candidate.candidateName,
                    })
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Reset Passcode
                </Button>
              )}
              {canModerate && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onToggleQuarantine({
                        id: candidate.id,
                        rollNumber: candidate.rollNumber,
                        candidateName: candidate.candidateName,
                        isQuarantined: candidate.isQuarantined,
                      })
                    }
                  >
                    {candidate.isQuarantined ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-success" />
                        Restore to Active
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                        Move to Quarantine
                      </>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={rescoring}
                    onClick={() => onRescore(candidate.id)}
                  >
                    {rescoring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Re-Score
                  </Button>
                </>
              )}
              {canEdit && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-danger hover:text-danger-foreground"
                  onClick={() =>
                    onDelete({
                      id: candidate.id,
                      rollNumber: candidate.rollNumber,
                      candidateName: candidate.candidateName,
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <UserCheck className="h-3.5 w-3.5 text-accent" />
                  Account Owner
                </h3>
                {candidate.owner ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                    >
                      <Link
                        href={`/admin/users?selected=${encodeURIComponent(candidate.owner.id)}`}
                      >
                        Open User
                      </Link>
                    </Button>
                    {canUnclaim && onUnclaim && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] text-warning-foreground hover:border-warning"
                        onClick={() =>
                          onUnclaim({
                            id: candidate.id,
                            rollNumber: candidate.rollNumber,
                            candidateName: candidate.candidateName,
                            ownerEmail: candidate.owner?.email ?? "",
                          })
                        }
                      >
                        <UserMinus className="h-3 w-3" />
                        Unclaim
                      </Button>
                    )}
                  </div>
                ) : (
                  <Badge variant="neutral" className="text-[10px]">
                    Unclaimed Guest
                  </Badge>
                )}
              </div>
              {candidate.owner ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    {candidate.owner.name}
                  </span>
                  <span className="text-muted-foreground">
                    {candidate.owner.email}
                  </span>
                  <Badge variant="info" className="text-[10px]">
                    {candidate.owner.role}
                  </Badge>
                  {candidate.owner.providers.map((p) => (
                    <Badge
                      key={p}
                      variant="neutral"
                      className="text-[10px] capitalize"
                    >
                      {p === "credential" ? "Email" : p}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  No registered student account has claimed this scorecard yet.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-4">
              <h3 className="mb-3 text-xs font-semibold">
                Complete Unstripped Candidate Metadata
              </h3>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Candidate Name
                  </dt>
                  <dd className="mt-0.5 font-medium">
                    {candidate.candidateName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Roll Number
                  </dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 font-mono font-medium">
                    {candidate.rollNumber}
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Copy roll number"
                      onClick={() =>
                        copyToClipboard("Roll number", candidate.rollNumber)
                      }
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Date of Birth
                  </dt>
                  <dd className="mt-0.5 tabular-nums">
                    {candidate.dob
                      ? format(new Date(candidate.dob), "dd MMM yyyy")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Exam Date / Shift Time
                  </dt>
                  <dd className="mt-0.5">
                    {candidate.examDate
                      ? format(new Date(candidate.examDate), "dd MMM yyyy")
                      : "—"}{" "}
                    {candidate.examTime ? `· ${candidate.examTime}` : ""}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Venue / Centre
                  </dt>
                  <dd className="mt-0.5">{candidate.venue ?? "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Exam / Subject
                  </dt>
                  <dd className="mt-0.5">{candidate.examSubject ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Category & Horizontal Tag
                  </dt>
                  <dd className="mt-0.5">
                    {candidate.verticalCategory}
                    {formatHorizontalLabel(candidate.horizontalCategory)
                      ? ` · ${formatHorizontalLabel(candidate.horizontalCategory)}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Gender / State or RRB Zone / Language
                  </dt>
                  <dd className="mt-0.5">
                    {[
                      formatGenderLabel(candidate.gender) ?? "Not specified",
                      formatRegionLabel(candidate.regionCode),
                      formatLanguageLabel(candidate.paperLanguage),
                    ].join(" · ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Source & Submitted
                  </dt>
                  <dd className="mt-0.5">
                    {formatSourceLabel(candidate.sourceType)} ·{" "}
                    {format(
                      new Date(candidate.createdAt),
                      "dd MMM yyyy, HH:mm",
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground uppercase">
                    Matched Parser Profile
                  </dt>
                  <dd className="mt-0.5 font-mono">
                    {detail.parserProfile
                      ? `v${detail.parserProfile.version} · ${detail.parserProfile.variantKey} (${detail.parserProfile.strategyType})`
                      : "—"}
                  </dd>
                </div>
                {candidate.sourceUrl && (
                  <div className="sm:col-span-2">
                    <dt className="text-[10px] text-muted-foreground uppercase">
                      Original Source URL
                    </dt>
                    <dd className="mt-0.5 break-all">
                      <a
                        href={candidate.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {candidate.sourceUrl}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="rounded-xl border border-border bg-background p-4">
              <h3 className="mb-2 text-xs font-semibold">
                Extra Exam Fields (CCAA, NAC %, etc.)
              </h3>
              {Object.keys(candidate.extraFields ?? {}).length === 0 ? (
                <p className="text-muted-foreground">No extra fields stored.</p>
              ) : (
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {Object.entries(candidate.extraFields).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-[10px] text-muted-foreground uppercase">
                        {k}
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        {typeof v === "boolean"
                          ? v
                            ? "Yes"
                            : "No"
                          : String(v ?? "—")}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </TabsContent>

          {/* Tab 2: Scores & Diff */}
          <TabsContent value="scores" className="mt-4 space-y-4">
            {detail.latestSnapshot ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-background p-3">
                    <p className="text-[10px] text-muted-foreground uppercase">
                      Raw Score
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatScoreShort(detail.latestSnapshot.rawScore)}
                    </p>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      {detail.latestSnapshot.rightCount}R ·{" "}
                      {detail.latestSnapshot.wrongCount}W ·{" "}
                      {detail.latestSnapshot.unattemptedCount}U
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background p-3">
                    <p className="text-[10px] text-muted-foreground uppercase">
                      Normalized Score
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatScoreShort(detail.latestSnapshot.normalizedScore)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Stage: {detail.latestSnapshot.snapshotStage}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background p-3">
                    <p className="text-[10px] text-muted-foreground uppercase">
                      Accuracy
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatScoreShort(detail.latestSnapshot.accuracyPct)}%
                    </p>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      {detail.latestSnapshot.attemptedCount} attempted
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background p-3">
                    <p className="text-[10px] text-muted-foreground uppercase">
                      Bonus Marks
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatScoreShort(detail.latestSnapshot.bonusMarks)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {detail.latestSnapshot.bonusIncludedInTotal
                        ? "Included in total"
                        : "Excluded from total"}
                    </p>
                  </div>
                </div>

                {detail.finalDiff !== null && (
                  <div className="flex items-center justify-between rounded-xl border border-warning-border bg-warning-soft px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold">
                        Tentative-to-Final Score Diff
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Tentative{" "}
                        {formatScoreShort(detail.tentativeSnapshot?.rawScore)} →
                        Latest{" "}
                        {formatScoreShort(detail.latestSnapshot.rawScore)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        detail.finalDiff.startsWith("-")
                          ? "reach"
                          : detail.finalDiff === "0.00000"
                            ? "neutral"
                            : "safe"
                      }
                      className="font-mono text-sm tabular-nums"
                    >
                      {detail.finalDiff.startsWith("-") ? "" : "+"}
                      {formatScoreShort(detail.finalDiff)}
                    </Badge>
                  </div>
                )}

                <div className="overflow-x-auto rounded-xl border border-border bg-background">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-surface-muted/50 text-[10px] text-muted-foreground uppercase">
                      <tr>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2 text-right">Att.</th>
                        <th className="px-3 py-2 text-right">Right</th>
                        <th className="px-3 py-2 text-right">Wrong</th>
                        <th className="px-3 py-2 text-right">Unatt.</th>
                        <th className="px-3 py-2 text-right">Bonus</th>
                        <th className="px-3 py-2 text-right">Marks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 tabular-nums">
                      {detail.latestSnapshot.subjectBreakdown.map((sub) => {
                        const acc =
                          sub.attempted > 0
                            ? Math.round((sub.right / sub.attempted) * 100)
                            : 0;
                        return (
                          <tr key={sub.subject}>
                            <td className="px-3 py-2.5">
                              <div className="font-medium">{sub.subject}</div>
                              <div className="mt-1 flex items-center gap-2">
                                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-muted">
                                  <div
                                    className="h-full rounded-full bg-success"
                                    style={{ width: `${acc}%` }}
                                  />
                                </div>
                                <span className="text-[10px] text-muted-foreground">
                                  {acc}%
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {sub.attempted}
                            </td>
                            <td className="px-3 py-2.5 text-right text-success">
                              {sub.right}
                            </td>
                            <td className="px-3 py-2.5 text-right text-danger">
                              {sub.wrong}
                            </td>
                            <td className="px-3 py-2.5 text-right text-muted-foreground">
                              {sub.unattempted}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {sub.bonus}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold">
                              {formatScoreShort(sub.marks)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {detail.latestSnapshot.rankMetrics && (
                  <div className="rounded-xl border border-border bg-background p-4">
                    <h4 className="mb-2 text-xs font-semibold">
                      Stored Rank & Projection Context
                    </h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Uploaded Rank
                        </p>
                        <p className="font-semibold">
                          {detail.latestSnapshot.rankMetrics.uploadedRank ??
                            "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Projected Range
                        </p>
                        <p className="font-semibold">
                          {detail.latestSnapshot.rankMetrics
                            .projectedOverallRankMin &&
                          detail.latestSnapshot.rankMetrics
                            .projectedOverallRankMax
                            ? `${detail.latestSnapshot.rankMetrics.projectedOverallRankMin}–${detail.latestSnapshot.rankMetrics.projectedOverallRankMax}`
                            : "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Tie-Broken Rank
                        </p>
                        <p className="font-semibold">
                          {detail.latestSnapshot.rankMetrics.tieBrokenRank ??
                            "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Deciding Rule
                        </p>
                        <p className="font-medium">
                          {detail.latestSnapshot.rankMetrics.decidingRule ??
                            "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border bg-background p-4">
                  <h4 className="mb-2 text-xs font-semibold">
                    Snapshot Version History ({detail.snapshots.length})
                  </h4>
                  <div className="space-y-2">
                    {detail.snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-xs tabular-nums"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">
                            v{snap.version}
                          </span>
                          <Badge variant="neutral">{snap.snapshotStage}</Badge>
                          <span className="text-muted-foreground">
                            {format(
                              new Date(snap.createdAt),
                              "dd MMM yyyy, HH:mm",
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono">
                          <span className="font-semibold">
                            {formatScoreShort(snap.rawScore)}
                          </span>
                          {snap.scoreDiffFromPrevious && (
                            <Badge
                              variant={
                                snap.scoreDiffFromPrevious.startsWith("-")
                                  ? "reach"
                                  : snap.scoreDiffFromPrevious === "0.00000"
                                    ? "neutral"
                                    : "safe"
                              }
                            >
                              {snap.scoreDiffFromPrevious.startsWith("-")
                                ? ""
                                : "+"}
                              {formatScoreShort(snap.scoreDiffFromPrevious)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                No score snapshot recorded yet for this submission.
              </div>
            )}
          </TabsContent>

          {/* Tab 3: Questions (Virtualized) */}
          <TabsContent value="questions" className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  "ALL",
                  "WRONG",
                  "UNATTEMPTED",
                  "FLIPPED",
                  "OBJECTION",
                ] as QuestionFilter[]
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setQFilter(chip)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    qFilter === chip
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted",
                  )}
                >
                  <span>
                    {chip === "ALL"
                      ? "All"
                      : chip === "WRONG"
                        ? "Wrong"
                        : chip === "UNATTEMPTED"
                          ? "Unattempted"
                          : chip === "FLIPPED"
                            ? "Flipped"
                            : "Objection"}
                  </span>
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">
                    {qCounts[chip]}
                  </span>
                </button>
              ))}
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-background">
              <div className="grid grid-cols-[75px_95px_90px_90px_95px_1fr] items-center gap-2 border-b border-border bg-surface-muted/50 px-3 py-2 text-[10px] font-semibold text-muted-foreground uppercase">
                <span>Q#</span>
                <span>Subject</span>
                <span>Chosen</span>
                <span>Key</span>
                <span>Status</span>
                <span>Diff / Objection</span>
              </div>
              {filteredQuestions.length === 0 ? (
                <div className="flex h-36 items-center justify-center text-muted-foreground">
                  No questions match this filter.
                </div>
              ) : (
                <div
                  ref={qScrollRef}
                  className="h-[440px] overflow-y-auto [scrollbar-gutter:stable]"
                >
                  <div
                    style={{
                      height: `${qVirtualizer.getTotalSize()}px`,
                      position: "relative",
                    }}
                  >
                    {qVirtualizer.getVirtualItems().map((vr) => {
                      const q = filteredQuestions[vr.index];
                      if (!q) return null;
                      return (
                        <div
                          key={`${q.questionId}-${vr.index}`}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            height: `${vr.size}px`,
                            transform: `translateY(${vr.start}px)`,
                          }}
                          className="grid grid-cols-[75px_95px_90px_90px_95px_1fr] items-center gap-2 border-b border-border/50 px-3 text-[11px]"
                        >
                          <span className="truncate font-mono font-semibold">
                            {q.questionId}
                          </span>
                          <span className="truncate text-muted-foreground">
                            {q.normalizedSubject}
                          </span>
                          <span className="truncate font-mono">
                            {q.chosenOption ?? "—"}
                          </span>
                          <span className="truncate font-mono">
                            {q.officialKey ?? "—"}
                          </span>
                          <div>
                            <Badge
                              variant={questionStatusBadgeVariant(q.status)}
                              className="text-[10px]"
                            >
                              {q.status}
                            </Badge>
                          </div>
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            {q.flipState && (
                              <Badge
                                variant="borderline"
                                className="text-[10px]"
                              >
                                {formatFlipLabel(q.flipState)}
                                {q.scoreDelta
                                  ? ` (${formatScoreShort(q.scoreDelta)})`
                                  : ""}
                              </Badge>
                            )}
                            {q.objectionDecision &&
                              (() => {
                                const badge = (
                                  <Badge
                                    variant={
                                      q.objectionDecision === "VERIFIED"
                                        ? "safe"
                                        : q.objectionDecision === "DISMISSED"
                                          ? "neutral"
                                          : "warning"
                                    }
                                    className="text-[10px]"
                                  >
                                    Objection: {q.objectionDecision}
                                  </Badge>
                                );
                                return q.objectionNote ? (
                                  <ActionTooltip content={q.objectionNote}>
                                    {badge}
                                  </ActionTooltip>
                                ) : (
                                  badge
                                );
                              })()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          {/* Tab 4: Original HTML */}
          <TabsContent value="html" className="mt-4 space-y-3">
            {!canModerate ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                Viewing or downloading raw candidate HTML requires Key Moderator
                or Super Admin permission.
              </div>
            ) : !candidate.hasHtmlCapture ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                No original `.html` file capture is stored for this submission.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    {previewQuery.data && (
                      <span className="tabular-nums">
                        {formatBytes(previewQuery.data.byteLength)}
                      </span>
                    )}
                    <Badge variant="safe" className="text-[10px]">
                      Scripts disabled (sandboxed)
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" asChild>
                      <Link
                        href={
                          candidate.linkedQuarantineId
                            ? `/admin/parser?cycle=${candidate.examCycleId}&capture=${candidate.linkedQuarantineId}`
                            : `/admin/parser?cycle=${candidate.examCycleId}&candidate=${candidate.id}`
                        }
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        Open in Parser Sandbox
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await adminApi.downloadCandidateHtml(
                            candidate.id,
                            candidate.rollNumber,
                          );
                          toast.success("Downloaded original unstripped .html");
                        } catch (err) {
                          toast.error(extractApiError(err).message);
                        }
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Original .html
                    </Button>
                  </div>
                </div>

                {previewQuery.isLoading ? (
                  <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface-muted/30 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-accent" />
                    Loading sanitized HTML preview...
                  </div>
                ) : previewQuery.isError ? (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-xl border border-danger-border bg-danger-soft text-danger-foreground">
                    <p>{extractApiError(previewQuery.error).message}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void previewQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : previewQuery.data ? (
                  <iframe
                    title="Sandboxed candidate response sheet preview"
                    srcDoc={previewQuery.data.html}
                    sandbox=""
                    referrerPolicy="no-referrer"
                    className="h-[500px] w-full rounded-xl border border-border bg-[Canvas] shadow-inner [color-scheme:light]"
                  />
                ) : null}
              </>
            )}
          </TabsContent>

          {/* Tab 5: Audit History */}
          <TabsContent value="audit" className="mt-4 space-y-2.5">
            {detail.auditLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                No admin mutations recorded on this submission yet.
              </div>
            ) : (
              detail.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-border bg-background p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="info" className="text-[10px]">
                        {log.actorRole}
                      </Badge>
                      <span className="font-mono text-xs font-semibold">
                        {log.action}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {format(new Date(log.createdAt), "dd MMM yyyy, HH:mm:ss")}{" "}
                      (
                      {formatDistanceToNow(new Date(log.createdAt), {
                        addSuffix: true,
                      })}
                      )
                    </span>
                  </div>
                  {(log.beforeJson || log.afterJson) && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {log.beforeJson && (
                        <pre className="max-h-32 overflow-auto rounded-lg border border-border bg-surface-muted/40 p-2 font-mono text-[10px]">
                          {JSON.stringify(log.beforeJson, null, 2)}
                        </pre>
                      )}
                      {log.afterJson && (
                        <pre className="max-h-32 overflow-auto rounded-lg border border-border bg-surface-muted/40 p-2 font-mono text-[10px]">
                          {JSON.stringify(log.afterJson, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      ) : null}
    </DetailDrawer>
  );
}
