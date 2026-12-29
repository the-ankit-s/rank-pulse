"use client";

import type {
  QuarantineDecisionReasonCode,
  QuarantineDuplicateResolution,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileWarning,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type QuarantineRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";
import {
  DISMISS_REASON_PRESETS,
  extractQuarantineDisplay,
  formatGenderLabel,
  formatHorizontalLabel,
  formatLanguageLabel,
  formatRegionLabel,
  QUARANTINE_REASON_META,
  QUARANTINE_STATUS_META,
} from "./quarantine-labels";

export interface QuarantineReviewDrawerProps {
  row: QuarantineRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  positionLabel: string | null;
  retrying: boolean;
  submitting: boolean;
  onRetryParse: (row: QuarantineRow) => void;
  onDecision: (payload: {
    row: QuarantineRow;
    action: "APPROVE" | "REJECT" | "DISMISS" | "ESCALATE";
    decisionReasonCode?: QuarantineDecisionReasonCode;
    duplicateResolution?: QuarantineDuplicateResolution;
    note?: string;
  }) => void;
}

function copyText(label: string, text: string) {
  if (!navigator.clipboard) {
    toast.error("Clipboard unavailable");
    return;
  }
  void navigator.clipboard.writeText(text).then(
    () => toast.success(`${label} copied`),
    () => toast.error("Failed to copy"),
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function QuarantineReviewDrawer({
  row,
  open,
  onOpenChange,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  positionLabel,
  retrying,
  submitting,
  onRetryParse,
  onDecision,
}: QuarantineReviewDrawerProps) {
  const [activeTab, setActiveTab] = useState("summary");
  const [techOpen, setTechOpen] = useState(false);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissCode, setDismissCode] = useState<QuarantineDecisionReasonCode>(
    "WRONG_FILE_UPLOADED",
  );
  const [dismissNote, setDismissNote] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [approveOpen, setApproveOpen] = useState(false);

  const info = row ? extractQuarantineDisplay(row) : null;
  const reasonMeta = row ? QUARANTINE_REASON_META[row.reason] : null;
  const statusMeta = row ? QUARANTINE_STATUS_META[row.status] : null;
  const isDuplicate = row?.reason === "CONFLICTING_DUPLICATE_ROLL";

  const previewQuery = useQuery({
    queryKey: ["admin", "quarantine", "html-preview", row?.id],
    queryFn: () => adminApi.previewQuarantineHtml(row?.id ?? ""),
    enabled: Boolean(
      open && row?.id && row.rawHtmlStorageKey && activeTab === "preview",
    ),
    staleTime: 60_000,
    retry: false,
  });

  if (!row || !info || !reasonMeta || !statusMeta) {
    return (
      <DetailDrawer
        open={false}
        onOpenChange={onOpenChange}
        title="Quarantine Review"
        widthClassName="max-w-3xl"
      >
        <div />
      </DetailDrawer>
    );
  }

  const bannerClasses =
    reasonMeta.bannerTone === "danger"
      ? "border-danger-border bg-danger-soft text-danger-foreground"
      : reasonMeta.bannerTone === "info"
        ? "border-info-border bg-info-soft text-info-foreground"
        : "border-warning-border bg-warning-soft text-warning-foreground";

  const BannerIcon =
    reasonMeta.bannerTone === "danger"
      ? ShieldAlert
      : reasonMeta.bannerTone === "info"
        ? GitCompareArrows
        : FileWarning;

  const existingSub = row.existingSubmission ?? null;
  const diffScore =
    existingSub?.rawScore &&
    info.flaggedUpload.rawScore &&
    existingSub.rawScore !== info.flaggedUpload.rawScore;
  const diffShift =
    existingSub?.shiftKey &&
    info.flaggedUpload.shiftKey &&
    existingSub.shiftKey !== info.flaggedUpload.shiftKey;

  return (
    <DetailDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setDismissOpen(false);
          setApproveOpen(false);
        }
        onOpenChange(next);
      }}
      title={info.drawerTitle}
      description={`Flagged ${format(new Date(row.createdAt), "dd MMM yyyy, HH:mm")} (${formatDistanceToNow(new Date(row.createdAt), { addSuffix: true })})`}
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
          {positionLabel && (
            <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
              {positionLabel}
            </span>
          )}
        </div>
      }
      widthClassName="max-w-3xl"
      footer={
        <div className="flex w-full flex-col gap-3">
          {dismissOpen && (
            <div className="rounded-lg border border-border bg-background p-3 text-xs">
              <p className="font-semibold text-foreground">
                Pick a reason to dismiss this item:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DISMISS_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => setDismissCode(preset.code)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      dismissCode === preset.code
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-surface text-foreground hover:bg-surface-muted",
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <Textarea
                className="mt-2 min-h-[60px] text-xs"
                placeholder="Optional note for the audit log..."
                value={dismissNote}
                onChange={(e) => setDismissNote(e.target.value)}
              />
              <div className="mt-2 flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDismissOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    onDecision({
                      row,
                      action: "DISMISS",
                      decisionReasonCode: dismissCode,
                      note: dismissNote.trim() || undefined,
                    });
                    setDismissOpen(false);
                    setDismissNote("");
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Confirm Dismiss
                </Button>
              </div>
            </div>
          )}

          {approveOpen && row.submissionId && (
            <div className="rounded-lg border border-success-border bg-success-soft p-3 text-xs">
              <p className="font-semibold text-success-foreground">
                Approve & move scorecard into live rankings?
              </p>
              <Textarea
                className="mt-2 min-h-[56px] bg-background text-xs"
                placeholder="Optional verification note (audited)..."
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
              />
              <div className="mt-2 flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setApproveOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={submitting}
                  onClick={() => {
                    onDecision({
                      row,
                      action: "APPROVE",
                      decisionReasonCode: "VERIFIED_VALID",
                      note: approveNote.trim() || undefined,
                    });
                    setApproveOpen(false);
                    setApproveNote("");
                  }}
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm Approve
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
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
              {row.rawHtmlStorageKey && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await adminApi.downloadFailedCaptureHtml(row.id);
                      toast.success("Downloaded original unstripped HTML");
                    } catch (err) {
                      toast.error(extractApiError(err).message);
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Original HTML
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {row.rawHtmlStorageKey && (
                <Button size="sm" variant="outline" asChild>
                  <Link
                    href={`/admin/parser?cycle=${row.examCycleId}&capture=${row.id}`}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Open in Parser Sandbox
                  </Link>
                </Button>
              )}
              {row.status === "PENDING" && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={submitting}
                  onClick={() =>
                    onDecision({
                      row,
                      action: "ESCALATE",
                      decisionReasonCode: "ESCALATED_ENGINEERING",
                      note: "Escalated for engineering investigation",
                    })
                  }
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Escalate
                </Button>
              )}
              {info.isUnresolved && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setApproveOpen(false);
                    setDismissOpen((v) => !v);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Dismiss
                </Button>
              )}
              {row.rawHtmlStorageKey && !row.submissionId && (
                <Button
                  size="sm"
                  disabled={retrying}
                  onClick={() => onRetryParse(row)}
                >
                  {retrying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Retry Reading File
                </Button>
              )}
              {row.submissionId && info.isUnresolved && (
                <Button
                  size="sm"
                  disabled={submitting}
                  onClick={() => {
                    setDismissOpen(false);
                    setApproveOpen((v) => !v);
                  }}
                >
                  <Check className="h-3.5 w-3.5" />
                  Approve & Unquarantine
                </Button>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Plain-English Diagnosis Banner */}
        <div className={cn("rounded-xl border p-3.5", bannerClasses)}>
          <div className="flex items-start gap-2.5">
            <BannerIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold">{info.diagnosisDetail}</p>
              {info.failedFieldLabels.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {info.failedFieldLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-md bg-background/80 px-2 py-0.5 text-[11px] font-medium"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              )}
              <p className="pt-1 text-[11px] leading-relaxed opacity-90">
                <span className="font-semibold">What to check:</span>{" "}
                {reasonMeta.whatToCheck}
              </p>
              {info.lastRetryError && info.lastRetryAt && (
                <p className="pt-1 text-[11px] font-medium opacity-95">
                  Last retry (
                  {formatDistanceToNow(new Date(info.lastRetryAt), {
                    addSuffix: true,
                  })}
                  ): {info.lastRetryError}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Guided Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full justify-start">
            <TabsTrigger value="summary">Student & Upload</TabsTrigger>
            <TabsTrigger value="preview" className="gap-1.5">
              <Eye className="h-3.5 w-3.5" />
              Visual HTML Preview
            </TabsTrigger>
            {isDuplicate && (
              <TabsTrigger value="compare" className="gap-1.5">
                <GitCompareArrows className="h-3.5 w-3.5" />
                Compare Duplicate
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="summary" className="mt-3 space-y-4">
            {row.resolutionNote && (
              <div className="rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                  Moderator Resolution Note
                </p>
                <p className="mt-0.5 text-xs text-foreground">
                  {row.resolutionNote}
                </p>
                {row.reviewedAt && (
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Updated{" "}
                    {format(new Date(row.reviewedAt), "dd MMM yyyy, HH:mm")}
                  </p>
                )}
              </div>
            )}

            <div className="rounded-xl border border-border bg-background p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-foreground">
                  Student & Upload Details
                </h3>
                <Badge variant="info">{info.sourceLabel}</Badge>
              </div>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                {info.studentDetails.map((field) => (
                  <div key={field.label} className="min-w-0">
                    <dt className="text-[10px] font-medium text-muted-foreground uppercase">
                      {field.label}
                    </dt>
                    <dd
                      className={cn(
                        "mt-0.5 break-words text-xs font-medium text-foreground",
                        field.mono && "font-mono tabular-nums",
                      )}
                    >
                      {field.label === "Source Link" ? (
                        <a
                          href={field.value}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 break-all text-accent hover:underline"
                        >
                          {field.value}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        field.value
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </TabsContent>

          <TabsContent value="preview" className="mt-3 space-y-2.5">
            {!row.rawHtmlStorageKey ? (
              <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted/30 px-6 text-center text-xs text-muted-foreground">
                No original HTML file was attached to this quarantine record.
              </div>
            ) : previewQuery.isLoading ? (
              <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface-muted/30 text-xs text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
                Loading safe read-only preview...
              </div>
            ) : previewQuery.isError ? (
              <div className="flex h-52 flex-col items-center justify-center gap-2 rounded-xl border border-danger-border bg-danger-soft px-6 text-center text-xs text-danger-foreground">
                <AlertTriangle className="h-5 w-5" />
                <p>{extractApiError(previewQuery.error).message}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void previewQuery.refetch()}
                >
                  Retry Preview
                </Button>
              </div>
            ) : previewQuery.data ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {previewQuery.data.fileName ??
                        info.fileName ??
                        "response-sheet.html"}
                    </span>
                    <span className="tabular-nums">
                      {formatBytes(previewQuery.data.byteLength)}
                    </span>
                    <Badge variant="safe" className="text-[10px]">
                      Scripts disabled (sandboxed)
                    </Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void previewQuery.refetch()}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reload
                  </Button>
                </div>
                <iframe
                  title="Sandboxed response sheet preview"
                  srcDoc={previewQuery.data.html}
                  sandbox=""
                  referrerPolicy="no-referrer"
                  className="h-[500px] w-full rounded-xl border border-border bg-[Canvas] shadow-inner [color-scheme:light]"
                />
                <p className="text-[10px] text-muted-foreground">
                  Preview strips scripts and interactive handlers in memory
                  only. The original unstripped student file stays securely
                  preserved.
                </p>
              </>
            ) : null}
          </TabsContent>

          {isDuplicate && (
            <TabsContent value="compare" className="mt-3 space-y-3">
              {!existingSub ? (
                <div className="rounded-xl border border-dashed border-border bg-surface-muted/30 p-6 text-center text-xs text-muted-foreground">
                  No active matching scorecard was found for this roll number
                  anymore (it may have been quarantined or deleted).
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-background p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold">
                        Original Saved Scorecard
                      </h4>
                      <Badge variant="safe">Active Now</Badge>
                    </div>
                    <dl className="mt-3 space-y-2">
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Candidate
                        </dt>
                        <dd className="font-medium">
                          {existingSub.candidateName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Roll Number
                        </dt>
                        <dd className="font-mono tabular-nums">
                          {existingSub.rollNumber}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Raw Score
                        </dt>
                        <dd
                          className={cn(
                            "text-sm font-bold tabular-nums",
                            diffScore && "text-warning",
                          )}
                        >
                          {existingSub.rawScore ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Right / Wrong / Unattempted
                        </dt>
                        <dd className="font-mono tabular-nums">
                          {existingSub.rightCount ?? "—"} /{" "}
                          {existingSub.wrongCount ?? "—"} /{" "}
                          {existingSub.unattemptedCount ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Shift
                        </dt>
                        <dd
                          className={cn(
                            diffShift && "font-semibold text-warning",
                          )}
                        >
                          {existingSub.shiftKey.replace("|", " · ")}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Profile
                        </dt>
                        <dd>
                          {[
                            existingSub.verticalCategory,
                            formatHorizontalLabel(
                              existingSub.horizontalCategory,
                            ),
                            formatGenderLabel(existingSub.gender),
                            formatRegionLabel(existingSub.regionCode),
                            formatLanguageLabel(existingSub.paperLanguage),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Submitted
                        </dt>
                        <dd className="tabular-nums">
                          {format(
                            new Date(existingSub.createdAt),
                            "dd MMM yyyy, HH:mm",
                          )}
                        </dd>
                      </div>
                    </dl>
                    {info.isUnresolved && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-4 w-full"
                        disabled={submitting}
                        onClick={() =>
                          onDecision({
                            row,
                            action: "REJECT",
                            duplicateResolution: "KEEP_ORIGINAL",
                            decisionReasonCode:
                              "CONFIRMED_DUPLICATE_KEEP_ORIGINAL",
                          })
                        }
                      >
                        Keep Original
                      </Button>
                    )}
                  </div>

                  <div className="rounded-xl border border-warning-border bg-warning-soft p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold">
                        Newly Flagged Upload
                      </h4>
                      <Badge variant="warning">Flagged</Badge>
                    </div>
                    <dl className="mt-3 space-y-2">
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Candidate
                        </dt>
                        <dd className="font-medium">
                          {info.flaggedUpload.candidateName ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Roll Number
                        </dt>
                        <dd className="font-mono tabular-nums">
                          {info.flaggedUpload.rollNumber ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Raw Score
                        </dt>
                        <dd
                          className={cn(
                            "text-sm font-bold tabular-nums",
                            diffScore && "text-warning-foreground",
                          )}
                        >
                          {info.flaggedUpload.rawScore ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Right / Wrong / Unattempted
                        </dt>
                        <dd className="font-mono tabular-nums">
                          {info.flaggedUpload.rightCount ?? "—"} /{" "}
                          {info.flaggedUpload.wrongCount ?? "—"} /{" "}
                          {info.flaggedUpload.unattemptedCount ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Shift
                        </dt>
                        <dd
                          className={cn(
                            diffShift &&
                              "font-semibold text-warning-foreground",
                          )}
                        >
                          {info.flaggedUpload.shiftKey
                            ? info.flaggedUpload.shiftKey.replace("|", " · ")
                            : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Profile
                        </dt>
                        <dd>
                          {info.profilePills.length > 0
                            ? info.profilePills.join(" · ")
                            : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-muted-foreground uppercase">
                          Flagged
                        </dt>
                        <dd className="tabular-nums">
                          {format(
                            new Date(row.createdAt),
                            "dd MMM yyyy, HH:mm",
                          )}
                        </dd>
                      </div>
                    </dl>
                    {info.isUnresolved && row.submissionId && (
                      <Button
                        size="sm"
                        className="mt-4 w-full"
                        disabled={submitting}
                        onClick={() =>
                          onDecision({
                            row,
                            action: "APPROVE",
                            duplicateResolution: "REPLACE_WITH_NEW",
                            decisionReasonCode: "CONFIRMED_DUPLICATE_REPLACE",
                          })
                        }
                      >
                        Replace with New
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>
          )}
        </Tabs>

        {/* Collapsible Technical Details (For Developers) */}
        <div className="rounded-xl border border-border bg-surface-muted/30">
          <button
            type="button"
            aria-expanded={techOpen}
            onClick={() => setTechOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <span className="inline-flex items-center gap-2">
              <Code2 className="h-3.5 w-3.5" />
              Technical Details (For Developers)
            </span>
            {techOpen ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          {techOpen && (
            <div className="space-y-3 border-t border-border p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-background p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase">
                      Quarantine UUID
                    </span>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => copyText("Quarantine ID", row.id)}
                      aria-label="Copy quarantine UUID"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px]">
                    {row.id}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium text-muted-foreground uppercase">
                      Submission UUID
                    </span>
                    {row.submissionId && (
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          copyText("Submission ID", row.submissionId ?? "")
                        }
                        aria-label="Copy submission UUID"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px]">
                    {row.submissionId ?? "None"}
                  </p>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                    Raw Flag Details JSON
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[10px]"
                    onClick={() =>
                      copyText(
                        "Flag Details JSON",
                        JSON.stringify(row.details, null, 2),
                      )
                    }
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </Button>
                </div>
                <pre className="max-h-52 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                  {JSON.stringify(row.details, null, 2)}
                </pre>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                    Raw Payload JSON
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[10px]"
                    onClick={() =>
                      copyText(
                        "Payload JSON",
                        JSON.stringify(row.rawPayload, null, 2),
                      )
                    }
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </Button>
                </div>
                <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                  {JSON.stringify(row.rawPayload, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </DetailDrawer>
  );
}
