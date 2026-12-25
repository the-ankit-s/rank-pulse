"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCode2,
  FileKey2,
  MessageSquareWarning,
  RefreshCw,
  ScrollText,
  Send,
  ShieldAlert,
  UserSearch,
  Users,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { useAdminContext } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminApi } from "@/lib/admin-api";
import { canAccessSection, ROLE_LABELS } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

function formatActionLabel(action: string): string {
  return action
    .split("_")
    .map((part) =>
      part.length > 0 ? part[0] + part.slice(1).toLowerCase() : part,
    )
    .join(" ");
}

function roleBadgeVariant(role: string): "safe" | "info" | "neutral" {
  if (role === "SUPER_ADMIN") return "safe";
  if (role === "KEY_MODERATOR") return "info";
  return "neutral";
}

function parsePctNumber(pct: string): number {
  const num = Number(pct);
  return Number.isFinite(num) ? num : 0;
}

export default function AdminCommandCenterPage() {
  const {
    user,
    selectedCycle,
    selectedCycleId,
    overview,
    overviewLoading,
    refetchCycles,
    refetchOverview,
    openQuickJump,
  } = useAdminContext();
  const queryClient = useQueryClient();

  const cycleSuffix = selectedCycleId
    ? `?cycle=${encodeURIComponent(selectedCycleId)}`
    : "";

  const canRefreshRanks =
    user.role === "SUPER_ADMIN" || user.role === "KEY_MODERATOR";
  const canSeeModeration =
    canAccessSection(user.role, "quarantine") ||
    canAccessSection(user.role, "objections");

  const refreshMutation = useMutation({
    mutationFn: () => adminApi.refreshRanks(selectedCycleId),
    onSuccess: () => {
      toast.success("Analytics cache cleared and rank refresh recorded");
      refetchCycles();
      refetchOverview();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "audit-logs"],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  if (!selectedCycle) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="Command Center"
          description={`Signed in as ${user.email} · ${ROLE_LABELS[user.role]}`}
          primaryAction={
            canAccessSection(user.role, "exam-cycles") ? (
              <Button asChild size="sm">
                <Link href="/admin/exam-cycles">
                  Create First Exam Cycle
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : undefined
          }
        />
        <Card className="p-10 text-center">
          <Activity className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold">No Exam Cycles Yet</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Create an exam cycle to unlock live submission metrics, parser
            version tracking, normalization readiness, and moderation queues.
          </p>
        </Card>
      </div>
    );
  }

  const parser = overview?.readiness.activeParserProfile ?? null;
  const formula = overview?.readiness.activeNormalizationFormula ?? null;
  const release = overview?.readiness.activeAnswerKeyRelease ?? null;
  const attendanceCount = overview?.readiness.attendanceRowCount ?? 0;
  const vacancyCount = overview?.readiness.vacancyRowCount ?? 0;

  const failureThreshold = parsePctNumber(
    overview?.parseFailureThresholdPct ??
      selectedCycle.parseFailureThresholdPct,
  );
  const failureRate = parsePctNumber(
    overview?.parseWindow.failureRatePct ?? "0",
  );
  const isFailureAlert =
    (overview?.parseWindow.total ?? 0) > 0 && failureRate >= failureThreshold;

  const readinessSteps = [
    {
      step: 1,
      title: "Exam Config",
      ready: selectedCycle.status === "ACTIVE",
      label:
        selectedCycle.status === "ACTIVE"
          ? `Active · ${selectedCycle.regionType === "RRB_ZONES_21" ? "21 RRB Zones" : "36 States/UTs"}`
          : `${selectedCycle.status} · ${selectedCycle.supportedLanguages.length} langs`,
      tooltip: `Cycle ID: ${selectedCycle.id}`,
      href: `/admin/exam-cycles${cycleSuffix}`,
      cta: "Configure",
      allowed: canAccessSection(user.role, "exam-cycles"),
    },
    {
      step: 2,
      title: "Parser Profile",
      ready: Boolean(parser),
      label: parser
        ? `Parser v${parser.version} (${parser.fixturePassCount}/${parser.fixtureTotalCount})`
        : "Unset",
      tooltip: parser
        ? `Parser Profile UUID: ${parser.id}`
        : selectedCycle.activeParserProfileId
          ? `UUID: ${selectedCycle.activeParserProfileId}`
          : "No parser profile published yet",
      href: `/admin/parser${cycleSuffix}`,
      cta: "Configure",
      allowed: canAccessSection(user.role, "parser"),
    },
    {
      step: 3,
      title: "Normalization Formula",
      ready: Boolean(formula),
      label: formula
        ? `v${formula.version}${formula.presetName ? ` · ${formula.presetName}` : ""}`
        : "Unset",
      tooltip: formula
        ? `Formula UUID: ${formula.id}`
        : selectedCycle.activeNormalizationFormulaId
          ? `UUID: ${selectedCycle.activeNormalizationFormulaId}`
          : "No normalization formula published yet",
      href: `/admin/normalization${cycleSuffix}`,
      cta: "Configure",
      allowed: canAccessSection(user.role, "normalization"),
    },
    {
      step: 4,
      title: "Ranks & Cutoffs",
      ready: Boolean(release) || attendanceCount > 0 || vacancyCount > 0,
      label: release
        ? `Key v${release.version} (${release.stage})`
        : vacancyCount > 0 || attendanceCount > 0
          ? `${attendanceCount} att. · ${vacancyCount} posts`
          : "Unset",
      tooltip: release
        ? `Answer Key Release UUID: ${release.id}`
        : "Configure attendance/vacancies or publish a final answer key release.",
      href: canAccessSection(user.role, "data")
        ? `/admin/data${cycleSuffix}`
        : `/admin/final-key${cycleSuffix}`,
      cta: "Configure",
      allowed:
        canAccessSection(user.role, "data") ||
        canAccessSection(user.role, "final-key"),
    },
  ];

  const rankRefreshTimestamp =
    overview?.rankRefreshAt ?? selectedCycle.rankRefreshAt;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-6">
        <AdminPageHeader
          title="Command Center"
          description={`${selectedCycle.name} · ${ROLE_LABELS[user.role]}`}
          badge={
            <Badge
              variant={selectedCycle.status === "ACTIVE" ? "safe" : "neutral"}
            >
              {selectedCycle.status}
            </Badge>
          }
          secondaryAction={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                refetchCycles();
                refetchOverview();
              }}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", overviewLoading && "animate-spin")}
              />
              Reload
            </Button>
          }
          primaryAction={
            <Button type="button" size="sm" onClick={openQuickJump}>
              <UserSearch className="h-3.5 w-3.5" />
              Lookup Roll No.
            </Button>
          }
        />

        {/* Top Band: 4-Step Cycle Readiness Stepper */}
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Cycle Readiness</h2>
              <p className="text-[11px] text-muted-foreground">
                Live configuration pointers for {selectedCycle.name}. Hover a
                step to view its immutable UUID.
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap text-xs font-medium text-muted-foreground tabular-nums">
              {readinessSteps.filter((s) => s.ready).length}/4 Ready
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {readinessSteps.map((step) => (
              <Tooltip key={step.step}>
                <TooltipTrigger asChild>
                  <div
                    className={cn(
                      "flex flex-col justify-between rounded-xl border p-3.5 transition-colors",
                      step.ready
                        ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                        : "border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/20",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                            step.ready
                              ? "bg-emerald-600 text-white"
                              : "bg-amber-500 text-white",
                          )}
                        >
                          {step.ready ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            step.step
                          )}
                        </span>
                        <span className="text-xs font-semibold text-foreground">
                          {step.title}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "truncate text-xs font-medium",
                          step.ready
                            ? "text-emerald-800 dark:text-emerald-300"
                            : "text-amber-800 dark:text-amber-300",
                        )}
                      >
                        {step.label}
                      </span>
                      {!step.ready && step.allowed && (
                        <Link
                          href={step.href}
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-amber-800 underline-offset-2 hover:underline dark:text-amber-300"
                        >
                          {step.cta}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                      {step.ready && step.allowed && (
                        <Link
                          href={step.href}
                          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          Open
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-mono text-[11px]">{step.tooltip}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </Card>

        {/* Middle Band: 4 Operational KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Total Submissions
              </p>
              <Users className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
              {overview
                ? overview.submissions.totalCount.toLocaleString()
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {overview
                ? `${overview.submissions.activeCount.toLocaleString()} active · ${overview.submissions.quarantinedCount.toLocaleString()} quarantined`
                : "Loading live counts..."}
            </p>
          </Card>

          <Link
            href={
              canAccessSection(user.role, "parser")
                ? `/admin/parser${cycleSuffix ? `${cycleSuffix}&tab=captures` : "?tab=captures"}`
                : "#"
            }
            className="block"
          >
            <Card
              className={cn(
                "h-full p-4 transition-colors hover:border-accent/60",
                isFailureAlert
                  ? "border-rose-300 dark:border-rose-900"
                  : "border-border",
              )}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">
                  5-Min Parse Failure Rate
                </p>
                <FileCode2
                  className={cn(
                    "h-4 w-4",
                    isFailureAlert ? "text-rose-500" : "text-emerald-600",
                  )}
                />
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-bold tracking-tight tabular-nums",
                  isFailureAlert
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {overview ? `${failureRate.toFixed(2)}%` : "—"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {overview
                  ? `${overview.parseWindow.failed} / ${overview.parseWindow.total} failed (threshold ${failureThreshold.toFixed(1)}%)`
                  : "Checking rolling 5-min window..."}
              </p>
            </Card>
          </Link>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Pending Moderation
              </p>
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
              {overview
                ? overview.counts.pendingModerationTotal.toLocaleString()
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {overview
                ? `${overview.counts.quarantinePendingCount} quarantine · ${overview.counts.objectionsOpenCount} objections`
                : "Loading queue totals..."}
            </p>
          </Card>

          <Card className="flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">
                  Last Rank Refresh
                </p>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <p className="mt-2 text-lg font-bold tracking-tight">
                    {rankRefreshTimestamp
                      ? formatDistanceToNow(new Date(rankRefreshTimestamp), {
                          addSuffix: true,
                        })
                      : "Not refreshed yet"}
                  </p>
                </TooltipTrigger>
                {rankRefreshTimestamp && (
                  <TooltipContent>
                    {format(
                      new Date(rankRefreshTimestamp),
                      "dd MMM yyyy, HH:mm:ss",
                    )}
                  </TooltipContent>
                )}
              </Tooltip>
            </div>
            {canRefreshRanks && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 h-7 w-fit gap-1.5 text-[11px]"
                disabled={refreshMutation.isPending}
                onClick={() => refreshMutation.mutate()}
              >
                <RefreshCw
                  className={cn(
                    "h-3 w-3",
                    refreshMutation.isPending && "animate-spin",
                  )}
                />
                {refreshMutation.isPending ? "Refreshing…" : "Refresh Now"}
              </Button>
            )}
          </Card>
        </div>

        {/* Bottom Band: 7/5 Desktop Grid */}
        <div className="grid items-start gap-5 lg:grid-cols-12">
          {/* Left 7: Needs Attention */}
          <Card className="p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Needs Attention</h2>
                <p className="text-[11px] text-muted-foreground">
                  Top 5 actionable items across moderation and failure capture
                  queues.
                </p>
              </div>
            </div>

            {!canSeeModeration ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Moderation queues are restricted to Super Admin and Key
                Moderator roles. Use Candidate Support or Quick Jump to assist
                students.
              </div>
            ) : (
              <Tabs defaultValue="quarantine" className="space-y-3">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger
                    value="quarantine"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    Quarantine
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.quarantinePendingCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="objections"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    Objections
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.objectionsOpenCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="captures"
                    className="gap-1.5 whitespace-nowrap text-xs"
                  >
                    <span>
                      Failed<span className="hidden sm:inline"> HTML</span>
                    </span>
                    <Badge variant="neutral" className="tabular-nums">
                      {overview?.counts.failedCapturesCount ?? 0}
                    </Badge>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="quarantine" className="space-y-2">
                  {(overview?.needsAttention.quarantine ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                      No pending quarantine items. Clean intake!
                    </div>
                  ) : (
                    overview?.needsAttention.quarantine.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              {item.rollNumber ?? "No Roll Number"}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.reason}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/quarantine${cycleSuffix}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Open Quarantine Queue
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>

                <TabsContent value="objections" className="space-y-2">
                  {(overview?.needsAttention.objections ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                      No open objection reviews logged for this cycle.
                    </div>
                  ) : (
                    overview?.needsAttention.objections.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MessageSquareWarning className="h-4 w-4 shrink-0 text-blue-600" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              QID {item.questionId} · {item.shiftKey}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.pinnedNote || "Awaiting moderator note"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.updatedAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/objections${cycleSuffix}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Open Objections Queue
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>

                <TabsContent value="captures" className="space-y-2">
                  {(overview?.needsAttention.failedCaptures ?? []).length ===
                  0 ? (
                    <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                      No unstripped HTML failure captures pending review.
                    </div>
                  ) : (
                    overview?.needsAttention.failedCaptures.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileCode2 className="h-4 w-4 shrink-0 text-rose-500" />
                          <div className="min-w-0">
                            <p className="truncate font-mono font-medium">
                              {item.rollNumber ?? item.id.slice(0, 8)}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Unstripped HTML capture ready for inspection
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(item.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/admin/parser${cycleSuffix ? `${cycleSuffix}&tab=captures` : "?tab=captures"}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      Inspect Failed Captures
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </Card>

          {/* Right 5: Quick Actions + Recent Audit Activity */}
          <div className="space-y-5 lg:col-span-5">
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Quick Actions</h2>
              <div className="mt-3 grid gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="justify-between"
                  onClick={openQuickJump}
                >
                  <span className="inline-flex items-center gap-2 text-xs">
                    <UserSearch className="h-4 w-4" />
                    Lookup Roll Number
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>

                {canAccessSection(user.role, "final-key") && (
                  <Button asChild variant="outline" className="justify-between">
                    <Link href={`/admin/final-key${cycleSuffix}`}>
                      <span className="inline-flex items-center gap-2 text-xs">
                        <FileKey2 className="h-4 w-4" />
                        Upload Final Key
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </Link>
                  </Button>
                )}

                {canAccessSection(user.role, "broadcasts") && (
                  <Button asChild variant="outline" className="justify-between">
                    <Link href={`/admin/broadcasts${cycleSuffix}`}>
                      <span className="inline-flex items-center gap-2 text-xs">
                        <Send className="h-4 w-4" />
                        Post Broadcast
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </Link>
                  </Button>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScrollText className="h-4 w-4 text-muted-foreground" />
                  <h2 className="text-sm font-semibold">
                    Recent Audit Activity
                  </h2>
                </div>
                <Link
                  href={`/admin/audit${cycleSuffix}`}
                  className="text-[11px] font-medium text-accent hover:underline"
                >
                  View all
                </Link>
              </div>

              {(overview?.recentAuditLogs ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No audit activity recorded yet.
                </p>
              ) : (
                <ol className="space-y-3 border-l border-border pl-4">
                  {overview?.recentAuditLogs.map((log) => (
                    <li key={log.id} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-accent ring-4 ring-surface" />
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-medium text-foreground">
                          {formatActionLabel(log.action)}
                        </span>
                        <Badge
                          variant={roleBadgeVariant(log.actorRole)}
                          className="text-[10px]"
                        >
                          {log.actorRole}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {log.targetType} ·{" "}
                        {formatDistanceToNow(new Date(log.createdAt), {
                          addSuffix: true,
                        })}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
