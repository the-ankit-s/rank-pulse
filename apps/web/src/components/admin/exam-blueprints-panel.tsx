"use client";

import type {
  CreateExamBlueprintInput,
  ExamBlueprintDto,
  PaperLanguage,
  RegionType,
  TieBreakerRule,
} from "@repo/shared";
import { PAPER_LANGUAGES } from "@repo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CopyPlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type GlobalParserTemplateRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

const DEFAULT_TIE_BREAKERS: TieBreakerRule[] = [
  { order: 1, rule: "SECTION_SCORE", subject: "Subject-1" },
  { order: 2, rule: "NEGATIVE_MARKS" },
  { order: 3, rule: "DOB_OLDER_FIRST" },
  { order: 4, rule: "ALPHABETICAL_NAME" },
];

const NORM_PRESETS = [
  { value: "NONE", label: "Auto-select by Exam Body" },
  { value: "ssc-equipercentile-new", label: "SSC Equipercentile (New)" },
  { value: "ssc-old-mean-sd", label: "SSC Old Mean-SD" },
  { value: "rrb-ntpc-mean-sd", label: "RRB NTPC Mean-SD" },
  { value: "rrb-groupd-equipercentile", label: "RRB Group-D Equipercentile" },
  { value: "ibps-sectional-composite", label: "IBPS Sectional Composite" },
  { value: "state-z-score", label: "State Z-Score Linear" },
] as const;

function slugifyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

interface ExamBlueprintsPanelProps {
  canWrite: boolean;
  blueprints: ExamBlueprintDto[];
  isLoading: boolean;
  globalTemplates: GlobalParserTemplateRow[];
  onCreateCycleFromBlueprint: (blueprint: ExamBlueprintDto) => void;
}

export function ExamBlueprintsPanel({
  canWrite,
  blueprints,
  isLoading,
  globalTemplates,
  onCreateCycleFromBlueprint,
}: ExamBlueprintsPanelProps) {
  const queryClient = useQueryClient();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ExamBlueprintDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamBlueprintDto | null>(
    null,
  );

  const [displayName, setDisplayName] = useState("");
  const [slugKey, setSlugKey] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [examBody, setExamBody] = useState("SSC");
  const [regionType, setRegionType] = useState<RegionType>("STATES_36");
  const [rightMarks, setRightMarks] = useState("2.00000");
  const [wrongMarks, setWrongMarks] = useState("0.50000");
  const [maxMarks, setMaxMarks] = useState("200.00000");
  const [bonusPolicy, setBonusPolicy] =
    useState<CreateExamBlueprintInput["markingScheme"]["bonusPolicy"]>(
      "INCLUDE_IN_TOTAL",
    );
  const [challengeFee, setChallengeFee] = useState("100");
  const [parserKey, setParserKey] = useState("NONE");
  const [normKey, setNormKey] = useState("NONE");
  const [keywordsText, setKeywordsText] = useState("");
  const [hostsText, setHostsText] = useState("");
  const [hostPatternsText, setHostPatternsText] = useState("");
  const [languages, setLanguages] = useState<PaperLanguage[]>(["EN", "HI"]);
  const [includeRailwayExtras, setIncludeRailwayExtras] = useState(false);
  const [priority, setPriority] = useState("100");
  const [enabled, setEnabled] = useState(true);
  const [notes, setNotes] = useState("");

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["admin", "exam-blueprints"],
    });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "exam-discovery"],
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedFee = challengeFee.trim()
        ? Number.parseInt(challengeFee, 10)
        : null;
      const payload: CreateExamBlueprintInput = {
        slugKey: slugKey.trim(),
        displayName: displayName.trim(),
        examBody: examBody.trim() || "OTHER",
        regionType,
        supportedLanguages: languages.length > 0 ? languages : ["EN", "HI"],
        markingScheme: {
          rightMarks: rightMarks.trim(),
          wrongMarks: wrongMarks.trim(),
          maxMarks: maxMarks.trim(),
          bonusPolicy,
        },
        tieBreakerSequence: editing?.tieBreakerSequence.length
          ? editing.tieBreakerSequence
          : DEFAULT_TIE_BREAKERS,
        extraFieldsSchema: includeRailwayExtras
          ? [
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
            ]
          : [],
        allowedHosts: hostsText
          .split(/\r?\n|,/)
          .map((s) => s.trim())
          .filter(Boolean),
        challengeFeeInr:
          parsedFee !== null && Number.isFinite(parsedFee) ? parsedFee : null,
        parseFailureThresholdPct:
          editing?.parseFailureThresholdPct ?? "2.00000",
        objectionThresholds: editing?.objectionThresholds ?? null,
        defaultParserTemplateKey: parserKey !== "NONE" ? parserKey : null,
        defaultNormalizationPresetKey: normKey !== "NONE" ? normKey : null,
        matchKeywords: keywordsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        hostPatterns: hostPatternsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        priority: Number.parseInt(priority, 10) || 100,
        enabled,
        notes: notes.trim() || null,
      };
      if (editing) {
        const { slugKey: _s, ...patch } = payload;
        return adminApi.updateExamBlueprint(editing.id, patch);
      }
      return adminApi.createExamBlueprint(payload);
    },
    onSuccess: (res) => {
      toast.success(
        editing
          ? `Updated blueprint "${res.blueprint.displayName}"`
          : `Created blueprint "${res.blueprint.displayName}"`,
      );
      setEditorOpen(false);
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const toggleEnabledMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) =>
      adminApi.updateExamBlueprint(id, { enabled: next }),
    onSuccess: (res) => {
      toast.success(
        `${res.blueprint.displayName} ${res.blueprint.enabled ? "enabled" : "paused"}`,
      );
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteExamBlueprint(id),
    onSuccess: (res) => {
      toast.success(`Deleted blueprint "${res.slugKey}"`);
      setDeleteTarget(null);
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const reapplyMutation = useMutation({
    mutationFn: () => adminApi.reapplyBlueprintsToDiscovery(),
    onSuccess: (res) => {
      toast.success(
        `Re-matched ${res.scanned} pending item${res.scanned === 1 ? "" : "s"} (${res.matched} matched${res.cleared > 0 ? `, ${res.cleared} cleared` : ""}).`,
      );
      invalidate();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const openCreate = () => {
    setEditing(null);
    setSlugTouched(false);
    setDisplayName("");
    setSlugKey("");
    setExamBody("SSC");
    setRegionType("STATES_36");
    setRightMarks("2.00000");
    setWrongMarks("0.50000");
    setMaxMarks("200.00000");
    setBonusPolicy("INCLUDE_IN_TOTAL");
    setChallengeFee("100");
    setParserKey("NONE");
    setNormKey("ssc-equipercentile-new");
    setKeywordsText("");
    setHostsText("ssc.gov.in\nsscexams.cbexams.com");
    setHostPatternsText("");
    setLanguages(["EN", "HI"]);
    setIncludeRailwayExtras(false);
    setPriority("100");
    setEnabled(true);
    setNotes("");
    setEditorOpen(true);
  };

  const openEdit = (bp: ExamBlueprintDto) => {
    setEditing(bp);
    setSlugTouched(true);
    setDisplayName(bp.displayName);
    setSlugKey(bp.slugKey);
    setExamBody(bp.examBody);
    setRegionType(bp.regionType);
    setRightMarks(bp.markingScheme.rightMarks);
    setWrongMarks(String(Math.abs(Number(bp.markingScheme.wrongMarks))));
    setMaxMarks(bp.markingScheme.maxMarks);
    setBonusPolicy(bp.markingScheme.bonusPolicy);
    setChallengeFee(
      bp.challengeFeeInr !== null && bp.challengeFeeInr !== undefined
        ? String(bp.challengeFeeInr)
        : "",
    );
    setParserKey(bp.defaultParserTemplateKey ?? "NONE");
    setNormKey(bp.defaultNormalizationPresetKey ?? "NONE");
    setKeywordsText(bp.matchKeywords.join(", "));
    setHostsText(bp.allowedHosts.join("\n"));
    setHostPatternsText(bp.hostPatterns.join(", "));
    setLanguages(bp.supportedLanguages);
    setIncludeRailwayExtras(
      bp.extraFieldsSchema.some((f) => f.key === "ccaaQualified"),
    );
    setPriority(String(bp.priority));
    setEnabled(bp.enabled);
    setNotes(bp.notes ?? "");
    setEditorOpen(true);
  };

  const toggleLanguage = (code: PaperLanguage) => {
    setLanguages((prev) =>
      prev.includes(code)
        ? prev.length === 1
          ? prev
          : prev.filter((c) => c !== code)
        : [...prev, code],
    );
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-accent-text" />
            <h2 className="text-sm font-semibold text-foreground">
              Reusable Exam Blueprints
            </h2>
            <Badge variant="neutral" className="tabular-nums">
              {blueprints.length}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Saved once and reused by both the Exam Cycle Builder and
            Auto-Discovery. Editing a blueprint only affects future cycles —
            live exam cycles stay untouched.
          </p>
        </div>

        {canWrite && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={reapplyMutation.isPending}
              tooltip="Re-match all pending Auto-Discovery inbox items against your enabled blueprints"
              onClick={() => reapplyMutation.mutate()}
            >
              {reapplyMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Re-apply to pending inbox
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              New Blueprint
            </Button>
          </div>
        )}
      </Card>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          Loading exam blueprints...
        </Card>
      ) : blueprints.length === 0 ? (
        <Card className="p-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-muted-foreground" />
          <h3 className="mt-3 text-sm font-semibold">No blueprints yet</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Create a reusable blueprint or save one while creating/reviewing an
            exam cycle.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/50 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-2.5">Priority</th>
                  <th className="px-4 py-2.5">Blueprint</th>
                  <th className="px-4 py-2.5">Marking & Scope</th>
                  <th className="px-4 py-2.5">Defaults</th>
                  <th className="px-4 py-2.5">Match Keywords</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {blueprints.map((bp) => (
                  <tr
                    key={bp.id}
                    className={cn(
                      "transition-colors hover:bg-surface-muted/30",
                      !bp.enabled && "opacity-65",
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {bp.priority}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {bp.displayName}
                        </span>
                        <Badge variant="neutral" className="text-[10px]">
                          {bp.examBody}
                        </Badge>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {bp.slugKey}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] tabular-nums">
                        +{Number(bp.markingScheme.rightMarks)} / -
                        {Math.abs(Number(bp.markingScheme.wrongMarks))} · Max{" "}
                        {Number(bp.markingScheme.maxMarks)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {bp.regionType === "RRB_ZONES_21"
                          ? "21 RRB Zones"
                          : "36 States/UTs"}{" "}
                        · {bp.supportedLanguages.length} langs
                        {bp.challengeFeeInr !== null &&
                        bp.challengeFeeInr !== undefined
                          ? ` · ₹${bp.challengeFeeInr}`
                          : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] text-foreground">
                        {bp.defaultParserTemplateKey ?? "—"}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {bp.defaultNormalizationPresetKey ?? "auto"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {bp.matchKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="rounded border border-border bg-surface-muted/50 px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={bp.enabled}
                        disabled={!canWrite || toggleEnabledMutation.isPending}
                        onClick={() =>
                          toggleEnabledMutation.mutate({
                            id: bp.id,
                            next: !bp.enabled,
                          })
                        }
                        className={cn(
                          "relative inline-flex h-5 w-9 items-center rounded-full border transition-colors disabled:opacity-50",
                          bp.enabled
                            ? "border-accent bg-accent"
                            : "border-border bg-surface-muted",
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-3.5 w-3.5 rounded-full bg-on-solid shadow-xs transition-transform",
                            bp.enabled ? "translate-x-4" : "translate-x-0.5",
                          )}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        {canWrite && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            tooltip="Open Create Exam Cycle prefilled with all rules from this blueprint"
                            onClick={() => onCreateCycleFromBlueprint(bp)}
                          >
                            <CopyPlus className="h-3 w-3" />
                            Use
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() => openEdit(bp)}
                        >
                          <Pencil className="h-3 w-3" />
                          {canWrite ? "Edit" : "View"}
                        </Button>
                        {canWrite && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-danger hover:bg-danger-soft hover:text-danger-foreground"
                            aria-label={`Delete ${bp.displayName}`}
                            onClick={() => setDeleteTarget(bp)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create / Edit Blueprint Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden p-0">
          <div className="shrink-0 border-b border-border px-6 py-4">
            <DialogTitle>
              {editing
                ? `Edit Blueprint — ${editing.displayName}`
                : "New Exam Blueprint"}
            </DialogTitle>
            <DialogDescription>
              Updates apply only to future cycles and Auto-Discovery matching
              (existing live exam cycles are never altered).
            </DialogDescription>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="bp-name">Display Name</Label>
                <Input
                  id="bp-name"
                  disabled={!canWrite}
                  placeholder="SSC Selection Post"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (!editing && !slugTouched) {
                      setSlugKey(slugifyKey(e.target.value));
                    }
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-slug">Blueprint Key</Label>
                <Input
                  id="bp-slug"
                  className="font-mono text-xs"
                  disabled={!canWrite || Boolean(editing)}
                  placeholder="ssc-selection-post"
                  value={slugKey}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlugKey(e.target.value);
                  }}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="bp-body">Exam Body</Label>
                <Input
                  id="bp-body"
                  disabled={!canWrite}
                  value={examBody}
                  onChange={(e) => setExamBody(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Region Scope</Label>
                <Select
                  value={regionType}
                  disabled={!canWrite}
                  onValueChange={(v) => setRegionType(v as RegionType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STATES_36">36 States / UTs</SelectItem>
                    <SelectItem value="RRB_ZONES_21">21 RRB Zones</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-priority">Match Priority</Label>
                <Input
                  id="bp-priority"
                  type="number"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="bp-right">Right Marks</Label>
                <Input
                  id="bp-right"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  value={rightMarks}
                  onChange={(e) => setRightMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-wrong">Wrong Penalty</Label>
                <Input
                  id="bp-wrong"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  value={wrongMarks}
                  onChange={(e) => setWrongMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-max">Max Marks</Label>
                <Input
                  id="bp-max"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  value={maxMarks}
                  onChange={(e) => setMaxMarks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-fee">Fee (INR)</Label>
                <Input
                  id="bp-fee"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  value={challengeFee}
                  onChange={(e) => setChallengeFee(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Bonus Policy</Label>
                <Select
                  value={bonusPolicy}
                  disabled={!canWrite}
                  onValueChange={(v) =>
                    setBonusPolicy(
                      v as CreateExamBlueprintInput["markingScheme"]["bonusPolicy"],
                    )
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INCLUDE_IN_TOTAL">
                      Include in Total
                    </SelectItem>
                    <SelectItem value="EXCLUDE_FROM_TOTAL">
                      Exclude from Total
                    </SelectItem>
                    <SelectItem value="DROPPED_ALL">
                      Dropped All (RRB)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Default Parser</Label>
                <Select
                  value={parserKey}
                  disabled={!canWrite}
                  onValueChange={setParserKey}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Assign later</SelectItem>
                    {globalTemplates.map((t) => (
                      <SelectItem key={t.id} value={t.variantKey}>
                        {t.variantKey}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Normalization Preset</Label>
                <Select
                  value={normKey}
                  disabled={!canWrite}
                  onValueChange={setNormKey}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NORM_PRESETS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="bp-keywords">
                  Match Keywords (comma-separated)
                </Label>
                <Input
                  id="bp-keywords"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  placeholder="SSC, SELECTION POST"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bp-host-patterns">
                  Host Patterns (optional, comma-separated)
                </Label>
                <Input
                  id="bp-host-patterns"
                  className="font-mono text-xs"
                  disabled={!canWrite}
                  placeholder="cbexams.com, ssc.gov.in"
                  value={hostPatternsText}
                  onChange={(e) => setHostPatternsText(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Supported Languages ({languages.length}/15)</Label>
              <div className="flex flex-wrap gap-1.5">
                {PAPER_LANGUAGES.map((lang) => {
                  const active = languages.includes(lang.code);
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => toggleLanguage(lang.code)}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                        active
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {lang.code}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="bp-hosts">
                Default Allowed Hosts (one per line)
              </Label>
              <Textarea
                id="bp-hosts"
                rows={2}
                className="font-mono text-xs"
                disabled={!canWrite}
                value={hostsText}
                onChange={(e) => setHostsText(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={includeRailwayExtras}
                  onChange={(e) => setIncludeRailwayExtras(e.target.checked)}
                />
                Include CCAA / NAC Railway extra fields
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                Enabled for Auto-Discovery matching
              </label>
            </div>

            <div className="space-y-1">
              <Label htmlFor="bp-notes">Notes</Label>
              <Input
                id="bp-notes"
                disabled={!canWrite}
                placeholder="Optional admin notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-surface-muted/30 px-6 py-3">
            <Button variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            {canWrite && (
              <Button
                disabled={
                  saveMutation.isPending ||
                  !displayName.trim() ||
                  !slugKey.trim()
                }
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending
                  ? "Saving..."
                  : editing
                    ? "Save Blueprint"
                    : "Create Blueprint"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogTitle className="text-danger">Delete Blueprint</DialogTitle>
          <DialogDescription>
            Delete{" "}
            <strong className="text-foreground">
              {deleteTarget?.displayName}
            </strong>
            ? Existing exam cycles created from it will not be affected.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!deleteTarget || deleteMutation.isPending}
              onClick={() =>
                deleteTarget && deleteMutation.mutate(deleteTarget.id)
              }
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Blueprint"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
