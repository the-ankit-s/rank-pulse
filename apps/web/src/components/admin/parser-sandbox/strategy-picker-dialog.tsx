"use client";

import { type ParserProfileConfig, safeParseParserProfile } from "@repo/shared";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileCode2,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { GlobalParserTemplateRow, ParserPresetRow } from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import { EMPTY_STARTER_PROFILE } from "@/stores/parser-sandbox-store";

const CURATED_META: Record<
  string,
  {
    title: string;
    board: string;
    bestFor: string;
    note: string;
  }
> = {
  "ssc-eduquity": {
    title: "SSC Eduquity (cbexams.com)",
    board: "SSC · Eduquity",
    bestFor: "SSC CPO / Selection Post / new Eduquity portal",
    note: "Multi-part PART-A..D sheets, bgcolor status cells, image options. Upload all 4 parts together or paste the live URL.",
  },
  "tcs-ion-ssc": {
    title: "TCS iON SSC",
    board: "SSC · TCS iON",
    bestFor: "SSC CGL / CHSL / MTS / GD single-file sheets",
    note: "Standard .question-pnl card layout with Question ID, Chosen Option, and rightAns text.",
  },
  "tcs-ion-rrb": {
    title: "TCS iON RRB",
    board: "RRB · TCS iON",
    bestFor: "RRB NTPC / Group-D / ALP / Technician sheets",
    note: "Standard .question-pnl card layout mapped to Mathematics, GI, General Science, and GA.",
  },
};

type DialogView =
  | { mode: "list" }
  | { mode: "create" }
  | { mode: "edit"; template: GlobalParserTemplateRow }
  | { mode: "delete"; template: GlobalParserTemplateRow };

export function StrategyPickerDialog({
  open,
  onOpenChange,
  activeVariantKey,
  canAssignLive,
  canManageTemplates,
  assigning,
  mutatingTemplate,
  draftProfile,
  globalTemplates,
  presets,
  onAssignTemplateLive,
  onLoadTemplateProfile,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeVariantKey?: string | null;
  canAssignLive: boolean;
  canManageTemplates: boolean;
  assigning: boolean;
  mutatingTemplate: boolean;
  draftProfile: ParserProfileConfig;
  globalTemplates: GlobalParserTemplateRow[];
  presets: ParserPresetRow[];
  onAssignTemplateLive: (templateId: string, label: string) => void;
  onLoadTemplateProfile: (
    profile: GlobalParserTemplateRow["profileJson"],
    label: string,
  ) => void;
  onCreateTemplate: (
    payload: {
      variantKey: string;
      notes: string | null;
      priority: number;
      profile: ParserProfileConfig;
    },
    onDone: () => void,
  ) => void;
  onUpdateTemplate: (
    templateId: string,
    payload: {
      variantKey: string;
      notes: string | null;
      priority: number;
      profile: ParserProfileConfig;
    },
    onDone: () => void,
  ) => void;
  onDeleteTemplate: (templateId: string, onDone: () => void) => void;
}) {
  const [view, setView] = useState<DialogView>({ mode: "list" });
  const [variantKey, setVariantKey] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState(100);
  const [profileJsonText, setProfileJsonText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setView({ mode: "list" });
      setFormError(null);
    }
    onOpenChange(nextOpen);
  };

  const openCreate = () => {
    setVariantKey("");
    setNotes("");
    setPriority((globalTemplates.length + 1) * 10);
    setProfileJsonText(JSON.stringify(draftProfile, null, 2));
    setFormError(null);
    setView({ mode: "create" });
  };

  const openEdit = (tpl: GlobalParserTemplateRow) => {
    setVariantKey(tpl.variantKey);
    setNotes(tpl.notes ?? "");
    setPriority(tpl.priority);
    setProfileJsonText(JSON.stringify(tpl.profileJson, null, 2));
    setFormError(null);
    setView({ mode: "edit", template: tpl });
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedKey = variantKey.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,64}$/.test(trimmedKey)) {
      setFormError(
        "Template key must be 2–64 chars using lowercase letters, numbers, hyphens, or underscores.",
      );
      return;
    }

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(profileJsonText);
    } catch (err) {
      setFormError(
        err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON",
      );
      return;
    }

    const validated = safeParseParserProfile(rawParsed);
    if (!validated.success) {
      const first = validated.error.issues[0];
      setFormError(
        `${first?.path.join(".") || "profile"}: ${first?.message ?? "Invalid parser profile"}`,
      );
      return;
    }

    const payload = {
      variantKey: trimmedKey,
      notes: notes.trim() || null,
      priority: Math.min(10_000, Math.max(1, Number(priority) || 100)),
      profile: validated.data,
    };

    if (view.mode === "create") {
      onCreateTemplate(payload, () => setView({ mode: "list" }));
    } else if (view.mode === "edit") {
      onUpdateTemplate(view.template.id, payload, () =>
        setView({ mode: "list" }),
      );
    }
  };

  // Fallback to built-in presets if DB templates haven't loaded yet.
  const displayTemplates =
    globalTemplates.length > 0
      ? globalTemplates
      : presets.map((p, idx) => ({
          id: "",
          strategyType: p.profile.strategyType,
          variantKey: p.id,
          priority: (idx + 1) * 10,
          fingerprint: p.profile.fingerprint ?? {
            hostPatterns: [],
            requiredSelectors: [],
            forbiddenSelectors: [],
            textMarkers: [],
          },
          profileJson: p.profile,
          notes: p.description,
        }));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-3xl flex-col overflow-hidden p-0">
        {view.mode === "list" && (
          <>
            <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-4">
              <div>
                <DialogTitle>Parser Templates</DialogTitle>
                <DialogDescription>
                  Create, edit, delete, or assign reusable{" "}
                  <code className="font-mono text-[11px]">nested_block</code>{" "}
                  templates. Assigned exam cycles keep immutable snapshot
                  copies.
                </DialogDescription>
              </div>
              {canManageTemplates && (
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0"
                  onClick={openCreate}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Draft as Template
                </Button>
              )}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
              {displayTemplates.map((tpl) => {
                const meta = CURATED_META[tpl.variantKey];
                const isActive = activeVariantKey === tpl.variantKey;
                const hosts = tpl.profileJson.fetch.allowedHosts;
                const hasDbId = Boolean(tpl.id);
                return (
                  <div
                    key={tpl.id || tpl.variantKey}
                    className={cn(
                      "flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between",
                      isActive
                        ? "border-success-border bg-success-soft"
                        : "border-border bg-background hover:bg-surface-muted/30",
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                            isActive
                              ? "bg-success text-on-solid"
                              : "bg-accent-soft text-accent-text",
                          )}
                        >
                          {isActive ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : (
                            <Layers className="h-4 w-4" />
                          )}
                        </span>
                        <p className="text-sm font-semibold">
                          {meta?.title ?? tpl.variantKey}
                        </p>
                        <Badge variant={isActive ? "safe" : "info"}>
                          {isActive ? "Live" : (meta?.board ?? "Custom")}
                        </Badge>
                        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          #{tpl.priority}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {tpl.notes ||
                          meta?.note ||
                          "Custom reusable nested_block parser template."}
                      </p>
                      <p className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <code className="font-mono text-[10px]">
                          {tpl.variantKey}
                        </code>
                        {meta?.bestFor && (
                          <span>
                            <strong className="text-foreground">
                              Best for:
                            </strong>{" "}
                            {meta.bestFor}
                          </span>
                        )}
                        {hosts.length > 0 && (
                          <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {hosts.join(", ")}
                          </code>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onLoadTemplateProfile(
                            tpl.profileJson,
                            meta?.title ?? tpl.variantKey,
                          );
                          handleOpenChange(false);
                        }}
                      >
                        Load Draft
                      </Button>
                      {canAssignLive && hasDbId && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={assigning}
                          onClick={() => {
                            onAssignTemplateLive(tpl.id, tpl.variantKey);
                            handleOpenChange(false);
                          }}
                        >
                          {isActive ? "Re-sync Live" : "Assign Live"}
                        </Button>
                      )}
                      {canManageTemplates && hasDbId && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0"
                            aria-label={`Edit ${tpl.variantKey}`}
                            onClick={() => openEdit(tpl)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0 text-danger hover:bg-danger-soft hover:text-danger-foreground"
                            aria-label={`Delete ${tpl.variantKey}`}
                            onClick={() =>
                              setView({ mode: "delete", template: tpl })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-foreground">
                      <FileCode2 className="h-4 w-4" />
                    </span>
                    <p className="text-sm font-semibold">Custom Nested Block</p>
                    <Badge variant="neutral">Blank Starter</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Load a clean starter into the Sandbox, pick selectors on a
                    real sheet, then save it as a reusable template.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onLoadTemplateProfile(
                      EMPTY_STARTER_PROFILE,
                      "Custom Nested Block",
                    );
                    handleOpenChange(false);
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Start Blank
                </Button>
              </div>
            </div>
          </>
        )}

        {(view.mode === "create" || view.mode === "edit") && (
          <form onSubmit={handleSaveForm} className="flex min-h-0 flex-col">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-6 py-4">
              <div>
                <DialogTitle>
                  {view.mode === "create"
                    ? "Save Draft as New Parser Template"
                    : `Edit Template — ${view.template.variantKey}`}
                </DialogTitle>
                <DialogDescription>
                  Updates apply to future assignments; already-assigned exam
                  cycles retain their immutable version copies.
                </DialogDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFormError(null);
                  setView({ mode: "list" });
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft p-2.5 text-xs text-danger-foreground">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
                <div className="space-y-1">
                  <Label htmlFor="tpl-variant-key" className="text-xs">
                    Template Key (slug)
                  </Label>
                  <Input
                    id="tpl-variant-key"
                    className="font-mono text-xs"
                    placeholder="e.g. state-psc-2026"
                    value={variantKey}
                    onChange={(e) => setVariantKey(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tpl-priority" className="text-xs">
                    Sort Priority
                  </Label>
                  <Input
                    id="tpl-priority"
                    type="number"
                    min={1}
                    max={10000}
                    className="font-mono text-xs tabular-nums"
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value) || 100)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="tpl-notes" className="text-xs">
                  Description / Notes
                </Label>
                <Input
                  id="tpl-notes"
                  className="text-xs"
                  placeholder="Short description of which exam board/layout this template parses"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="tpl-profile-json" className="text-xs">
                    Declarative Profile JSON
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 text-[10px]"
                    onClick={() =>
                      setProfileJsonText(JSON.stringify(draftProfile, null, 2))
                    }
                  >
                    Use Current Sandbox Draft
                  </Button>
                </div>
                <Textarea
                  id="tpl-profile-json"
                  className="min-h-60 font-mono text-[11px] leading-relaxed"
                  value={profileJsonText}
                  onChange={(e) => setProfileJsonText(e.target.value)}
                />
              </div>
            </div>

            <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFormError(null);
                  setView({ mode: "list" });
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={mutatingTemplate}>
                {mutatingTemplate
                  ? "Saving..."
                  : view.mode === "create"
                    ? "Create Template"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        )}

        {view.mode === "delete" && (
          <div className="p-6">
            <DialogTitle>Delete Parser Template</DialogTitle>
            <DialogDescription className="mt-1.5">
              Permanently remove reusable template{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-xs text-foreground">
                {view.template.variantKey}
              </code>
              ? Existing exam cycles keep their cloned immutable parser versions
              untouched. Direct references are blocked automatically.
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setView({ mode: "list" })}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={mutatingTemplate}
                onClick={() =>
                  onDeleteTemplate(view.template.id, () =>
                    setView({ mode: "list" }),
                  )
                }
              >
                {mutatingTemplate ? "Deleting..." : "Delete Template"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
