"use client";

import type { ObjectionThresholds } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";

function ObjectionsContent() {
  const { selectedCycleId, selectedCycle, refetchCycles } = useAdminContext();
  const queryClient = useQueryClient();

  const [shiftKey, setShiftKey] = useState("2026-09-10-S1");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [thresholds, setThresholds] = useState<ObjectionThresholds>({
    cohortTopPct: 10,
    minCohortAttempts: 30,
    minRivalSharePct: 60,
    minLeadMultiple: 3,
  });

  useEffect(() => {
    if (selectedCycle?.objectionThresholds) {
      setThresholds(selectedCycle.objectionThresholds);
    }
  }, [selectedCycle?.objectionThresholds]);

  const { data: summaryData } = useQuery({
    queryKey: ["analytics", "objections", selectedCycleId, shiftKey],
    queryFn: () => adminApi.getObjectionSummary(selectedCycleId, shiftKey),
    enabled: Boolean(selectedCycleId && shiftKey.trim()),
  });

  const { data: reviewsData } = useQuery({
    queryKey: ["admin", "objections", selectedCycleId],
    queryFn: () => adminApi.listObjectionReviews(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const thresholdMutation = useMutation({
    mutationFn: () =>
      adminApi.updateObjectionThresholds(selectedCycleId, thresholds),
    onSuccess: () => {
      toast.success("Objection thresholds updated");
      refetchCycles();
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "objections", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const reviewMutation = useMutation({
    mutationFn: (payload: {
      questionId: string;
      decision: "OPEN" | "VERIFIED" | "DISMISSED";
      pinnedNote: string;
    }) =>
      adminApi.updateObjectionReview(selectedCycleId, payload.questionId, {
        shiftKey,
        decision: payload.decision,
        pinnedNote: payload.pinnedNote || null,
      }),
    onSuccess: () => {
      toast.success("Objection review saved");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "objections", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const reviewMap = new Map(
    (reviewsData?.reviews ?? []).map((r) => [
      `${r.shiftKey}:${r.questionId}`,
      r,
    ]),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Wrong-Question Review Queue
        </h1>
        <p className="text-xs text-muted-foreground">
          Tune top-cohort consensus thresholds, pin verified objection notes,
          and dismiss false alarms (SSC ₹100 challenge context).
        </p>
      </div>

      <Card className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="obj-shift">Shift Key</Label>
            <Input
              id="obj-shift"
              value={shiftKey}
              onChange={(e) => setShiftKey(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="obj-top">Top Cohort %</Label>
            <Input
              id="obj-top"
              type="number"
              value={thresholds.cohortTopPct}
              onChange={(e) =>
                setThresholds((t) => ({
                  ...t,
                  cohortTopPct: Number(e.target.value) || 10,
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="obj-min">Min Attempts</Label>
            <Input
              id="obj-min"
              type="number"
              value={thresholds.minCohortAttempts}
              onChange={(e) =>
                setThresholds((t) => ({
                  ...t,
                  minCohortAttempts: Number(e.target.value) || 30,
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="obj-share">Min Rival Share %</Label>
            <Input
              id="obj-share"
              type="number"
              value={thresholds.minRivalSharePct}
              onChange={(e) =>
                setThresholds((t) => ({
                  ...t,
                  minRivalSharePct: Number(e.target.value) || 60,
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="obj-lead">Min Lead (×)</Label>
            <Input
              id="obj-lead"
              type="number"
              value={thresholds.minLeadMultiple}
              onChange={(e) =>
                setThresholds((t) => ({
                  ...t,
                  minLeadMultiple: Number(e.target.value) || 3,
                }))
              }
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={!selectedCycleId || thresholdMutation.isPending}
            onClick={() => thresholdMutation.mutate()}
          >
            <Save className="h-3.5 w-3.5" />
            Save Thresholds
          </Button>
        </div>
      </Card>

      <VirtualTable
        rows={summaryData?.items ?? []}
        getRowKey={(item) => `${item.shiftKey}:${item.questionId}`}
        ariaLabel="Wrong question objection queue"
        estimateSize={56}
        heightClassName="h-96"
        emptyMessage="No flagged questions for this shift yet."
        columns={[
          {
            key: "qid",
            header: "Question",
            width: "110px",
            render: (item) => (
              <span className="font-mono font-semibold">{item.questionId}</span>
            ),
          },
          {
            key: "signal",
            header: "Priority / Consensus",
            width: "180px",
            render: (item) => (
              <div className="space-y-0.5">
                <Badge
                  variant={
                    item.priority === "HIGH_OBJECTION_PRIORITY"
                      ? "reach"
                      : item.priority === "SUPPRESSED_SPLIT_VOTE"
                        ? "borderline"
                        : "neutral"
                  }
                >
                  {item.priority}
                </Badge>
                <div className="text-[10px] text-muted-foreground">
                  {item.leadingRivalSharePct}% · {item.leadMultiple ?? "—"}× ·{" "}
                  {item.topCohortAttempts} attempts
                </div>
              </div>
            ),
          },
          {
            key: "note",
            header: "Moderator Note",
            width: "1fr",
            render: (item) => {
              const review = reviewMap.get(
                `${item.shiftKey}:${item.questionId}`,
              );
              const draft =
                noteDrafts[item.questionId] ?? review?.pinnedNote ?? "";
              return (
                <Input
                  className="h-7 text-xs"
                  placeholder="Pin objection note..."
                  value={draft}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({
                      ...prev,
                      [item.questionId]: e.target.value,
                    }))
                  }
                />
              );
            },
          },
          {
            key: "actions",
            header: "Decision",
            width: "180px",
            align: "right",
            render: (item) => {
              const review = reviewMap.get(
                `${item.shiftKey}:${item.questionId}`,
              );
              const note =
                noteDrafts[item.questionId] ?? review?.pinnedNote ?? "";
              return (
                <div className="flex justify-end gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      reviewMutation.mutate({
                        questionId: item.questionId,
                        decision: "VERIFIED",
                        pinnedNote: note,
                      })
                    }
                  >
                    Verify
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      reviewMutation.mutate({
                        questionId: item.questionId,
                        decision: "DISMISSED",
                        pinnedNote: note,
                      })
                    }
                  >
                    Dismiss
                  </Button>
                </div>
              );
            },
          },
        ]}
      />
    </div>
  );
}

export default function AdminObjectionsPage() {
  return (
    <RequireAdminSection section="objections">
      <ObjectionsContent />
    </RequireAdminSection>
  );
}
