"use client";

import type { MeProfileChangeRequestDto } from "@repo/shared";
import { ArrowRight, ClipboardList, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function formatStatusLabel(
  status: MeProfileChangeRequestDto["status"],
): string {
  switch (status) {
    case "AUTO_APPROVED":
      return "Auto-Approved";
    case "APPROVED":
      return "Approved";
    case "REJECTED":
      return "Declined";
    default:
      return "Pending";
  }
}

export function ProfileRequestsTab({
  requests,
  loading,
  onGoToExams,
}: {
  requests: MeProfileChangeRequestDto[];
  loading: boolean;
  onGoToExams?: () => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface py-14 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-accent" />
        Loading requests...
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <section className="rounded-2xl border border-border bg-surface px-6 py-14 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-muted text-muted-foreground">
          <ClipboardList className="h-5 w-5" />
        </div>
        <h2 className="text-sm font-bold text-foreground sm:text-base">
          No change requests yet
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
          Need to fix your category, gender, region, or language? Open any
          scorecard and tap{" "}
          <strong className="text-foreground">Request Change</strong>.
        </p>
        {onGoToExams && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-5"
            onClick={onGoToExams}
          >
            View My Exams
          </Button>
        )}
      </section>
    );
  }

  const approvedCount = requests.filter(
    (r) => r.status === "APPROVED" || r.status === "AUTO_APPROVED",
  ).length;
  const pendingCount = requests.filter((r) => r.status === "PENDING").length;
  const rejectedCount = requests.filter((r) => r.status === "REJECTED").length;

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left: Concise Summary Panel (eliminates empty right void) */}
      <aside className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-xs lg:sticky lg:top-20 lg:col-span-4">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-foreground">Change Requests</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Track category, gender, region, and language corrections submitted
            from your scorecards.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface-muted/55 px-2 py-2.5">
            <div className="font-mono text-lg leading-none font-extrabold text-foreground tabular-nums">
              {approvedCount}
            </div>
            <div className="mt-1 text-[10px] font-medium text-muted-foreground">
              Approved
            </div>
          </div>
          <div className="rounded-xl bg-surface-muted/55 px-2 py-2.5">
            <div className="font-mono text-lg leading-none font-extrabold text-foreground tabular-nums">
              {pendingCount}
            </div>
            <div className="mt-1 text-[10px] font-medium text-muted-foreground">
              Pending
            </div>
          </div>
          <div className="rounded-xl bg-surface-muted/55 px-2 py-2.5">
            <div className="font-mono text-lg leading-none font-extrabold text-foreground tabular-nums">
              {rejectedCount}
            </div>
            <div className="mt-1 text-[10px] font-medium text-muted-foreground">
              Declined
            </div>
          </div>
        </div>

        <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
          First correction within 24 hours is usually auto-approved. Follow-up
          edits are reviewed by a moderator and update ranks automatically.
        </p>
      </aside>

      {/* Right: Unified Hairline Timeline List */}
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-xs lg:col-span-8">
        {requests.map((r) => {
          const diffs: Array<{ label: string; from: string; to: string }> = [];
          if (
            r.currentDetails.verticalCategory !==
            r.requestedDetails.verticalCategory
          ) {
            diffs.push({
              label: "Category",
              from: r.currentDetails.verticalCategory,
              to: r.requestedDetails.verticalCategory,
            });
          }
          if (
            r.currentDetails.horizontalCategory !==
            r.requestedDetails.horizontalCategory
          ) {
            diffs.push({
              label: "Horizontal",
              from: r.currentDetails.horizontalCategory,
              to: r.requestedDetails.horizontalCategory,
            });
          }
          if (r.currentDetails.gender !== r.requestedDetails.gender) {
            diffs.push({
              label: "Gender",
              from: r.currentDetails.gender,
              to: r.requestedDetails.gender,
            });
          }
          if (
            (r.currentDetails.regionCode ?? "") !==
            (r.requestedDetails.regionCode ?? "")
          ) {
            diffs.push({
              label: "Region",
              from: r.currentDetails.regionCode ?? "—",
              to: r.requestedDetails.regionCode ?? "—",
            });
          }
          if (
            r.currentDetails.paperLanguage !== r.requestedDetails.paperLanguage
          ) {
            diffs.push({
              label: "Language",
              from: r.currentDetails.paperLanguage,
              to: r.requestedDetails.paperLanguage,
            });
          }

          const isApproved =
            r.status === "APPROVED" || r.status === "AUTO_APPROVED";
          const isRejected = r.status === "REJECTED";

          return (
            <article key={r.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <h3 className="truncate text-sm font-bold text-foreground">
                    {r.examCycleName}
                  </h3>
                  <p className="text-[11.5px] text-muted-foreground tabular-nums">
                    Roll {r.rollNumber} · {formatShortDate(r.createdAt)}
                    {r.reviewedAt
                      ? ` · Reviewed ${formatShortDate(r.reviewedAt)}`
                      : ""}
                  </p>
                </div>
                <Badge
                  variant={
                    isApproved ? "safe" : isRejected ? "reach" : "warning"
                  }
                  className="shrink-0"
                >
                  {formatStatusLabel(r.status)}
                </Badge>
              </div>

              {diffs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {diffs.map((d) => (
                    <span
                      key={d.label}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted/60 px-2.5 py-1 text-[11px]"
                    >
                      <span className="text-muted-foreground">{d.label}:</span>
                      <span className="font-mono text-muted-foreground line-through">
                        {d.from}
                      </span>
                      <ArrowRight className="h-3 w-3 text-muted-foreground" />
                      <span
                        className={cn(
                          "font-mono font-bold",
                          isApproved
                            ? "text-success-foreground"
                            : isRejected
                              ? "text-danger-foreground"
                              : "text-foreground",
                        )}
                      >
                        {d.to}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {r.resolutionNote && (
                <p className="rounded-xl bg-surface-muted/45 px-3 py-2 text-xs text-muted-foreground">
                  <strong className="text-foreground">Note:</strong>{" "}
                  {r.resolutionNote}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
