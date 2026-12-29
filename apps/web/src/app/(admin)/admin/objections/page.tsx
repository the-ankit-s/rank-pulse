"use client";

import type { ObjectionItem, ObjectionThresholds } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Save } from "lucide-react";
import { useEffect, useState } from "react";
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
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type ObjectionReviewRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";

function ObjectionsContent() {
  const { selectedCycleId, selectedCycle, refetchCycles, refetchOverview } =
    useAdminContext();
  const queryClient = useQueryClient();

  const [shiftKey, setShiftKey] = useState("2026-09-10-S1");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [inspectItem, setInspectItem] = useState<ObjectionItem | null>(null);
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

  const {
    data: summaryData,
    isError: summaryError,
    error: summaryErrObj,
    refetch: refetchSummary,
    isFetching: summaryFetching,
  } = useQuery({
    queryKey: ["analytics", "objections", selectedCycleId, shiftKey],
    queryFn: () => adminApi.getObjectionSummary(selectedCycleId, shiftKey),
    enabled: Boolean(selectedCycleId && shiftKey.trim()),
  });

  const {
    data: reviewsData,
    isError: reviewsError,
    error: reviewsErrObj,
    refetch: refetchReviews,
    isFetching: reviewsFetching,
  } = useQuery({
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
    ...createOptimisticCachePatch<
      { examCycleId: string; reviews: ObjectionReviewRow[] },
      {
        questionId: string;
        decision: "OPEN" | "VERIFIED" | "DISMISSED";
        pinnedNote: string;
      }
    >({
      queryClient,
      queryKey: ["admin", "objections", selectedCycleId],
      errorPrefix: "Could not save review",
      patch: (old, payload) => {
        const exists = old.reviews.some(
          (r) => r.shiftKey === shiftKey && r.questionId === payload.questionId,
        );
        return {
          ...old,
          reviews: exists
            ? old.reviews.map((r) =>
                r.shiftKey === shiftKey && r.questionId === payload.questionId
                  ? {
                      ...r,
                      decision: payload.decision,
                      pinnedNote: payload.pinnedNote || null,
                    }
                  : r,
              )
            : old.reviews,
        };
      },
    }),
    onSuccess: () => {
      toast.success("Objection review saved");
      refetchOverview();
    },
  });

  const reviewMap = new Map(
    (reviewsData?.reviews ?? []).map((r) => [
      `${r.shiftKey}:${r.questionId}`,
      r,
    ]),
  );

  const challengeFee = selectedCycle?.challengeFeeInr ?? 100;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Wrong-Question Review Queue"
        description={`Tune top-cohort consensus thresholds, pin verified objection notes, and dismiss false alarms (₹${challengeFee} challenge context).`}
        badge={
          <Badge variant="info">{summaryData?.items.length ?? 0} Flagged</Badge>
        }
        primaryAction={
          <Button
            size="sm"
            disabled={!selectedCycleId || thresholdMutation.isPending}
            tooltip="Save consensus rules for flagging potentially wrong answer-key questions"
            onClick={() => thresholdMutation.mutate()}
          >
            <Save className="h-3.5 w-3.5" />
            Save Thresholds
          </Button>
        }
      />

      <Card className="sticky top-[7.75rem] z-10 p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label
              htmlFor="obj-shift"
              className="inline-flex items-center gap-1 text-[11px]"
            >
              Shift Key
              <HelpTooltip content="Exact exam shift key to inspect crowdsourced objection signals (e.g. 2026-09-10-S1)." />
            </Label>
            <Input
              id="obj-shift"
              className="h-8 text-xs"
              value={shiftKey}
              onChange={(e) => setShiftKey(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label
              htmlFor="obj-top"
              className="inline-flex items-center gap-1 text-[11px]"
            >
              Top Cohort %
              <HelpTooltip content="Only top-scoring students (default top 10%) vote on likely wrong questions to reduce random noise." />
            </Label>
            <Input
              id="obj-top"
              type="number"
              className="h-8 text-xs tabular-nums"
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
            <Label htmlFor="obj-min" className="text-[11px]">
              Min Attempts
            </Label>
            <Input
              id="obj-min"
              type="number"
              className="h-8 text-xs tabular-nums"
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
            <Label htmlFor="obj-share" className="text-[11px]">
              Min Rival Share %
            </Label>
            <Input
              id="obj-share"
              type="number"
              className="h-8 text-xs tabular-nums"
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
            <Label htmlFor="obj-lead" className="text-[11px]">
              Min Lead (×)
            </Label>
            <Input
              id="obj-lead"
              type="number"
              className="h-8 text-xs tabular-nums"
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
      </Card>

      {(summaryError || reviewsError) && (
        <QueryErrorState
          variant="inline"
          error={summaryError ? summaryErrObj : reviewsErrObj}
          isRetrying={summaryFetching || reviewsFetching}
          onRetry={() => {
            if (summaryError) void refetchSummary();
            if (reviewsError) void refetchReviews();
          }}
        />
      )}

      <VirtualTable
        rows={summaryData?.items ?? []}
        getRowKey={(item) => `${item.shiftKey}:${item.questionId}`}
        ariaLabel="Wrong question objection queue"
        estimateSize={58}
        heightClassName="h-[calc(100vh-20rem)] min-h-[24rem]"
        emptyMessage="No flagged questions for this shift yet."
        onRowClick={(item) => setInspectItem(item)}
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
            width: "210px",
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
                <div className="text-[10px] text-muted-foreground tabular-nums">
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
            width: "200px",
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
                    variant="ghost"
                    tooltip="Inspect question consensus details"
                    onClick={() => setInspectItem(item)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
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

      <DetailDrawer
        open={Boolean(inspectItem)}
        onOpenChange={(open) => !open && setInspectItem(null)}
        title={inspectItem ? `Question ${inspectItem.questionId}` : "Question"}
        description={
          inspectItem
            ? `Shift: ${inspectItem.shiftKey} · Challenge fee: ₹${challengeFee}`
            : undefined
        }
        badge={
          inspectItem ? (
            <Badge
              variant={
                inspectItem.priority === "HIGH_OBJECTION_PRIORITY"
                  ? "reach"
                  : inspectItem.priority === "SUPPRESSED_SPLIT_VOTE"
                    ? "borderline"
                    : "neutral"
              }
            >
              {inspectItem.priority}
            </Badge>
          ) : undefined
        }
        footer={
          inspectItem ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  reviewMutation.mutate({
                    questionId: inspectItem.questionId,
                    decision: "DISMISSED",
                    pinnedNote:
                      noteDrafts[inspectItem.questionId] ??
                      reviewMap.get(
                        `${inspectItem.shiftKey}:${inspectItem.questionId}`,
                      )?.pinnedNote ??
                      "",
                  })
                }
              >
                Dismiss
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  reviewMutation.mutate({
                    questionId: inspectItem.questionId,
                    decision: "VERIFIED",
                    pinnedNote:
                      noteDrafts[inspectItem.questionId] ??
                      reviewMap.get(
                        `${inspectItem.shiftKey}:${inspectItem.questionId}`,
                      )?.pinnedNote ??
                      "",
                  })
                }
              >
                Verify Objection
              </Button>
            </>
          ) : undefined
        }
      >
        {inspectItem && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 tabular-nums">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Rival Share
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {inspectItem.leadingRivalSharePct}%
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Lead Multiple
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {inspectItem.leadMultiple ?? "—"}×
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Cohort Attempts
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {inspectItem.topCohortAttempts}
                </p>
              </div>
            </div>

            <div>
              <Label htmlFor="drawer-obj-note" className="text-xs">
                Pinned Moderator Note
              </Label>
              <Textarea
                id="drawer-obj-note"
                className="mt-1.5 text-xs"
                placeholder="Write a clear explanation referencing official textbook/rule..."
                value={
                  noteDrafts[inspectItem.questionId] ??
                  reviewMap.get(
                    `${inspectItem.shiftKey}:${inspectItem.questionId}`,
                  )?.pinnedNote ??
                  ""
                }
                onChange={(e) =>
                  setNoteDrafts((prev) => ({
                    ...prev,
                    [inspectItem.questionId]: e.target.value,
                  }))
                }
              />
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                Full Signal Snapshot
              </p>
              <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                {JSON.stringify(inspectItem, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </DetailDrawer>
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
