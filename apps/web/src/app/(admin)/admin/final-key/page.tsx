"use client";

import {
  type FinalKeyEntry,
  type FinalKeyImpactPreview,
  QUESTION_FLIP_STATES,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Eye, Play, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type AnswerKeyReleaseRow, adminApi } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";

const SAMPLE_ENTRIES = JSON.stringify(
  [
    {
      shiftKey: "2026-09-10-S1",
      questionId: "Q101",
      officialKey: "B",
      transition: "RIGHT",
    },
  ],
  null,
  2,
);

function FinalKeyContent() {
  const { user, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [stage, setStage] = useState<"REVISED" | "FINAL">("FINAL");
  const [chunkSize, setChunkSize] = useState(200);
  const [notes, setNotes] = useState("");
  const [entriesJson, setEntriesJson] = useState(SAMPLE_ENTRIES);
  const [preview, setPreview] = useState<FinalKeyImpactPreview | null>(null);
  const [confirmRescoreOpen, setConfirmRescoreOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] =
    useState<AnswerKeyReleaseRow | null>(null);

  const { data: releasesData } = useQuery({
    queryKey: ["admin", "final-key", "releases", selectedCycleId],
    queryFn: () => adminApi.listFinalKeyReleases(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const parseEntries = (): FinalKeyEntry[] | null => {
    try {
      const parsed = JSON.parse(entriesJson) as FinalKeyEntry[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        toast.error("Provide at least one answer-key entry");
        return null;
      }
      return parsed;
    } catch {
      toast.error("Answer-key entries must be valid JSON array");
      return null;
    }
  };

  const previewMutation = useMutation({
    mutationFn: () => {
      const entries = parseEntries();
      if (!entries) throw new Error("Invalid entries JSON");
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
    mutationFn: () => {
      const entries = parseEntries();
      if (!entries) throw new Error("Invalid entries JSON");
      return adminApi.rescoreFinalKey({
        examCycleId: selectedCycleId,
        stage,
        entries,
        chunkSize,
        notes: notes || undefined,
      });
    },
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
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const activeRelease = releasesData?.releases.find(
    (r) => r.id === selectedCycle?.activeAnswerKeyReleaseId,
  );

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Final Key Diff & Batch Re-Scorer"
        description="Dry-run flip impact excluding quarantined rows, freeze tentative snapshots, run chunked idempotent re-scoring, or roll back atomically."
        badge={
          activeRelease ? (
            <Badge variant="safe">
              v{activeRelease.version} · {activeRelease.stage}
            </Badge>
          ) : (
            <Badge variant="neutral">Tentative Active</Badge>
          )
        }
      />

      <Card className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label>Release Stage</Label>
            <Select
              value={stage}
              onValueChange={(v) => setStage(v as "REVISED" | "FINAL")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="REVISED">REVISED</SelectItem>
                <SelectItem value="FINAL">FINAL</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="rescore-chunk">Chunk Size (1–1000)</Label>
            <Input
              id="rescore-chunk"
              type="number"
              min={1}
              max={1000}
              value={chunkSize}
              onChange={(e) =>
                setChunkSize(
                  Math.max(1, Math.min(1000, Number(e.target.value) || 200)),
                )
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rescore-notes">Release Notes</Label>
            <Input
              id="rescore-notes"
              placeholder="e.g., SSC final key PDF release"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="final-key-entries">
            Key Entries JSON (`shiftKey`, `questionId`, `officialKey`,
            `transition`)
          </Label>
          <Textarea
            id="final-key-entries"
            className="min-h-40 font-mono text-xs"
            value={entriesJson}
            onChange={(e) => {
              setEntriesJson(e.target.value);
              setPreview(null);
            }}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!selectedCycleId || previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
          >
            <Eye className="h-4 w-4" />
            {previewMutation.isPending ? "Previewing..." : "Preview Impact"}
          </Button>
          {canPublish && (
            <Button
              disabled={
                !selectedCycleId || !preview || rescoreMutation.isPending
              }
              onClick={() => setConfirmRescoreOpen(true)}
            >
              <Play className="h-4 w-4" />
              Freeze & Re-Score
            </Button>
          )}
        </div>
      </Card>

      {preview && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">Impacted</div>
              <div className="mt-1 font-mono text-base font-semibold">
                {preview.impactedSubmissions}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Clean Total
              </div>
              <div className="mt-1 font-mono text-base font-semibold">
                {preview.totalCleanSubmissions}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Quarantined Excluded
              </div>
              <div className="mt-1 font-mono text-base font-semibold">
                {preview.quarantinedExcluded}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-muted-foreground">
                Avg Δ Score
              </div>
              <div className="mt-1 font-mono text-base font-semibold">
                {preview.averageDelta}
              </div>
            </Card>
          </div>

          <VirtualTable
            rows={QUESTION_FLIP_STATES.map((state) => ({
              state,
              count: preview.flipCounts[state] ?? 0,
            }))}
            getRowKey={(r) => r.state}
            ariaLabel="Final key flip counts"
            heightClassName="h-56"
            columns={[
              {
                key: "state",
                header: "Flip State",
                width: "1fr",
                render: (r) => <span className="font-mono">{r.state}</span>,
              },
              {
                key: "count",
                header: "Impacted Questions",
                width: "160px",
                align: "right",
                render: (r) => (
                  <span className="font-mono font-semibold">{r.count}</span>
                ),
              },
            ]}
          />
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">Answer-Key Releases</h2>
        <VirtualTable
          rows={releasesData?.releases ?? []}
          getRowKey={(r) => r.id}
          ariaLabel="Answer key release history"
          heightClassName="h-64"
          emptyMessage="No answer-key releases yet for this cycle."
          columns={[
            {
              key: "ver",
              header: "Version",
              width: "120px",
              render: (r) => (
                <span className="font-mono font-semibold">
                  v{r.version} ({r.stage})
                  {selectedCycle?.activeAnswerKeyReleaseId === r.id && (
                    <Badge variant="safe" className="ml-2">
                      Active
                    </Badge>
                  )}
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              width: "110px",
              render: (r) => (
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
              ),
            },
            {
              key: "created",
              header: "Created",
              width: "145px",
              render: (r) =>
                format(new Date(r.createdAt), "dd MMM yyyy, HH:mm"),
            },
            {
              key: "rollback",
              header: "",
              width: "110px",
              align: "right",
              render: (r) =>
                canPublish && r.status === "PUBLISHED" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRollbackTarget(r)}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Rollback
                  </Button>
                ) : null,
            },
          ]}
        />
      </div>

      <Dialog open={confirmRescoreOpen} onOpenChange={setConfirmRescoreOpen}>
        <DialogContent>
          <DialogTitle>Confirm Chunked Final-Key Re-Score</DialogTitle>
          <DialogDescription>
            This freezes tentative snapshots, writes idempotent{" "}
            <span className="font-mono">{stage}</span> score diffs in chunks of{" "}
            {chunkSize}, and atomically swaps the active answer-key release
            pointer.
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
            Mark release v{rollbackTarget?.version} as ROLLED_BACK and restore
            the previous published pointer.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRollbackTarget(null)}>
              Cancel
            </Button>
            <Button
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
