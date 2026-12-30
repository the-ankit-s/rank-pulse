"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateExamCycleInput,
  createExamCycleSchema,
  EXAM_CYCLE_STATUSES,
  type ExamBlueprintDto,
  type ExtraFieldDef,
  NORMALIZED_SUBJECTS,
  type NormalizedSubject,
  PAPER_LANGUAGES,
  type PaperLanguage,
  REGION_TYPES,
  type TieBreakerRule,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CalendarCog,
  Code2,
  CopyPlus,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { ExamBlueprintsPanel } from "@/components/admin/exam-blueprints-panel";
import { ExamDiscoveryPanel } from "@/components/admin/exam-discovery-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { type AdminExamCycle, adminApi } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DEFAULT_TIE_BREAKERS: TieBreakerRule[] = [
  { order: 1, rule: "SECTION_SCORE", subject: "Subject-1" },
  { order: 2, rule: "NEGATIVE_MARKS" },
  { order: 3, rule: "DOB_OLDER_FIRST" },
  { order: 4, rule: "ALPHABETICAL_NAME" },
];

const BODY_PRESETS = ["SSC", "RRB", "STATE", "BANKING", "OTHER"];

const TIE_RULE_LABELS: Record<TieBreakerRule["rule"], string> = {
  SECTION_SCORE: "Higher Section Score",
  NEGATIVE_MARKS: "Fewer Negative Marks",
  DOB_OLDER_FIRST: "Older Candidate First (DOB)",
  ALPHABETICAL_NAME: "Alphabetical Name (A → Z)",
};

const BONUS_POLICY_LABELS: Record<
  CreateExamCycleInput["markingScheme"]["bonusPolicy"],
  string
> = {
  INCLUDE_IN_TOTAL: "Include in Total Score (SSC standard)",
  EXCLUDE_FROM_TOTAL: "Track Separately (Exclude from Total)",
  DROPPED_ALL: "Award Bonus for All Dropped Questions",
};

const RAILWAY_EXTRA_FIELDS: ExtraFieldDef[] = [
  {
    key: "ccaaQualified",
    label: "CCAA Qualified (Course Completed Act Apprentices)",
    type: "boolean",
    required: false,
  },
  {
    key: "nacPercentage",
    label: "NAC Percentage",
    type: "decimal",
    required: false,
  },
];

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function ExamCyclesContent() {
  const {
    user,
    examCycles,
    selectedCycleId,
    overview,
    refetchCycles,
    setSelectedCycleId,
  } = useAdminContext();
  const queryClient = useQueryClient();
  const canWrite = isSuperAdmin(user.role);

  const router = useRouter();
  const [tabParam, setTabParam] = useQueryState("tab", {
    defaultValue: "cycles",
  });
  useEffect(() => {
    if (tabParam === "latest-exams") {
      router.replace("/admin/latest-exams");
    }
  }, [tabParam, router]);
  const activeTab =
    tabParam === "discovered"
      ? "discovered"
      : tabParam === "blueprints"
        ? "blueprints"
        : "cycles";
  const [livePendingCount, setLivePendingCount] = useState<number | null>(null);
  const discoveryPendingCount =
    livePendingCount ??
    overview?.counts.discoveryNewCount ??
    overview?.counts.discoveryPendingCount ??
    0;

  const [saveAsBlueprint, setSaveAsBlueprint] = useState(false);
  const [blueprintNameInput, setBlueprintNameInput] = useState("");
  const [blueprintKeywordsInput, setBlueprintKeywordsInput] = useState("");
  const [selectedNormPreset, setSelectedNormPreset] = useState<string | null>(
    null,
  );
  const [startFromChoice, setStartFromChoice] = useState("NONE");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "DRAFT" | "ARCHIVED"
  >("ALL");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCycle, setEditingCycle] = useState<AdminExamCycle | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);

  const [assignChoice, setAssignChoice] = useState<string>("NONE");
  const [allowedHostsText, setAllowedHostsText] = useState(
    "ssc.digialm.com\nrrb.digialm.com",
  );
  const [tieBreakers, setTieBreakers] =
    useState<TieBreakerRule[]>(DEFAULT_TIE_BREAKERS);
  const [tieJsonMode, setTieJsonMode] = useState(false);
  const [tieBreakersJson, setTieBreakersJson] = useState(
    JSON.stringify(DEFAULT_TIE_BREAKERS, null, 2),
  );
  const [includeRailwayExtras, setIncludeRailwayExtras] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminExamCycle | null>(null);
  const [confirmSlug, setConfirmSlug] = useState("");

  const {
    data: templatesData,
    isError: isTemplatesError,
    error: templatesError,
    isFetching: isTemplatesFetching,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: ["admin", "parser", "global-templates"],
    queryFn: adminApi.listGlobalParserTemplates,
  });

  const blueprintsQuery = useQuery({
    queryKey: ["admin", "exam-blueprints"],
    queryFn: adminApi.listExamBlueprints,
  });
  const blueprints = blueprintsQuery.data?.blueprints ?? [];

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
  const examBodyVal = form.watch("examBody") ?? "";

  const filteredCycles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return examCycles.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.examBody.toLowerCase().includes(q)
      );
    });
  }, [examCycles, search, statusFilter]);

  const counts = useMemo(() => {
    let active = 0;
    let draft = 0;
    let unsetParser = 0;
    for (const c of examCycles) {
      if (c.status === "ACTIVE") active += 1;
      if (c.status === "DRAFT") draft += 1;
      if (!c.activeParserProfileId) unsetParser += 1;
    }
    return { active, draft, unsetParser };
  }, [examCycles]);

  const saveMutation = useMutation({
    mutationFn: async (values: CreateExamCycleInput) => {
      const saved = editingCycle
        ? await adminApi.updateExamCycle(
            editingCycle.id,
            (({ slug: _slug, assignParser: _ap, ...patch }) => patch)(values),
          )
        : await adminApi.createExamCycle(values);

      if (saveAsBlueprint && blueprintNameInput.trim()) {
        const bpSlug = slugifyName(blueprintNameInput.trim());
        const existingBp = blueprints.find((b) => b.slugKey === bpSlug);
        const parserTpl =
          values.assignParser?.source === "template"
            ? (templatesData?.templates.find(
                (t) => t.id === values.assignParser?.sourceId,
              )?.variantKey ?? null)
            : (editingCycle?.activeParserSummary?.variantKey ?? null);
        const keywords = blueprintKeywordsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const bpPayload = {
          displayName: blueprintNameInput.trim(),
          examBody: values.examBody,
          regionType: values.regionType,
          supportedLanguages: values.supportedLanguages,
          markingScheme: values.markingScheme,
          tieBreakerSequence: values.tieBreakerSequence,
          extraFieldsSchema: values.extraFieldsSchema,
          allowedHosts: values.allowedHosts,
          challengeFeeInr: values.challengeFeeInr ?? null,
          parseFailureThresholdPct: values.parseFailureThresholdPct,
          objectionThresholds: values.objectionThresholds ?? null,
          defaultParserTemplateKey: parserTpl,
          defaultNormalizationPresetKey: selectedNormPreset ?? null,
          matchKeywords: keywords.length > 0 ? keywords : [values.examBody],
          hostPatterns: values.allowedHosts.slice(0, 3),
          priority: existingBp?.priority ?? 100,
          enabled: true,
        };
        if (existingBp) {
          await adminApi.updateExamBlueprint(existingBp.id, bpPayload);
        } else {
          await adminApi.createExamBlueprint({ slugKey: bpSlug, ...bpPayload });
        }
      }
      return saved;
    },
    onSuccess: (res) => {
      toast.success(
        editingCycle
          ? `Updated "${res.examCycle.name}"${saveAsBlueprint ? " & saved blueprint" : ""}`
          : `Created "${res.examCycle.name}"${res.examCycle.activeParserProfileId ? " with parser assigned" : ""}${saveAsBlueprint ? " & saved blueprint" : ""}`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "exam-blueprints"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "exam-discovery"],
      });
      setSaveAsBlueprint(false);
      refetchCycles();
      setSelectedCycleId(res.examCycle.id);
      setEditorOpen(false);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, slug }: { id: string; slug: string }) =>
      adminApi.deleteExamCycle(id, slug),
    onSuccess: (res) => {
      toast.success(
        `Deleted "${res.slug}" (${res.deletedCounts.submissions ?? 0} submissions removed)`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      if (selectedCycleId === res.examCycleId) {
        const next = examCycles.find((c) => c.id !== res.examCycleId);
        setSelectedCycleId(next?.id ?? "");
      }
      setDeleteTarget(null);
      setConfirmSlug("");
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const applyCycleSourceToForm = (cycle: AdminExamCycle, asClone: boolean) => {
    setSlugTouched(false);
    setAllowedHostsText(cycle.allowedHosts.join("\n"));
    const rules =
      cycle.tieBreakerSequence.length > 0
        ? cycle.tieBreakerSequence
        : DEFAULT_TIE_BREAKERS;
    setTieBreakers(rules);
    setTieBreakersJson(JSON.stringify(rules, null, 2));
    setTieJsonMode(false);
    setIncludeRailwayExtras(
      cycle.extraFieldsSchema.some((f) => f.key === "ccaaQualified"),
    );
    setAssignChoice(cycle.activeParserProfileId ? `cycle:${cycle.id}` : "NONE");
    setSelectedNormPreset(null);
    form.reset({
      slug: asClone ? `${cycle.slug}-copy`.slice(0, 96) : "",
      name: asClone ? `${cycle.name} (Copy)` : "",
      examBody: cycle.examBody,
      regionType: cycle.regionType,
      supportedLanguages: cycle.supportedLanguages,
      markingScheme: cycle.markingScheme,
      tieBreakerSequence: rules,
      extraFieldsSchema: cycle.extraFieldsSchema,
      allowedHosts: cycle.allowedHosts,
      challengeFeeInr: cycle.challengeFeeInr ?? null,
      parseFailureThresholdPct: cycle.parseFailureThresholdPct,
      objectionThresholds: cycle.objectionThresholds ?? null,
      status: "DRAFT",
      examStartAt: null,
      examEndAt: null,
    });
  };

  const applyBlueprintToForm = (bp: ExamBlueprintDto) => {
    setSlugTouched(false);
    setAllowedHostsText(bp.allowedHosts.join("\n"));
    const rules =
      bp.tieBreakerSequence.length > 0
        ? bp.tieBreakerSequence
        : DEFAULT_TIE_BREAKERS;
    setTieBreakers(rules);
    setTieBreakersJson(JSON.stringify(rules, null, 2));
    setTieJsonMode(false);
    setIncludeRailwayExtras(
      bp.extraFieldsSchema.some((f) => f.key === "ccaaQualified"),
    );
    const tpl = bp.defaultParserTemplateKey
      ? templatesData?.templates.find(
          (t) => t.variantKey === bp.defaultParserTemplateKey,
        )
      : undefined;
    setAssignChoice(tpl ? `template:${tpl.id}` : "NONE");
    setSelectedNormPreset(bp.defaultNormalizationPresetKey ?? null);
    setBlueprintNameInput(bp.displayName);
    setBlueprintKeywordsInput(bp.matchKeywords.join(", "));
    form.reset({
      slug: "",
      name: `${bp.displayName} (${new Date().getFullYear()})`,
      examBody: bp.examBody,
      regionType: bp.regionType,
      supportedLanguages: bp.supportedLanguages,
      markingScheme: bp.markingScheme,
      tieBreakerSequence: rules,
      extraFieldsSchema: bp.extraFieldsSchema,
      allowedHosts: bp.allowedHosts,
      challengeFeeInr: bp.challengeFeeInr ?? null,
      parseFailureThresholdPct: bp.parseFailureThresholdPct,
      objectionThresholds: bp.objectionThresholds ?? null,
      status: "DRAFT",
      examStartAt: null,
      examEndAt: null,
    });
  };

  const openClone = (cycle: AdminExamCycle) => {
    setEditingCycle(null);
    setSaveAsBlueprint(false);
    setBlueprintNameInput(cycle.name.replace(/\s*\(\d{4}\)\s*/g, "").trim());
    setBlueprintKeywordsInput(cycle.examBody);
    setStartFromChoice(`cycle:${cycle.id}`);
    applyCycleSourceToForm(cycle, true);
    setEditorOpen(true);
    setTimeout(() => document.getElementById("cycle-name")?.focus(), 80);
  };

  const openCreateFromBlueprint = (bp: ExamBlueprintDto) => {
    setEditingCycle(null);
    setSaveAsBlueprint(false);
    setStartFromChoice(`bp:${bp.id}`);
    applyBlueprintToForm(bp);
    setEditorOpen(true);
    setTimeout(() => document.getElementById("cycle-name")?.focus(), 80);
  };

  const openCreate = () => {
    setEditingCycle(null);
    setSlugTouched(false);
    setSaveAsBlueprint(false);
    setBlueprintNameInput("");
    setBlueprintKeywordsInput("");
    setSelectedNormPreset(null);
    setStartFromChoice("NONE");
    setAssignChoice("NONE");
    setAllowedHostsText("ssc.digialm.com\nrrb.digialm.com");
    setTieBreakers(DEFAULT_TIE_BREAKERS);
    setTieBreakersJson(JSON.stringify(DEFAULT_TIE_BREAKERS, null, 2));
    setTieJsonMode(false);
    setIncludeRailwayExtras(false);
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
    setEditorOpen(true);
  };

  const openEdit = (cycle: AdminExamCycle) => {
    setEditingCycle(cycle);
    setSlugTouched(true);
    setSaveAsBlueprint(false);
    setBlueprintNameInput(cycle.name.replace(/\s*\(\d{4}\)\s*/g, "").trim());
    setBlueprintKeywordsInput(cycle.examBody);
    setSelectedNormPreset(null);
    setStartFromChoice("NONE");
    setAssignChoice("NONE");
    setAllowedHostsText(cycle.allowedHosts.join("\n"));
    const rules =
      cycle.tieBreakerSequence.length > 0
        ? cycle.tieBreakerSequence
        : DEFAULT_TIE_BREAKERS;
    setTieBreakers(rules);
    setTieBreakersJson(JSON.stringify(rules, null, 2));
    setTieJsonMode(false);
    setIncludeRailwayExtras(
      cycle.extraFieldsSchema.some((f) => f.key === "ccaaQualified"),
    );
    form.reset({
      slug: cycle.slug,
      name: cycle.name,
      examBody: cycle.examBody,
      regionType: cycle.regionType,
      supportedLanguages: cycle.supportedLanguages,
      markingScheme: cycle.markingScheme,
      tieBreakerSequence: rules,
      extraFieldsSchema: cycle.extraFieldsSchema,
      allowedHosts: cycle.allowedHosts,
      challengeFeeInr: cycle.challengeFeeInr ?? null,
      parseFailureThresholdPct: cycle.parseFailureThresholdPct,
      status: cycle.status,
    });
    setEditorOpen(true);
  };

  const handleAssignChoiceChange = (val: string) => {
    setAssignChoice(val);
    if (val.startsWith("template:")) {
      const id = val.slice("template:".length);
      const tpl = templatesData?.templates.find((t) => t.id === id);
      const tplHosts = tpl?.profileJson.fetch.allowedHosts ?? [];
      if (tplHosts.length > 0) {
        setAllowedHostsText((prev) => {
          const existing = prev
            .split(/\r?\n|,/)
            .map((s) => s.trim())
            .filter(Boolean);
          return [...new Set([...tplHosts, ...existing])].join("\n");
        });
      }
    } else if (val.startsWith("cycle:")) {
      const id = val.slice("cycle:".length);
      const src = examCycles.find((c) => c.id === id);
      if (src?.allowedHosts.length) {
        setAllowedHostsText(src.allowedHosts.join("\n"));
      }
    }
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

  const syncTieBreakers = (next: TieBreakerRule[]) => {
    const reindexed = next.map((r, i) => ({ ...r, order: i + 1 }));
    setTieBreakers(reindexed);
    setTieBreakersJson(JSON.stringify(reindexed, null, 2));
  };

  const moveTieRule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tieBreakers.length) return;
    const copy = [...tieBreakers];
    const curr = copy[idx];
    const other = copy[target];
    if (!curr || !other) return;
    copy[idx] = other;
    copy[target] = curr;
    syncTieBreakers(copy);
  };

  const onSubmit = form.handleSubmit((values) => {
    let finalRules = tieBreakers;
    if (tieJsonMode) {
      try {
        finalRules = JSON.parse(tieBreakersJson) as TieBreakerRule[];
      } catch {
        toast.error("Tie-breaker sequence must be valid JSON");
        return;
      }
    }

    const allowedHosts = allowedHostsText
      .split(/\r?\n|,/)
      .map((h) => h.trim())
      .filter(Boolean);

    let assignParser: CreateExamCycleInput["assignParser"];
    if (!editingCycle && assignChoice !== "NONE") {
      const [source, sourceId] = assignChoice.split(":");
      if ((source === "template" || source === "cycle") && sourceId) {
        assignParser = { source, sourceId };
      }
    }

    const extraFieldsSchema = includeRailwayExtras
      ? RAILWAY_EXTRA_FIELDS
      : (editingCycle?.extraFieldsSchema ?? []).filter(
          (f) => f.key !== "ccaaQualified" && f.key !== "nacPercentage",
        );

    saveMutation.mutate({
      ...values,
      tieBreakerSequence: finalRules,
      allowedHosts,
      extraFieldsSchema,
      ...(assignParser ? { assignParser } : {}),
      ...(selectedNormPreset
        ? { normalizationPresetKey: selectedNormPreset }
        : {}),
    });
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Exam Cycle Builder"
        description="Manage exam cycles, assign a parser on creation, configure marking/tie-breakers, or safely delete unused cycles."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="neutral" className="tabular-nums">
              {examCycles.length} Total
            </Badge>
            <Badge variant="safe" className="tabular-nums">
              {counts.active} Active
            </Badge>
            {counts.unsetParser > 0 && (
              <Badge variant="warning" className="tabular-nums">
                {counts.unsetParser} Unset Parser
              </Badge>
            )}
          </div>
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              tooltip="Create a new SSC, RRB, State, or custom exam cycle with marking rules and allowed official hosts"
              onClick={openCreate}
            >
              <Plus className="h-3.5 w-3.5" />
              New Exam Cycle
            </Button>
          ) : undefined
        }
      />

      {/* Tab Switcher: Cycles | Auto-Discovered */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => void setTabParam("cycles")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
            activeTab === "cycles"
              ? "border-accent bg-accent text-accent-foreground shadow-xs"
              : "border-border bg-surface text-muted-foreground hover:text-foreground",
          )}
        >
          <CalendarCog className="h-3.5 w-3.5" />
          Cycles
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
              activeTab === "cycles"
                ? "bg-on-solid/20 text-accent-foreground"
                : "bg-surface-muted text-muted-foreground",
            )}
          >
            {examCycles.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void setTabParam("blueprints")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
            activeTab === "blueprints"
              ? "border-accent bg-accent text-accent-foreground shadow-xs"
              : "border-border bg-surface text-muted-foreground hover:text-foreground",
          )}
        >
          <Layers className="h-3.5 w-3.5" />
          Blueprints
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
              activeTab === "blueprints"
                ? "bg-on-solid/20 text-accent-foreground"
                : "bg-surface-muted text-muted-foreground",
            )}
          >
            {blueprints.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void setTabParam("discovered")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
            activeTab === "discovered"
              ? "border-accent bg-accent text-accent-foreground shadow-xs"
              : "border-border bg-surface text-muted-foreground hover:text-foreground",
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Auto-Discovered
          {discoveryPendingCount > 0 && (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                activeTab === "discovered"
                  ? "bg-on-solid/20 text-accent-foreground"
                  : "bg-accent-soft text-accent-text",
              )}
            >
              {discoveryPendingCount}
            </span>
          )}
        </button>
      </div>

      {activeTab === "blueprints" ? (
        <ExamBlueprintsPanel
          canWrite={canWrite}
          blueprints={blueprints}
          isLoading={blueprintsQuery.isLoading}
          globalTemplates={templatesData?.templates ?? []}
          onCreateCycleFromBlueprint={openCreateFromBlueprint}
        />
      ) : activeTab === "discovered" ? (
        <ExamDiscoveryPanel
          canWrite={canWrite}
          examCycles={examCycles}
          globalTemplates={templatesData?.templates ?? []}
          onPendingCountChange={setLivePendingCount}
          onCycleCreated={(cycle) => {
            refetchCycles();
            setSelectedCycleId(cycle.id);
          }}
        />
      ) : (
        <>
          {/* Search & Status Filters */}
          <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search exam cycles"
                placeholder="Search by name, slug, or body..."
                className="h-8 pl-8 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "ACTIVE", "DRAFT", "ARCHIVED"] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      statusFilter === status
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {status === "ALL" ? "All" : status}
                  </button>
                ),
              )}
            </div>
          </Card>

          {/* Rich Exam Cycles List */}
          {filteredCycles.length === 0 ? (
            <Card className="p-10 text-center">
              <CalendarCog className="mx-auto h-8 w-8 text-muted-foreground" />
              <h2 className="mt-3 text-sm font-semibold">No Matching Cycles</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {examCycles.length === 0
                  ? "Create your first exam cycle and assign a parser template right away."
                  : "Try clearing your search or status filter."}
              </p>
              {canWrite && examCycles.length === 0 && (
                <Button size="sm" className="mt-4" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Create First Cycle
                </Button>
              )}
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface-muted/50 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Exam Cycle</th>
                      <th className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1">
                          Assigned Parser
                          <HelpTooltip content="Active declarative JSON parser profile version used to parse response sheets for this cycle." />
                        </span>
                      </th>
                      <th className="px-4 py-2.5">Scope & Languages</th>
                      <th className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1">
                          Marking
                          <HelpTooltip content="Right / Wrong marks per question using exact fixed-point NUMERIC(12,5) math." />
                        </span>
                      </th>
                      <th className="px-4 py-2.5 text-right">Submissions</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredCycles.map((cycle) => {
                      const ps = cycle.activeParserSummary;
                      return (
                        <tr
                          key={cycle.id}
                          className="transition-colors hover:bg-surface-muted/30"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {cycle.name}
                              </span>
                              <Badge variant="neutral" className="text-[10px]">
                                {cycle.examBody}
                              </Badge>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {cycle.slug}
                            </p>
                          </td>

                          <td className="px-4 py-3">
                            {ps ? (
                              <Link
                                href={`/admin/parser?cycle=${encodeURIComponent(cycle.id)}`}
                                className="inline-flex items-center gap-1.5"
                              >
                                <Badge
                                  variant="safe"
                                  className="font-mono text-[10px]"
                                >
                                  v{ps.version} · {ps.variantKey}
                                </Badge>
                              </Link>
                            ) : (
                              <Link
                                href={`/admin/parser?cycle=${encodeURIComponent(cycle.id)}`}
                                className="inline-flex items-center gap-1"
                              >
                                <Badge
                                  variant="warning"
                                  className="text-[10px]"
                                >
                                  Unset · Assign
                                </Badge>
                              </Link>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <p className="font-medium">
                              {cycle.regionType === "RRB_ZONES_21"
                                ? "21 RRB Zones"
                                : "36 States/UTs"}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {cycle.supportedLanguages.length}/15 langs (
                              {cycle.supportedLanguages.slice(0, 3).join(", ")}
                              {cycle.supportedLanguages.length > 3 ? "…" : ""})
                            </p>
                          </td>

                          <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                            +{Number(cycle.markingScheme.rightMarks)} /{" "}
                            {Number(cycle.markingScheme.wrongMarks)}
                            <div className="text-[10px] text-muted-foreground">
                              Max {Number(cycle.markingScheme.maxMarks)}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {(cycle.submissionCount ?? 0).toLocaleString()}
                          </td>

                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                cycle.status === "ACTIVE"
                                  ? "safe"
                                  : cycle.status === "ARCHIVED"
                                    ? "neutral"
                                    : "warning"
                              }
                            >
                              {cycle.status}
                            </Badge>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-[11px]"
                                asChild
                              >
                                <Link
                                  href={`/admin/parser?cycle=${encodeURIComponent(cycle.id)}`}
                                >
                                  <Code2 className="h-3 w-3" />
                                  Parser
                                </Link>
                              </Button>
                              {canWrite && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  tooltip="Clone all settings (marking, languages, tie-breakers, hosts, parser) into a new Draft cycle"
                                  onClick={() => openClone(cycle)}
                                >
                                  <CopyPlus className="h-3 w-3" />
                                  Clone
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-[11px]"
                                onClick={() => openEdit(cycle)}
                              >
                                <Pencil className="h-3 w-3" />
                                {canWrite ? "Edit" : "View"}
                              </Button>
                              {canWrite && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0 text-danger hover:bg-danger-soft hover:text-danger-foreground"
                                  aria-label={`Delete ${cycle.name}`}
                                  onClick={() => {
                                    setDeleteTarget(cycle);
                                    setConfirmSlug("");
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Create / Edit Exam Cycle Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden p-0">
          <div className="shrink-0 border-b border-border px-6 py-4">
            <DialogTitle>
              {editingCycle
                ? `Edit Exam Cycle — ${editingCycle.name}`
                : "Create Exam Cycle"}
            </DialogTitle>
            <DialogDescription>
              {editingCycle
                ? "Update cycle rules, languages, SSRF hosts, and tie-breaker sequence."
                : "Set identity, assign a parser template right away, and configure marking & tie-breaker rules."}
            </DialogDescription>
          </div>

          <form
            id="exam-cycle-editor-form"
            onSubmit={onSubmit}
            className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
          >
            {!editingCycle && canWrite && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 p-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">
                    Start from Blueprint or Existing Cycle
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Prefills marking, languages, tie-breakers, extra fields,
                    allowed hosts, and parser.
                  </p>
                </div>
                <Select
                  value={startFromChoice}
                  onValueChange={(val) => {
                    setStartFromChoice(val);
                    if (val.startsWith("bp:")) {
                      const bp = blueprints.find((b) => b.id === val.slice(3));
                      if (bp) applyBlueprintToForm(bp);
                    } else if (val.startsWith("cycle:")) {
                      const c = examCycles.find(
                        (item) => item.id === val.slice(6),
                      );
                      if (c) applyCycleSourceToForm(c, true);
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-[240px] text-xs">
                    <SelectValue placeholder="Choose template or cycle..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Blank default form</SelectItem>
                    {blueprints.map((bp) => (
                      <SelectItem key={`bp:${bp.id}`} value={`bp:${bp.id}`}>
                        Blueprint: {bp.displayName}
                      </SelectItem>
                    ))}
                    {examCycles.map((c) => (
                      <SelectItem key={`cycle:${c.id}`} value={`cycle:${c.id}`}>
                        Cycle: {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* 1. Identity & Scope */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                1. Identity & Scope
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="cycle-name">Display Name</Label>
                  <Input
                    id="cycle-name"
                    placeholder="SSC CGL Tier 1 (2026)"
                    disabled={!canWrite}
                    {...form.register("name", {
                      onChange: (e) => {
                        if (!editingCycle && !slugTouched) {
                          form.setValue("slug", slugifyName(e.target.value));
                        }
                      },
                    })}
                  />
                  {form.formState.errors.name && (
                    <p className="text-[11px] text-danger">
                      {form.formState.errors.name.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cycle-slug">URL Slug</Label>
                  <Input
                    id="cycle-slug"
                    className="font-mono text-xs"
                    placeholder="ssc-cgl-2026-t1"
                    disabled={!canWrite || Boolean(editingCycle)}
                    {...form.register("slug", {
                      onChange: () => setSlugTouched(true),
                    })}
                  />
                  {form.formState.errors.slug && (
                    <p className="text-[11px] text-danger">
                      {form.formState.errors.slug.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="cycle-body">Exam Body</Label>
                  <Input
                    id="cycle-body"
                    placeholder="SSC / RRB"
                    disabled={!canWrite}
                    {...form.register("examBody")}
                  />
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {BODY_PRESETS.map((b) => (
                      <button
                        key={b}
                        type="button"
                        disabled={!canWrite}
                        onClick={() => {
                          form.setValue("examBody", b);
                          if (b === "RRB") {
                            form.setValue("regionType", "RRB_ZONES_21");
                            setIncludeRailwayExtras(true);
                          } else if (b === "SSC") {
                            form.setValue("regionType", "STATES_36");
                          }
                        }}
                        className={cn(
                          "rounded border px-1.5 py-0.5 text-[10px]",
                          examBodyVal === b
                            ? "border-accent bg-accent-soft font-semibold text-accent-text"
                            : "border-border text-muted-foreground hover:bg-surface-muted",
                        )}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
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
                            : "36 States / UTs"}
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
                      form.setValue(
                        "status",
                        v as CreateExamCycleInput["status"],
                      )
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
                  <Label htmlFor="cycle-fee">Challenge Fee (₹)</Label>
                  <Input
                    id="cycle-fee"
                    type="number"
                    disabled={!canWrite}
                    {...form.register("challengeFeeInr", {
                      valueAsNumber: true,
                    })}
                  />
                </div>
              </div>
            </section>

            {/* 2. Parser Assignment */}
            <section className="space-y-2.5 rounded-xl border border-border bg-surface-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    2. Assigned Parser Profile
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Each exam cycle executes strictly one admin-assigned parser.
                  </p>
                </div>
                {editingCycle && (
                  <Button asChild size="sm" variant="outline" className="h-7">
                    <Link
                      href={`/admin/parser?cycle=${encodeURIComponent(editingCycle.id)}`}
                    >
                      Open Parser Sandbox
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </Button>
                )}
              </div>

              {isTemplatesError && (
                <QueryErrorState
                  variant="inline"
                  error={templatesError}
                  isRetrying={isTemplatesFetching}
                  onRetry={() => void refetchTemplates()}
                />
              )}

              {editingCycle ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                  {editingCycle.activeParserSummary ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="safe" className="font-mono">
                        v{editingCycle.activeParserSummary.version} ·{" "}
                        {editingCycle.activeParserSummary.variantKey}
                      </Badge>
                      {(() => {
                        const matchedTpl = templatesData?.templates.find(
                          (t) =>
                            t.variantKey ===
                            editingCycle.activeParserSummary?.variantKey,
                        );
                        const tplHosts =
                          matchedTpl?.profileJson.fetch.allowedHosts ?? [];
                        const currentSet = new Set(
                          allowedHostsText
                            .split(/\r?\n|,/)
                            .map((h) => h.trim().toLowerCase())
                            .filter(Boolean),
                        );
                        const missing = tplHosts.filter(
                          (h) => !currentSet.has(h.toLowerCase()),
                        );
                        if (!canWrite || missing.length === 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setAllowedHostsText((prev) => {
                                const list = prev
                                  .split(/\r?\n|,/)
                                  .map((h) => h.trim())
                                  .filter(Boolean);
                                return [...new Set([...missing, ...list])].join(
                                  "\n",
                                );
                              })
                            }
                            className="rounded-full border border-warning-border bg-warning-soft px-2 py-0.5 text-[10px] font-medium text-warning-foreground hover:opacity-90"
                          >
                            + Add {missing.join(", ")} to Allowed Hosts
                          </button>
                        );
                      })()}
                    </div>
                  ) : (
                    <Badge variant="warning">
                      Unset — assign a parser in Parser Sandbox
                    </Badge>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Select
                    value={assignChoice}
                    onValueChange={handleAssignChoiceChange}
                    disabled={!canWrite}
                  >
                    <SelectTrigger aria-label="Assign parser on creation">
                      <SelectValue placeholder="Assign later in Parser Sandbox" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">
                        Assign later in Parser Sandbox
                      </SelectItem>
                      {(templatesData?.templates ?? []).map((tpl) => (
                        <SelectItem
                          key={`tpl-${tpl.id}`}
                          value={`template:${tpl.id}`}
                        >
                          Template: {tpl.variantKey} (
                          {tpl.profileJson.fetch.allowedHosts.join(", ") ||
                            "nested_block"}
                          )
                        </SelectItem>
                      ))}
                      {examCycles
                        .filter((c) => Boolean(c.activeParserProfileId))
                        .map((c) => (
                          <SelectItem
                            key={`cyc-${c.id}`}
                            value={`cycle:${c.id}`}
                          >
                            Clone from: {c.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {assignChoice !== "NONE" && (
                    <p className="text-[11px] text-success-foreground">
                      Clones as immutable parser v1 and sets it live immediately
                      on creation. Recommended SSRF hosts are auto-merged below.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* 3. Marking & Bonus Scheme */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                3. Marking & Bonus Policy (5-Decimal Exact Math)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="ms-right">Right Marks</Label>
                  <Input
                    id="ms-right"
                    className="font-mono text-xs tabular-nums"
                    disabled={!canWrite}
                    {...form.register("markingScheme.rightMarks")}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ms-wrong">Wrong Marks</Label>
                  <Input
                    id="ms-wrong"
                    className="font-mono text-xs tabular-nums"
                    disabled={!canWrite}
                    {...form.register("markingScheme.wrongMarks")}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ms-max">Max Marks</Label>
                  <Input
                    id="ms-max"
                    className="font-mono text-xs tabular-nums"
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
                      {(
                        Object.keys(BONUS_POLICY_LABELS) as Array<
                          keyof typeof BONUS_POLICY_LABELS
                        >
                      ).map((key) => (
                        <SelectItem key={key} value={key}>
                          {BONUS_POLICY_LABELS[key]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={includeRailwayExtras}
                  onChange={(e) => setIncludeRailwayExtras(e.target.checked)}
                  className="accent-accent"
                />
                Include Railway extra candidate fields (CCAA Qualified & NAC
                Percentage)
              </label>
            </section>

            {/* 4. Languages */}
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  4. Paper Languages ({supportedLanguages.length}/15)
                </h3>
                {canWrite && (
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10px]"
                      onClick={() =>
                        form.setValue("supportedLanguages", ["EN", "HI"])
                      }
                    >
                      EN + HI
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10px]"
                      onClick={() =>
                        form.setValue(
                          "supportedLanguages",
                          PAPER_LANGUAGES.map((l) => l.code),
                        )
                      }
                    >
                      All 15
                    </Button>
                  </div>
                )}
              </div>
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
                        "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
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
            </section>

            {/* 5. Visual Tie-Breaker Sequencer & SSRF Hosts */}
            <section className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    5. Tie-Breaker Sequence
                  </h3>
                  <button
                    type="button"
                    className="text-[10px] font-medium text-accent hover:underline"
                    onClick={() => {
                      if (!tieJsonMode) {
                        setTieBreakersJson(
                          JSON.stringify(tieBreakers, null, 2),
                        );
                      } else {
                        try {
                          const parsed = JSON.parse(
                            tieBreakersJson,
                          ) as TieBreakerRule[];
                          setTieBreakers(parsed);
                        } catch {
                          toast.error("Invalid JSON — keeping previous rules");
                        }
                      }
                      setTieJsonMode(!tieJsonMode);
                    }}
                  >
                    {tieJsonMode ? "Visual Mode" : "Edit JSON"}
                  </button>
                </div>

                {tieJsonMode ? (
                  <Textarea
                    id="cycle-tie"
                    className="min-h-36 font-mono text-xs"
                    disabled={!canWrite}
                    value={tieBreakersJson}
                    onChange={(e) => setTieBreakersJson(e.target.value)}
                  />
                ) : (
                  <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/20 p-2">
                    {tieBreakers.map((rule, idx) => (
                      <div
                        key={`${rule.order}-${rule.rule}-${rule.subject ?? "none"}`}
                        className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                      >
                        <span className="w-5 font-mono text-[10px] font-semibold text-muted-foreground">
                          #{idx + 1}
                        </span>
                        <select
                          aria-label={`Tie breaker rule ${idx + 1}`}
                          disabled={!canWrite}
                          value={rule.rule}
                          onChange={(e) => {
                            const nextRule = e.target
                              .value as TieBreakerRule["rule"];
                            const copy = [...tieBreakers];
                            copy[idx] = {
                              order: idx + 1,
                              rule: nextRule,
                              ...(nextRule === "SECTION_SCORE"
                                ? { subject: rule.subject ?? "Subject-1" }
                                : {}),
                            };
                            syncTieBreakers(copy);
                          }}
                          className="h-7 min-w-0 flex-1 rounded border border-border bg-surface px-1.5 text-[11px]"
                        >
                          {(
                            Object.keys(TIE_RULE_LABELS) as Array<
                              TieBreakerRule["rule"]
                            >
                          ).map((k) => (
                            <option key={k} value={k}>
                              {TIE_RULE_LABELS[k]}
                            </option>
                          ))}
                        </select>
                        {rule.rule === "SECTION_SCORE" && (
                          <select
                            aria-label={`Tie breaker subject ${idx + 1}`}
                            disabled={!canWrite}
                            value={rule.subject ?? "Subject-1"}
                            onChange={(e) => {
                              const copy = [...tieBreakers];
                              copy[idx] = {
                                ...rule,
                                subject: e.target.value as NormalizedSubject,
                              };
                              syncTieBreakers(copy);
                            }}
                            className="h-7 rounded border border-border bg-surface px-1.5 text-[11px]"
                          >
                            {NORMALIZED_SUBJECTS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}
                        {canWrite && (
                          <div className="flex items-center gap-0.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0"
                              disabled={idx === 0}
                              onClick={() => moveTieRule(idx, -1)}
                              aria-label="Move rule up"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0"
                              disabled={idx === tieBreakers.length - 1}
                              onClick={() => moveTieRule(idx, 1)}
                              aria-label="Move rule down"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0 text-danger"
                              onClick={() =>
                                syncTieBreakers(
                                  tieBreakers.filter((_, i) => i !== idx),
                                )
                              }
                              aria-label="Remove rule"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                    {canWrite && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 text-[11px] text-muted-foreground"
                        onClick={() =>
                          syncTieBreakers([
                            ...tieBreakers,
                            {
                              order: tieBreakers.length + 1,
                              rule: "NEGATIVE_MARKS",
                            },
                          ])
                        }
                      >
                        <Plus className="h-3 w-3" />
                        Add Tie-Breaker Rule
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  6. SSRF Allowed Hosts
                </h3>
                <Textarea
                  id="cycle-hosts"
                  className="min-h-36 font-mono text-xs"
                  placeholder={"ssc.digialm.com\nsscexams.cbexams.com"}
                  disabled={!canWrite}
                  value={allowedHostsText}
                  onChange={(e) => setAllowedHostsText(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  One exact hostname per line. Only URLs matching this allowlist
                  (and non-private IPs) can be fetched by candidates.
                </p>
              </div>
            </section>

            {canWrite && (
              <section className="space-y-2 rounded-lg border border-border bg-surface-muted/30 p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={saveAsBlueprint}
                    onChange={(e) => setSaveAsBlueprint(e.target.checked)}
                  />
                  Also save / update as reusable Blueprint for future cycles &
                  Auto-Discovery
                </label>
                {saveAsBlueprint && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    <Input
                      placeholder="Blueprint name (e.g. SSC Selection Post)"
                      className="h-8 text-xs"
                      value={blueprintNameInput}
                      onChange={(e) => setBlueprintNameInput(e.target.value)}
                    />
                    <Input
                      placeholder="Match keywords (e.g. SSC, SELECTION POST)"
                      className="h-8 font-mono text-xs"
                      value={blueprintKeywordsInput}
                      onChange={(e) =>
                        setBlueprintKeywordsInput(e.target.value)
                      }
                    />
                  </div>
                )}
              </section>
            )}
          </form>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-surface-muted/30 px-6 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </Button>
            {canWrite && (
              <Button
                type="submit"
                form="exam-cycle-editor-form"
                disabled={saveMutation.isPending}
              >
                <Save className="h-4 w-4" />
                {saveMutation.isPending
                  ? "Saving..."
                  : editingCycle
                    ? "Save Changes"
                    : "Create Exam Cycle"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Safe Slug-Confirmed Delete Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setConfirmSlug("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogTitle className="text-danger">Delete Exam Cycle</DialogTitle>
          <DialogDescription>
            This permanently deletes{" "}
            <strong className="text-foreground">{deleteTarget?.name}</strong>{" "}
            along with{" "}
            <strong className="text-foreground">
              {(deleteTarget?.submissionCount ?? 0).toLocaleString()} submission
              {(deleteTarget?.submissionCount ?? 0) === 1 ? "" : "s"}
            </strong>
            , score snapshots, quarantine items, cycle parser versions,
            normalization formulas, and broadcasts. Global parser templates are
            never affected. An audit log record is kept.
          </DialogDescription>

          <div className="mt-4 space-y-2">
            <Label htmlFor="delete-confirm-slug" className="text-xs">
              Type{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 font-mono font-semibold text-foreground">
                {deleteTarget?.slug}
              </code>{" "}
              to confirm permanent deletion
            </Label>
            <Input
              id="delete-confirm-slug"
              className="font-mono text-xs"
              placeholder={deleteTarget?.slug}
              value={confirmSlug}
              onChange={(e) => setConfirmSlug(e.target.value)}
            />
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setDeleteTarget(null);
                setConfirmSlug("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={
                !deleteTarget ||
                confirmSlug.trim() !== deleteTarget.slug ||
                deleteMutation.isPending
              }
              onClick={() =>
                deleteTarget &&
                deleteMutation.mutate({
                  id: deleteTarget.id,
                  slug: confirmSlug.trim(),
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deleteMutation.isPending ? "Deleting..." : "Delete Permanently"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
