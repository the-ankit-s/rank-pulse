"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateExamCycleInput,
  createExamCycleSchema,
  EXAM_CYCLE_STATUSES,
  PAPER_LANGUAGES,
  type PaperLanguage,
  REGION_TYPES,
  type TieBreakerRule,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { Plus, Save } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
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
import { Textarea } from "@/components/ui/textarea";
import { type AdminExamCycle, adminApi } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DEFAULT_TIE_BREAKERS: TieBreakerRule[] = [
  { order: 1, rule: "SECTION_SCORE", subject: "Subject-1" },
  { order: 2, rule: "NEGATIVE_MARKS" },
  { order: 3, rule: "DOB_OLDER_FIRST" },
  { order: 4, rule: "ALPHABETICAL_NAME" },
];

function ExamCyclesContent() {
  const { user, examCycles, refetchCycles, setSelectedCycleId } =
    useAdminContext();
  const canWrite = isSuperAdmin(user.role);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [allowedHostsText, setAllowedHostsText] = useState(
    "ssc.digialm.com\nrrb.digialm.com",
  );
  const [tieBreakersJson, setTieBreakersJson] = useState(
    JSON.stringify(DEFAULT_TIE_BREAKERS, null, 2),
  );

  const form = useForm({
    resolver: zodResolver(createExamCycleSchema),
    defaultValues: {
      slug: "",
      name: "",
      examBody: "SSC",
      regionType: "STATES_36" as const,
      supportedLanguages: ["EN", "HI"] as PaperLanguage[],
      markingScheme: {
        rightMarks: "2.00000",
        wrongMarks: "-0.50000",
        maxMarks: "200.00000",
        bonusPolicy: "INCLUDE_IN_TOTAL" as const,
      },
      tieBreakerSequence: DEFAULT_TIE_BREAKERS,
      extraFieldsSchema: [],
      allowedHosts: ["ssc.digialm.com", "rrb.digialm.com"],
      challengeFeeInr: 100,
      parseFailureThresholdPct: "2.00000",
      status: "DRAFT" as const,
    },
  });

  const supportedLanguages = form.watch("supportedLanguages") ?? [];

  const saveMutation = useMutation({
    mutationFn: async (values: CreateExamCycleInput) => {
      if (editingId) {
        const { slug: _slug, ...patch } = values;
        return adminApi.updateExamCycle(editingId, patch);
      }
      return adminApi.createExamCycle(values);
    },
    onSuccess: (res) => {
      toast.success(editingId ? "Exam cycle updated" : "Exam cycle created");
      refetchCycles();
      setSelectedCycleId(res.examCycle.id);
      if (!editingId) {
        setEditingId(res.examCycle.id);
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const loadForEdit = (cycle: AdminExamCycle) => {
    setEditingId(cycle.id);
    setAllowedHostsText(cycle.allowedHosts.join("\n"));
    setTieBreakersJson(JSON.stringify(cycle.tieBreakerSequence, null, 2));
    form.reset({
      slug: cycle.slug,
      name: cycle.name,
      examBody: cycle.examBody,
      regionType: cycle.regionType,
      supportedLanguages: cycle.supportedLanguages,
      markingScheme: cycle.markingScheme,
      tieBreakerSequence: cycle.tieBreakerSequence,
      extraFieldsSchema: cycle.extraFieldsSchema,
      allowedHosts: cycle.allowedHosts,
      challengeFeeInr: cycle.challengeFeeInr ?? null,
      parseFailureThresholdPct: cycle.parseFailureThresholdPct,
      status: cycle.status,
    });
  };

  const resetForCreate = () => {
    setEditingId(null);
    setAllowedHostsText("ssc.digialm.com\nrrb.digialm.com");
    setTieBreakersJson(JSON.stringify(DEFAULT_TIE_BREAKERS, null, 2));
    form.reset({
      slug: "",
      name: "",
      examBody: "SSC",
      regionType: "STATES_36",
      supportedLanguages: ["EN", "HI"],
      markingScheme: {
        rightMarks: "2.00000",
        wrongMarks: "-0.50000",
        maxMarks: "200.00000",
        bonusPolicy: "INCLUDE_IN_TOTAL",
      },
      tieBreakerSequence: DEFAULT_TIE_BREAKERS,
      extraFieldsSchema: [],
      allowedHosts: ["ssc.digialm.com", "rrb.digialm.com"],
      challengeFeeInr: 100,
      parseFailureThresholdPct: "2.00000",
      status: "DRAFT",
    });
  };

  const toggleLanguage = (code: PaperLanguage) => {
    const current = form.getValues("supportedLanguages") ?? [];
    if (current.includes(code)) {
      if (current.length === 1) return;
      form.setValue(
        "supportedLanguages",
        current.filter((c) => c !== code),
      );
    } else {
      form.setValue("supportedLanguages", [...current, code]);
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    let parsedTieBreakers: TieBreakerRule[] = [];
    try {
      parsedTieBreakers = JSON.parse(tieBreakersJson) as TieBreakerRule[];
    } catch {
      toast.error("Tie-breaker sequence must be valid JSON");
      return;
    }

    const allowedHosts = allowedHostsText
      .split(/\r?\n|,/)
      .map((h) => h.trim())
      .filter(Boolean);

    saveMutation.mutate({
      ...values,
      tieBreakerSequence: parsedTieBreakers,
      allowedHosts,
    });
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Exam Cycle Builder"
        description="Configure dates, 15 languages, States/UTs vs RRB Zones, marking rules, and tie-breaker sequences."
        badge={
          <Badge variant="neutral" className="tabular-nums">
            {examCycles.length} Cycle{examCycles.length === 1 ? "" : "s"}
          </Badge>
        }
        primaryAction={
          canWrite ? (
            <Button size="sm" onClick={resetForCreate}>
              <Plus className="h-3.5 w-3.5" />
              New Cycle
            </Button>
          ) : undefined
        }
      />

      <VirtualTable
        rows={examCycles}
        getRowKey={(r) => r.id}
        ariaLabel="Exam cycles list"
        heightClassName="h-56"
        emptyMessage="No exam cycles configured yet."
        columns={[
          {
            key: "name",
            header: "Exam Cycle",
            width: "minmax(180px, 1.4fr)",
            render: (row) => (
              <div>
                <div className="font-medium">{row.name}</div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  {row.slug}
                </div>
              </div>
            ),
          },
          {
            key: "body",
            header: "Body",
            width: "90px",
            render: (r) => r.examBody,
          },
          {
            key: "region",
            header: "Regions",
            width: "120px",
            render: (r) =>
              r.regionType === "RRB_ZONES_21"
                ? "21 RRB Zones"
                : "36 States/UTs",
          },
          {
            key: "langs",
            header: "Langs",
            width: "70px",
            render: (r) => r.supportedLanguages.length,
          },
          {
            key: "status",
            header: "Status",
            width: "100px",
            render: (r) => (
              <Badge variant={r.status === "ACTIVE" ? "safe" : "neutral"}>
                {r.status}
              </Badge>
            ),
          },
          {
            key: "action",
            header: "",
            width: "90px",
            align: "right",
            render: (r) => (
              <Button size="sm" variant="ghost" onClick={() => loadForEdit(r)}>
                {canWrite ? "Edit" : "Inspect"}
              </Button>
            ),
          },
        ]}
      />

      <Card>
        <h2 className="text-sm font-semibold">
          {editingId ? "Edit Exam Cycle" : "Create Exam Cycle"}
          {!canWrite && (
            <Badge variant="neutral" className="ml-2">
              Read-only ({user.role})
            </Badge>
          )}
        </h2>

        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="cycle-slug">Slug</Label>
              <Input
                id="cycle-slug"
                placeholder="ssc-cgl-2026-t1"
                disabled={!canWrite || Boolean(editingId)}
                {...form.register("slug")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cycle-name">Display Name</Label>
              <Input
                id="cycle-name"
                placeholder="SSC CGL Tier 1 (2026)"
                disabled={!canWrite}
                {...form.register("name")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cycle-body">Exam Body</Label>
              <Input
                id="cycle-body"
                placeholder="SSC / RRB"
                disabled={!canWrite}
                {...form.register("examBody")}
              />
            </div>
            <div className="space-y-1">
              <Label>Region Scope</Label>
              <Select
                value={form.watch("regionType")}
                onValueChange={(v) =>
                  form.setValue(
                    "regionType",
                    v as CreateExamCycleInput["regionType"],
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REGION_TYPES.map((rt) => (
                    <SelectItem key={rt} value={rt}>
                      {rt === "RRB_ZONES_21"
                        ? "21 RRB Zones"
                        : "36 Indian States / UTs"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <Select
                value={form.watch("status")}
                onValueChange={(v) =>
                  form.setValue("status", v as CreateExamCycleInput["status"])
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXAM_CYCLE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cycle-fee">Challenge Fee (INR)</Label>
              <Input
                id="cycle-fee"
                type="number"
                disabled={!canWrite}
                {...form.register("challengeFeeInr", { valueAsNumber: true })}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="ms-right">Right Marks (5dp)</Label>
              <Input
                id="ms-right"
                disabled={!canWrite}
                {...form.register("markingScheme.rightMarks")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ms-wrong">Wrong Marks (5dp)</Label>
              <Input
                id="ms-wrong"
                disabled={!canWrite}
                {...form.register("markingScheme.wrongMarks")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ms-max">Max Marks (5dp)</Label>
              <Input
                id="ms-max"
                disabled={!canWrite}
                {...form.register("markingScheme.maxMarks")}
              />
            </div>
            <div className="space-y-1">
              <Label>Bonus Policy</Label>
              <Select
                value={form.watch("markingScheme.bonusPolicy")}
                onValueChange={(v) =>
                  form.setValue(
                    "markingScheme.bonusPolicy",
                    v as CreateExamCycleInput["markingScheme"]["bonusPolicy"],
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INCLUDE_IN_TOTAL">
                    INCLUDE_IN_TOTAL
                  </SelectItem>
                  <SelectItem value="EXCLUDE_FROM_TOTAL">
                    EXCLUDE_FROM_TOTAL
                  </SelectItem>
                  <SelectItem value="DROPPED_ALL">DROPPED_ALL</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>
              Supported Paper Languages ({supportedLanguages.length}/15)
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {PAPER_LANGUAGES.map((lang) => {
                const selected = supportedLanguages.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => toggleLanguage(lang.code)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs transition-colors",
                      selected
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-surface-muted",
                    )}
                  >
                    {lang.code} · {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="cycle-hosts">
                SSRF Allowed Hosts (one per line)
              </Label>
              <Textarea
                id="cycle-hosts"
                className="font-mono text-xs"
                disabled={!canWrite}
                value={allowedHostsText}
                onChange={(e) => setAllowedHostsText(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cycle-tie">Tie-Breaker Sequence (JSON)</Label>
              <Textarea
                id="cycle-tie"
                className="font-mono text-xs"
                disabled={!canWrite}
                value={tieBreakersJson}
                onChange={(e) => setTieBreakersJson(e.target.value)}
              />
            </div>
          </div>

          {canWrite && (
            <div className="flex justify-end">
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4" />
                {saveMutation.isPending
                  ? "Saving..."
                  : editingId
                    ? "Save Changes"
                    : "Create Cycle"}
              </Button>
            </div>
          )}
        </form>
      </Card>
    </div>
  );
}

export default function AdminExamCyclesPage() {
  return (
    <RequireAdminSection section="exam-cycles">
      <ExamCyclesContent />
    </RequireAdminSection>
  );
}
