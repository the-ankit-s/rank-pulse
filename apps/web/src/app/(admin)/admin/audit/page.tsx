"use client";

import { ADMIN_ROLES, type AdminRole } from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { RequireAdminSection } from "@/components/admin/admin-shell";
import { DetailDrawer } from "@/components/admin/detail-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type AuditLogRow, adminApi } from "@/lib/admin-api";

const PAGE_SIZE = 50;

function AuditLogsContent() {
  const [actorRole, setActorRole] = useState<AdminRole | "ALL">("ALL");
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  const { data } = useQuery({
    queryKey: ["admin", "audit-logs", actorRole, action, targetType, offset],
    queryFn: () =>
      adminApi.listAuditLogs({
        ...(actorRole !== "ALL" ? { actorRole } : {}),
        ...(action.trim() ? { action: action.trim() } : {}),
        ...(targetType.trim() ? { targetType: targetType.trim() } : {}),
        limit: PAGE_SIZE,
        offset,
      }),
  });

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Immutable Audit Log Explorer"
        description="Read-only transactional record of every admin mutation and JSON before/after diff."
        badge={
          <Badge variant="neutral" className="tabular-nums">
            {total.toLocaleString()} Entries
          </Badge>
        }
      />

      <Card className="sticky top-[7.75rem] z-10 grid gap-3 p-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="audit-role-select" className="text-[11px]">
            Actor Role
          </Label>
          <Select
            value={actorRole}
            onValueChange={(v) => {
              setActorRole(v as AdminRole | "ALL");
              setOffset(0);
            }}
          >
            <SelectTrigger id="audit-role-select" className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Roles</SelectItem>
              {ADMIN_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-action" className="text-[11px]">
            Action
          </Label>
          <Input
            id="audit-action"
            className="h-8 text-xs"
            placeholder="e.g., PARSER_PROFILE_PUBLISH"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-target" className="text-[11px]">
            Target Type
          </Label>
          <Input
            id="audit-target"
            className="h-8 text-xs"
            placeholder="e.g., exam_cycle"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setOffset(0);
            }}
          />
        </div>
      </Card>

      <VirtualTable
        rows={logs}
        getRowKey={(l) => l.id}
        ariaLabel="Audit logs table"
        heightClassName="h-[calc(100vh-22rem)] min-h-[22rem]"
        emptyMessage="No audit log entries match the current filters."
        onRowClick={(l) => setSelected(l)}
        columns={[
          {
            key: "time",
            header: "Timestamp",
            width: "140px",
            render: (l) => (
              <span className="tabular-nums">
                {format(new Date(l.createdAt), "dd MMM, HH:mm:ss")}
              </span>
            ),
          },
          {
            key: "role",
            header: "Role",
            width: "125px",
            render: (l) => <Badge variant="neutral">{l.actorRole}</Badge>,
          },
          {
            key: "action",
            header: "Action",
            width: "1fr",
            render: (l) => (
              <span className="font-mono text-[11px] font-medium">
                {l.action}
              </span>
            ),
          },
          {
            key: "target",
            header: "Target",
            width: "170px",
            render: (l) => (
              <span className="font-mono text-[11px]">
                {l.targetType}:{l.targetId.slice(0, 8)}
              </span>
            ),
          },
          {
            key: "diff",
            header: "",
            width: "80px",
            align: "right",
            render: (l) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(l);
                }}
              >
                <Eye className="h-3.5 w-3.5" />
                Diff
              </Button>
            ),
          },
        ]}
      />

      <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
        <span>
          Showing {total === 0 ? 0 : offset + 1}–
          {Math.min(offset + logs.length, total)} of {total}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setOffset((o) => o + PAGE_SIZE)}
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <DetailDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        title={selected?.action ?? "Audit Entry"}
        description={
          selected
            ? `${selected.actorRole} · ${selected.targetType}:${selected.targetId}`
            : undefined
        }
        badge={
          selected ? (
            <Badge variant="neutral">{selected.actorRole}</Badge>
          ) : undefined
        }
        widthClassName="max-w-2xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-muted/40 p-3">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Timestamp
                </p>
                <p className="mt-0.5 tabular-nums">
                  {format(
                    new Date(selected.createdAt),
                    "dd MMM yyyy, HH:mm:ss",
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Actor User ID
                </p>
                <p className="mt-0.5 break-all font-mono">
                  {selected.actorUserId}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  Request ID
                </p>
                <p className="mt-0.5 break-all font-mono">
                  {selected.requestId ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">
                  IP Address
                </p>
                <p className="mt-0.5 font-mono">{selected.ipAddress ?? "—"}</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                  Before
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                  {JSON.stringify(selected.beforeJson ?? null, null, 2)}
                </pre>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground uppercase">
                  After
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px]">
                  {JSON.stringify(selected.afterJson ?? null, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

export default function AdminAuditPage() {
  return (
    <RequireAdminSection section="audit">
      <AuditLogsContent />
    </RequireAdminSection>
  );
}
