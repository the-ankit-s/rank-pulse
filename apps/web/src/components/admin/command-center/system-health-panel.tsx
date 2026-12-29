"use client";

import type {
  AdminRole,
  FetchQueueAdminStatus,
  RuntimeSettingsDto,
  RuntimeSettingsUpdateInput,
} from "@repo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Gauge,
  PauseCircle,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { TelegramSettingsDrawer } from "@/components/admin/telegram-settings-drawer";
import { ActionTooltip } from "@/components/ui/action-tooltip";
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
import { adminApi } from "@/lib/admin-api";
import { ADMIN_PREF_KEYS, usePersistedBoolean } from "@/lib/admin-prefs";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";
import { cn, interactivePressClass } from "@/lib/utils";

type AlertsStatusData = Awaited<ReturnType<typeof adminApi.getAlertsStatus>>;

function breakerBadgeVariant(
  state: "CLOSED" | "OPEN" | "HALF_OPEN",
): "safe" | "warning" | "reach" {
  if (state === "CLOSED") return "safe";
  if (state === "HALF_OPEN") return "warning";
  return "reach";
}

interface PendingSwitchChange {
  label: string;
  patch: Omit<RuntimeSettingsUpdateInput, "reason">;
  destructive?: boolean;
}

export function SystemHealthPanel({
  role,
  cycleSuffix,
  queue,
  queueError,
  queueFetching,
  settings,
  settingsError,
  settingsFetching,
  alerts,
  alertsError,
  alertsFetching,
  onRefetchAll,
  compact,
}: {
  role: AdminRole;
  cycleSuffix: string;
  queue: FetchQueueAdminStatus | undefined;
  queueError: unknown;
  queueFetching: boolean;
  settings: RuntimeSettingsDto | undefined;
  settingsError: unknown;
  settingsFetching: boolean;
  alerts: AlertsStatusData | undefined;
  alertsError: unknown;
  alertsFetching: boolean;
  onRefetchAll: () => void;
  compact: boolean;
}) {
  const queryClient = useQueryClient();
  const canEdit = isSuperAdmin(role);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = usePersistedBoolean(
    ADMIN_PREF_KEYS.overviewControlsCollapsed,
    true,
  );
  const [pendingChange, setPendingChange] =
    useState<PendingSwitchChange | null>(null);
  const [modalReason, setModalReason] = useState("");

  const updateMutation = useMutation({
    mutationFn: (payload: RuntimeSettingsUpdateInput) =>
      adminApi.updateRuntimeSettings(payload),
    ...createOptimisticCachePatch<
      { settings: RuntimeSettingsDto },
      RuntimeSettingsUpdateInput
    >({
      queryClient,
      queryKey: ["admin", "runtime-settings"],
      errorPrefix: "Failed to save runtime settings",
      invalidateKeys: [
        ["admin", "fetch-queue-status"],
        ["admin", "audit-logs"],
      ],
      patch: (old, payload) => ({
        settings: {
          ...old.settings,
          ...(payload.submissionsPaused !== undefined
            ? { submissionsPaused: payload.submissionsPaused }
            : {}),
          ...(payload.chartsEnabled !== undefined
            ? { chartsEnabled: payload.chartsEnabled }
            : {}),
          ...(payload.championsEnabled !== undefined
            ? { championsEnabled: payload.championsEnabled }
            : {}),
        },
      }),
    }),
    onSuccess: (res) => {
      toast.success("Kill switch updated and broadcast");
      queryClient.setQueryData(["admin", "runtime-settings"], res);
      setModalReason("");
      setPendingChange(null);
    },
  });

  const testAlertMutation = useMutation({
    mutationFn: adminApi.sendTestAlert,
    onSuccess: () => {
      toast.success("Test alert sent to Telegram! Check your phone.");
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  const confirmModalChange = () => {
    if (!pendingChange) return;
    if (!modalReason.trim()) {
      toast.error("Audit reason is required for kill-switch toggles.");
      return;
    }
    updateMutation.mutate({
      ...pendingChange.patch,
      reason: modalReason.trim(),
    });
  };

  const readiness = alerts?.readiness;
  const telegramConfigured = Boolean(alerts?.telegramConfigured);
  const activeQueueCount = queue
    ? queue.counts.QUEUED + queue.counts.FETCHING + queue.counts.REQUEUED
    : 0;
  const openBreakers = (queue?.hosts ?? []).filter(
    (h) => h.breakerState === "OPEN",
  ).length;
  const maxHtmlMb = settings
    ? Math.round((settings.maxHtmlBytes / (1024 * 1024)) * 10) / 10
    : null;

  const offSwitchBadges: string[] = [];
  if (settings?.submissionsPaused) offSwitchBadges.push("Submissions Paused");
  if (settings && !settings.chartsEnabled) offSwitchBadges.push("Charts Off");
  if (settings && !settings.championsEnabled)
    offSwitchBadges.push("Rankers Off");

  const hasError = Boolean(queueError || settingsError || alertsError);
  const workerLive =
    Boolean(queue?.workerEnabled) && (settings?.fetchWorkerEnabled ?? true);

  return (
    <Card className={cn("space-y-3", compact ? "p-3.5" : "p-4 sm:p-5")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Gauge className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">
                System Health &amp; Peak-Day Controls
              </h2>
              {queue && (
                <Badge variant={workerLive ? "safe" : "warning"}>
                  {workerLive ? "Worker Live" : "Worker Paused"}
                </Badge>
              )}
              <Badge
                variant={telegramConfigured ? "safe" : "warning"}
                className="gap-1 text-[10px]"
              >
                {telegramConfigured ? (
                  <Bell className="h-3 w-3" />
                ) : (
                  <BellOff className="h-3 w-3" />
                )}
                {telegramConfigured ? "Telegram Ready" : "Alerts Unconfigured"}
              </Badge>
              {settings?.submissionsPaused && (
                <Badge variant="reach">Submissions Paused</Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Unified database, worker, queue, breaker, DLQ, and phone-alert
              status synced to the header poll timer.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-[11px]"
          >
            <Link href={`/admin/queue${cycleSuffix}`}>
              Queue Monitor
              <ArrowRight className="h-3 w-3" />
            </Link>
          </Button>
          {canEdit && (
            <>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-[11px]"
              >
                <Link href="/admin/settings">
                  <Settings2 className="h-3 w-3" />
                  Settings
                </Link>
              </Button>
              <Button
                type="button"
                variant={telegramConfigured ? "outline" : "default"}
                size="sm"
                className="h-7 gap-1 text-[11px]"
                tooltip="Configure encrypted Telegram Bot Token, Chat ID, alert switches & quiet hours"
                onClick={() => setTelegramOpen(true)}
              >
                <Bell className="h-3 w-3" />
                Telegram
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-[11px]"
                loading={testAlertMutation.isPending}
                loadingText="Sending..."
                disabled={!telegramConfigured}
                tooltip={
                  telegramConfigured
                    ? "Send a test alert message to your Telegram chat"
                    : "Configure Telegram first"
                }
                onClick={() => testAlertMutation.mutate()}
              >
                <Send className="h-3 w-3" />
                Test Alert
              </Button>
            </>
          )}
        </div>
      </div>

      {hasError && (
        <QueryErrorState
          variant="inline"
          title="Some live health telemetry failed to load"
          error={queueError ?? settingsError ?? alertsError}
          isRetrying={queueFetching || settingsFetching || alertsFetching}
          onRetry={onRefetchAll}
        />
      )}

      {/* Slim 6-tile unified health strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        <ActionTooltip content="Live Postgres connectivity and ping latency from /health/ready.">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs">
            <Database
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                readiness?.database.ok ? "text-success" : "text-danger",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">PostgreSQL</p>
              <p className="truncate font-semibold tabular-nums">
                {!readiness
                  ? "—"
                  : readiness.database.ok
                    ? `OK${readiness.database.latencyMs !== null ? ` · ${readiness.database.latencyMs}ms` : ""}`
                    : "Down"}
              </p>
            </div>
          </div>
        </ActionTooltip>

        <ActionTooltip content="Background URL fetch worker heartbeat age. Flags stale if no beat arrives within the watchdog threshold.">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs">
            <Activity
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                readiness?.worker.stale ? "text-danger" : "text-success",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Fetch Worker</p>
              <p className="truncate font-semibold tabular-nums">
                {!readiness
                  ? "—"
                  : readiness.worker.stale
                    ? `Stale (${readiness.worker.heartbeatAgeSec}s)`
                    : readiness.worker.heartbeatAgeSec !== null
                      ? `Live · ${readiness.worker.heartbeatAgeSec}s`
                      : readiness.worker.enabled
                        ? "Starting"
                        : "Disabled"}
              </p>
            </div>
          </div>
        </ActionTooltip>

        <ActionTooltip content="Active jobs (Queued + Fetching + Requeued) and Failed count across all exam cycles. Click to open Queue Monitor.">
          <Link
            href={`/admin/queue${cycleSuffix}`}
            className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs transition-colors hover:border-accent-border"
          >
            <Gauge className="h-3.5 w-3.5 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Queue Active</p>
              <p className="truncate font-semibold tabular-nums">
                {queue ? `${activeQueueCount} · ${queue.counts.FAILED}F` : "—"}
              </p>
            </div>
          </Link>
        </ActionTooltip>

        <ActionTooltip content="Adaptive circuit breakers per upstream exam host. Trips OPEN when recent failure rate crosses the threshold.">
          <Link
            href={`/admin/queue${cycleSuffix}`}
            className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs transition-colors hover:border-accent-border"
          >
            <ShieldCheck
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                openBreakers > 0 ? "text-danger" : "text-success",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Host Breakers</p>
              <p className="truncate font-semibold tabular-nums">
                {!queue
                  ? "—"
                  : openBreakers > 0
                    ? `${openBreakers} OPEN`
                    : `${queue.hosts.length} OK`}
              </p>
            </div>
          </Link>
        </ActionTooltip>

        <ActionTooltip content="Jobs archived in the Dead-Letter Queue after exhausting automatic retries. Click to inspect or replay.">
          <Link
            href={`/admin/queue${cycleSuffix ? `${cycleSuffix}&qtab=dlq` : "?qtab=dlq"}`}
            className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs transition-colors hover:border-accent-border"
          >
            <ShieldAlert
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                (readiness?.queue.dlqOpenCount ?? 0) > 0
                  ? "text-warning"
                  : "text-success",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Open DLQ</p>
              <p className="truncate font-semibold tabular-nums">
                {readiness ? readiness.queue.dlqOpenCount : "—"}
              </p>
            </div>
          </Link>
        </ActionTooltip>

        <ActionTooltip content="Currently firing uptime/health alerts monitored by the Telegram notifier.">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs">
            <CheckCircle2
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                (alerts?.activeAlerts.length ?? 0) === 0
                  ? "text-success"
                  : "text-danger",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Active Alerts</p>
              <p className="truncate font-semibold tabular-nums">
                {alerts ? `${alerts.activeAlerts.length} firing` : "—"}
              </p>
            </div>
          </div>
        </ActionTooltip>
      </div>

      {/* Collapsible Kill Switches, Breakers & Config Snapshot */}
      <div className="rounded-lg border border-border/80 bg-surface-muted/30">
        <button
          type="button"
          onClick={() => setControlsCollapsed(!controlsCollapsed)}
          className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface-muted/60"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span>Kill Switches, Host Breakers &amp; Config Pills</span>
            <HelpTooltip content="Instant emergency toggles (requires audit reason, broadcast live without restart) plus per-host breaker stats and active limits." />
            {offSwitchBadges.map((label) => (
              <Badge key={label} variant="warning" className="text-[10px]">
                {label}
              </Badge>
            ))}
            {openBreakers > 0 && (
              <Badge variant="reach" className="text-[10px]">
                {openBreakers} Host OPEN
              </Badge>
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            {controlsCollapsed ? "Expand" : "Collapse"}
            {controlsCollapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </span>
        </button>

        {!controlsCollapsed && (
          <div className="space-y-3 border-t border-border/70 p-3">
            {queue && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(
                  [
                    ["QUEUED", "Queued", "text-accent-text"],
                    ["FETCHING", "Fetching", "text-info-foreground"],
                    ["REQUEUED", "Requeued", "text-warning-foreground"],
                    ["COMPLETED", "Completed", "text-success-foreground"],
                    ["FAILED", "Failed", "text-danger-foreground"],
                  ] as const
                ).map(([key, label, tone]) => (
                  <div
                    key={key}
                    className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-center"
                  >
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      {label}
                    </p>
                    <p className={cn("text-base font-bold tabular-nums", tone)}>
                      {queue.counts[key].toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {settings && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    setPendingChange({
                      label: settings.submissionsPaused
                        ? "Resume New Submissions"
                        : "Pause New Submissions",
                      patch: { submissionsPaused: !settings.submissionsPaused },
                      destructive: !settings.submissionsPaused,
                    })
                  }
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    settings.submissionsPaused
                      ? "border-danger-border bg-danger-soft text-danger-foreground"
                      : "border-border bg-background hover:bg-surface-hover",
                    interactivePressClass,
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <PauseCircle className="h-3.5 w-3.5" />
                    New Submissions
                  </span>
                  <Badge
                    variant={settings.submissionsPaused ? "reach" : "safe"}
                  >
                    {settings.submissionsPaused ? "Paused" : "Open"}
                  </Badge>
                </button>

                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    setPendingChange({
                      label: settings.chartsEnabled
                        ? "Hide Distribution Charts"
                        : "Enable Distribution Charts",
                      patch: { chartsEnabled: !settings.chartsEnabled },
                    })
                  }
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60",
                    interactivePressClass,
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <BarChart3 className="h-3.5 w-3.5" />
                    Charts
                  </span>
                  <Badge variant={settings.chartsEnabled ? "safe" : "warning"}>
                    {settings.chartsEnabled ? "On" : "Off"}
                  </Badge>
                </button>

                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    setPendingChange({
                      label: settings.championsEnabled
                        ? "Hide Top Rankers Board"
                        : "Enable Top Rankers Board",
                      patch: { championsEnabled: !settings.championsEnabled },
                    })
                  }
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60",
                    interactivePressClass,
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Trophy className="h-3.5 w-3.5" />
                    Top Rankers
                  </span>
                  <Badge
                    variant={settings.championsEnabled ? "safe" : "warning"}
                  >
                    {settings.championsEnabled ? "On" : "Off"}
                  </Badge>
                </button>
              </div>
            )}

            {queue && queue.hosts.length > 0 && (
              <div className="divide-y divide-border/70 rounded-lg border border-border bg-background">
                {queue.hosts.map((h) => (
                  <div
                    key={h.host}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium">{h.host}</span>
                      <Badge variant={breakerBadgeVariant(h.breakerState)}>
                        {h.breakerState}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        In-flight: {h.inFlight}/{h.currentConcurrency}
                      </span>
                      <span>
                        Fail rate: {h.failureRatePct}% ({h.windowFailures}/
                        {h.windowTotal})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {settings && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Badge variant="neutral" className="tabular-nums">
                  Concurrency: {settings.hostConcurrency}–
                  {settings.fetchMaxConcurrency}
                </Badge>
                <Badge variant="neutral" className="tabular-nums">
                  Timeout: {Math.round(settings.fetchTimeoutMs / 1000)}s
                </Badge>
                <Badge variant="neutral" className="tabular-nums">
                  Max HTML: {maxHtmlMb} MB
                </Badge>
                <Badge variant="neutral" className="tabular-nums">
                  Min Norm Samples: {settings.minShiftSamplesForNorm}
                </Badge>
                <Badge variant="neutral" className="tabular-nums">
                  Submit Cap: {settings.rateLimitSubmissionsPerMin}/min
                </Badge>
                <Badge variant="neutral" className="tabular-nums">
                  Retention: {settings.rawHtmlRetentionDays}d
                </Badge>
                <span className="ml-auto text-[10.5px] text-muted-foreground">
                  External uptime probe:{" "}
                  <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[10px]">
                    GET /health/ready
                  </code>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <TelegramSettingsDrawer
        open={telegramOpen}
        onOpenChange={setTelegramOpen}
        canEdit={canEdit}
        onSaved={onRefetchAll}
      />

      <Dialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingChange(null);
            setModalReason("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>{pendingChange?.label ?? "Confirm Change"}</DialogTitle>
          <DialogDescription>
            Provide a short audit reason. This kill-switch change broadcasts
            live without restarting the API.
          </DialogDescription>
          <div className="mt-3 space-y-1.5">
            <Label htmlFor="kill-switch-reason" className="text-xs">
              Audit Reason
            </Label>
            <Input
              id="kill-switch-reason"
              placeholder="e.g., High load spike during key release"
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPendingChange(null);
                setModalReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant={pendingChange?.destructive ? "danger" : "default"}
              loading={updateMutation.isPending}
              disabled={!modalReason.trim()}
              onClick={confirmModalChange}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Confirm Toggle
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
