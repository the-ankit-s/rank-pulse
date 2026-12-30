"use client";

import type { RuntimeSettingsDto } from "@repo/shared";
import { Activity, ArrowRight, Calculator, Clock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import type { AdminOverviewResponse } from "@/lib/admin-api";
import { computeNextNormalizationRun } from "@/lib/admin/prefs";
import { cn } from "@/lib/utils";

export function VelocityNormStrip({
  cycleSuffix,
  overview,
  settings,
  canOpenNormalization,
  canOpenCandidates,
  compact,
}: {
  cycleSuffix: string;
  overview: AdminOverviewResponse | null;
  settings: RuntimeSettingsDto | undefined;
  canOpenNormalization: boolean;
  canOpenCandidates: boolean;
  compact: boolean;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const velocity = overview?.velocity;
  const buckets = velocity?.buckets ?? [];
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const partialCount = overview?.submissions.partialCount ?? 0;

  const schedule = computeNextNormalizationRun(
    settings ?? null,
    overview?.rankRefreshAt ?? null,
    nowMs,
  );

  return (
    <div className={cn("grid lg:grid-cols-12", compact ? "gap-3" : "gap-4")}>
      <Card
        className={cn(
          "flex min-w-0 flex-wrap items-center justify-between gap-4 lg:col-span-7",
          compact ? "px-3.5 py-2.5" : "px-4 py-3.5",
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Activity className="h-3.5 w-3.5 text-accent" />
              Submission Velocity (12h)
              <HelpTooltip content="Hourly count of completed (non-partial) submissions over the last 12 UTC hours. Hover any bar to see exact counts." />
            </span>
            {partialCount > 0 && canOpenCandidates && (
              <Link
                href={`/admin/candidates${cycleSuffix ? `${cycleSuffix}&status=PARTIAL` : "?status=PARTIAL"}`}
              >
                <Badge variant="warning" className="text-[10px] tabular-nums">
                  {partialCount} partial live
                </Badge>
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
            <span>
              5m:{" "}
              <strong className="text-foreground">
                {velocity ? velocity.last5m.toLocaleString() : "—"}
              </strong>
            </span>
            <span>
              15m:{" "}
              <strong className="text-foreground">
                {velocity ? velocity.last15m.toLocaleString() : "—"}
              </strong>
            </span>
            <span>
              12h:{" "}
              <strong className="text-foreground">
                {velocity ? velocity.last12hTotal.toLocaleString() : "—"}
              </strong>
            </span>
          </div>
        </div>

        <div
          className="flex h-10 items-end gap-1"
          role="img"
          aria-label="12-hour submission velocity sparkline"
        >
          {buckets.length === 0 ? (
            <span className="text-[11px] text-muted-foreground">
              No recent buckets
            </span>
          ) : (
            buckets.map((bucket) => {
              const heightPct =
                bucket.count === 0
                  ? 10
                  : Math.max(18, Math.round((bucket.count / maxCount) * 100));
              const label = `${bucket.hourIso.slice(11, 16)} UTC: ${bucket.count} submission${bucket.count === 1 ? "" : "s"}`;
              return (
                <div
                  key={bucket.hourIso}
                  title={label}
                  className="flex h-full w-2.5 items-end"
                >
                  <span
                    className={cn(
                      "block w-full rounded-t-sm transition-all",
                      bucket.count > 0 ? "bg-accent" : "bg-surface-muted",
                    )}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })
          )}
        </div>
      </Card>

      <Card
        className={cn(
          "flex min-w-0 flex-wrap items-center justify-between gap-3 lg:col-span-5",
          compact ? "px-3.5 py-2.5" : "px-4 py-3.5",
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Calculator className="h-3.5 w-3.5 text-info" />
              Normalization Schedule
              <HelpTooltip content="When the background aggregator rebuilds shift curves and rank snapshots. Configured under Live Settings." />
            </span>
            <Badge variant="info" className="text-[10px]">
              {schedule.modeLabel}
            </Badge>
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {schedule.detailLabel}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div className="text-right">
            <p className="inline-flex items-center gap-1 font-mono text-sm font-bold text-foreground tabular-nums">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              {schedule.countdownLabel}
            </p>
            {canOpenNormalization && (
              <Link
                href={`/admin/normalization${cycleSuffix}`}
                className="flex items-center justify-end gap-0.5 text-[11px] font-medium text-accent hover:underline"
              >
                Configure
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
