"use client";

import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldAlert,
  UserMinus,
} from "lucide-react";
import Link from "next/link";
import {
  formatActionTitle,
  getActionBadgeVariant,
  summarizeAuditChange,
} from "@/components/admin/audit/json-diff";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";

export function UserDetailDrawer({
  userId,
  open,
  onOpenChange,
  canUnclaim,
  onUnclaim,
}: {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canUnclaim: boolean;
  onUnclaim: (target: {
    id: string;
    rollNumber: string;
    candidateName: string;
    ownerEmail: string;
  }) => void;
}) {
  const detailQuery = useQuery({
    queryKey: ["admin", "users", "detail", userId],
    queryFn: () => adminApi.getAdminUserDetail(userId ?? ""),
    enabled: Boolean(open && userId),
  });

  const data = detailQuery.data;

  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={data?.user.name || "Account Details"}
      description={data?.user.email ?? userId ?? ""}
      widthClassName="max-w-2xl"
    >
      {detailQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading account details...
        </div>
      ) : !data ? (
        <p className="py-10 text-center text-xs text-muted-foreground">
          Could not load this user account.
        </p>
      ) : (
        <div className="space-y-5 text-xs">
          {/* Account Header Summary */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[10px] text-muted-foreground uppercase">
                Role
              </p>
              <Badge
                variant={
                  data.user.role === "SUPER_ADMIN"
                    ? "safe"
                    : data.user.role === "USER"
                      ? "neutral"
                      : "info"
                }
                className="mt-1 text-[10px]"
              >
                {data.user.role}
              </Badge>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[10px] text-muted-foreground uppercase">
                Claimed
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {data.user.claimedCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[10px] text-muted-foreground uppercase">
                Multi-Roll Cycles
              </p>
              <p
                className={`mt-1 text-lg font-bold tabular-nums ${
                  data.user.multiRollCycleCount > 0
                    ? "text-warning-foreground"
                    : "text-foreground"
                }`}
              >
                {data.user.multiRollCycleCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[10px] text-muted-foreground uppercase">
                Blocked Claims
              </p>
              <p
                className={`mt-1 text-lg font-bold tabular-nums ${
                  data.user.blockedClaimsCount > 0
                    ? "text-danger-foreground"
                    : "text-foreground"
                }`}
              >
                {data.user.blockedClaimsCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            {data.user.providers.map((p) => (
              <Badge key={p} variant="info" className="text-[10px] capitalize">
                {p === "credential" ? "Email / Password" : p}
              </Badge>
            ))}
            <span>
              Joined {format(new Date(data.user.createdAt), "dd MMM yyyy")}
            </span>
            {data.user.lastActiveAt && (
              <span>
                · Active{" "}
                {formatDistanceToNow(new Date(data.user.lastActiveAt), {
                  addSuffix: true,
                })}
              </span>
            )}
            <span>· {data.user.activeSessionsCount} active session(s)</span>
          </div>

          {data.user.multiRollCycleCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-[11px] text-warning-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This account owns multiple different roll numbers in{" "}
                <strong>{data.user.multiRollCycleCount}</strong> exam cycle(s)
                (for example from testing before the fake-claim guard). Review
                or unclaim extra rolls below.
              </span>
            </div>
          )}

          {/* Claimed Scorecards */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-foreground">
              Claimed Scorecards ({data.submissions.length})
            </h3>
            {data.submissions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-[11px] text-muted-foreground">
                No scorecards claimed on this account yet.
              </p>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {data.submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2.5 p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                          {sub.rollNumber}
                        </span>
                        <span className="truncate text-xs font-medium text-foreground">
                          {sub.candidateName}
                        </span>
                        {sub.hasPasscode && (
                          <KeyRound className="h-3 w-3 shrink-0 text-warning" />
                        )}
                        {sub.isQuarantined && (
                          <Badge variant="warning" className="text-[10px]">
                            Quarantined
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {sub.examCycleName} · {sub.verticalCategory}
                        {sub.rawScore
                          ? ` · Raw ${Number(sub.rawScore).toFixed(2)}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                      >
                        <Link
                          href={`/admin/candidates?cycle=${encodeURIComponent(sub.examCycleId)}&q=${encodeURIComponent(sub.rollNumber)}`}
                        >
                          <ExternalLink className="h-3 w-3" />
                          Inspect
                        </Link>
                      </Button>
                      {canUnclaim && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] text-warning-foreground hover:border-warning"
                          onClick={() =>
                            onUnclaim({
                              id: sub.id,
                              rollNumber: sub.rollNumber,
                              candidateName: sub.candidateName,
                              ownerEmail: data.user.email,
                            })
                          }
                        >
                          <UserMinus className="h-3 w-3" />
                          Unclaim
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Claim & Security Audit Events */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-accent" />
                Recent Claim &amp; Security Events
              </h3>
              <Link
                href={`/admin/audit?cat=SECURITY&actor=${encodeURIComponent(data.user.id)}`}
                className="text-[11px] font-medium text-accent hover:underline"
              >
                Full audit view →
              </Link>
            </div>
            {data.recentSecurityEvents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-[11px] text-muted-foreground">
                No claim or security events recorded for this account.
              </p>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {data.recentSecurityEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={getActionBadgeVariant(ev.action)}
                          className="text-[10px]"
                        >
                          {formatActionTitle(ev.action)}
                        </Badge>
                        <span className="truncate text-[11px] text-muted-foreground">
                          {summarizeAuditChange(ev.action, null, ev.afterJson)}
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                      {formatDistanceToNow(new Date(ev.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </DetailDrawer>
  );
}
