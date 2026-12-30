"use client";

import type { FetchQueueAdminStatus, RuntimeSettingsDto } from "@repo/shared";
import { AlertTriangle, ArrowRight, ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { AdminOverviewResponse, adminApi } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

type AlertsStatusData = Awaited<ReturnType<typeof adminApi.getAlertsStatus>>;

interface IncidentItem {
  id: string;
  severity: "critical" | "warning";
  title: string;
  detail: string;
  href: string;
  cta: string;
}

const SNOOZE_KEY = "rankpulse.admin.overview.snoozedWarnings";

export function IncidentBanner({
  cycleSuffix,
  overview,
  queue,
  settings,
  alerts,
  parseFailureRate,
  parseFailureThreshold,
  compact,
}: {
  cycleSuffix: string;
  overview: AdminOverviewResponse | null;
  queue: FetchQueueAdminStatus | undefined;
  settings: RuntimeSettingsDto | undefined;
  alerts: AlertsStatusData | undefined;
  parseFailureRate: number;
  parseFailureThreshold: number;
  compact: boolean;
}) {
  const [snoozed, setSnoozed] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SNOOZE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSnoozed(parsed.filter((v): v is string => typeof v === "string"));
        }
      }
    } catch {
      // Ignore storage access issues.
    }
  }, []);

  const dismissWarning = (id: string) => {
    setSnoozed((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try {
        window.sessionStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write issues.
      }
      return next;
    });
  };

  const incidents: IncidentItem[] = [];

  if (alerts?.readiness && !alerts.readiness.database.ok) {
    incidents.push({
      id: "db-down",
      severity: "critical",
      title: "PostgreSQL unreachable",
      detail: "Database health check failed. Investigate immediately.",
      href: "/admin/settings",
      cta: "Open Settings",
    });
  }

  if (alerts?.readiness.worker.stale) {
    incidents.push({
      id: "worker-stale",
      severity: "critical",
      title: "Fetch worker heartbeat stale",
      detail: `Last heartbeat ${alerts.readiness.worker.heartbeatAgeSec ?? "?"}s ago.`,
      href: `/admin/queue${cycleSuffix}`,
      cta: "Open Queue",
    });
  }

  const openHosts = (queue?.hosts ?? []).filter(
    (h) => h.breakerState === "OPEN",
  );
  if (openHosts.length > 0) {
    incidents.push({
      id: `breaker-open-${openHosts.map((h) => h.host).join(",")}`,
      severity: "critical",
      title: `${openHosts.length} host circuit breaker${openHosts.length > 1 ? "s" : ""} OPEN`,
      detail: `Paused hosts: ${openHosts.map((h) => h.host).join(", ")}`,
      href: `/admin/queue${cycleSuffix}`,
      cta: "Inspect Breakers",
    });
  }

  if (settings?.submissionsPaused) {
    incidents.push({
      id: "submissions-paused",
      severity: "critical",
      title: "New submissions paused",
      detail: "Emergency kill switch is ON — students cannot submit URLs.",
      href: "/admin/settings?tab=fetch",
      cta: "Resume",
    });
  }

  const parseTotal = overview?.parseWindow.total ?? 0;
  if (parseTotal > 0 && parseFailureRate >= parseFailureThreshold) {
    incidents.push({
      id: "parse-fail-spike",
      severity: "warning",
      title: `Parse failure rate ${parseFailureRate.toFixed(1)}% (limit ${parseFailureThreshold.toFixed(1)}%)`,
      detail: `${overview?.parseWindow.failed ?? 0} of ${parseTotal} recent parses failed.`,
      href: `/admin/parser${cycleSuffix ? `${cycleSuffix}&tab=captures` : "?tab=captures"}`,
      cta: "Failed HTML",
    });
  }

  const dlqOpen =
    alerts?.readiness.queue.dlqOpenCount ?? overview?.counts.dlqOpenCount ?? 0;
  if (dlqOpen > 0) {
    incidents.push({
      id: `dlq-open-${dlqOpen}`,
      severity: "warning",
      title: `${dlqOpen} dead-letter job${dlqOpen > 1 ? "s" : ""} open`,
      detail: "Exhausted jobs need review or replay in the DLQ.",
      href: `/admin/queue${cycleSuffix ? `${cycleSuffix}&qtab=dlq` : "?qtab=dlq"}`,
      cta: "Open DLQ",
    });
  }

  const failedJobs = overview?.counts.queueFailedCount ?? 0;
  if (failedJobs > 0) {
    incidents.push({
      id: `queue-failed-${failedJobs}`,
      severity: "warning",
      title: `${failedJobs} failed fetch job${failedJobs > 1 ? "s" : ""} in cycle`,
      detail: "Retry or inspect error codes in Submission Queue.",
      href: `/admin/queue${cycleSuffix ? `${cycleSuffix}&qstatus=FAILED` : "?qstatus=FAILED"}`,
      cta: "Retry Failed",
    });
  }

  const blockedClaims = overview?.counts.blockedClaims24hCount ?? 0;
  if (blockedClaims > 0) {
    incidents.push({
      id: `blocked-claims-${blockedClaims}`,
      severity: "warning",
      title: `${blockedClaims} suspicious claim${blockedClaims > 1 ? "s" : ""} blocked (24h)`,
      detail: "Fake-claim guard intercepted high-risk ownership attempts.",
      href: "/admin/audit?cat=SECURITY&range=24H",
      cta: "Inspect Logs",
    });
  }

  const firingAlerts = alerts?.activeAlerts ?? [];
  if (
    firingAlerts.length > 0 &&
    openHosts.length === 0 &&
    !alerts?.readiness.worker.stale
  ) {
    incidents.push({
      id: `active-alerts-${firingAlerts.length}`,
      severity: "warning",
      title: `${firingAlerts.length} active alert${firingAlerts.length > 1 ? "s" : ""} firing`,
      detail: firingAlerts[0]?.title ?? "Review alert conditions.",
      href: "/admin/telegram",
      cta: "View Alerts",
    });
  }

  const visible = incidents.filter(
    (item) => item.severity === "critical" || !snoozed.includes(item.id),
  );
  if (visible.length === 0) return null;

  const hasCritical = visible.some((v) => v.severity === "critical");

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-xl border transition-colors",
        hasCritical
          ? "border-danger-border bg-danger-soft/70"
          : "border-warning-border bg-warning-soft/70",
        compact ? "p-2.5" : "p-3.5",
      )}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {hasCritical ? (
            <ShieldAlert className="h-4 w-4 shrink-0 text-danger" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          )}
          <span
            className={cn(
              "text-xs font-semibold",
              hasCritical
                ? "text-danger-foreground"
                : "text-warning-foreground",
            )}
          >
            Action Required · {visible.length} active issue
            {visible.length > 1 ? "s" : ""}
          </span>
        </div>
        <Badge
          variant={hasCritical ? "reach" : "warning"}
          className="text-[10px]"
        >
          {hasCritical ? "Critical pinned" : "Warnings snoozable"}
        </Badge>
      </div>

      <ul className="space-y-1.5">
        {visible.map((item) => (
          <li
            key={item.id}
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-surface/90 px-3 text-xs",
              compact ? "py-1.5" : "py-2",
              item.severity === "critical"
                ? "border-danger-border"
                : "border-warning-border",
            )}
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Badge
                variant={item.severity === "critical" ? "reach" : "warning"}
                className="text-[10px] uppercase"
              >
                {item.severity}
              </Badge>
              <span className="font-semibold text-foreground">
                {item.title}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">
                {item.detail}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href={item.href}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
              >
                {item.cta}
                <ArrowRight className="h-3 w-3" />
              </Link>
              {item.severity === "warning" && (
                <button
                  type="button"
                  aria-label={`Snooze warning: ${item.title}`}
                  onClick={() => dismissWarning(item.id)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
