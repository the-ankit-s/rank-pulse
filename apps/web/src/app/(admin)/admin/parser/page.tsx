"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  GitCompareArrows,
  Layers,
  Play,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DomInspectorFrame } from "@/components/admin/parser-sandbox/dom-inspector-frame";
import { JsonDiffDialog } from "@/components/admin/parser-sandbox/json-diff-dialog";
import { PreviewDiagnostics } from "@/components/admin/parser-sandbox/preview-diagnostics";
import { SampleInputBar } from "@/components/admin/parser-sandbox/sample-input-bar";
import { StrategyPickerDialog } from "@/components/admin/parser-sandbox/strategy-picker-dialog";
import { VisualBuilder } from "@/components/admin/parser-sandbox/visual-builder";
import { VirtualTable } from "@/components/admin/virtual-table";
import { ErrorBoundary } from "@/components/error-boundary";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  type AdminExamCycle,
  adminApi,
  type ParserVersionRow,
} from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin/rbac";
import { extractApiError } from "@/lib/http";
import { createOptimisticCachePatch } from "@/lib/optimistic";
import {
  type PickerTargetKey,
  useParserSandboxStore,
} from "@/stores/parser-sandbox-store";

function ParserSandboxContent() {
  const { user, examCycles, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [rightTab, setRightTab] = useQueryState("tab", {
    defaultValue: "preview",
  });
  const [captureParam, setCaptureParam] = useQueryState("capture");
  const [candidateParam, setCandidateParam] = useQueryState("candidate");
  const autoLoadedCaptureRef = useRef<string | null>(null);
  const autoLoadedCandidateRef = useRef<string | null>(null);
  const [diffDialogMode, setDiffDialogMode] = useState<
    "diff" | "publish" | null
  >(null);
  const [strategyPickerOpen, setStrategyPickerOpen] = useState(false);
  const [publishNotes, setPublishNotes] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<ParserVersionRow | null>(
    null,
  );
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(
    null,
  );

  const loadedCycleId = useParserSandboxStore((s) => s.loadedCycleId);
  const loadedProfileId = useParserSandboxStore((s) => s.loadedProfileId);
  const activeProfileBaseline = useParserSandboxStore(
    (s) => s.activeProfileBaseline,
  );
  const draftProfile = useParserSandboxStore((s) => s.draftProfile);
  const rawJson = useParserSandboxStore((s) => s.rawJson);
  const jsonError = useParserSandboxStore((s) => s.jsonError);
  const zodIssues = useParserSandboxStore((s) => s.zodIssues);
  const sampleHtml = useParserSandboxStore((s) => s.sampleHtml);
  const autoPreview = useParserSandboxStore((s) => s.autoPreview);
  const sandboxResult = useParserSandboxStore((s) => s.sandboxResult);
  const skeletonResult = useParserSandboxStore((s) => s.skeletonResult);
  const fixtures = useParserSandboxStore((s) => s.fixtures);
  const regressionResult = useParserSandboxStore((s) => s.regressionResult);

  const hydrateFromActive = useParserSandboxStore((s) => s.hydrateFromActive);
  const loadProfile = useParserSandboxStore((s) => s.loadProfile);
  const setActivePickerField = useParserSandboxStore(
    (s) => s.setActivePickerField,
  );
  const setSampleHtml = useParserSandboxStore((s) => s.setSampleHtml);
  const setSampleExpanded = useParserSandboxStore((s) => s.setSampleExpanded);
  const setSandboxResult = useParserSandboxStore((s) => s.setSandboxResult);
  const setSkeletonResult = useParserSandboxStore((s) => s.setSkeletonResult);
  const addFixture = useParserSandboxStore((s) => s.addFixture);
  const removeFixture = useParserSandboxStore((s) => s.removeFixture);
  const setRegressionResult = useParserSandboxStore(
    (s) => s.setRegressionResult,
  );

  const {
    data: presetsData,
    isError: presetsError,
    error: presetsErrObj,
    refetch: refetchPresets,
    isFetching: presetsFetching,
  } = useQuery({
    queryKey: ["admin", "parser", "presets"],
    queryFn: adminApi.listParserPresets,
  });

  const {
    data: globalTemplatesData,
    isError: templatesError,
    error: templatesErrObj,
    refetch: refetchTemplates,
    isFetching: templatesFetching,
  } = useQuery({
    queryKey: ["admin", "parser", "global-templates"],
    queryFn: adminApi.listGlobalParserTemplates,
  });

  const {
    data: versionsData,
    isError: versionsError,
    error: versionsErrObj,
    refetch: refetchVersions,
    isFetching: versionsFetching,
  } = useQuery({
    queryKey: ["admin", "parser", "versions", selectedCycleId],
    queryFn: () => adminApi.listParserVersions(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const {
    data: capturesData,
    isError: capturesError,
    error: capturesErrObj,
    refetch: refetchCaptures,
    isFetching: capturesFetching,
  } = useQuery({
    queryKey: ["admin", "parser", "captures", selectedCycleId],
    queryFn: () => adminApi.listFailedCaptures(selectedCycleId || undefined),
  });

  // Auto-hydrate Visual Builder with the selected cycle's active parser version on switch.
  const activeVersionId = selectedCycle?.activeParserProfileId ?? "";
  const { data: activeVersionDetail } = useQuery({
    queryKey: ["admin", "parser", "version", selectedCycleId, activeVersionId],
    queryFn: () =>
      adminApi.getParserVersionDetail(selectedCycleId, activeVersionId),
    enabled: Boolean(selectedCycleId && activeVersionId),
  });

  const isDirty = useMemo(() => {
    if (!activeProfileBaseline) return true;
    return (
      JSON.stringify(draftProfile) !== JSON.stringify(activeProfileBaseline)
    );
  }, [draftProfile, activeProfileBaseline]);

  useEffect(() => {
    if (!selectedCycleId || !activeVersionDetail?.profile.profileJson) return;
    const detailId = activeVersionDetail.profile.id;
    const cycleChanged = loadedCycleId !== selectedCycleId;
    const externalAssignChange =
      loadedProfileId !== null && loadedProfileId !== detailId && !isDirty;
    if (cycleChanged || loadedProfileId === null || externalAssignChange) {
      hydrateFromActive(
        selectedCycleId,
        activeVersionDetail.profile.profileJson,
        detailId,
      );
    }
  }, [
    selectedCycleId,
    activeVersionDetail,
    loadedCycleId,
    loadedProfileId,
    isDirty,
    hydrateFromActive,
  ]);

  const activeVersion = versionsData?.versions.find(
    (v) => v.id === selectedCycle?.activeParserProfileId,
  );
  const activeSummary = activeVersion
    ? {
        id: activeVersion.id,
        version: activeVersion.version,
        variantKey: activeVersion.variantKey ?? "default",
        strategyType: activeVersion.strategyType ?? "nested_block",
      }
    : (selectedCycle?.activeParserSummary ?? null);

  const previousVersion = versionsData?.versions.find(
    (v) => v.id !== selectedCycle?.activeParserProfileId,
  );
  const nextVersionNum =
    (versionsData?.versions.reduce((m, v) => Math.max(m, v.version), 0) ?? 0) +
    1;

  const missingCycleHosts = useMemo(() => {
    if (!selectedCycle) return [];
    const profileHosts =
      activeVersionDetail?.profile.profileJson.fetch.allowedHosts ??
      draftProfile.fetch.allowedHosts ??
      [];
    const cycleHostSet = new Set(
      selectedCycle.allowedHosts.map((h) => h.trim().toLowerCase()),
    );
    return profileHosts.filter(
      (h) => !cycleHostSet.has(h.trim().toLowerCase()),
    );
  }, [selectedCycle, activeVersionDetail, draftProfile.fetch.allowedHosts]);

  const externalVersionChanged =
    Boolean(activeVersionId) &&
    loadedCycleId === selectedCycleId &&
    loadedProfileId !== null &&
    loadedProfileId !== activeVersionId &&
    isDirty;

  const syncCycleParserCaches = useCallback(
    (profileRow: ParserVersionRow) => {
      queryClient.setQueryData<{ examCycles: AdminExamCycle[] }>(
        ["admin", "exam-cycles"],
        (old) => {
          if (!old) return old;
          return {
            examCycles: old.examCycles.map((c) =>
              c.id === selectedCycleId
                ? {
                    ...c,
                    activeParserProfileId: profileRow.id,
                    activeParserSummary: {
                      id: profileRow.id,
                      version: profileRow.version,
                      variantKey: profileRow.variantKey ?? "default",
                      strategyType: profileRow.strategyType ?? "nested_block",
                    },
                  }
                : c,
            ),
          };
        },
      );

      queryClient.setQueryData<{
        examCycleId: string;
        versions: ParserVersionRow[];
      }>(["admin", "parser", "versions", selectedCycleId], (old) => {
        if (!old) {
          return { examCycleId: selectedCycleId, versions: [profileRow] };
        }
        const exists = old.versions.some((v) => v.id === profileRow.id);
        return {
          ...old,
          versions: exists
            ? old.versions
            : [profileRow, ...old.versions].sort(
                (a, b) => b.version - a.version,
              ),
        };
      });

      void queryClient.invalidateQueries({
        queryKey: ["admin", "overview", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "versions", selectedCycleId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "exam-cycles"],
      });
    },
    [queryClient, selectedCycleId],
  );

  const hasInvalidDraft = Boolean(jsonError) || zodIssues.length > 0;

  const sandboxMutation = useMutation({
    mutationFn: async () => {
      if (hasInvalidDraft) throw new Error("Fix profile validation errors");
      if (!sampleHtml.trim()) throw new Error("Load a sample HTML sheet first");
      try {
        return await adminApi.runParserSandbox(draftProfile, sampleHtml);
      } catch (err) {
        const apiErr = err as { data?: typeof sandboxResult };
        if (apiErr?.data && typeof apiErr.data === "object") {
          return apiErr.data;
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      if (!res) return;
      setSandboxResult(res);
      if (res.ok) {
        toast.success(
          `Parsed ${res.questionCount ?? 0} questions in ${res.durationMs ?? 0} ms`,
        );
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const runPreview = useCallback(() => {
    if (!sampleHtml.trim() || hasInvalidDraft) {
      if (!sampleHtml.trim()) {
        toast.info("Load a sample HTML sheet first");
      }
      return;
    }
    sandboxMutation.mutate();
    void setRightTab("preview");
  }, [sampleHtml, hasInvalidDraft, sandboxMutation, setRightTab]);

  // Ctrl+Enter / Cmd+Enter shortcut for Run Preview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        runPreview();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [runPreview]);

  // Debounced Auto-Preview when enabled
  const runAutoPreview = sandboxMutation.mutate;
  const draftSignature = rawJson;
  useEffect(() => {
    if (!autoPreview || !sampleHtml.trim() || hasInvalidDraft) return;
    if (!draftSignature) return;
    const timer = setTimeout(() => {
      runAutoPreview();
    }, 450);
    return () => clearTimeout(timer);
  }, [
    autoPreview,
    sampleHtml,
    draftSignature,
    hasInvalidDraft,
    runAutoPreview,
  ]);

  const skeletonMutation = useMutation({
    mutationFn: () => {
      if (!sampleHtml.trim()) throw new Error("Load a sample HTML sheet first");
      return adminApi.generateParserSkeleton(sampleHtml, {
        maxLines: 300,
        collapseRepeats: true,
      });
    },
    onSuccess: (res) => {
      setSkeletonResult(res);
      toast.success(`Generated ${res.lineCount}-line DOM skeleton`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const regressionMutation = useMutation({
    mutationFn: () => adminApi.runParserRegression(draftProfile, fixtures),
    onSuccess: (res) => {
      setRegressionResult(res);
      toast.success(`Regression: ${res.passCount}/${res.totalCount} passed`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      adminApi.publishParser({
        examCycleId: selectedCycleId,
        profile: draftProfile,
        fixtures,
        notes: publishNotes.trim() || undefined,
      }),
    onSuccess: (res) => {
      toast.success(`Published parser profile v${res.parserProfile.version}`);
      setDiffDialogMode(null);
      setPublishNotes("");
      hydrateFromActive(selectedCycleId, draftProfile, res.parserProfile.id);
      syncCycleParserCaches(res.parserProfile);
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      adminApi.rollbackParser(selectedCycleId, targetVersion),
    onSuccess: async (res) => {
      toast.success(
        `Rolled back active pointer to parser v${res.parserProfile.version}`,
      );
      setRollbackTarget(null);
      syncCycleParserCaches(res.parserProfile);
      try {
        const detail = await adminApi.getParserVersionDetail(
          selectedCycleId,
          res.parserProfile.id,
        );
        hydrateFromActive(
          selectedCycleId,
          detail.profile.profileJson,
          res.parserProfile.id,
        );
      } catch {
        // Keep current draft if detail reload fails; query refetch will sync cycle metadata.
      }
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const assignMutation = useMutation({
    mutationFn: (payload: {
      source: "template" | "version" | "cycle";
      sourceId: string;
      label: string;
    }) =>
      adminApi.assignParserProfile({
        examCycleId: selectedCycleId,
        source: payload.source,
        sourceId: payload.sourceId,
      }),
    onSuccess: async (res, vars) => {
      syncCycleParserCaches(res.parserProfile);
      const label = res.parserProfile.variantKey ?? vars.label;
      if (res.reused) {
        toast.success(
          `Synced live to existing v${res.parserProfile.version} (${label})`,
        );
      } else {
        toast.success(
          `Assigned v${res.parserProfile.version} (${label}) live for this cycle`,
        );
      }
      if (res.missingAllowedHosts && res.missingAllowedHosts.length > 0) {
        toast.warning(
          `Add ${res.missingAllowedHosts.join(", ")} to Allowed Hosts in Exam Cycles for URL fetching`,
        );
      }
      try {
        const detail = await adminApi.getParserVersionDetail(
          selectedCycleId,
          res.parserProfile.id,
        );
        hydrateFromActive(
          selectedCycleId,
          detail.profile.profileJson,
          res.parserProfile.id,
        );
      } catch {
        // Keep current draft if detail reload fails.
      }
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const createTemplateMutation = useMutation({
    mutationFn: (payload: {
      variantKey: string;
      notes: string | null;
      priority: number;
      profile: typeof draftProfile;
    }) => adminApi.createGlobalParserTemplate(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<{
        templates: NonNullable<typeof globalTemplatesData>["templates"];
      }>(["admin", "parser", "global-templates"], (old) => ({
        templates: [...(old?.templates ?? []), res.template].sort(
          (a, b) => a.priority - b.priority,
        ),
      }));
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "global-templates"],
      });
      toast.success(`Created template "${res.template.variantKey}"`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const updateTemplateMutation = useMutation({
    mutationFn: ({
      templateId,
      payload,
    }: {
      templateId: string;
      payload: {
        variantKey: string;
        notes: string | null;
        priority: number;
        profile: typeof draftProfile;
      };
    }) => adminApi.updateGlobalParserTemplate(templateId, payload),
    ...createOptimisticCachePatch<
      { templates: NonNullable<typeof globalTemplatesData>["templates"] },
      {
        templateId: string;
        payload: { variantKey: string; notes: string | null; priority: number };
      }
    >({
      queryClient,
      queryKey: ["admin", "parser", "global-templates"],
      errorPrefix: "Template update failed",
      patch: (old, { templateId, payload }) => ({
        templates: old.templates
          .map((t) =>
            t.id === templateId
              ? {
                  ...t,
                  variantKey: payload.variantKey,
                  notes: payload.notes,
                  priority: payload.priority,
                }
              : t,
          )
          .sort((a, b) => a.priority - b.priority),
      }),
    }),
    onSuccess: (res) => {
      queryClient.setQueryData<{
        templates: NonNullable<typeof globalTemplatesData>["templates"];
      }>(["admin", "parser", "global-templates"], (old) => ({
        templates: (old?.templates ?? [])
          .map((t) => (t.id === res.template.id ? res.template : t))
          .sort((a, b) => a.priority - b.priority),
      }));
      toast.success(`Updated template "${res.template.variantKey}"`);
    },
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (templateId: string) =>
      adminApi.deleteGlobalParserTemplate(templateId),
    ...createOptimisticCachePatch<
      { templates: NonNullable<typeof globalTemplatesData>["templates"] },
      string
    >({
      queryClient,
      queryKey: ["admin", "parser", "global-templates"],
      errorPrefix: "Template delete failed",
      patch: (old, templateId) => ({
        templates: old.templates.filter((t) => t.id !== templateId),
      }),
    }),
    onSuccess: (res) => {
      toast.success(`Deleted template "${res.variantKey}"`);
    },
  });

  const loadCaptureMutation = useMutation({
    mutationFn: async (captureId: string) => {
      const html = await adminApi.readFailedCaptureHtmlText(captureId);
      return { captureId, html };
    },
    onSuccess: ({ captureId, html }) => {
      setSampleHtml(
        html,
        `Capture: ${captureId.slice(0, 8)} (${Math.round(html.length / 1024)} KB)`,
      );
      setSampleExpanded(false);
      void setRightTab("preview");
      toast.success("Loaded full unstripped capture into Sandbox");
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  // Auto-load ?capture=<quarantineId> when launched from the Quarantine Review Drawer.
  const triggerLoadCapture = loadCaptureMutation.mutate;
  useEffect(() => {
    if (!captureParam || autoLoadedCaptureRef.current === captureParam) return;
    autoLoadedCaptureRef.current = captureParam;
    triggerLoadCapture(captureParam);
    void setCaptureParam(null);
  }, [captureParam, triggerLoadCapture, setCaptureParam]);

  const loadCandidateHtmlMutation = useMutation({
    mutationFn: async (submissionId: string) => {
      const html = await adminApi.readCandidateHtmlText(submissionId);
      return { submissionId, html };
    },
    onSuccess: ({ submissionId, html }) => {
      setSampleHtml(
        html,
        `Candidate: ${submissionId.slice(0, 8)} (${Math.round(html.length / 1024)} KB)`,
      );
      setSampleExpanded(false);
      void setRightTab("preview");
      toast.success("Loaded candidate unstripped HTML into Sandbox");
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  // Auto-load ?candidate=<submissionId> when launched from the Candidate Inspection Drawer.
  const triggerLoadCandidateHtml = loadCandidateHtmlMutation.mutate;
  useEffect(() => {
    if (!candidateParam || autoLoadedCandidateRef.current === candidateParam) {
      return;
    }
    autoLoadedCandidateRef.current = candidateParam;
    triggerLoadCandidateHtml(candidateParam);
    void setCandidateParam(null);
  }, [candidateParam, triggerLoadCandidateHtml, setCandidateParam]);

  const cloneFromCycleMutation = useMutation({
    mutationFn: async (sourceCycleId: string) => {
      const cycle = examCycles.find((c) => c.id === sourceCycleId);
      if (!cycle?.activeParserProfileId) {
        throw new Error("Selected cycle has no active parser profile");
      }
      const res = await adminApi.getParserVersionDetail(
        sourceCycleId,
        cycle.activeParserProfileId,
      );
      return { cycleName: cycle.name, profile: res.profile.profileJson };
    },
    onSuccess: ({ cycleName, profile }) => {
      loadProfile(profile, cycleName);
      toast.success(`Cloned active parser from ${cycleName}`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const loadVersionIntoDraftMutation = useMutation({
    mutationFn: (versionId: string) =>
      adminApi.getParserVersionDetail(selectedCycleId, versionId),
    onSuccess: (res) => {
      loadProfile(res.profile.profileJson);
      toast.success(`Loaded v${res.profile.version} into draft editor`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const handleAddAsFixture = () => {
    if (!sampleHtml.trim()) {
      toast.error("Load a sample HTML sheet first");
      return;
    }
    if (fixtures.length >= 10) {
      toast.error("Maximum 10 regression fixtures allowed");
      return;
    }
    const id = `FX-${fixtures.length + 1}`;
    addFixture({
      id,
      html: sampleHtml,
      expectedQuestionCount: sandboxResult?.questionCount ?? 25,
      expectedRollNumber: sandboxResult?.metadata?.rollNumber || undefined,
      expectedCandidateName:
        sandboxResult?.metadata?.candidateName || undefined,
    });
    void setRightTab("fixtures");
    toast.success(`Added ${id} to regression suite`);
  };

  const handlePickInSheet = (target: PickerTargetKey) => {
    setActivePickerField(target);
    void setRightTab("inspect");
  };

  const canPublishReady =
    Boolean(selectedCycleId) &&
    canPublish &&
    !hasInvalidDraft &&
    fixtures.length >= 5 &&
    Boolean(regressionResult?.allPassed);

  const selectedFixture = fixtures.find((f) => f.id === selectedFixtureId);
  const selectedFixtureResult = regressionResult?.results.find(
    (r) => r.id === selectedFixtureId,
  );

  return (
    <div className="space-y-3">
      {/* Compact Unified Release Header */}
      <AdminPageHeader
        title="Parser Sandbox"
        description="Assign a single parser profile per exam cycle, inspect/edit selectors safely, and gate immutable publishes."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {activeSummary ? (
              <Badge variant="safe" className="font-mono text-[10px]">
                Live: v{activeSummary.version} · {activeSummary.variantKey}
              </Badge>
            ) : (
              <Badge variant="warning">Unset</Badge>
            )}
            {isDirty && (
              <Badge variant="warning" className="text-[10px]">
                Unsaved draft
              </Badge>
            )}
            <HelpTooltip content="Only declarative JSON CSS/XPath selectors run here — zero arbitrary JavaScript execution. Publishing creates an immutable version pointer." />
          </div>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center gap-1.5">
            <DropdownMenu>
              <ActionTooltip content="Switch the active live parser immediately using a global template or another exam cycle's parser">
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={assignMutation.isPending}
                  >
                    {assignMutation.isPending
                      ? "Assigning..."
                      : "Assign Parser"}
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
              </ActionTooltip>
              <DropdownMenuContent className="max-h-96 w-72 overflow-y-auto">
                {canPublish &&
                  selectedCycleId &&
                  (globalTemplatesData?.templates ?? []).length > 0 && (
                    <>
                      <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                        Assign Template (Live)
                      </DropdownMenuLabel>
                      {(globalTemplatesData?.templates ?? []).map((tpl) => {
                        const isCurrentLive =
                          activeSummary?.variantKey === tpl.variantKey;
                        return (
                          <DropdownMenuItem
                            key={tpl.id}
                            onClick={() =>
                              assignMutation.mutate({
                                source: "template",
                                sourceId: tpl.id,
                                label: tpl.variantKey,
                              })
                            }
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold">
                                  {tpl.variantKey}
                                </p>
                                <p className="truncate text-[10px] text-muted-foreground">
                                  {tpl.profileJson.fetch.allowedHosts.join(
                                    ", ",
                                  ) || "nested_block"}
                                </p>
                              </div>
                              {isCurrentLive && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-success" />
                              )}
                            </div>
                          </DropdownMenuItem>
                        );
                      })}
                      <DropdownMenuSeparator />
                    </>
                  )}

                {canPublish &&
                  selectedCycleId &&
                  examCycles.some(
                    (c) =>
                      c.id !== selectedCycleId &&
                      Boolean(c.activeParserProfileId),
                  ) && (
                    <>
                      <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                        Assign from Cycle (Live)
                      </DropdownMenuLabel>
                      {examCycles
                        .filter(
                          (c) =>
                            c.id !== selectedCycleId &&
                            Boolean(c.activeParserProfileId),
                        )
                        .map((cycle) => (
                          <DropdownMenuItem
                            key={`assign-${cycle.id}`}
                            onClick={() =>
                              assignMutation.mutate({
                                source: "cycle",
                                sourceId: cycle.id,
                                label: cycle.name,
                              })
                            }
                          >
                            <span className="truncate text-xs">
                              {cycle.name}
                            </span>
                          </DropdownMenuItem>
                        ))}
                      <DropdownMenuSeparator />
                    </>
                  )}

                <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                  Load Preset into Draft Only
                </DropdownMenuLabel>
                {(presetsData?.presets ?? []).map((preset) => (
                  <DropdownMenuItem
                    key={preset.id}
                    onClick={() => {
                      loadProfile(preset.profile, preset.label);
                      toast.success(`Loaded draft preset: ${preset.label}`);
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">{preset.label}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {preset.description}
                      </p>
                    </div>
                  </DropdownMenuItem>
                ))}

                {examCycles.some((c) => Boolean(c.activeParserProfileId)) && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                      Clone Cycle into Draft Only
                    </DropdownMenuLabel>
                    {examCycles
                      .filter((c) => Boolean(c.activeParserProfileId))
                      .map((cycle) => (
                        <DropdownMenuItem
                          key={`draft-${cycle.id}`}
                          onClick={() =>
                            cloneFromCycleMutation.mutate(cycle.id)
                          }
                        >
                          <span className="truncate text-xs">{cycle.name}</span>
                        </DropdownMenuItem>
                      ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setDiffDialogMode("diff")}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              Diff
            </Button>

            {canPublish && previousVersion && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRollbackTarget(previousVersion)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rollback
              </Button>
            )}
          </div>
        }
        primaryAction={
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={runPreview}
              disabled={sandboxMutation.isPending || hasInvalidDraft}
            >
              <Play className="h-3.5 w-3.5" />
              {sandboxMutation.isPending ? "Running..." : "Run Preview"}
              <kbd className="hidden rounded border border-border bg-surface-muted px-1 py-0.5 font-mono text-[9px] sm:inline">
                Ctrl+↵
              </kbd>
            </Button>

            {canPublish && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button
                      size="sm"
                      disabled={!canPublishReady}
                      onClick={() => setDiffDialogMode("publish")}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Publish v{nextVersionNum}
                    </Button>
                  </span>
                </TooltipTrigger>
                {!canPublishReady && (
                  <TooltipContent>
                    {hasInvalidDraft
                      ? "Fix JSON/Zod validation errors before publishing."
                      : fixtures.length < 5
                        ? `Add at least 5 regression fixtures (${fixtures.length}/5).`
                        : "Run all fixtures and achieve 100% pass before publishing."}
                  </TooltipContent>
                )}
              </Tooltip>
            )}
          </div>
        }
      />

      {/* Live Assigned Parser Status Bar */}
      {selectedCycle && (
        <Card className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-accent" />
            <span className="font-semibold">Live Parser:</span>
            {activeSummary ? (
              <Badge variant="safe" className="font-mono text-[10px]">
                v{activeSummary.version} · {activeSummary.variantKey}
              </Badge>
            ) : (
              <Badge variant="warning" className="text-[10px]">
                Unset — assign a template
              </Badge>
            )}
            {activeSummary && missingCycleHosts.length === 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-success-foreground">
                <CheckCircle2 className="h-3 w-3" />
                Host allowlist synced
              </span>
            ) : missingCycleHosts.length > 0 ? (
              <Link
                href="/admin/exam-cycles"
                className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-foreground hover:bg-warning-soft"
              >
                <AlertTriangle className="h-3 w-3" />
                Add {missingCycleHosts.join(", ")} to Exam Cycle Allowed Hosts
              </Link>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {externalVersionChanged && activeVersionDetail && (
              <Button
                size="sm"
                variant="outline"
                className="h-6 text-[11px]"
                onClick={() =>
                  hydrateFromActive(
                    selectedCycleId,
                    activeVersionDetail.profile.profileJson,
                    activeVersionDetail.profile.id,
                  )
                }
              >
                Sync Draft with v{activeSummary?.version}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-[11px]"
              onClick={() => setStrategyPickerOpen(true)}
            >
              Switch Template
            </Button>
          </div>
        </Card>
      )}

      {/* Guided 4-Step Workflow Strip */}
      <Card className="flex flex-wrap items-center gap-2 px-3 py-2 text-[11px]">
        {(
          [
            {
              num: 1,
              label: sampleHtml.trim()
                ? "Sample Loaded"
                : "Load Sample (1 or 4 Parts)",
              done: Boolean(sampleHtml.trim()),
              onClick: () => setSampleExpanded(true),
            },
            {
              num: 2,
              label: activeSummary
                ? `Template: ${activeSummary.variantKey}`
                : "Choose Board Template",
              done: Boolean(activeSummary),
              onClick: () => setStrategyPickerOpen(true),
            },
            {
              num: 3,
              label: "Pick & Tune Selectors",
              done: Boolean(sandboxResult?.ok),
              onClick: () => void setRightTab("inspect"),
            },
            {
              num: 4,
              label: `Test & Publish (${fixtures.length}/5 fixtures)`,
              done: Boolean(
                regressionResult?.allPassed && fixtures.length >= 5,
              ),
              onClick: () =>
                void setRightTab(fixtures.length >= 5 ? "fixtures" : "preview"),
            },
          ] as const
        ).map((step, i) => (
          <button
            key={step.num}
            type="button"
            onClick={step.onClick}
            className="flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 transition-colors hover:border-accent/60 hover:bg-surface-muted/60"
          >
            <span
              className={
                step.done
                  ? "flex h-4 w-4 items-center justify-center rounded-full bg-success text-[9px] font-bold text-on-solid"
                  : "flex h-4 w-4 items-center justify-center rounded-full bg-accent-soft text-[9px] font-bold text-accent"
              }
            >
              {step.done ? "✓" : i + 1}
            </span>
            <span className="font-medium text-foreground">{step.label}</span>
          </button>
        ))}
      </Card>

      {/* Slim Single-Line Collapsible Sample Bar */}
      <SampleInputBar
        examCycleId={selectedCycleId}
        captures={capturesData?.captures ?? []}
        onAddAsFixture={handleAddAsFixture}
      />

      {(presetsError || templatesError || versionsError || capturesError) && (
        <QueryErrorState
          variant="inline"
          error={
            versionsError
              ? versionsErrObj
              : templatesError
                ? templatesErrObj
                : capturesError
                  ? capturesErrObj
                  : presetsErrObj
          }
          isRetrying={
            presetsFetching ||
            templatesFetching ||
            versionsFetching ||
            capturesFetching
          }
          onRetry={() => {
            if (presetsError) void refetchPresets();
            if (templatesError) void refetchTemplates();
            if (versionsError) void refetchVersions();
            if (capturesError) void refetchCaptures();
          }}
        />
      )}

      {/* Balanced Split Workspace (no dead whitespace) */}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        {/* Left Pane: Visual Builder <-> Raw JSON */}
        <div className="min-h-0 min-w-0 lg:col-span-5">
          <VisualBuilder
            onPickInSheet={handlePickInSheet}
            onOpenStrategyPicker={() => setStrategyPickerOpen(true)}
          />
        </div>

        {/* Right Pane: Preview | Inspect | Skeleton | Fixtures | Versions | Captures */}
        <div className="flex min-h-0 min-w-0 flex-col lg:col-span-7">
          <Tabs
            value={
              [
                "inspect",
                "preview",
                "skeleton",
                "fixtures",
                "versions",
                "captures",
              ].includes(rightTab)
                ? rightTab
                : "preview"
            }
            onValueChange={(v) => {
              void setRightTab(v);
              if (v === "skeleton" && sampleHtml.trim() && !skeletonResult) {
                skeletonMutation.mutate();
              }
            }}
            className="flex min-h-0 flex-1 flex-col space-y-3"
          >
            <TabsList className="grid w-full shrink-0 grid-cols-3 sm:grid-cols-6">
              <TabsTrigger value="preview" className="text-xs">
                Preview
              </TabsTrigger>
              <TabsTrigger value="inspect" className="text-xs">
                Inspect
              </TabsTrigger>
              <TabsTrigger value="skeleton" className="text-xs">
                Skeleton
              </TabsTrigger>
              <TabsTrigger value="fixtures" className="text-xs">
                Fixtures ({fixtures.length})
              </TabsTrigger>
              <TabsTrigger value="versions" className="text-xs">
                Versions ({versionsData?.versions.length ?? 0})
              </TabsTrigger>
              <TabsTrigger value="captures" className="text-xs">
                Captures ({capturesData?.captures.length ?? 0})
              </TabsTrigger>
            </TabsList>

            <TabsContent
              value="inspect"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              <ErrorBoundary
                scopeLabel="DOM Inspector"
                compact
                resetKeys={[selectedCycleId]}
              >
                <DomInspectorFrame />
              </ErrorBoundary>
            </TabsContent>

            <TabsContent
              value="preview"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              <ErrorBoundary
                scopeLabel="Preview Diagnostics"
                compact
                resetKeys={[selectedCycleId]}
              >
                <PreviewDiagnostics
                  result={sandboxResult}
                  expectedSectionCounts={draftProfile.expectedSectionCounts}
                />
              </ErrorBoundary>
            </TabsContent>

            <TabsContent
              value="skeleton"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              {skeletonResult ? (
                <Card className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">
                      Text-Free DOM Skeleton
                    </h2>
                    <div className="flex items-center gap-2">
                      <Badge variant="neutral" className="tabular-nums">
                        {skeletonResult.lineCount} lines
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={async () => {
                          await navigator.clipboard.writeText(
                            skeletonResult.skeleton,
                          );
                          toast.success("Copied DOM skeleton");
                        }}
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                  </div>
                  <pre className="max-h-[32rem] overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px] leading-relaxed">
                    {skeletonResult.skeleton}
                  </pre>
                </Card>
              ) : (
                <Card className="p-10 text-center text-xs text-muted-foreground">
                  Load a sample sheet and click the{" "}
                  <span className="font-semibold text-foreground">
                    Skeleton
                  </span>{" "}
                  tab (or refresh) to generate a text-free structural outline.
                </Card>
              )}
            </TabsContent>

            <TabsContent
              value="fixtures"
              className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1"
            >
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Regression Suite ({fixtures.length}/10)
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Publish gate requires 5–10 HTML fixtures passing 100%.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    disabled={
                      fixtures.length < 5 || regressionMutation.isPending
                    }
                    onClick={() => regressionMutation.mutate()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {regressionMutation.isPending
                      ? "Running..."
                      : "Run All Fixtures"}
                  </Button>
                </div>

                {regressionResult && (
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs">
                    <span className="font-semibold">
                      Batch Result: {regressionResult.passCount}/
                      {regressionResult.totalCount} Passed
                    </span>
                    <Badge
                      variant={regressionResult.allPassed ? "safe" : "reach"}
                    >
                      {regressionResult.allPassed ? "GATE OPEN" : "BLOCKED"}
                    </Badge>
                  </div>
                )}

                <VirtualTable
                  rows={fixtures}
                  getRowKey={(f) => f.id}
                  ariaLabel="Parser regression fixtures"
                  heightClassName="h-64"
                  emptyMessage="No fixtures loaded yet. Click 'Add as Fixture' in the Sample Sheet bar."
                  onRowClick={(f) => setSelectedFixtureId(f.id)}
                  columns={[
                    {
                      key: "id",
                      header: "Fixture ID",
                      width: "90px",
                      render: (f) => (
                        <span className="font-mono font-medium">{f.id}</span>
                      ),
                    },
                    {
                      key: "roll",
                      header: "Expected Roll",
                      width: "120px",
                      render: (f) => (
                        <span className="font-mono text-[11px]">
                          {f.expectedRollNumber ?? "—"}
                        </span>
                      ),
                    },
                    {
                      key: "qcount",
                      header: "Exp. Qs",
                      width: "70px",
                      render: (f) => (
                        <span className="tabular-nums">
                          {f.expectedQuestionCount}
                        </span>
                      ),
                    },
                    {
                      key: "result",
                      header: "Last Result",
                      width: "1fr",
                      render: (f) => {
                        const row = regressionResult?.results.find(
                          (r) => r.id === f.id,
                        );
                        if (!row) {
                          return (
                            <span className="text-muted-foreground">
                              Not run
                            </span>
                          );
                        }
                        return row.passed ? (
                          <Badge variant="safe">
                            <CheckCircle2 className="h-3 w-3" /> PASS
                          </Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-danger">
                            <XCircle className="h-3.5 w-3.5 shrink-0" />{" "}
                            {row.error}
                          </span>
                        );
                      },
                    },
                    {
                      key: "remove",
                      header: "",
                      width: "74px",
                      align: "right",
                      render: (f) => (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeFixture(f.id)}
                        >
                          Remove
                        </Button>
                      ),
                    },
                  ]}
                />

                {selectedFixture && selectedFixtureResult && (
                  <div className="rounded-lg border border-border bg-background p-3 text-xs">
                    <p className="font-semibold">
                      Fixture Diff: {selectedFixture.id}
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Questions
                        </p>
                        <p className="font-mono tabular-nums">
                          exp {selectedFixture.expectedQuestionCount} → got{" "}
                          {selectedFixtureResult.questionCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Roll Number
                        </p>
                        <p className="font-mono">
                          exp {selectedFixture.expectedRollNumber ?? "—"} → got{" "}
                          {selectedFixtureResult.rollNumber ?? "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          Candidate Name
                        </p>
                        <p className="font-mono">
                          exp {selectedFixture.expectedCandidateName ?? "—"} →
                          got {selectedFixtureResult.candidateName ?? "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            </TabsContent>

            <TabsContent
              value="versions"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              <VirtualTable
                rows={versionsData?.versions ?? []}
                getRowKey={(v) => v.id}
                ariaLabel="Parser profile versions"
                heightClassName="h-[26rem]"
                emptyMessage="No parser versions published for this cycle yet."
                columns={[
                  {
                    key: "version",
                    header: "Version & Strategy",
                    width: "210px",
                    render: (v) => (
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold">
                            v{v.version}
                          </span>
                          {selectedCycle?.activeParserProfileId === v.id && (
                            <Badge variant="safe" className="text-[9px]">
                              Assigned (Live)
                            </Badge>
                          )}
                        </div>
                        {(v.variantKey || v.strategyType) && (
                          <p className="truncate font-mono text-[10px] text-muted-foreground">
                            {v.variantKey ?? "default"}
                            {v.strategyType ? ` · ${v.strategyType}` : ""}
                          </p>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "fixtures",
                    header: "Fixtures",
                    width: "70px",
                    render: (v) => (
                      <span className="tabular-nums">
                        {v.fixturePassCount}/{v.fixtureTotalCount}
                      </span>
                    ),
                  },
                  {
                    key: "notes",
                    header: "Notes",
                    width: "1fr",
                    render: (v) => v.notes ?? "—",
                  },
                  {
                    key: "createdAt",
                    header: "Created",
                    width: "115px",
                    render: (v) => (
                      <span className="tabular-nums">
                        {format(new Date(v.createdAt), "dd MMM, HH:mm")}
                      </span>
                    ),
                  },
                  {
                    key: "actions",
                    header: "",
                    width: "225px",
                    align: "right",
                    render: (v) => (
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            loadVersionIntoDraftMutation.mutate(v.id)
                          }
                        >
                          Load
                        </Button>
                        {canPublish &&
                          selectedCycle?.activeParserProfileId !== v.id && (
                            <>
                              <Button
                                size="sm"
                                variant="default"
                                disabled={assignMutation.isPending}
                                onClick={() =>
                                  assignMutation.mutate({
                                    source: "version",
                                    sourceId: v.id,
                                    label: v.variantKey ?? `v${v.version}`,
                                  })
                                }
                              >
                                Set Active
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                aria-label={`Rollback to v${v.version}`}
                                onClick={() => setRollbackTarget(v)}
                              >
                                <RotateCcw className="h-3 w-3" />
                              </Button>
                            </>
                          )}
                      </div>
                    ),
                  },
                ]}
              />
            </TabsContent>

            <TabsContent
              value="captures"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              <VirtualTable
                rows={capturesData?.captures ?? []}
                getRowKey={(c) => c.id}
                ariaLabel="Failed HTML captures"
                heightClassName="h-80"
                emptyMessage="No failed HTML captures recorded."
                columns={[
                  {
                    key: "roll",
                    header: "Roll No.",
                    width: "120px",
                    render: (c) => (
                      <span className="font-mono">{c.rollNumber ?? "—"}</span>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    width: "90px",
                    render: (c) => <Badge variant="warning">{c.status}</Badge>,
                  },
                  {
                    key: "created",
                    header: "Captured",
                    width: "125px",
                    render: (c) => (
                      <span className="tabular-nums">
                        {format(new Date(c.createdAt), "dd MMM, HH:mm")}
                      </span>
                    ),
                  },
                  {
                    key: "actions",
                    header: "",
                    width: "215px",
                    align: "right",
                    render: (c) => (
                      <div className="flex justify-end gap-1">
                        {c.rawHtmlStorageKey && (
                          <>
                            <Button
                              size="sm"
                              variant="default"
                              disabled={loadCaptureMutation.isPending}
                              onClick={() => loadCaptureMutation.mutate(c.id)}
                            >
                              Load in Sandbox
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label="Download unstripped capture HTML"
                              onClick={async () => {
                                try {
                                  await adminApi.downloadFailedCaptureHtml(
                                    c.id,
                                  );
                                  toast.success(
                                    "Downloaded unstripped capture (.html)",
                                  );
                                } catch (err) {
                                  toast.error(extractApiError(err).message);
                                }
                              }}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </>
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

      {/* Tested Board Template Picker (Create / Edit / Delete / Assign) */}
      <StrategyPickerDialog
        open={strategyPickerOpen}
        onOpenChange={setStrategyPickerOpen}
        activeVariantKey={activeSummary?.variantKey ?? null}
        canAssignLive={canPublish && Boolean(selectedCycleId)}
        canManageTemplates={canPublish}
        assigning={assignMutation.isPending}
        mutatingTemplate={
          createTemplateMutation.isPending ||
          updateTemplateMutation.isPending ||
          deleteTemplateMutation.isPending
        }
        draftProfile={draftProfile}
        globalTemplates={globalTemplatesData?.templates ?? []}
        presets={presetsData?.presets ?? []}
        onAssignTemplateLive={(templateId, label) => {
          assignMutation.mutate({
            source: "template",
            sourceId: templateId,
            label,
          });
        }}
        onLoadTemplateProfile={(profile, label) => {
          loadProfile(profile, label);
          toast.success(`Loaded "${label}" into draft editor`);
        }}
        onCreateTemplate={(payload, onDone) => {
          createTemplateMutation.mutate(payload, { onSuccess: onDone });
        }}
        onUpdateTemplate={(templateId, payload, onDone) => {
          updateTemplateMutation.mutate(
            { templateId, payload },
            { onSuccess: onDone },
          );
        }}
        onDeleteTemplate={(templateId, onDone) => {
          deleteTemplateMutation.mutate(templateId, { onSuccess: onDone });
        }}
      />

      {/* Diff vs Active / Publish Confirmation Modal */}
      <JsonDiffDialog
        open={diffDialogMode !== null}
        onOpenChange={(open) => !open && setDiffDialogMode(null)}
        title={
          diffDialogMode === "publish"
            ? `Confirm Publish — Parser Profile v${nextVersionNum}`
            : "Diff vs Active Parser Profile"
        }
        description={
          diffDialogMode === "publish"
            ? "Review the exact JSON diff against the currently active profile before publishing atomically."
            : "Side-by-side comparison of the active pointer vs. your current draft."
        }
        activeLabel={activeVersion ? `v${activeVersion.version}` : "None"}
        activeProfile={activeProfileBaseline}
        draftProfile={draftProfile}
        mode={diffDialogMode === "publish" ? "publish" : "diff"}
        publishNotes={publishNotes}
        onPublishNotesChange={setPublishNotes}
        onConfirmPublish={() => publishMutation.mutate()}
        publishing={publishMutation.isPending}
      />

      {/* Rollback Confirmation Dialog */}
      <Dialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Rollback Parser Profile</DialogTitle>
          <DialogDescription>
            Atomically point this exam cycle back to immutable parser version v
            {rollbackTarget?.version} and invalidate cached profiles.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRollbackTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={rollbackMutation.isPending}
              onClick={() =>
                rollbackTarget &&
                rollbackMutation.mutate(rollbackTarget.version)
              }
            >
              Confirm Rollback
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminParserPage() {
  return (
    <RequireAdminSection section="parser">
      <ParserSandboxContent />
    </RequireAdminSection>
  );
}
