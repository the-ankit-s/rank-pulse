"use client";

import type { ProfileChangeStatus } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Check, Eye, KeyRound, Loader2, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type ProfileChangeRequestRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { formatRegionLabel } from "./candidate-labels";

function diffFields(row: ProfileChangeRequestRow) {
  const out: Array<{ label: string; from: string; to: string }> = [];
  const cur = row.currentDetails;
  const req = row.requestedDetails;
  if (cur.verticalCategory !== req.verticalCategory) {
    out.push({
      label: "Category",
      from: cur.verticalCategory,
      to: req.verticalCategory,
    });
  }
  if (cur.horizontalCategory !== req.horizontalCategory) {
    out.push({
      label: "Horizontal",
      from: cur.horizontalCategory,
      to: req.horizontalCategory,
    });
  }
  if (cur.gender !== req.gender) {
    out.push({ label: "Gender", from: cur.gender, to: req.gender });
  }
  if ((cur.regionCode ?? "") !== (req.regionCode ?? "")) {
    out.push({
      label: "Region",
      from: cur.regionCode
        ? (formatRegionLabel(cur.regionCode) ?? cur.regionCode)
        : "—",
      to: req.regionCode
        ? (formatRegionLabel(req.regionCode) ?? req.regionCode)
        : "—",
    });
  }
  if (cur.paperLanguage !== req.paperLanguage) {
    out.push({
      label: "Language",
      from: cur.paperLanguage,
      to: req.paperLanguage,
    });
  }
  return out;
}

export function ChangeRequestsPanel({
  examCycleId,
  onChanged,
  onInspectCandidate,
}: {
  examCycleId: string;
  onChanged: () => void;
  onInspectCandidate?: (submissionId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ProfileChangeStatus | "ALL">(
    "PENDING",
  );
  const [searchText, setSearchText] = useState("");
  const [decisionTarget, setDecisionTarget] = useState<{
    row: ProfileChangeRequestRow;
    action: "APPROVE" | "REJECT";
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");

  const listQuery = useQuery({
    queryKey: ["admin", "change-requests", examCycleId, statusFilter],
    queryFn: () =>
      adminApi.listProfileChangeRequests(examCycleId, statusFilter),
    enabled: Boolean(examCycleId),
  });

  const resolveMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      action: "APPROVE" | "REJECT";
      resolutionNote?: string;
    }) =>
      adminApi.resolveProfileChangeRequest(vars.id, {
        action: vars.action,
        resolutionNote: vars.resolutionNote,
      }),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.action === "APPROVE"
          ? "Profile updated & histogram shifted atomically"
          : "Change request rejected & audited",
      );
      setDecisionTarget(null);
      setResolutionNote("");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "change-requests"],
      });
      onChanged();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const counts = listQuery.data?.counts ?? {
    pending: 0,
    autoApproved: 0,
    approved: 0,
    rejected: 0,
  };
  const items = listQuery.data?.items ?? [];
  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (r) =>
        r.rollNumber.toLowerCase().includes(q) ||
        r.candidateName.toLowerCase().includes(q) ||
        (r.reasonNote ?? "").toLowerCase().includes(q) ||
        (r.resolutionNote ?? "").toLowerCase().includes(q),
    );
  }, [items, searchText]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["PENDING", `Pending (${counts.pending})`],
              ["AUTO_APPROVED", `Auto-Approved (${counts.autoApproved})`],
              ["APPROVED", `Approved (${counts.approved})`],
              ["REJECTED", `Rejected (${counts.rejected})`],
              ["ALL", "All"],
            ] as const
          ).map(([val, label]) => (
            <Button
              key={val}
              size="sm"
              variant={statusFilter === val ? "default" : "outline"}
              onClick={() => setStatusFilter(val)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter roll no., name, or note..."
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {listQuery.isLoading ? (
        <Card className="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading change requests...
        </Card>
      ) : listQuery.isError ? (
        <QueryErrorState
          variant="inline"
          error={listQuery.error}
          isRetrying={listQuery.isFetching}
          onRetry={() => void listQuery.refetch()}
        />
      ) : filteredItems.length === 0 ? (
        <Card className="flex h-40 items-center justify-center text-xs text-muted-foreground">
          No {statusFilter === "ALL" ? "" : statusFilter.toLowerCase()} profile
          change requests match your filter.
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((row) => {
            const diffs = diffFields(row);
            return (
              <Card key={row.id} className="space-y-3 p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-foreground">
                        {row.rollNumber}
                      </span>
                      <span className="font-semibold text-foreground">
                        {row.candidateName}
                      </span>
                      <Badge
                        variant={
                          row.status === "PENDING"
                            ? "warning"
                            : row.status === "REJECTED"
                              ? "reach"
                              : "safe"
                        }
                      >
                        {row.status === "AUTO_APPROVED"
                          ? "Auto-Approved"
                          : row.status}
                      </Badge>
                      {row.hasPasscode && (
                        <Badge variant="neutral" className="gap-1">
                          <KeyRound className="h-3 w-3" />
                          Has Passcode
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {row.shiftKey.replace("|", " · ")} · Source:{" "}
                      {row.sourceType} ·{" "}
                      {formatDistanceToNow(new Date(row.createdAt), {
                        addSuffix: true,
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onInspectCandidate && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => onInspectCandidate(row.submissionId)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </Button>
                    )}
                    {row.status === "PENDING" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-danger-border text-danger hover:bg-danger-soft"
                          onClick={() => {
                            setResolutionNote("");
                            setDecisionTarget({ row, action: "REJECT" });
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          className="bg-success text-on-solid hover:opacity-90"
                          onClick={() => {
                            setResolutionNote("");
                            setDecisionTarget({ row, action: "APPROVE" });
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve &amp; Apply
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {diffs.map((d) => (
                    <div
                      key={d.label}
                      className="rounded-md border border-border bg-surface-muted/40 px-2.5 py-1 font-mono text-[11px]"
                    >
                      <span className="font-sans text-muted-foreground">
                        {d.label}:{" "}
                      </span>
                      <span className="line-through opacity-70">{d.from}</span>
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      <span className="font-bold text-accent-text">{d.to}</span>
                    </div>
                  ))}
                </div>

                {(row.reasonNote ||
                  row.autoApprovalReason ||
                  row.resolutionNote ||
                  row.reviewedAt) && (
                  <div className="space-y-1 rounded-lg border border-border/70 bg-background p-2.5 text-[11px] text-muted-foreground">
                    {row.reasonNote && (
                      <p>
                        <strong className="text-foreground">User note:</strong>{" "}
                        {row.reasonNote}
                      </p>
                    )}
                    {row.autoApprovalReason && (
                      <p>
                        <strong className="text-foreground">
                          Routing reason:
                        </strong>{" "}
                        {row.autoApprovalReason}
                      </p>
                    )}
                    {row.resolutionNote && (
                      <p>
                        <strong className="text-foreground">
                          Moderator note:
                        </strong>{" "}
                        {row.resolutionNote}
                      </p>
                    )}
                    {row.reviewedAt && (
                      <p className="text-[10px] opacity-80">
                        Resolved{" "}
                        {formatDistanceToNow(new Date(row.reviewedAt), {
                          addSuffix: true,
                        })}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(decisionTarget)}
        onOpenChange={(o) => {
          if (!o) setDecisionTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <div className="space-y-1">
            <DialogTitle className="text-sm font-bold">
              {decisionTarget?.action === "APPROVE"
                ? "Approve & Apply Profile Update"
                : "Reject Change Request"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {decisionTarget?.action === "APPROVE"
                ? `Applies the requested details to ${decisionTarget?.row.rollNumber}, shifts the histogram bucket atomically, and writes an audit log.`
                : `Keeps original details for ${decisionTarget?.row.rollNumber} and records the rejection in audit logs.`}
            </DialogDescription>
          </div>
          <div className="mt-3 space-y-3">
            <Textarea
              rows={2}
              maxLength={300}
              placeholder="Optional moderator note..."
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDecisionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={resolveMutation.isPending}
                className={
                  decisionTarget?.action === "APPROVE"
                    ? "bg-success text-on-solid hover:opacity-90"
                    : "bg-danger text-on-solid hover:opacity-90"
                }
                onClick={() => {
                  if (!decisionTarget) return;
                  resolveMutation.mutate({
                    id: decisionTarget.row.id,
                    action: decisionTarget.action,
                    resolutionNote: resolutionNote.trim() || undefined,
                  });
                }}
              >
                {decisionTarget?.action === "APPROVE"
                  ? "Confirm Approve"
                  : "Confirm Reject"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
