"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  BellOff,
  CheckCircle2,
  Database,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TelegramSettingsDrawer } from "@/components/admin/telegram-settings-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

export function UptimeAlertsCard({ canTest }: { canTest: boolean }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { data, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "alerts", "status"],
    queryFn: adminApi.getAlertsStatus,
    refetchInterval: 30_000,
  });

  const testMutation = useMutation({
    mutationFn: adminApi.sendTestAlert,
    onSuccess: () => {
      toast.success("Test alert sent to Telegram! Check your phone.");
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  if (isError) {
    return (
      <QueryErrorState
        variant="inline"
        title="Could not load uptime status"
        error={error}
        isRetrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }

  const readiness = data?.readiness;
  const telegramConfigured = Boolean(data?.telegramConfigured);
  const statusVariant =
    readiness?.status === "ok"
      ? "safe"
      : readiness?.status === "degraded"
        ? "warning"
        : readiness
          ? "reach"
          : "neutral";

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              telegramConfigured
                ? "bg-success-soft text-success-foreground"
                : "bg-warning-soft text-warning-foreground",
            )}
          >
            {telegramConfigured ? (
              <Bell className="h-4 w-4" />
            ) : (
              <BellOff className="h-4 w-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Uptime &amp; Telegram Phone Alerts
              </h2>
              <Badge variant={statusVariant} className="text-[10px] uppercase">
                {readiness?.status ?? "loading"}
              </Badge>
              <Badge
                variant={telegramConfigured ? "safe" : "warning"}
                className="text-[10px]"
              >
                {telegramConfigured ? "Telegram Ready" : "Not Configured"}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Critical outages (DB down, worker stalled) ring with sound.
              Warnings (DLQ &ge; {data?.dlqThreshold ?? 5}, host pause &gt; 5m)
              and recoveries send silently.
            </p>
          </div>
        </div>

        {canTest && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={telegramConfigured ? "outline" : "default"}
              tooltip="Configure encrypted Telegram Bot Token, Chat ID, alert switches, quiet hours & public channel"
              onClick={() => setSettingsOpen(true)}
            >
              <Bell className="h-3.5 w-3.5" />
              Configure Telegram
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={testMutation.isPending}
              loadingText="Sending..."
              disabled={!telegramConfigured}
              tooltip={
                telegramConfigured
                  ? "Send a real test message to your configured Telegram chat"
                  : "Save Bot Token & Chat ID in Configure Telegram first"
              }
              onClick={() => testMutation.mutate()}
            >
              <Send className="h-3.5 w-3.5" />
              Send Test Alert
            </Button>
          </div>
        )}
      </div>

      {readiness && (
        <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <Database
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                readiness.database.ok ? "text-success" : "text-danger",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">PostgreSQL</p>
              <p className="font-semibold tabular-nums">
                {readiness.database.ok
                  ? `OK${readiness.database.latencyMs !== null ? ` · ${readiness.database.latencyMs}ms` : ""}`
                  : "Down"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <Activity
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                readiness.worker.stale ? "text-danger" : "text-success",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Fetch Worker</p>
              <p className="font-semibold tabular-nums">
                {readiness.worker.stale
                  ? `Stale (${readiness.worker.heartbeatAgeSec}s)`
                  : readiness.worker.heartbeatAgeSec !== null
                    ? `Live · ${readiness.worker.heartbeatAgeSec}s ago`
                    : readiness.worker.enabled
                      ? "Starting"
                      : "Disabled"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <ShieldAlert
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                readiness.queue.dlqOpenCount > 0
                  ? "text-warning"
                  : "text-success",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Open DLQ Jobs</p>
              <p className="font-semibold tabular-nums">
                {readiness.queue.dlqOpenCount}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <CheckCircle2
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                (data?.activeAlerts.length ?? 0) === 0
                  ? "text-success"
                  : "text-danger",
              )}
            />
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">Active Alerts</p>
              <p className="font-semibold tabular-nums">
                {data?.activeAlerts.length ?? 0} firing
              </p>
            </div>
          </div>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Tip: For alerts even if the entire VPS loses power, point a free
        external monitor (e.g., UptimeRobot or BetterStack) at{" "}
        <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[10px]">
          GET /health/ready
        </code>
        .
      </p>

      <TelegramSettingsDrawer
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        canEdit={canTest}
        onSaved={() => void refetch()}
      />
    </Card>
  );
}
