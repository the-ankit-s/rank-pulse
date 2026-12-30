"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { ReasonActionDialog } from "@/components/admin/candidates/candidate-dialogs";
import { UserDetailDrawer } from "@/components/admin/users/user-detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

function UsersContent() {
  const { user, refetchOverview } = useAdminContext();
  const queryClient = useQueryClient();
  const canUnclaim = isSuperAdmin(user.role);

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [role, setRole] = useQueryState(
    "role",
    parseAsString.withDefault("ALL"),
  );
  const [provider, setProvider] = useQueryState(
    "provider",
    parseAsString.withDefault("ALL"),
  );
  const [multiRollOnly, setMultiRollOnly] = useQueryState(
    "multiRoll",
    parseAsString.withDefault(""),
  );
  const [selectedUserId, setSelectedUserId] = useQueryState(
    "selected",
    parseAsString.withDefault(""),
  );

  const [unclaimTarget, setUnclaimTarget] = useState<{
    id: string;
    rollNumber: string;
    candidateName: string;
    ownerEmail: string;
  } | null>(null);

  const queryParams = useMemo(
    () => ({
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(role !== "ALL"
        ? { role: role as "USER" | "SUPER_ADMIN" | "KEY_MODERATOR" | "SUPPORT" }
        : {}),
      ...(provider !== "ALL"
        ? { provider: provider as "google" | "credential" }
        : {}),
      ...(multiRollOnly === "true" ? { hasMultiRoll: true } : {}),
      limit: 100,
      offset: 0,
    }),
    [q, role, provider, multiRollOnly],
  );

  const usersQuery = useQuery({
    queryKey: ["admin", "users", "list", queryParams],
    queryFn: () => adminApi.listAdminUsers(queryParams),
  });

  const unclaimMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminApi.unclaimCandidate(id, reason),
    onSuccess: () => {
      toast.success("Scorecard unclaimed & audited");
      setUnclaimTarget(null);
      refetchOverview();
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "candidates"] });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const summary = usersQuery.data?.summary ?? {
    totalUsers: 0,
    googleUsers: 0,
    emailUsers: 0,
    multiRollAccounts: 0,
    totalClaimedScorecards: 0,
  };
  const items = usersQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Users & Claims"
        description="Cross-exam directory of registered accounts, login providers, claimed scorecards, multi-roll flags, and blocked claim attempts."
        primaryAction={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void usersQuery.refetch()}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                usersQuery.isFetching && "animate-spin",
              )}
            />
            Refresh
          </Button>
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Total Accounts</span>
            <Users className="h-3.5 w-3.5 text-accent" />
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {summary.totalUsers.toLocaleString()}
          </p>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-muted-foreground">
            Google OAuth
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {summary.googleUsers.toLocaleString()}
          </p>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-muted-foreground">
            Email / Password
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {summary.emailUsers.toLocaleString()}
          </p>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Claimed Scorecards</span>
            <UserCheck className="h-3.5 w-3.5 text-success" />
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {summary.totalClaimedScorecards.toLocaleString()}
          </p>
        </Card>
        <button
          type="button"
          onClick={() =>
            void setMultiRollOnly(multiRollOnly === "true" ? "" : "true")
          }
          className={cn(
            "col-span-2 rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-warning-border lg:col-span-1",
            multiRollOnly === "true" &&
              "border-warning-border bg-warning-soft/40",
          )}
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Multi-Roll Flags</span>
            <AlertTriangle className="h-3.5 w-3.5 text-warning" />
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-warning-foreground">
            {summary.multiRollAccounts.toLocaleString()}
          </p>
        </button>
      </div>

      {/* Filters */}
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => void setQ(e.target.value)}
            placeholder="Search name, email, or user ID..."
            className="h-8 pl-8 pr-7 text-xs"
          />
          {q && (
            <button
              type="button"
              onClick={() => void setQ("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Select value={role} onValueChange={(v) => void setRole(v)}>
          <SelectTrigger className="h-8 w-36 text-xs">
            <SelectValue placeholder="Role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Roles</SelectItem>
            <SelectItem value="USER">USER</SelectItem>
            <SelectItem value="SUPPORT">SUPPORT</SelectItem>
            <SelectItem value="KEY_MODERATOR">KEY_MODERATOR</SelectItem>
            <SelectItem value="SUPER_ADMIN">SUPER_ADMIN</SelectItem>
          </SelectContent>
        </Select>

        <Select value={provider} onValueChange={(v) => void setProvider(v)}>
          <SelectTrigger className="h-8 w-36 text-xs">
            <SelectValue placeholder="Provider" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Providers</SelectItem>
            <SelectItem value="google">Google</SelectItem>
            <SelectItem value="credential">Email</SelectItem>
          </SelectContent>
        </Select>

        <button
          type="button"
          onClick={() =>
            void setMultiRollOnly(multiRollOnly === "true" ? "" : "true")
          }
          className={cn(
            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
            multiRollOnly === "true"
              ? "border-warning-border bg-warning-soft text-warning-foreground"
              : "border-border bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          Multi-Roll Only
        </button>
      </Card>

      {usersQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={usersQuery.error}
          isRetrying={usersQuery.isFetching}
          onRetry={() => void usersQuery.refetch()}
        />
      )}

      <Card className="overflow-hidden">
        {usersQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Loading accounts...
          </div>
        ) : items.length === 0 ? (
          <p className="py-12 text-center text-xs text-muted-foreground">
            No registered accounts match your filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-muted/50 text-[10.5px] font-semibold text-muted-foreground uppercase">
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Providers</th>
                  <th className="px-3 py-2.5">Claimed</th>
                  <th className="px-3 py-2.5">Flags</th>
                  <th className="px-3 py-2.5">Last Active</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((u) => (
                  <tr
                    key={u.id}
                    className="transition-colors hover:bg-surface-muted/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground">{u.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {u.email}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          u.role === "SUPER_ADMIN"
                            ? "safe"
                            : u.role === "USER"
                              ? "neutral"
                              : "info"
                        }
                        className="text-[10px]"
                      >
                        {u.role}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.providers.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">
                            —
                          </span>
                        ) : (
                          u.providers.map((p) => (
                            <Badge
                              key={p}
                              variant="neutral"
                              className="text-[10px] capitalize"
                            >
                              {p === "credential" ? "Email" : p}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono font-bold tabular-nums">
                      {u.claimedCount}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.multiRollCycleCount > 0 && (
                          <Badge
                            variant="warning"
                            className="gap-1 text-[10px]"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Multi-Roll ({u.multiRollCycleCount})
                          </Badge>
                        )}
                        {u.blockedClaimsCount > 0 && (
                          <Badge variant="reach" className="gap-1 text-[10px]">
                            <ShieldAlert className="h-3 w-3" />
                            {u.blockedClaimsCount} blocked
                          </Badge>
                        )}
                        {u.multiRollCycleCount === 0 &&
                          u.blockedClaimsCount === 0 && (
                            <span className="text-[11px] text-muted-foreground">
                              Clean
                            </span>
                          )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-muted-foreground tabular-nums">
                      {u.lastActiveAt
                        ? formatDistanceToNow(new Date(u.lastActiveAt), {
                            addSuffix: true,
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => void setSelectedUserId(u.id)}
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <UserDetailDrawer
        userId={selectedUserId || null}
        open={Boolean(selectedUserId)}
        onOpenChange={(open) => {
          if (!open) void setSelectedUserId("");
        }}
        canUnclaim={canUnclaim}
        onUnclaim={(t) => setUnclaimTarget(t)}
      />

      <ReasonActionDialog
        open={Boolean(unclaimTarget)}
        title="Unclaim Scorecard Ownership"
        description={`Unlink ${unclaimTarget?.candidateName ?? ""} (Roll ${unclaimTarget?.rollNumber ?? ""}) from ${unclaimTarget?.ownerEmail ?? "the owner account"}. All scorecard data stays intact.`}
        confirmLabel="Unclaim Scorecard"
        placeholder="e.g., Legacy multi-roll cleanup / wrong roll claimed"
        pending={unclaimMutation.isPending}
        onClose={() => setUnclaimTarget(null)}
        onConfirm={(reason) =>
          unclaimTarget &&
          unclaimMutation.mutate({ id: unclaimTarget.id, reason })
        }
      />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireAdminSection section="users">
      <Suspense
        fallback={
          <Card className="flex h-64 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Loading users...
          </Card>
        }
      >
        <UsersContent />
      </Suspense>
    </RequireAdminSection>
  );
}
