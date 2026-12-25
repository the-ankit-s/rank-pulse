"use client";

import { ADMIN_ROLES, type AdminRole } from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useState } from "react";
import { RequireAdminSection } from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Immutable Audit Log Explorer
        </h1>
        <p className="text-xs text-muted-foreground">
          Read-only transactional record of every admin mutation and JSON
          before/after diff.
        </p>
      </div>

      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Actor Role</Label>
          <Select
            value={actorRole}
            onValueChange={(v) => {
              setActorRole(v as AdminRole | "ALL");
              setOffset(0);
            }}
          >
            <SelectTrigger>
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
          <Label htmlFor="audit-action">Action</Label>
          <Input
            id="audit-action"
            placeholder="e.g., PARSER_PROFILE_PUBLISH"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-target">Target Type</Label>
          <Input
            id="audit-target"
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
        heightClassName="h-96"
        emptyMessage="No audit log entries match the current filters."
        columns={[
          {
            key: "time",
            header: "Timestamp",
            width: "135px",
            render: (l) => format(new Date(l.createdAt), "dd MMM, HH:mm:ss"),
          },
          {
            key: "role",
            header: "Role",
            width: "120px",
            render: (l) => <Badge variant="neutral">{l.actorRole}</Badge>,
          },
          {
            key: "action",
            header: "Action",
            width: "1fr",
            render: (l) => (
              <span className="font-mono text-[11px]">{l.action}</span>
            ),
          },
          {
            key: "target",
            header: "Target",
            width: "160px",
            render: (l) => (
              <span className="font-mono text-[11px]">
                {l.targetType}:{l.targetId.slice(0, 8)}
              </span>
            ),
          },
          {
            key: "diff",
            header: "",
            width: "76px",
            align: "right",
            render: (l) => (
              <Button size="sm" variant="ghost" onClick={() => setSelected(l)}>
                <Eye className="h-3.5 w-3.5" />
                Diff
              </Button>
            ),
          },
        ]}
      />

      <div className="flex items-center justify-between text-xs text-muted-foreground">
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

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogTitle>{selected?.action}</DialogTitle>
          <DialogDescription>
            {selected?.actorRole} ({selected?.actorUserId}) ·{" "}
            {selected?.targetType}:{selected?.targetId}
          </DialogDescription>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-[11px] font-medium text-muted-foreground">
                Before
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-background p-2 font-mono text-[11px]">
                {JSON.stringify(selected?.beforeJson ?? null, null, 2)}
              </pre>
            </div>
            <div>
              <div className="mb-1 text-[11px] font-medium text-muted-foreground">
                After
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-background p-2 font-mono text-[11px]">
                {JSON.stringify(selected?.afterJson ?? null, null, 2)}
              </pre>
            </div>
          </div>
        </DialogContent>
      </Dialog>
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
