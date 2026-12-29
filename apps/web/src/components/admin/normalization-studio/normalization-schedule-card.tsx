"use client";

import type { NormScheduleMode } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Loader2, Play, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";

const MODE_OPTIONS: Array<{
  value: NormScheduleMode;
  label: string;
  hint: string;
}> = [
  {
    value: "AUTO_SMART",
    label: "Smart Auto (Recommended)",
    hint: "Skips idle exams · Daytime cooldown when active + guaranteed nightly IST pass",
  },
  {
    value: "DAILY_SCHEDULED",
    label: "Midnight / Daily Only",
    hint: "Lowest DB load · Runs once per day at your chosen IST time",
  },
  {
    value: "INTERVAL_ONLY",
    label: "Fixed Interval",
    hint: "Runs on timer strictly when new sheets arrive",
  },
];

export function NormalizationScheduleCard({
  examCycleId,
  canEdit,
  onRebuilt,
}: {
  examCycleId: string;
  canEdit: boolean;
  onRebuilt?: () => void;
}) {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["admin", "runtime-settings"],
    queryFn: adminApi.getRuntimeSettings,
  });

  const [mode, setMode] = useState<NormScheduleMode>("AUTO_SMART");
  const [dailyTime, setDailyTime] = useState("00:00");
  const [intervalMs, setIntervalMs] = useState(900_000);

  useEffect(() => {
    const s = settingsQuery.data?.settings;
    if (!s) return;
    setMode(s.normScheduleMode);
    setDailyTime(s.normDailyRunTimeIst);
    setIntervalMs(s.aggregatorIntervalMs);
  }, [settingsQuery.data?.settings]);

  const saveMutation = useMutation({
    mutationFn: () =>
      adminApi.updateRuntimeSettings({
        normScheduleMode: mode,
        normDailyRunTimeIst: dailyTime,
        aggregatorIntervalMs: intervalMs,
        reason: `Updated normalization schedule to ${mode} (${dailyTime} IST, ${Math.round(intervalMs / 60_000)}m)`,
      }),
    ...createOptimisticCachePatch<
      { settings: NonNullable<typeof settings> },
      void
    >({
      queryClient,
      queryKey: ["admin", "runtime-settings"],
      errorPrefix: "Could not save schedule",
      patch: (old) => ({
        settings: {
          ...old.settings,
          normScheduleMode: mode,
          normDailyRunTimeIst: dailyTime,
          aggregatorIntervalMs: intervalMs,
        },
      }),
    }),
    onSuccess: () => {
      toast.success("Auto-normalization schedule saved");
    },
  });

  const runNowMutation = useMutation({
    mutationFn: () => adminApi.runNormalizationNow(examCycleId),
    onSuccess: (res) => {
      toast.success(
        `Rebuilt snapshot for ${res.totalVerified.toLocaleString()} verified sheet(s) (threshold ${res.minShiftSamplesForNorm}+)`,
      );
      onRebuilt?.();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const settings = settingsQuery.data?.settings;
  const dirty =
    Boolean(settings) &&
    (mode !== settings?.normScheduleMode ||
      dailyTime !== settings?.normDailyRunTimeIst ||
      intervalMs !== settings?.aggregatorIntervalMs);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-accent" />
          <div>
            <h2 className="text-xs font-bold text-foreground">
              Auto-Normalization Schedule (Zero Manual Babysitting)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              New exam cycles auto-assign their board preset. Idle exams execute
              0 heavy queries.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {settings?.normLastDailyRunDateIst && (
            <Badge variant="neutral" className="text-[10px] tabular-nums">
              Last daily: {settings.normLastDailyRunDateIst}
            </Badge>
          )}
          <Button
            size="sm"
            variant="outline"
            loading={runNowMutation.isPending}
            loadingText="Rebuilding..."
            disabled={!canEdit || !examCycleId}
            tooltip="Rebuild normalization & rank snapshot for this exam cycle right now"
            onClick={() => runNowMutation.mutate()}
            className="h-8 gap-1.5 text-xs"
          >
            <Play className="h-3.5 w-3.5" />
            Run Now
          </Button>
        </div>
      </div>

      {settingsQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={settingsQuery.error}
          isRetrying={settingsQuery.isFetching}
          onRetry={() => void settingsQuery.refetch()}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <div className="space-y-1 sm:col-span-2 lg:col-span-1">
          <Label className="text-[10px] uppercase text-muted-foreground">
            Schedule Mode
          </Label>
          <Select
            disabled={!canEdit}
            value={mode}
            onValueChange={(v) => setMode(v as NormScheduleMode)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label
            htmlFor="norm-daily-time"
            className="text-[10px] uppercase text-muted-foreground"
          >
            Daily Run Time (IST)
          </Label>
          <Input
            id="norm-daily-time"
            type="time"
            disabled={!canEdit || mode === "INTERVAL_ONLY"}
            value={dailyTime}
            onChange={(e) => setDailyTime(e.target.value)}
            className="h-8 font-mono text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[10px] uppercase text-muted-foreground">
            Active Cooldown
          </Label>
          <Select
            disabled={!canEdit || mode === "DAILY_SCHEDULED"}
            value={String(intervalMs)}
            onValueChange={(v) => setIntervalMs(Number(v))}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="120000">Every 2 min</SelectItem>
              <SelectItem value="300000">Every 5 min</SelectItem>
              <SelectItem value="900000">Every 15 min</SelectItem>
              <SelectItem value="1800000">Every 30 min</SelectItem>
              <SelectItem value="3600000">Every 60 min</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-end">
          <Button
            size="sm"
            disabled={!canEdit || !dirty || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="h-8 w-full gap-1.5 text-xs"
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Schedule
          </Button>
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {MODE_OPTIONS.find((o) => o.value === mode)?.hint}
      </p>
    </Card>
  );
}
