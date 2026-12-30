"use client";

import {
  type FinalKeyEntry,
  type FinalKeyImpactPreview,
  QUESTION_FLIP_STATES,
  type QuestionFlipState,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  MessageSquareWarning,
  PauseCircle,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { KeyEntriesEditor } from "@/components/admin/final-key/key-entries-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type AnswerKeyReleaseRow, adminApi } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const FLIP_LABELS: Record<
  QuestionFlipState,
  { label: string; tone: string; bar: string }
> = {
  WRONG_TO_RIGHT: {
    label: "Wrong → Right",
    tone: "text-success-foreground",
    bar: "bg-success",
  },
  RIGHT_TO_BONUS: {
    label: "Right → Bonus",
    tone: "text-warning-foreground",
    bar: "bg-warning",
  },
  WRONG_TO_DROPPED: {
    label: "Wrong → Dropped",
    tone: "text-info-foreground",
    bar: "bg-info",
  },
  RIGHT_TO_WRONG: {
    label: "Right → Wrong",
    tone: "text-danger-foreground",
    bar: "bg-danger",
  },
  UNATTEMPTED_TO_BONUS: {
    label: "Unattempted → Bonus",
    tone: "text-accent-text",
    bar: "bg-accent",
  },
};

function FinalKeyContent() {
  const { user, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [manualOpen, setManualOpen] = useState(false);
  const [stage, setStage] = useState<"REVISED" | "FINAL">("FINAL");
  const [chunkSize, setChunkSize] = useState(200);
  const [notes, setNotes] = useState("");
  const [entries, setEntries] = useState<FinalKeyEntry[]>([
    {
      shiftKey: "2026-09-10-S1",
      questionId: "Q101",
      officialKey: "B",
      transition: "RIGHT",
    },
  ]);
  const [preview, setPreview] = useState<FinalKeyImpactPreview | null>(null);
  const [confirmRescoreOpen, setConfirmRescoreOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] =
    useState<AnswerKeyReleaseRow | null>(null);

  const [quorumDraft, setQuorumDraft] = useState(2);
  const [maxFlipDraft, setMaxFlipDraft] = useState(15);

  const syncQuery = useQuery({
    queryKey: ["admin", "final-key", "sync-status", selectedCycleId],
    queryFn: () => adminApi.getFinalKeySyncStatus(selectedCycleId),
    enabled: Boolean(selectedCycleId),
    refetchInterval: 20_000,
  });

  const {
    data: releasesData,
    isError: isReleasesError,
    error: releasesError,
    isFetching: isReleasesFetching,
    refetch: refetchReleases,
  } = useQuery({
    queryKey: ["admin", "final-key", "releases", selectedCycleId],
    queryFn: () => adminApi.listFinalKeyReleases(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const {
    data: shiftsData,
    isError: isShiftsError,
    error: shiftsError,
    isFetching: isShiftsFetching,
    refetch: refetchShifts,
  } = useQuery({
    queryKey: ["admin", "exam-cycle-shifts", selectedCycleId],
    queryFn: () => adminApi.listCycleShifts(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  useEffect(() => {
    if (!syncQuery.data) return;
    setQuorumDraft(syncQuery.data.minQuorum);
    setMaxFlipDraft(syncQuery.data.maxFlipPct);
  }, [syncQuery.data]);

  const settingsMutation = useMutation({
    mutationFn: (payload: {
      autoRescoreEnabled?: boolean;
      autoRescoreMinQuorum?: number;
      autoRescoreMaxFlipPct?: number;
      reason: string;
    }) => adminApi.updateRuntimeSettings(payload),
    onSuccess: () => {
      toast.success("Auto-Sync settings saved and audited");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "sync-status", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "runtime-settings"],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const resolveAlertMutation = useMutation({
    mutationFn: ({
      alertId,
      action,
      officialKey,
      transition,
    }: {
      alertId: string;
      action: "APPLY" | "DISMISS";
      officialKey?: string;
      transition?: "RIGHT" | "BONUS" | "DROPPED";
    }) =>
      adminApi.resolveFinalKeyAlert(alertId, {
        action,
        officialKey,
        transition,
      }),
    onSuccess: (res) => {
      toast.success(
        res.status === "RESOLVED"
          ? "Alert resolved and shift re-scored"
          : "Alert dismissed",
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "sync-status", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "releases", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const previewMutation = useMutation({
    mutationFn: () => {
      if (entries.length === 0) {
        throw new Error("Add at least one answer-key revision entry.");
      }
      return adminApi.previewFinalKey({
        examCycleId: selectedCycleId,
        stage,
        entries,
        chunkSize,
        notes: notes || undefined,
      });
    },
    onSuccess: (res) => {
      setPreview(res);
      toast.success(
        `Preview ready: ${res.impactedSubmissions}/${res.totalCleanSubmissions} impacted`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rescoreMutation = useMutation({
    mutationFn: () =>
      adminApi.rescoreFinalKey({
        examCycleId: selectedCycleId,
        stage,
        entries,
        chunkSize,
        notes: notes || undefined,
      }),
    onSuccess: (res) => {
      setConfirmRescoreOpen(false);
      toast.success(
        `Published ${res.stage} key v${res.version} (${res.processedSubmissions} processed, ${res.questionDiffsWritten} diffs)`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "releases", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (releaseId: string) =>
      adminApi.rollbackFinalKey(selectedCycleId, releaseId),
    onSuccess: () => {
      setRollbackTarget(null);
      toast.success("Answer-key release rolled back");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "releases", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "final-key", "sync-status", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const sync = syncQuery.data;
  const openAlerts = sync?.openAlerts ?? [];
  const collectingQuorum = sync?.collectingQuorum ?? [];

  const activeRelease = releasesData?.releases.find(
    (r) => r.id === selectedCycle?.activeAnswerKeyReleaseId,
  );
  const previousRelease = releasesData?.releases.find(
    (r) =>
      r.id !== selectedCycle?.activeAnswerKeyReleaseId &&
      r.status === "PUBLISHED",
  );

  const avgDeltaNum = preview ? Number(preview.averageDelta) || 0 : 0;
  const maxFlipCount = preview
    ? Math.max(
        1,
        ...QUESTION_FLIP_STATES.map((s) => preview.flipCounts[s] ?? 0),
      )
    : 1;

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Final Key Auto-Sync & Monitor"
        description="Automatically updates marks when verified students check an updated official SSC/RRB final key. You only intervene on conflicts or anomalies."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={sync?.autoRescoreEnabled !== false ? "safe" : "warning"}
            >
              {sync?.autoRescoreEnabled !== false
                ? "Auto-Sync ON"
                : "Auto-Sync Paused"}
            </Badge>
            {activeRelease ? (
              <Badge variant="info">
                v{activeRelease.version} · {activeRelease.stage}
              </Badge>
            ) : (
              <Badge variant="neutral">Tentative Active</Badge>
            )}
          </div>
        }
        secondaryAction={
          <Button
            asChild
            size="sm"
            variant="outline"
            tooltip="Open crowdsourced wrong-question objection queue"
          >
            <Link href={`/admin/objections${cycleSuffix}`}>
              <MessageSquareWarning className="h-3.5 w-3.5" />
              Objections Queue
            </Link>
          </Button>
        }
        primaryAction={
          canPublish && sync ? (
            <Button
              size="sm"
              variant={sync.autoRescoreEnabled ? "outline" : "default"}
              disabled={settingsMutation.isPending}
              tooltip={
                sync.autoRescoreEnabled
                  ? "Stop automatic final-key consensus re-scoring immediately (logged in audit trail)"
                  : "Re-enable automatic final-key re-scoring when verified URLs agree"
              }
              onClick={() =>
                settingsMutation.mutate({
                  autoRescoreEnabled: !sync.autoRescoreEnabled,
                  reason: sync.autoRescoreEnabled
                    ? "Admin paused automatic final-key rescoring"
                    : "Admin resumed automatic final-key rescoring",
                })
              }
            >
              {sync.autoRescoreEnabled ? (
                <>
                  <PauseCircle className="h-3.5 w-3.5" />
                  Pause Auto-Sync
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Resume Auto-Sync
                </>
              )}
            </Button>
          ) : undefined
        }
      />

      {syncQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={syncQuery.error}
          isRetrying={syncQuery.isFetching}
          onRetry={() => void syncQuery.refetch()}
        />
      )}

      {/* Auto-Sync Safety Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">
                Automatic Consensus Guardrails
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Only verified server-fetched URLs vote (manual HTML uploads
                never trigger re-scoring). One vote per distinct roll number.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label
                htmlFor="sync-quorum"
                className="inline-flex items-center gap-1 text-[10px]"
              >
                Quorum (students)
                <HelpTooltip content="Number of distinct verified server-fetched students in a shift who must carry the same updated official answer before auto-rescore triggers." />
              </Label>
              <Input
                id="sync-quorum"
                type="number"
                min={1}
                max={20}
                disabled={!canPublish}
                className="h-8 w-24 font-mono text-xs tabular-nums"
                value={quorumDraft}
                onChange={(e) =>
                  setQuorumDraft(
                    Math.max(1, Math.min(20, Number(e.target.value) || 2)),
                  )
                }
              />
            </div>
            <div className="space-y-1">
              <Label
                htmlFor="sync-max-flip"
                className="inline-flex items-center gap-1 text-[10px]"
              >
                Max Flip Cap (%)
                <HelpTooltip content="Safety ceiling: if more than this % of a shift's questions flip at once, hold for manual admin review instead of auto-applying." />
              </Label>
              <Input
                id="sync-max-flip"
                type="number"
                min={1}
                max={100}
                disabled={!canPublish}
                className="h-8 w-24 font-mono text-xs tabular-nums"
                value={maxFlipDraft}
                onChange={(e) =>
                  setMaxFlipDraft(
                    Math.max(1, Math.min(100, Number(e.target.value) || 15)),
                  )
                }
              />
            </div>
            {canPublish && (
              <Button
                size="sm"
                className="h-8"
                disabled={
                  !sync ||
                  settingsMutation.isPending ||
                  (quorumDraft === sync.minQuorum &&
                    maxFlipDraft === sync.maxFlipPct)
                }
                onClick={() =>
                  settingsMutation.mutate({
                    autoRescoreMinQuorum: quorumDraft,
                    autoRescoreMaxFlipPct: maxFlipDraft,
                    reason: `Updated auto-sync guardrails (quorum=${quorumDraft}, maxFlipPct=${maxFlipDraft})`,
                  })
                }
              >
                Save Limits
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Exception Queue — Only Needs Admin When Problem Occurs */}
      <Card
        className={cn("p-4", openAlerts.length > 0 && "border-warning-border")}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {openAlerts.length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-warning" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-success" />
            )}
            <h2 className="text-sm font-semibold">
              {openAlerts.length > 0
                ? `Needs Admin Attention (${openAlerts.length})`
                : "No Problems — Running Automatically"}
            </h2>
          </div>
          <Badge variant={openAlerts.length > 0 ? "warning" : "safe"}>
            {openAlerts.length} Open Alert(s)
          </Badge>
        </div>

        {openAlerts.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
            All verified key checks agree cleanly. Conflicts or sudden mass
            flips (&gt;{sync?.maxFlipPct ?? 15}%) will pause auto-sync and
            appear here.
          </p>
        ) : (
          <div className="space-y-2.5">
            {openAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-soft p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        alert.alertType === "MASS_FLIP_HOLD"
                          ? "reach"
                          : "warning"
                      }
                    >
                      {alert.alertType === "MASS_FLIP_HOLD"
                        ? "Mass Flip Held"
                        : "Key Conflict"}
                    </Badge>
                    <span className="font-mono font-semibold">
                      {alert.shiftKey}
                      {alert.questionId ? ` · Q.${alert.questionId}` : ""}
                    </span>
                  </div>
                  {alert.alertType === "MASS_FLIP_HOLD" ? (
                    <p className="text-[11px] text-muted-foreground">
                      Detected{" "}
                      <strong>
                        {String(alert.detailsJson?.flipPct ?? "?")}%
                      </strong>{" "}
                      questions changed (limit{" "}
                      {String(alert.detailsJson?.maxFlipPct ?? 15)}%). Inspect
                      using Manual Override below before approving.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {alert.candidatesJson.map((opt) => (
                        <Button
                          key={`${opt.officialKey}:${opt.transition}`}
                          size="sm"
                          variant="outline"
                          disabled={
                            !canPublish || resolveAlertMutation.isPending
                          }
                          className="h-7 gap-1 font-mono text-[11px]"
                          onClick={() =>
                            resolveAlertMutation.mutate({
                              alertId: alert.id,
                              action: "APPLY",
                              officialKey: opt.officialKey,
                              transition: opt.transition,
                            })
                          }
                        >
                          Apply {opt.officialKey} ({opt.transition}) ·{" "}
                          {opt.voteCount} vote(s)
                        </Button>
                      ))}
                    </div>
                  )}
                </div>

                {canPublish && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={resolveAlertMutation.isPending}
                    onClick={() =>
                      resolveAlertMutation.mutate({
                        alertId: alert.id,
                        action: "DISMISS",
                      })
                    }
                  >
                    Dismiss
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Live Collecting Quorum Strip */}
      {collectingQuorum.length > 0 && (
        <Card className="p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold">
                Waiting for Quorum Confirmations
              </h2>
            </div>
            <Badge variant="info">{collectingQuorum.length} pending</Badge>
          </div>
          <div className="divide-y divide-border/70 rounded-lg border border-border">
            {collectingQuorum.map((q) => (
              <div
                key={`${q.shiftKey}:${q.questionId}:${q.officialKey}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <span className="font-mono">
                  {q.shiftKey} · <strong>Q.{q.questionId}</strong> →{" "}
                  <span className="font-bold">{q.officialKey}</span> (
                  {q.transition})
                </span>
                <Badge variant="neutral" className="tabular-nums">
                  {q.voteCount} / {q.requiredQuorum} verified students
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Release History (AUTO vs MANUAL + 1-click Rollback) */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              Answer-Key Release History
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Every automatic and manual key update stays versioned with 1-click
              rollback.
            </p>
          </div>
          <Badge variant="neutral" className="tabular-nums">
            {releasesData?.releases.length ?? 0} Release(s)
          </Badge>
        </div>

        {isReleasesError && (
          <QueryErrorState
            variant="inline"
            className="mb-3"
            error={releasesError}
            isRetrying={isReleasesFetching}
            onRetry={() => void refetchReleases()}
          />
        )}

        {(releasesData?.releases ?? []).length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            No revised or final answer-key updates applied yet for this cycle.
          </div>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border">
            {(releasesData?.releases ?? []).map((r) => {
              const isActive = selectedCycle?.activeAnswerKeyReleaseId === r.id;
              const isAuto =
                r.impactSummary?.triggerSource === "AUTO_STUDENT_SYNC";
              return (
                <div
                  key={r.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs",
                    isActive && "bg-success-soft/60",
                  )}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold">v{r.version}</span>
                      <Badge variant={isAuto ? "safe" : "info"}>
                        {isAuto ? "AUTO" : "MANUAL"}
                      </Badge>
                      <Badge variant="neutral">{r.stage}</Badge>
                      <Badge
                        variant={
                          r.status === "PUBLISHED"
                            ? "safe"
                            : r.status === "ROLLED_BACK"
                              ? "reach"
                              : "neutral"
                        }
                      >
                        {r.status}
                      </Badge>
                      {isActive && <Badge variant="safe">Active Pointer</Badge>}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {format(new Date(r.createdAt), "dd MMM yyyy, HH:mm")}
                      {typeof r.impactSummary?.notes === "string"
                        ? ` · ${r.impactSummary.notes}`
                        : r.notes
                          ? ` · ${r.notes}`
                          : ""}
                    </p>
                  </div>

                  {canPublish && r.status === "PUBLISHED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRollbackTarget(r)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rollback
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Collapsible Manual Override (Advanced) */}
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={() => setManualOpen((v) => !v)}
          className="flex w-full items-center justify-between bg-surface-muted/40 px-4 py-3 text-left text-xs font-semibold"
        >
          <span>Manual Override (Advanced — use only if needed)</span>
          {manualOpen ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        {manualOpen && (
          <div className="space-y-4 border-t border-border p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Release Stage</Label>
                <Select
                  value={stage}
                  onValueChange={(v) => setStage(v as "REVISED" | "FINAL")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="REVISED">REVISED (Interim)</SelectItem>
                    <SelectItem value="FINAL">FINAL (Official)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rescore-chunk" className="text-xs">
                  Batch Chunk Size (1–1000)
                </Label>
                <Input
                  id="rescore-chunk"
                  type="number"
                  min={1}
                  max={1000}
                  className="h-8 font-mono text-xs tabular-nums"
                  value={chunkSize}
                  onChange={(e) =>
                    setChunkSize(
                      Math.max(
                        1,
                        Math.min(1000, Number(e.target.value) || 200),
                      ),
                    )
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rescore-notes" className="text-xs">
                  Release Notes
                </Label>
                <Input
                  id="rescore-notes"
                  className="h-8 text-xs"
                  placeholder="e.g., Manual override from SSC PDF"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            {isShiftsError && (
              <QueryErrorState
                variant="inline"
                error={shiftsError}
                isRetrying={isShiftsFetching}
                onRetry={() => void refetchShifts()}
              />
            )}

            <KeyEntriesEditor
              entries={entries}
              onChange={(next) => {
                setEntries(next);
                setPreview(null);
              }}
              cycleShifts={shiftsData?.shifts ?? []}
            />

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={
                  !selectedCycleId ||
                  entries.length === 0 ||
                  previewMutation.isPending
                }
                onClick={() => previewMutation.mutate()}
              >
                <Eye className="h-3.5 w-3.5" />
                {previewMutation.isPending ? "Previewing..." : "Preview Impact"}
              </Button>
              {canPublish && (
                <Button
                  size="sm"
                  disabled={
                    !selectedCycleId || !preview || rescoreMutation.isPending
                  }
                  onClick={() => setConfirmRescoreOpen(true)}
                >
                  <Play className="h-3.5 w-3.5" />
                  Freeze &amp; Re-Score
                </Button>
              )}
            </div>

            {preview && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] text-muted-foreground">
                      Impacted
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums">
                      {preview.impactedSubmissions.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] text-muted-foreground">
                      Clean Pool
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums">
                      {preview.totalCleanSubmissions.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] text-muted-foreground">
                      Quarantined Excluded
                    </div>
                    <div className="mt-1 font-mono text-base font-bold text-warning tabular-nums">
                      {preview.quarantinedExcluded.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] text-muted-foreground">
                      Avg Δ Score
                    </div>
                    <div
                      className={cn(
                        "mt-1 font-mono text-base font-bold tabular-nums",
                        avgDeltaNum > 0
                          ? "text-success"
                          : avgDeltaNum < 0
                            ? "text-danger"
                            : "text-foreground",
                      )}
                    >
                      {avgDeltaNum > 0
                        ? `+${preview.averageDelta}`
                        : preview.averageDelta}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  {QUESTION_FLIP_STATES.map((state) => {
                    const count = preview.flipCounts[state] ?? 0;
                    const meta = FLIP_LABELS[state];
                    const pct = Math.round((count / maxFlipCount) * 100);
                    return (
                      <div
                        key={state}
                        className="grid items-center gap-3 sm:grid-cols-[180px_1fr_72px]"
                      >
                        <span className={cn("text-xs font-medium", meta.tone)}>
                          {meta.label}
                        </span>
                        <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={cn("h-full rounded-full", meta.bar)}
                            style={{
                              width: `${count > 0 ? Math.max(4, pct) : 0}%`,
                            }}
                          />
                        </div>
                        <span className="text-right font-mono text-xs font-semibold tabular-nums">
                          {count.toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Dialog open={confirmRescoreOpen} onOpenChange={setConfirmRescoreOpen}>
        <DialogContent>
          <DialogTitle>Confirm Manual Final-Key Re-Score</DialogTitle>
          <DialogDescription>
            Freezes tentative snapshots, writes idempotent{" "}
            <span className="font-mono">{stage}</span> score diffs across{" "}
            <strong>{preview?.impactedSubmissions ?? 0}</strong> impacted
            submission(s), and swaps the active release pointer.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirmRescoreOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={rescoreMutation.isPending}
              onClick={() => rescoreMutation.mutate()}
            >
              <ArrowRight className="h-3.5 w-3.5" />
              {rescoreMutation.isPending ? "Re-scoring..." : "Run Re-Score"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Rollback Answer-Key Release</DialogTitle>
          <DialogDescription>
            Mark release <strong>v{rollbackTarget?.version}</strong> as{" "}
            <span className="font-mono">ROLLED_BACK</span> and restore{" "}
            {previousRelease
              ? `published release v${previousRelease.version} (${previousRelease.stage})`
              : "the tentative baseline"}
            .
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRollbackTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rollbackMutation.isPending}
              onClick={() =>
                rollbackTarget && rollbackMutation.mutate(rollbackTarget.id)
              }
            >
              Confirm Rollback
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminFinalKeyPage() {
  return (
    <RequireAdminSection section="final-key">
      <FinalKeyContent />
    </RequireAdminSection>
  );
}
