"use client";

import type { QuarantineStatus } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Check, Download, Eye, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type QuarantineRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";

function QuarantineContent() {
  const { selectedCycleId, refetchOverview } = useAdminContext();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<QuarantineStatus | "ALL">(
    "ALL",
  );
  const [inspectRow, setInspectRow] = useState<QuarantineRow | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    row: QuarantineRow;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");

  const { data } = useQuery({
    queryKey: ["admin", "quarantine", selectedCycleId],
    queryFn: () => adminApi.listQuarantine(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const rows = (data?.items ?? []).filter((r) =>
    statusFilter === "ALL" ? true : r.status === statusFilter,
  );
  const pendingCount = (data?.items ?? []).filter(
    (r) => r.status === "PENDING",
  ).length;

  const reviewMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      status: "APPROVED" | "REJECTED";
      resolutionNote: string;
    }) =>
      adminApi.reviewQuarantine(payload.id, {
        status: payload.status,
        resolutionNote: payload.resolutionNote,
      }),
    onSuccess: () => {
      toast.success("Quarantine item reviewed");
      setReviewTarget(null);
      setInspectRow(null);
      setResolutionNote("");
      refetchOverview();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "quarantine", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Quarantine Review Queue"
        description="Flagged submissions stay excluded from shift averages, normalization, objections, and leaderboards until approved."
        badge={
          <Badge variant={pendingCount > 0 ? "warning" : "safe"}>
            {pendingCount} Pending
          </Badge>
        }
      />

      <Card className="sticky top-[7.75rem] z-10 flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label className="text-xs text-muted-foreground">Status</Label>
          <Select
            value={statusFilter}
            onValueChange={(v) =>
              setStatusFilter(v as QuarantineStatus | "ALL")
            }
          >
            <SelectTrigger className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="PENDING">PENDING</SelectItem>
              <SelectItem value="APPROVED">APPROVED</SelectItem>
              <SelectItem value="REJECTED">REJECTED</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length} record{rows.length === 1 ? "" : "s"}
        </span>
      </Card>

      <VirtualTable
        rows={rows}
        getRowKey={(r) => r.id}
        ariaLabel="Quarantine review queue"
        heightClassName="h-[calc(100vh-19rem)] min-h-[24rem]"
        emptyMessage="No quarantine records matching this filter."
        onRowClick={(r) => setInspectRow(r)}
        columns={[
          {
            key: "roll",
            header: "Roll No.",
            width: "130px",
            render: (r) => (
              <span className="font-mono font-medium">
                {r.rollNumber ?? "—"}
              </span>
            ),
          },
          {
            key: "reason",
            header: "Reason",
            width: "1fr",
            render: (r) => (
              <span className="font-mono text-[11px]">{r.reason}</span>
            ),
          },
          {
            key: "status",
            header: "Status",
            width: "105px",
            render: (r) => (
              <Badge
                variant={
                  r.status === "APPROVED"
                    ? "safe"
                    : r.status === "REJECTED"
                      ? "reach"
                      : "warning"
                }
              >
                {r.status}
              </Badge>
            ),
          },
          {
            key: "created",
            header: "Flagged",
            width: "135px",
            render: (r) => (
              <span className="tabular-nums">
                {format(new Date(r.createdAt), "dd MMM, HH:mm")}
              </span>
            ),
          },
          {
            key: "actions",
            header: "Actions",
            width: "210px",
            align: "right",
            render: (r) => (
              <div className="flex justify-end gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  title="Inspect unstripped payload"
                  aria-label="Inspect unstripped payload"
                  onClick={() => setInspectRow(r)}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                {r.rawHtmlStorageKey && (
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Download unstripped .html"
                    aria-label="Download unstripped HTML capture"
                    onClick={async () => {
                      try {
                        await adminApi.downloadFailedCaptureHtml(r.id);
                      } catch (err) {
                        toast.error(extractApiError(err).message);
                      }
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setReviewTarget({ row: r, decision: "APPROVED" })
                  }
                >
                  <Check className="h-3 w-3" /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  title="Reject quarantine record"
                  aria-label="Reject quarantine record"
                  onClick={() =>
                    setReviewTarget({ row: r, decision: "REJECTED" })
                  }
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ),
          },
        ]}
      />

      <DetailDrawer
        open={Boolean(inspectRow)}
        onOpenChange={(open) => !open && setInspectRow(null)}
        title={inspectRow?.rollNumber ?? "Unidentified Capture"}
        description={
          inspectRow
            ? `${inspectRow.reason} · Flagged ${format(new Date(inspectRow.createdAt), "dd MMM yyyy, HH:mm:ss")}`
            : undefined
        }
        badge={
          inspectRow ? (
            <Badge
              variant={
                inspectRow.status === "APPROVED"
                  ? "safe"
                  : inspectRow.status === "REJECTED"
                    ? "reach"
                    : "warning"
              }
            >
              {inspectRow.status}
            </Badge>
          ) : undefined
        }
        footer={
          inspectRow ? (
            <>
              {inspectRow.rawHtmlStorageKey && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await adminApi.downloadFailedCaptureHtml(inspectRow.id);
                    } catch (err) {
                      toast.error(extractApiError(err).message);
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download HTML
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setReviewTarget({ row: inspectRow, decision: "REJECTED" })
                }
              >
                <X className="h-3.5 w-3.5" />
                Reject
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setReviewTarget({ row: inspectRow, decision: "APPROVED" })
                }
              >
                <Check className="h-3.5 w-3.5" />
                Approve & Unquarantine
              </Button>
            </>
          ) : undefined
        }
      >
        {inspectRow && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-muted/40 p-3">
              <div>
                <p className="text-[10px] font-medium text-muted-foreground uppercase">
                  Quarantine ID
                </p>
                <p className="mt-0.5 break-all font-mono">{inspectRow.id}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-muted-foreground uppercase">
                  Submission ID
                </p>
                <p className="mt-0.5 break-all font-mono">
                  {inspectRow.submissionId ?? "None"}
                </p>
              </div>
              {inspectRow.resolutionNote && (
                <div className="col-span-2">
                  <p className="text-[10px] font-medium text-muted-foreground uppercase">
                    Resolution Note
                  </p>
                  <p className="mt-0.5">{inspectRow.resolutionNote}</p>
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                Flag Details
              </p>
              <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                {JSON.stringify(inspectRow.details, null, 2)}
              </pre>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                Full Unstripped Payload
              </p>
              <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                {JSON.stringify(inspectRow.rawPayload, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </DetailDrawer>

      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => !open && setReviewTarget(null)}
      >
        <DialogContent>
          <DialogTitle>
            {reviewTarget?.decision === "APPROVED"
              ? "Approve & Unquarantine"
              : "Reject Quarantine Record"}
          </DialogTitle>
          <DialogDescription>
            Roll: {reviewTarget?.row.rollNumber ?? "Unknown"} · Reason:{" "}
            {reviewTarget?.row.reason}
          </DialogDescription>
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="q-note">Resolution Note (audited)</Label>
            <Textarea
              id="q-note"
              placeholder="Explain why this record is approved or rejected..."
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={!resolutionNote.trim() || reviewMutation.isPending}
              onClick={() =>
                reviewTarget &&
                reviewMutation.mutate({
                  id: reviewTarget.row.id,
                  status: reviewTarget.decision,
                  resolutionNote: resolutionNote.trim(),
                })
              }
            >
              Submit Decision
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminQuarantinePage() {
  return (
    <RequireAdminSection section="quarantine">
      <QuarantineContent />
    </RequireAdminSection>
  );
}
