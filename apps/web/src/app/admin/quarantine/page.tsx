"use client";

import type { QuarantineStatus } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Check, Download, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  const { selectedCycleId } = useAdminContext();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<QuarantineStatus | "ALL">(
    "ALL",
  );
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
      setResolutionNote("");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "quarantine", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Quarantine Review Queue
          </h1>
          <p className="text-xs text-muted-foreground">
            Flagged submissions stay excluded from shift averages,
            normalization, objections, and leaderboards until approved.
          </p>
        </div>

        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as QuarantineStatus | "ALL")}
        >
          <SelectTrigger className="w-36">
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

      <VirtualTable
        rows={rows}
        getRowKey={(r) => r.id}
        ariaLabel="Quarantine review queue"
        heightClassName="h-96"
        emptyMessage="No quarantine records matching this filter."
        columns={[
          {
            key: "roll",
            header: "Roll No.",
            width: "120px",
            render: (r) => (
              <span className="font-mono">{r.rollNumber ?? "—"}</span>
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
            width: "100px",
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
            render: (r) => format(new Date(r.createdAt), "dd MMM, HH:mm"),
          },
          {
            key: "actions",
            header: "Actions",
            width: "195px",
            align: "right",
            render: (r) => (
              <div className="flex justify-end gap-1">
                {r.rawHtmlStorageKey && (
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Download unstripped .html"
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
                  onClick={() =>
                    setReviewTarget({ row: r, decision: "REJECTED" })
                  }
                >
                  <X className="h-3 w-3" /> Reject
                </Button>
              </div>
            ),
          },
        ]}
      />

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
