"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Bell, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { TelegramSettingsDrawer } from "@/components/admin/telegram-settings-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelpTooltip } from "@/components/ui/help-tooltip";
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
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type BroadcastNoteRow } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";

function BroadcastsContent() {
  const { user, selectedCycleId } = useAdminContext();
  const queryClient = useQueryClient();
  const [telegramOpen, setTelegramOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryTag, setCategoryTag] = useState("CUTOFF_UPDATE");
  const [status, setStatus] = useState<"DRAFT" | "SCHEDULED" | "PUBLISHED">(
    "DRAFT",
  );

  const { data, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "broadcasts", selectedCycleId],
    queryFn: () => adminApi.listBroadcasts(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      adminApi.createBroadcast(selectedCycleId, {
        channel: "@RankPulse",
        title: title.trim(),
        body: body.trim(),
        categoryTag: categoryTag.trim() || "CUTOFF_UPDATE",
        status,
      }),
    onSuccess: () => {
      toast.success("Broadcast note saved");
      setTitle("");
      setBody("");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "broadcasts", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) =>
      adminApi.updateBroadcast(id, { status: "PUBLISHED" }),
    ...createOptimisticCachePatch<
      { examCycleId: string; notes: BroadcastNoteRow[] },
      string
    >({
      queryClient,
      queryKey: ["admin", "broadcasts", selectedCycleId],
      errorPrefix: "Publish failed",
      patch: (old, id) => ({
        ...old,
        notes: old.notes.map((n) =>
          n.id === id ? { ...n, status: "PUBLISHED" } : n,
        ),
      }),
    }),
    onSuccess: () => {
      toast.success("Broadcast marked PUBLISHED");
    },
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="@RankPulse Broadcasts"
        description="Compose rate-limited, audited cutoff updates and answer-key notices."
        badge={
          <Badge variant="neutral" className="tabular-nums">
            {data?.notes.length ?? 0} Note(s)
          </Badge>
        }
        primaryAction={
          isSuperAdmin(user.role) ? (
            <Button
              size="sm"
              variant="outline"
              tooltip="Manage encrypted Bot Token, Chat ID, alert switches, and public Telegram channel"
              onClick={() => setTelegramOpen(true)}
            >
              <Bell className="h-3.5 w-3.5" />
              Telegram Settings
            </Button>
          ) : undefined
        }
      />

      <Card className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="bc-title">Title</Label>
            <Input
              id="bc-title"
              placeholder="SSC CGL 2026 Tier 1 Normalized Cutoff Update"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="inline-flex items-center gap-1">
              Initial Status
              <HelpTooltip content="DRAFT stays internal, SCHEDULED queues for release, and PUBLISHED appears immediately on the public cycle banner." />
            </Label>
            <Select
              value={status}
              onValueChange={(v) =>
                setStatus(v as "DRAFT" | "SCHEDULED" | "PUBLISHED")
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DRAFT">DRAFT</SelectItem>
                <SelectItem value="SCHEDULED">SCHEDULED</SelectItem>
                <SelectItem value="PUBLISHED">PUBLISHED</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bc-tag" className="inline-flex items-center gap-1">
            Category Tag
            <HelpTooltip content="Short tag shown on student updates (e.g. CUTOFF_UPDATE, KEY_REVISION, NORMALIZATION)." />
          </Label>
          <Input
            id="bc-tag"
            value={categoryTag}
            onChange={(e) => setCategoryTag(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bc-body">Message Body</Label>
          <Textarea
            id="bc-body"
            placeholder="Share verified shift difficulty insights and expected safe scores..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button
            disabled={
              !selectedCycleId ||
              title.trim().length < 2 ||
              body.trim().length < 2 ||
              createMutation.isPending
            }
            onClick={() => createMutation.mutate()}
          >
            <Send className="h-4 w-4" />
            Save Broadcast
          </Button>
        </div>
      </Card>

      {isError && (
        <QueryErrorState
          variant="inline"
          error={error}
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      )}

      <VirtualTable
        rows={data?.notes ?? []}
        getRowKey={(n) => n.id}
        ariaLabel="Broadcast history"
        heightClassName="h-80"
        emptyMessage="No broadcasts drafted for this exam cycle yet."
        columns={[
          {
            key: "title",
            header: "Title",
            width: "1fr",
            render: (n) => <span className="font-medium">{n.title}</span>,
          },
          {
            key: "tag",
            header: "Tag",
            width: "130px",
            render: (n) => (
              <span className="font-mono text-[11px]">{n.categoryTag}</span>
            ),
          },
          {
            key: "status",
            header: "Status",
            width: "110px",
            render: (n) => (
              <Badge variant={n.status === "PUBLISHED" ? "safe" : "neutral"}>
                {n.status}
              </Badge>
            ),
          },
          {
            key: "created",
            header: "Created",
            width: "135px",
            render: (n) => format(new Date(n.createdAt), "dd MMM, HH:mm"),
          },
          {
            key: "action",
            header: "",
            width: "110px",
            align: "right",
            render: (n) =>
              n.status !== "PUBLISHED" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => publishMutation.mutate(n.id)}
                >
                  Publish
                </Button>
              ) : null,
          },
        ]}
      />
      <TelegramSettingsDrawer
        open={telegramOpen}
        onOpenChange={setTelegramOpen}
        canEdit={isSuperAdmin(user.role)}
      />
    </div>
  );
}

export default function AdminBroadcastsPage() {
  return (
    <RequireAdminSection section="broadcasts">
      <BroadcastsContent />
    </RequireAdminSection>
  );
}
