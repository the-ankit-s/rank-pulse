"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  GitCompareArrows,
  Play,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import { useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { DomInspectorFrame } from "@/components/admin/parser-sandbox/dom-inspector-frame";
import { JsonDiffDialog } from "@/components/admin/parser-sandbox/json-diff-dialog";
import { PreviewDiagnostics } from "@/components/admin/parser-sandbox/preview-diagnostics";
import { RouterDiagnosticsBanner } from "@/components/admin/parser-sandbox/router-diagnostics-banner";
import { SampleInputBar } from "@/components/admin/parser-sandbox/sample-input-bar";
import { VariantManagerStrip } from "@/components/admin/parser-sandbox/variant-manager-strip";
import { VisualBuilder } from "@/components/admin/parser-sandbox/visual-builder";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminApi, type ParserVersionRow } from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";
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
  const [diffDialogMode, setDiffDialogMode] = useState<
    "diff" | "publish" | null
  >(null);
  const [publishNotes, setPublishNotes] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<ParserVersionRow | null>(
    null,
  );
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(
    null,
  );

  const loadedCycleId = useParserSandboxStore((s) => s.loadedCycleId);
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

  const { data: presetsData } = useQuery({
    queryKey: ["admin", "parser", "presets"],
    queryFn: adminApi.listParserPresets,
  });

  const { data: versionsData } = useQuery({
    queryKey: ["admin", "parser", "versions", selectedCycleId],
    queryFn: () => adminApi.listParserVersions(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const { data: capturesData } = useQuery({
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

  useEffect(() => {
    if (
      selectedCycleId &&
      activeVersionDetail?.profile.profileJson &&
      loadedCycleId !== selectedCycleId
    ) {
      hydrateFromActive(
        selectedCycleId,
        activeVersionDetail.profile.profileJson,
      );
    }
  }, [selectedCycleId, activeVersionDetail, loadedCycleId, hydrateFromActive]);

  const activeVersion = versionsData?.versions.find(
    (v) => v.id === selectedCycle?.activeParserProfileId,
  );
  const previousVersion = versionsData?.versions.find(
    (v) => v.id !== selectedCycle?.activeParserProfileId,
  );
  const nextVersionNum =
    (versionsData?.versions.reduce((m, v) => Math.max(m, v.version), 0) ?? 0) +
    1;

  const isDirty = useMemo(() => {
    if (!activeProfileBaseline) return true;
    return (
      JSON.stringify(draftProfile) !== JSON.stringify(activeProfileBaseline)
    );
  }, [draftProfile, activeProfileBaseline]);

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
      hydrateFromActive(selectedCycleId, draftProfile);
      refetchCycles();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "versions", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      adminApi.rollbackParser(selectedCycleId, targetVersion),
    onSuccess: (res) => {
      toast.success(
        `Rolled back active pointer to parser v${res.parserProfile.version}`,
      );
      setRollbackTarget(null);
      refetchCycles();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "versions", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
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
    <TooltipProvider delayDuration={150}>
      <div className="space-y-4">
        {/* Single Sticky Release Header (duplicate Run button removed) */}
        <AdminPageHeader
          title="Visual HTML Parser Sandbox"
          description="Author declarative CSS/XPath fallback chains visually or in raw JSON, pick elements safely, trace waterfall timings, and gate immutable publishes."
          badge={
            <div className="flex items-center gap-1.5">
              {activeVersion ? (
                <Badge variant="safe">v{activeVersion.version} Active</Badge>
              ) : (
                <Badge variant="warning">Unset</Badge>
              )}
              {isDirty && (
                <Badge variant="warning" className="text-[10px]">
                  Draft Modified
                </Badge>
              )}
            </div>
          }
          secondaryAction={
            <div className="flex flex-wrap items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-1.5">
                    Load Preset / Clone
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-72">
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                    Built-in Presets
                  </DropdownMenuLabel>
                  {(presetsData?.presets ?? []).map((preset) => (
                    <DropdownMenuItem
                      key={preset.id}
                      onClick={() => {
                        loadProfile(preset.profile, preset.label);
                        toast.success(`Loaded preset: ${preset.label}`);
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
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase">
                    Clone from Exam Cycle
                  </DropdownMenuLabel>
                  {examCycles
                    .filter((c) => Boolean(c.activeParserProfileId))
                    .map((cycle) => (
                      <DropdownMenuItem
                        key={cycle.id}
                        onClick={() => cloneFromCycleMutation.mutate(cycle.id)}
                      >
                        <span className="truncate text-xs">{cycle.name}</span>
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setDiffDialogMode("diff")}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                Diff vs Active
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

        {/* Variant Manager Strip (multi-variant routing & global template cloning) */}
        <VariantManagerStrip
          examCycleId={selectedCycleId}
          canManage={canPublish}
          onRefreshCycle={refetchCycles}
        />

        {/* Compact Collapsible 4-Tab Sample Input Bar */}
        <SampleInputBar
          examCycleId={selectedCycleId}
          captures={capturesData?.captures ?? []}
          onAddAsFixture={handleAddAsFixture}
        />

        {/* 50/50 Split Workspace */}
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {/* Left Pane: Visual Builder <-> Raw JSON */}
          <div className="min-w-0">
            <VisualBuilder onPickInSheet={handlePickInSheet} />
          </div>

          {/* Right Pane: Router Auto-Detect + Inspect | Preview | Skeleton | Fixtures | Versions | Captures */}
          <div className="min-w-0 space-y-4">
            <RouterDiagnosticsBanner examCycleId={selectedCycleId} />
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
              className="space-y-4"
            >
              <TabsList className="grid w-full grid-cols-3 sm:grid-cols-6">
                <TabsTrigger value="inspect" className="text-xs">
                  Inspect
                </TabsTrigger>
                <TabsTrigger value="preview" className="text-xs">
                  Preview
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

              <TabsContent value="inspect">
                <DomInspectorFrame />
              </TabsContent>

              <TabsContent value="preview">
                <PreviewDiagnostics
                  result={sandboxResult}
                  expectedSectionCounts={draftProfile.expectedSectionCounts}
                />
              </TabsContent>

              <TabsContent value="skeleton">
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

              <TabsContent value="fixtures" className="space-y-4">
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
                            <span className="inline-flex items-center gap-1 text-rose-600">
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
                            exp {selectedFixture.expectedRollNumber ?? "—"} →
                            got {selectedFixtureResult.rollNumber ?? "—"}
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

              <TabsContent value="versions">
                <VirtualTable
                  rows={versionsData?.versions ?? []}
                  getRowKey={(v) => v.id}
                  ariaLabel="Parser profile versions"
                  heightClassName="h-80"
                  emptyMessage="No parser versions published for this cycle yet."
                  columns={[
                    {
                      key: "version",
                      header: "Version",
                      width: "120px",
                      render: (v) => (
                        <span className="font-mono font-semibold">
                          v{v.version}
                          {selectedCycle?.activeParserProfileId === v.id && (
                            <Badge variant="safe" className="ml-2">
                              Active
                            </Badge>
                          )}
                        </span>
                      ),
                    },
                    {
                      key: "fixtures",
                      header: "Fixtures",
                      width: "75px",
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
                      width: "125px",
                      render: (v) => (
                        <span className="tabular-nums">
                          {format(new Date(v.createdAt), "dd MMM, HH:mm")}
                        </span>
                      ),
                    },
                    {
                      key: "actions",
                      header: "",
                      width: "180px",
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
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setRollbackTarget(v)}
                              >
                                <RotateCcw className="h-3 w-3" />
                                Rollback
                              </Button>
                            )}
                        </div>
                      ),
                    },
                  ]}
                />
              </TabsContent>

              <TabsContent value="captures">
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
                      render: (c) => (
                        <Badge variant="warning">{c.status}</Badge>
                      ),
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
              Atomically point this exam cycle back to immutable parser version
              v{rollbackTarget?.version} and invalidate cached profiles.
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
    </TooltipProvider>
  );
}

export default function AdminParserPage() {
  return (
    <RequireAdminSection section="parser">
      <ParserSandboxContent />
    </RequireAdminSection>
  );
}
