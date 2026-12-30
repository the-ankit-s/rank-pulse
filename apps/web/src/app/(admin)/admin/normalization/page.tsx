"use client";

import {
  type GoldenRunResult,
  type GoldenTestCase,
  type NormalizationFormulaConfig,
  type NormalizationFormulaSlot,
  normalizationFormulaConfigSchema,
  type ShadowDryRunResult,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  GitCompareArrows,
  History,
  Play,
  Rocket,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DryRunDiffPanel } from "@/components/admin/normalization-studio/dry-run-diff-panel";
import {
  createStarterConfig,
  FormulaBuilder,
} from "@/components/admin/normalization-studio/formula-builder";
import { FormulaDiffDialog } from "@/components/admin/normalization-studio/formula-diff-dialog";
import {
  DEFAULT_GOLDEN_VARS,
  GoldenTestsPanel,
} from "@/components/admin/normalization-studio/golden-tests-panel";
import {
  getPresetCopy,
  SLOT_DISPLAY,
  STRATEGY_DISPLAY,
} from "@/components/admin/normalization-studio/normalization-labels";
import { NormalizationScheduleCard } from "@/components/admin/normalization-studio/normalization-schedule-card";
import { SimpleNormalizationFlow } from "@/components/admin/normalization-studio/simple-normalization-flow";
import { SwitchBackDialog } from "@/components/admin/normalization-studio/switch-back-dialog";
import { VersionHistoryDrawer } from "@/components/admin/normalization-studio/version-history-drawer";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isSuperAdmin } from "@/lib/admin/rbac";
import {
  type AdminExamCycle,
  adminApi,
  type GlobalFormulaTemplateRow,
  type NormalizationVersionRow,
} from "@/lib/admin-api";
import { downloadTextFile } from "@/lib/download";
import { extractApiError } from "@/lib/http";
import { cn, interactivePressClass } from "@/lib/utils";

const SLOTS: NormalizationFormulaSlot[] = [
  "PRIMARY",
  "SECONDARY_1",
  "SECONDARY_2",
];

const DEFAULT_SYNTHETIC_JSON = JSON.stringify(
  [
    {
      id: "cand-1",
      shiftKey: "S1",
      shiftSampleCount: 120,
      variables: { ...DEFAULT_GOLDEN_VARS, M_ij: "150.00000" },
    },
    {
      id: "cand-2",
      shiftKey: "S2",
      shiftSampleCount: 95,
      variables: {
        ...DEFAULT_GOLDEN_VARS,
        M_ij: "132.00000",
        M_q: "100.00000",
      },
    },
  ],
  null,
  2,
);

const DEFAULT_GOLDEN_CASES: GoldenTestCase[] = [
  {
    id: "SSC-EQ-1",
    description:
      "Worked example: S1 100.00000 (P=2/3) aligns with S2 120.00000 -> avg 110.00000",
    shiftSampleCount: 100,
    variables: { ...DEFAULT_GOLDEN_VARS, M_ij: "100.00000" },
    shiftDistributions: [
      { shiftKey: "S1", scores: ["80.00000", "100.00000", "120.00000"] },
      { shiftKey: "S2", scores: ["100.00000", "120.00000", "140.00000"] },
    ],
    targetShiftKey: "S1",
    targetRawScore: "100.00000",
    expectedScore: "110.00000",
    expectedPercentile: "0.6666667",
  },
];

function extractConfigFromVersion(
  ver: NormalizationVersionRow | undefined,
): NormalizationFormulaConfig | null {
  if (!ver) return null;
  if (ver.config) return structuredClone(ver.config);
  return {
    strategyType: "algebraic_ast",
    displayLabel: ver.displayLabel ?? ver.presetName ?? undefined,
    presetName:
      (ver.presetName as NormalizationFormulaConfig["presetName"]) ?? undefined,
    expression: ver.expression,
    topCohortPct: "0.10000",
    baseShiftRule: "all_shifts_mean",
    scope: "overall",
    prorateDroppedQuestions: false,
    roundingMode: "ROUND_HALF_UP",
    decimalPlaces: 5,
    scoreFloor: ver.scoreFloor,
    scoreCeiling: ver.scoreCeiling,
    minSampleCount: ver.minSampleCount,
    zeroDivisionFallback: "raw_passthrough",
    confidenceIntervalLevel: "95",
    confidenceZ: "1.96000",
  };
}

function NormalizationStudioContent() {
  const { user, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<"simple" | "expert">("simple");
  const [formulaSlot, setFormulaSlot] =
    useState<NormalizationFormulaSlot>("PRIMARY");
  const [rightTab, setRightTab] = useState("preview");
  const [draftConfig, setDraftConfig] = useState<NormalizationFormulaConfig>(
    () => createStarterConfig("equipercentile"),
  );
  const [goldenCases, setGoldenCases] =
    useState<GoldenTestCase[]>(DEFAULT_GOLDEN_CASES);
  const [goldenResult, setGoldenResult] = useState<GoldenRunResult | null>(
    null,
  );
  const [dryRunSource, setDryRunSource] = useState<"live" | "synthetic">(
    "live",
  );
  const [syntheticJson, setSyntheticJson] = useState(DEFAULT_SYNTHETIC_JSON);
  const [dryRunResult, setDryRunResult] = useState<ShadowDryRunResult | null>(
    null,
  );
  const [diffMode, setDiffMode] = useState<"diff" | "publish" | null>(null);
  const [compareOverride, setCompareOverride] =
    useState<NormalizationVersionRow | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [publishNotes, setPublishNotes] = useState("");
  const [rollbackTarget, setRollbackTarget] =
    useState<NormalizationVersionRow | null>(null);
  const [autoVerify, setAutoVerify] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const hydratedKeyRef = useRef<string>("");

  const {
    data: templatesData,
    isError: templatesError,
    error: templatesErrObj,
    refetch: refetchTemplates,
    isFetching: templatesFetching,
  } = useQuery({
    queryKey: ["admin", "normalization", "global-templates"],
    queryFn: adminApi.listGlobalFormulaTemplates,
  });

  const {
    data: versionsData,
    isError: versionsError,
    error: versionsErrObj,
    refetch: refetchVersions,
    isFetching: versionsFetching,
  } = useQuery({
    queryKey: ["admin", "normalization", "versions", selectedCycleId],
    queryFn: () => adminApi.listNormalizationVersions(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const slotVersions = useMemo(
    () =>
      (versionsData?.versions ?? []).filter(
        (v) => v.formulaSlot === formulaSlot,
      ),
    [versionsData?.versions, formulaSlot],
  );
  const activeSlotFormulaId =
    versionsData?.activeSlots?.[formulaSlot] ??
    (formulaSlot === "PRIMARY"
      ? (selectedCycle?.activeNormalizationFormulaId ?? null)
      : null);

  const activeVersion = slotVersions.find((v) => v.id === activeSlotFormulaId);
  const previousVersion = slotVersions.find(
    (v) => v.id !== activeSlotFormulaId,
  );
  const nextVersionNum =
    (versionsData?.versions.reduce((m, v) => Math.max(m, v.version), 0) ?? 0) +
    1;

  const activeConfig = useMemo(
    () => extractConfigFromVersion(activeVersion),
    [activeVersion],
  );

  // Hydrate draft directly from active saved version when switching cycle or slot
  // so we never show a false "Unsaved Changes" pill on initial page load.
  useEffect(() => {
    if (!selectedCycleId || !versionsData) return;
    const hydrationKey = `${selectedCycleId}::${formulaSlot}::${activeSlotFormulaId ?? "unset"}`;
    if (hydratedKeyRef.current === hydrationKey) return;
    hydratedKeyRef.current = hydrationKey;

    if (activeConfig) {
      setDraftConfig(structuredClone(activeConfig));
      const matchedTpl = templatesData?.templates.find(
        (t) =>
          t.config.strategyType === activeConfig.strategyType &&
          t.goldenCases.length > 0,
      );
      if (matchedTpl) {
        setGoldenCases(structuredClone(matchedTpl.goldenCases));
      }
    }
    setGoldenResult(null);
    setDryRunResult(null);
  }, [
    activeConfig,
    activeSlotFormulaId,
    formulaSlot,
    selectedCycleId,
    templatesData?.templates,
    versionsData,
  ]);

  const updateDraft = useCallback((next: NormalizationFormulaConfig) => {
    setDraftConfig(next);
    setGoldenResult(null);
    setDryRunResult(null);
  }, []);

  const applyTemplate = (tpl: GlobalFormulaTemplateRow) => {
    setDraftConfig(structuredClone(tpl.config));
    setGoldenCases(structuredClone(tpl.goldenCases));
    setGoldenResult(null);
    setDryRunResult(null);
    const copy = getPresetCopy(tpl.slugKey, tpl.displayLabel, tpl.description);
    toast.success(`Loaded "${copy.title}"`);
  };

  const loadOfficialExample = () => {
    const match = templatesData?.templates.find(
      (t) =>
        t.config.strategyType === draftConfig.strategyType &&
        t.goldenCases.length > 0,
    );
    if (match) {
      setGoldenCases(structuredClone(match.goldenCases));
      setGoldenResult(null);
      toast.success(`Loaded worked example for ${match.displayLabel}`);
      return;
    }
    const fallback = templatesData?.templates[0];
    if (fallback) {
      setGoldenCases(structuredClone(fallback.goldenCases));
      setGoldenResult(null);
      toast.info(`Loaded example from ${fallback.displayLabel}`);
    }
  };

  const handleCopyFromPrimary = () => {
    const primaryId =
      versionsData?.activeSlots?.PRIMARY ??
      selectedCycle?.activeNormalizationFormulaId ??
      null;
    const primaryVer = versionsData?.versions.find((v) => v.id === primaryId);
    const primaryCfg = extractConfigFromVersion(primaryVer);
    if (!primaryCfg) {
      toast.error("No Active Method (PRIMARY) published yet to copy from.");
      return;
    }
    updateDraft(structuredClone(primaryCfg));
    toast.success(
      `Copied Active Method (v${primaryVer?.version}) into ${SLOT_DISPLAY[formulaSlot].name}`,
    );
  };

  const syncAfterFormulaMutation = useCallback(
    (formula: NormalizationVersionRow) => {
      hydratedKeyRef.current = `${selectedCycleId}::${formula.formulaSlot}::${formula.id}`;
      queryClient.setQueryData<{
        examCycleId: string;
        activeSlots: Record<NormalizationFormulaSlot, string | null>;
        versions: NormalizationVersionRow[];
      }>(["admin", "normalization", "versions", selectedCycleId], (old) => {
        if (!old) return old;
        const exists = old.versions.some((v) => v.id === formula.id);
        return {
          ...old,
          activeSlots: {
            ...old.activeSlots,
            [formula.formulaSlot]: formula.id,
          },
          versions: exists
            ? old.versions
            : [formula, ...old.versions].sort((a, b) => b.version - a.version),
        };
      });

      if (formula.formulaSlot === "PRIMARY") {
        queryClient.setQueryData<{ examCycles: AdminExamCycle[] }>(
          ["admin", "exam-cycles"],
          (old) => {
            if (!old) return old;
            return {
              examCycles: old.examCycles.map((c) =>
                c.id === selectedCycleId
                  ? { ...c, activeNormalizationFormulaId: formula.id }
                  : c,
              ),
            };
          },
        );
      }

      void queryClient.invalidateQueries({
        queryKey: ["admin", "normalization", "versions", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "overview", selectedCycleId],
      });
      refetchCycles();
    },
    [queryClient, refetchCycles, selectedCycleId],
  );

  const runValidate = useCallback(
    async (
      cfg: NormalizationFormulaConfig,
      cases: GoldenTestCase[],
    ): Promise<GoldenRunResult> => {
      try {
        return await adminApi.validateNormalization(cfg, cases);
      } catch (err) {
        const apiErr = err as { data?: GoldenRunResult };
        if (apiErr?.data && typeof apiErr.data === "object") {
          return apiErr.data;
        }
        throw err;
      }
    },
    [],
  );

  const validateMutation = useMutation({
    mutationFn: () => runValidate(draftConfig, goldenCases),
    onSuccess: (res) => {
      setGoldenResult(res);
      if (mode === "expert") setRightTab("tests");
      if (res.passed) {
        toast.success(
          `Math Verified: ${res.totalCases}/${res.totalCases} matched (tol ${res.tolerance})`,
        );
      } else {
        toast.error(
          `Math Failed: ${res.failedCases}/${res.totalCases} test example(s) mismatched`,
        );
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const runDryRunCall = useCallback(async (): Promise<ShadowDryRunResult> => {
    if (dryRunSource === "synthetic") {
      const candidates = JSON.parse(syntheticJson) as {
        id: string;
        shiftKey: string;
        shiftSampleCount: number;
        variables: GoldenTestCase["variables"];
      }[];
      return adminApi.dryRunNormalization({
        source: "synthetic",
        formulaSlot,
        draftConfig,
        activeConfig: activeConfig ?? undefined,
        candidates,
      });
    }
    return adminApi.dryRunNormalization({
      source: "live",
      examCycleId: selectedCycleId,
      formulaSlot,
      draftConfig,
      activeConfig: activeConfig ?? undefined,
    });
  }, [
    activeConfig,
    draftConfig,
    dryRunSource,
    formulaSlot,
    selectedCycleId,
    syntheticJson,
  ]);

  const dryRunMutation = useMutation({
    mutationFn: runDryRunCall,
    onSuccess: (res) => {
      setDryRunResult(res);
      if (mode === "expert") setRightTab("preview");
      toast.success(
        `Preview Ready: ${res.totalCandidates} clean sheet(s) simulated`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  // Combined 1-click pipeline: 2. Verify Math -> 3. Preview Impact
  const verifyAndPreviewMutation = useMutation({
    mutationFn: async () => {
      const gold = await runValidate(draftConfig, goldenCases);
      if (!gold.passed) {
        return { gold, dry: null };
      }
      const dry = selectedCycleId ? await runDryRunCall() : null;
      return { gold, dry };
    },
    onSuccess: ({ gold, dry }) => {
      setGoldenResult(gold);
      if (!gold.passed) {
        if (mode === "expert") setRightTab("tests");
        toast.error(
          `Math Failed (${gold.failedCases}/${gold.totalCases}). Fix before going live.`,
        );
        return;
      }
      if (dry) {
        setDryRunResult(dry);
        if (mode === "expert") setRightTab("preview");
        toast.success(
          `Math Verified & Preview Ready (${dry.totalCandidates} sheet(s))`,
        );
      } else {
        toast.success("Math Verified! Select an exam cycle to preview impact.");
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const publishMutation = useMutation({
    mutationFn: () => {
      if (!dryRunResult?.snapshotDigest) {
        throw new Error("Run Verify & Preview Impact before going live.");
      }
      return adminApi.publishNormalization({
        examCycleId: selectedCycleId,
        formulaSlot,
        config: { ...draftConfig, notes: publishNotes.trim() || undefined },
        goldenCases,
        shadowDryRunPassed: true,
        dryRunSnapshotDigest: dryRunResult.snapshotDigest,
      });
    },
    onSuccess: (res) => {
      syncAfterFormulaMutation(res.formula);
      setDiffMode(null);
      setPublishNotes("");
      toast.success(
        `${SLOT_DISPLAY[res.formula.formulaSlot].name} is now live at v${res.formula.version}`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (target: NormalizationVersionRow) =>
      adminApi.rollbackNormalization(
        selectedCycleId,
        target.version,
        target.formulaSlot,
      ),
    onSuccess: (res) => {
      syncAfterFormulaMutation(res.formula);
      setRollbackTarget(null);
      toast.success(
        `Switched ${SLOT_DISPLAY[res.formula.formulaSlot].name} back to v${res.formula.version}`,
      );
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  // Optional debounced Auto-Verify in Expert Mode
  useEffect(() => {
    if (!autoVerify || mode !== "expert") return;
    if (!normalizationFormulaConfigSchema.safeParse(draftConfig).success) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!verifyAndPreviewMutation.isPending && !validateMutation.isPending) {
        void runValidate(draftConfig, goldenCases)
          .then((res) => setGoldenResult(res))
          .catch(() => undefined);
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    autoVerify,
    draftConfig,
    goldenCases,
    mode,
    runValidate,
    validateMutation.isPending,
    verifyAndPreviewMutation.isPending,
  ]);

  const unmetGates: string[] = [];
  if (!selectedCycleId) unmetGates.push("Select an exam cycle");
  if (!goldenResult?.passed) unmetGates.push("Verify Math (< 0.00001)");
  if (!dryRunResult?.snapshotDigest) unmetGates.push("Preview Impact");
  const canConfirmPublish = canPublish && unmetGates.length === 0;
  const activeSlotMeta = SLOT_DISPLAY[formulaSlot];

  const isDirty = useMemo(() => {
    if (!activeConfig) return false;
    return JSON.stringify(draftConfig) !== JSON.stringify(activeConfig);
  }, [activeConfig, draftConfig]);

  // Global keyboard shortcuts: Ctrl+Enter (Verify & Preview), Ctrl+/ (Simple <-> Expert), Ctrl+S (Go Live diff)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!verifyAndPreviewMutation.isPending) {
          verifyAndPreviewMutation.mutate();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setMode((m) => (m === "simple" ? "expert" : "simple"));
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "s" &&
        canConfirmPublish
      ) {
        e.preventDefault();
        setDiffMode("publish");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canConfirmPublish, verifyAndPreviewMutation]);

  const handleResetToActive = () => {
    if (!activeConfig) return;
    setDraftConfig(structuredClone(activeConfig));
    setGoldenResult(null);
    setDryRunResult(null);
    toast.info(`Reverted draft to live ${activeSlotMeta.name}`);
  };

  const handleImportJson = () => {
    try {
      const parsed: unknown = JSON.parse(importJsonText);
      const checked = normalizationFormulaConfigSchema.safeParse(parsed);
      if (!checked.success) {
        setImportError(
          checked.error.issues
            .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
            .join(" · "),
        );
        return;
      }
      updateDraft(checked.data);
      setImportOpen(false);
      setImportJsonText("");
      setImportError(null);
      toast.success("Imported formula JSON into draft");
    } catch {
      setImportError("Invalid JSON syntax.");
    }
  };

  const pipelineSteps = [
    {
      num: 1,
      title: "1. Setup",
      done: Boolean(draftConfig.strategyType),
      detail:
        draftConfig.displayLabel ??
        STRATEGY_DISPLAY[draftConfig.strategyType].name,
      onClick: () => undefined,
    },
    {
      num: 2,
      title: "2. Verify Math",
      done: Boolean(goldenResult?.passed),
      detail: goldenResult
        ? goldenResult.passed
          ? `Math Verified (${goldenResult.totalCases}/${goldenResult.totalCases})`
          : `Math Failed (${goldenResult.failedCases} issue)`
        : "Check worked examples",
      onClick: () => setRightTab("tests"),
    },
    {
      num: 3,
      title: "3. Preview Impact",
      done: Boolean(dryRunResult?.snapshotDigest),
      detail: dryRunResult
        ? `Preview Ready (${dryRunResult.totalCandidates} sheets)`
        : "Read-only live simulation",
      onClick: () => setRightTab("preview"),
    },
  ];

  const isChecking =
    verifyAndPreviewMutation.isPending ||
    validateMutation.isPending ||
    dryRunMutation.isPending;

  const activeSlotsMap: Record<NormalizationFormulaSlot, string | null> = {
    PRIMARY:
      versionsData?.activeSlots?.PRIMARY ??
      selectedCycle?.activeNormalizationFormulaId ??
      null,
    SECONDARY_1: versionsData?.activeSlots?.SECONDARY_1 ?? null,
    SECONDARY_2: versionsData?.activeSlots?.SECONDARY_2 ?? null,
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Score Normalization"
        description="4-step process: Setup → Verify Math → Preview Impact → Go Live. Switch back anytime."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {activeVersion ? (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 text-[11px] font-medium text-success-foreground hover:opacity-90",
                  interactivePressClass,
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                Live: {activeVersion.displayLabel ?? activeSlotMeta.name} (v
                {activeVersion.version})
              </button>
            ) : (
              <Badge variant="warning">
                Not Set Up ({activeSlotMeta.name})
              </Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-6 gap-1 rounded-full px-2.5 text-[11px]"
              tooltip="Open slide-over version history to compare or switch back"
              onClick={() => setHistoryOpen(true)}
            >
              <History className="h-3 w-3" />
              History ({slotVersions.length})
            </Button>
            {isDirty && (
              <Badge variant="warning" className="text-[10px]">
                Unsaved Changes
              </Badge>
            )}
          </div>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Mode Switcher: Simple (Default) | Expert */}
            <fieldset
              aria-label="Normalization editor mode"
              className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setMode("simple")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  mode === "simple"
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sparkles className="h-3 w-3" />
                Simple
              </button>
              <button
                type="button"
                onClick={() => setMode("expert")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  mode === "expert"
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Expert
              </button>
            </fieldset>

            {isDirty && activeConfig && (
              <Button
                size="sm"
                variant="ghost"
                className="gap-1"
                onClick={handleResetToActive}
              >
                <Undo2 className="h-3.5 w-3.5" />
                Revert
              </Button>
            )}

            {mode === "expert" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDiffMode("diff")}
                >
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  Compare vs Live
                </Button>
                {canPublish && previousVersion && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRollbackTarget(previousVersion)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Switch Back
                  </Button>
                )}
              </>
            )}
          </div>
        }
        primaryAction={
          mode === "expert" ? (
            <div className="flex items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => verifyAndPreviewMutation.mutate()}
                    disabled={isChecking}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isChecking ? "Checking..." : "Verify & Preview"}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  Runs 2. Verify Math + 3. Preview Impact (Ctrl+Enter)
                </TooltipContent>
              </Tooltip>

              {canPublish && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        size="sm"
                        disabled={!canConfirmPublish}
                        onClick={() => setDiffMode("publish")}
                      >
                        <Rocket className="h-3.5 w-3.5" />
                        Go Live (v{nextVersionNum})
                      </Button>
                    </span>
                  </TooltipTrigger>
                  {unmetGates.length > 0 && (
                    <TooltipContent>
                      Next step: {unmetGates.join(" → ")}
                    </TooltipContent>
                  )}
                </Tooltip>
              )}
            </div>
          ) : undefined
        }
      />

      {(templatesError || versionsError) && (
        <QueryErrorState
          variant="inline"
          error={versionsError ? versionsErrObj : templatesErrObj}
          isRetrying={versionsFetching || templatesFetching}
          onRetry={() => {
            if (templatesError) void refetchTemplates();
            if (versionsError) void refetchVersions();
          }}
        />
      )}

      <NormalizationScheduleCard
        examCycleId={selectedCycleId}
        canEdit={canPublish}
        onRebuilt={() => {
          void refetchCycles();
          void queryClient.invalidateQueries({
            queryKey: ["admin", "normalization-versions"],
          });
        }}
      />

      {/* SIMPLE MODE — Calm Guided 4-Stage Experience */}
      {mode === "simple" ? (
        <SimpleNormalizationFlow
          examBody={selectedCycle?.examBody}
          templates={templatesData?.templates ?? []}
          draftConfig={draftConfig}
          onSelectTemplate={applyTemplate}
          onUpdateConfig={updateDraft}
          goldenResult={goldenResult}
          dryRunResult={dryRunResult}
          checking={isChecking}
          onVerifyAndPreview={() => verifyAndPreviewMutation.mutate()}
          activeVersion={activeVersion}
          previousVersion={previousVersion}
          versionCount={slotVersions.length}
          isDirty={isDirty}
          nextVersionNum={nextVersionNum}
          canPublish={canPublish}
          publishNotes={publishNotes}
          onPublishNotesChange={setPublishNotes}
          onOpenGoLive={() => {
            setCompareOverride(null);
            setDiffMode("publish");
          }}
          onSwitchBack={(target) => {
            setHistoryOpen(false);
            setRollbackTarget(target);
          }}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenExpert={() => setMode("expert")}
        />
      ) : (
        /* EXPERT MODE — Full Technical Workbench with Accelerators */
        <div className="space-y-4">
          {/* 4-Stage Process Pipeline */}
          <div className="grid gap-2.5 md:grid-cols-3">
            {pipelineSteps.map((step) => (
              <button
                key={step.num}
                type="button"
                onClick={step.onClick}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left",
                  interactivePressClass,
                  step.done
                    ? "border-success-border bg-success-soft/60"
                    : "border-border bg-surface hover:border-accent/50",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                    step.done
                      ? "bg-success text-on-solid"
                      : "bg-surface-muted text-muted-foreground",
                  )}
                >
                  {step.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    step.num
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {step.title}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {step.detail}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* Slot Tabs + Unified Technical Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              value={formulaSlot}
              onValueChange={(v) => {
                setFormulaSlot(v as NormalizationFormulaSlot);
                setDryRunResult(null);
              }}
            >
              <TabsList>
                {SLOTS.map((slot) => {
                  const meta = SLOT_DISPLAY[slot];
                  const id =
                    versionsData?.activeSlots?.[slot] ??
                    (slot === "PRIMARY"
                      ? (selectedCycle?.activeNormalizationFormulaId ?? null)
                      : null);
                  const ver = versionsData?.versions.find((v) => v.id === id);
                  return (
                    <Tooltip key={slot}>
                      <TooltipTrigger asChild>
                        <TabsTrigger value={slot} className="gap-1.5 text-xs">
                          <span>{meta.name}</span>
                          {ver ? (
                            <Badge
                              variant="safe"
                              className="px-1.5 py-0 font-mono text-[9px]"
                            >
                              v{ver.version}
                            </Badge>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">
                              unset
                            </span>
                          )}
                        </TabsTrigger>
                      </TooltipTrigger>
                      <TooltipContent>
                        <span className="font-mono text-[10px]">
                          Slot key: {meta.techKey}
                        </span>
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-1">
                    Exam Presets
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-80">
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                    Official Board Exam Presets
                  </DropdownMenuLabel>
                  {(templatesData?.templates ?? []).map((tpl) => {
                    const copy = getPresetCopy(
                      tpl.slugKey,
                      tpl.displayLabel,
                      tpl.description,
                    );
                    return (
                      <DropdownMenuItem
                        key={tpl.slugKey}
                        onClick={() => applyTemplate(tpl)}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold">
                              {copy.title}
                            </span>
                            <Badge variant="neutral" className="text-[9px]">
                              {tpl.board}
                            </Badge>
                          </div>
                          <p className="truncate font-mono text-[10px] text-muted-foreground">
                            {tpl.config.strategyType}
                          </p>
                        </div>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {formulaSlot !== "PRIMARY" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCopyFromPrimary}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Active
                </Button>
              )}

              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(JSON.stringify(draftConfig, null, 2))
                    .then(() => toast.success("Copied config JSON"));
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                JSON
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setImportJsonText(JSON.stringify(draftConfig, null, 2));
                  setImportError(null);
                  setImportOpen(true);
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                Import
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadTextFile(
                    `normalization-${formulaSlot.toLowerCase()}.json`,
                    JSON.stringify(draftConfig, null, 2),
                    "application/json;charset=utf-8",
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Export
              </Button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={autoVerify}
                  onChange={(e) => setAutoVerify(e.target.checked)}
                  className="accent-accent"
                />
                Auto-Verify
              </label>
            </div>
          </div>

          {/* Split Workspace */}
          <div className="grid items-start gap-4 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-5">
              <FormulaBuilder config={draftConfig} onChange={updateDraft} />
            </div>

            <div className="min-w-0 xl:col-span-7">
              <Tabs
                value={rightTab}
                onValueChange={setRightTab}
                className="space-y-3"
              >
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="tests" className="text-xs">
                    Accuracy Tests ({goldenCases.length})
                  </TabsTrigger>
                  <TabsTrigger value="preview" className="text-xs">
                    Impact Preview
                  </TabsTrigger>
                  <TabsTrigger value="versions" className="text-xs">
                    Versions &amp; Rollback ({slotVersions.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="tests">
                  <GoldenTestsPanel
                    config={draftConfig}
                    goldenCases={goldenCases}
                    goldenResult={goldenResult}
                    onChangeCases={(next) => {
                      setGoldenCases(next);
                      setGoldenResult(null);
                    }}
                    onLoadOfficialExample={loadOfficialExample}
                  />
                </TabsContent>

                <TabsContent value="preview">
                  <DryRunDiffPanel
                    source={dryRunSource}
                    onSourceChange={(s) => {
                      setDryRunSource(s);
                      setDryRunResult(null);
                    }}
                    examCycleName={selectedCycle?.name ?? ""}
                    syntheticJson={syntheticJson}
                    onSyntheticJsonChange={(v) => {
                      setSyntheticJson(v);
                      setDryRunResult(null);
                    }}
                    dryRunResult={dryRunResult}
                    running={dryRunMutation.isPending}
                    onRunDryRun={() => dryRunMutation.mutate()}
                  />
                </TabsContent>

                <TabsContent value="versions">
                  <VirtualTable
                    rows={slotVersions}
                    getRowKey={(v) => v.id}
                    ariaLabel={`${activeSlotMeta.name} saved versions`}
                    heightClassName="h-[24rem]"
                    emptyMessage={`No versions saved in ${activeSlotMeta.name} yet.`}
                    columns={[
                      {
                        key: "version",
                        header: "Version",
                        width: "150px",
                        render: (v) => (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold">
                              v{v.version}
                            </span>
                            {activeSlotFormulaId === v.id && (
                              <Badge variant="safe" className="text-[9px]">
                                Live
                              </Badge>
                            )}
                          </div>
                        ),
                      },
                      {
                        key: "strategy",
                        header: "Method",
                        width: "1fr",
                        render: (v) => (
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {v.displayLabel ??
                                v.presetName ??
                                STRATEGY_DISPLAY[v.strategyType].name}
                            </p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                              {v.strategyType}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: "created",
                        header: "Saved",
                        width: "120px",
                        render: (v) => (
                          <span className="tabular-nums">
                            {format(new Date(v.createdAt), "dd MMM, HH:mm")}
                          </span>
                        ),
                      },
                      {
                        key: "actions",
                        header: "",
                        width: "165px",
                        align: "right",
                        render: (v) => (
                          <div className="flex justify-end gap-1">
                            {v.config && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (v.config) updateDraft(v.config);
                                  toast.success(
                                    `Loaded v${v.version} into draft`,
                                  );
                                }}
                              >
                                Load
                              </Button>
                            )}
                            {canPublish && activeSlotFormulaId !== v.id && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setRollbackTarget(v)}
                              >
                                <RotateCcw className="h-3 w-3" />
                                Switch Back
                              </Button>
                            )}
                          </div>
                        ),
                      },
                    ]}
                  />
                </TabsContent>
              </Tabs>
            </div>
          </div>

          <p className="text-center text-[11px] text-muted-foreground">
            Shortcuts:{" "}
            <kbd className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px]">
              Ctrl+Enter
            </kbd>{" "}
            Verify &amp; Preview ·{" "}
            <kbd className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px]">
              Ctrl+S
            </kbd>{" "}
            Go Live Diff ·{" "}
            <kbd className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px]">
              Ctrl+/
            </kbd>{" "}
            Simple ↔ Expert
          </p>
        </div>
      )}

      <FormulaDiffDialog
        open={diffMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDiffMode(null);
            setCompareOverride(null);
          }
        }}
        mode={diffMode === "publish" ? "publish" : "diff"}
        slotLabel={activeSlotMeta.name}
        activeLabel={activeVersion ? `v${activeVersion.version}` : "None"}
        targetLabel={
          compareOverride
            ? `v${compareOverride.version} · ${compareOverride.displayLabel ?? STRATEGY_DISPLAY[compareOverride.strategyType].name}`
            : undefined
        }
        activeConfig={activeConfig}
        draftConfig={
          (compareOverride
            ? extractConfigFromVersion(compareOverride)
            : null) ?? draftConfig
        }
        publishNotes={publishNotes}
        onPublishNotesChange={setPublishNotes}
        onConfirmPublish={() => publishMutation.mutate()}
        publishing={publishMutation.isPending}
      />

      <VersionHistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        formulaSlot={formulaSlot}
        allVersions={versionsData?.versions ?? []}
        activeSlots={activeSlotsMap}
        canPublish={canPublish}
        onCompare={(target) => {
          setHistoryOpen(false);
          setCompareOverride(target);
          setDiffMode("diff");
        }}
        onLoadDraft={(target) => {
          if (target.config) updateDraft(target.config);
          setHistoryOpen(false);
          toast.success(`Loaded v${target.version} into draft`);
        }}
        onSwitchBack={(target) => {
          setHistoryOpen(false);
          setRollbackTarget(target);
        }}
      />

      {/* Import Formula JSON Modal */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Import Formula Config JSON</DialogTitle>
          <DialogDescription>
            Validated live against <code>normalizationFormulaConfigSchema</code>{" "}
            before loading into your draft.
          </DialogDescription>
          <div className="mt-3 space-y-2.5">
            <Textarea
              className="min-h-60 font-mono text-[11px]"
              value={importJsonText}
              onChange={(e) => {
                setImportJsonText(e.target.value);
                setImportError(null);
              }}
            />
            {importError && (
              <p className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 font-mono text-[11px] text-danger-foreground">
                {importError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleImportJson}>Load into Draft</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Plain-English Switch Back / Rollback Confirmation Modal */}
      {rollbackTarget && (
        <SwitchBackDialog
          open={Boolean(rollbackTarget)}
          onOpenChange={(open) => !open && setRollbackTarget(null)}
          slotLabel={SLOT_DISPLAY[rollbackTarget.formulaSlot].name}
          activeVersion={activeVersion}
          targetVersion={rollbackTarget}
          activeConfig={activeConfig}
          targetConfig={extractConfigFromVersion(rollbackTarget) ?? draftConfig}
          switching={rollbackMutation.isPending}
          onConfirm={() => rollbackMutation.mutate(rollbackTarget)}
        />
      )}
    </div>
  );
}

export default function AdminNormalizationPage() {
  return (
    <RequireAdminSection section="normalization">
      <NormalizationStudioContent />
    </RequireAdminSection>
  );
}
