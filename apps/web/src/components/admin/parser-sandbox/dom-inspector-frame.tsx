"use client";

import type { PickedElementMessage } from "@repo/shared";
import {
  Check,
  Copy,
  Crosshair,
  FileCode2,
  Globe,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  buildInspectorSrcDoc,
  parsePickedElementEvent,
} from "@/lib/dom-inspector-sanitize";
import { cn } from "@/lib/utils";
import {
  formatPickerTarget,
  type PickerTargetKey,
  useParserSandboxStore,
} from "@/stores/parser-sandbox-store";

const ALL_PICKER_TARGETS: {
  label: string;
  value: string;
  target: PickerTargetKey;
}[] = [
  {
    label: "Metadata: Candidate Name",
    value: "metadata.candidateName",
    target: { group: "metadata", field: "candidateName" },
  },
  {
    label: "Metadata: Roll Number",
    value: "metadata.rollNumber",
    target: { group: "metadata", field: "rollNumber" },
  },
  {
    label: "Metadata: Date of Birth",
    value: "metadata.dob",
    target: { group: "metadata", field: "dob" },
  },
  {
    label: "Metadata: Exam Date",
    value: "metadata.examDate",
    target: { group: "metadata", field: "examDate" },
  },
  {
    label: "Metadata: Exam Time / Shift",
    value: "metadata.examTime",
    target: { group: "metadata", field: "examTime" },
  },
  {
    label: "Metadata: Venue / Centre",
    value: "metadata.venue",
    target: { group: "metadata", field: "venue" },
  },
  {
    label: "Metadata: Exam / Subject",
    value: "metadata.examSubject",
    target: { group: "metadata", field: "examSubject" },
  },
  {
    label: "Question: Block Container",
    value: "questionBlock.container",
    target: { group: "questionBlock", field: "container" },
  },
  {
    label: "Question: Question ID",
    value: "questionBlock.questionId",
    target: { group: "questionBlock", field: "questionId" },
  },
  {
    label: "Question: Section (Inline)",
    value: "questionBlock.section",
    target: { group: "questionBlock", field: "section" },
  },
  {
    label: "Question: Section Fallback",
    value: "questionBlock.sectionFallback",
    target: { group: "questionBlock", field: "sectionFallback" },
  },
  {
    label: "Question: Option Rows",
    value: "questionBlock.optionRows",
    target: { group: "questionBlock", field: "optionRows" },
  },
  {
    label: "Question: Chosen Option",
    value: "questionBlock.chosenOption",
    target: { group: "questionBlock", field: "chosenOption" },
  },
  {
    label: "Question: Official Key",
    value: "questionBlock.officialKey",
    target: { group: "questionBlock", field: "officialKey" },
  },
  {
    label: "Question: Option Texts / Img",
    value: "questionBlock.optionTexts",
    target: { group: "questionBlock", field: "optionTexts" },
  },
  {
    label: "Question: Status Token",
    value: "questionBlock.statusToken",
    target: { group: "questionBlock", field: "statusToken" },
  },
];

type BindMode = "prepend" | "append" | "replace";

export function DomInspectorFrame() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const sampleHtml = useParserSandboxStore((s) => s.sampleHtml);
  const activePickerField = useParserSandboxStore((s) => s.activePickerField);
  const strategyType = useParserSandboxStore(
    (s) => s.draftProfile.strategyType,
  );
  const setActivePickerField = useParserSandboxStore(
    (s) => s.setActivePickerField,
  );
  const applyPickedSelector = useParserSandboxStore(
    (s) => s.applyPickedSelector,
  );
  const setSampleHtml = useParserSandboxStore((s) => s.setSampleHtml);
  const setSampleExpanded = useParserSandboxStore((s) => s.setSampleExpanded);

  const [picked, setPicked] = useState<PickedElementMessage | null>(null);
  const [bindMode, setBindMode] = useState<BindMode>("prepend");
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [copiedExpr, setCopiedExpr] = useState<string | null>(null);

  const availableTargets = useMemo(() => {
    if (strategyType === "nested_block") return ALL_PICKER_TARGETS;
    return ALL_PICKER_TARGETS.filter((t) => t.target.group === "metadata");
  }, [strategyType]);

  const srcDoc = useMemo(() => {
    if (!sampleHtml.trim()) return "";
    return buildInspectorSrcDoc(sampleHtml);
  }, [sampleHtml]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const validated = parsePickedElementEvent(
        event,
        iframeRef.current?.contentWindow,
      );
      if (!validated) return;
      setPicked(validated);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const handleQuickUpload = async (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("HTML file must be <= 2 MB");
      return;
    }
    const text = await file.text();
    setSampleHtml(
      text,
      `Uploaded: ${file.name} (${Math.round(file.size / 1024)} KB)`,
    );
    setSampleExpanded(false);
    toast.success(`Loaded ${file.name} into Inspector`);
  };

  if (!sampleHtml.trim()) {
    return (
      <Card className="flex min-h-[26rem] flex-col items-center justify-center p-8 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
          <Crosshair className="h-6 w-6" />
        </span>
        <h3 className="mt-3 text-sm font-semibold">
          Load a Response Sheet to Pick Elements Visually
        </h3>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">
          Upload or paste a student `.html` answer key sheet. Click any name,
          roll number, or question row to automatically generate CSS & XPath
          selectors with live match counts.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-medium text-accent-foreground hover:opacity-90">
            <Upload className="h-3.5 w-3.5" />
            Upload .html Sheet
            <input
              type="file"
              accept=".html,.htm,text/html"
              className="hidden"
              onChange={(e) => void handleQuickUpload(e.target.files?.[0])}
            />
          </label>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSampleExpanded(true)}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Paste HTML
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSampleExpanded(true)}
          >
            <Globe className="h-3.5 w-3.5" />
            Test Live URL
          </Button>
        </div>
      </Card>
    );
  }

  const copySelector = async (expr: string) => {
    await navigator.clipboard.writeText(expr);
    setCopiedExpr(expr);
    toast.success("Copied selector to clipboard");
    setTimeout(() => setCopiedExpr(null), 1500);
  };

  const bindCandidate = (type: "css" | "xpath", expr: string) => {
    if (!activePickerField) {
      void copySelector(expr);
      return;
    }
    applyPickedSelector(activePickerField, { type, expr }, bindMode);
    const label = formatPickerTarget(activePickerField);
    toast.success(
      `${bindMode === "replace" ? "Replaced" : bindMode === "append" ? "Added fallback to" : "Set #1 selector for"} ${label}`,
    );

    if (autoAdvance) {
      const idx = availableTargets.findIndex((t) => t.value === label);
      const next = idx >= 0 ? availableTargets[idx + 1] : undefined;
      if (next) {
        setActivePickerField(next.target);
      }
    }
  };

  const currentSelectValue = activePickerField
    ? formatPickerTarget(activePickerField)
    : "COPY_ONLY";

  const renderMatchBadge = (count: number | undefined) => {
    if (count === undefined) return null;
    return (
      <span
        className={cn(
          "shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-semibold tabular-nums",
          count === 1
            ? "bg-success-soft text-success-foreground"
            : count > 1
              ? "bg-accent-soft text-accent-text"
              : "bg-surface-muted text-muted-foreground",
        )}
      >
        {count}x
      </span>
    );
  };

  return (
    <div className="space-y-3">
      {/* Guided Picker Toolbar */}
      <Card className="space-y-2.5 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <Crosshair className="h-3.5 w-3.5 text-accent" />
              Target:
            </span>
            <select
              aria-label="Target field for element picker"
              value={currentSelectValue}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "COPY_ONLY") {
                  setActivePickerField(null);
                  return;
                }
                const found = availableTargets.find((t) => t.value === v);
                if (found) setActivePickerField(found.target);
              }}
              className="h-7 min-w-[200px] rounded-md border border-border bg-background px-2 text-xs font-medium"
            >
              <option value="COPY_ONLY">Inspect / Copy Selector Only</option>
              {availableTargets.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            {activePickerField && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[11px]"
                onClick={() => setActivePickerField(null)}
              >
                <X className="h-3 w-3" />
                Stop
              </Button>
            )}
          </div>

          <Badge variant="safe" className="gap-1 text-[10px]">
            <ShieldCheck className="h-3 w-3" />
            Read-Only Sandbox
          </Badge>
        </div>

        {activePickerField && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[10px] font-medium text-muted-foreground uppercase">
                Bind as:
              </span>
              {(
                [
                  { id: "prepend", label: "#1 Primary" },
                  { id: "append", label: "Fallback" },
                  { id: "replace", label: "Replace" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBindMode(m.id)}
                  className={cn(
                    "rounded border px-2 py-0.5 text-[10px] font-medium transition-colors",
                    bindMode === m.id
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="accent-accent"
              />
              Auto-advance to next field
            </label>
          </div>
        )}
      </Card>

      {/* Clicked Element Candidate Panel */}
      {picked && (
        <Card className="space-y-2.5 border-success-border bg-success-soft p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="safe" className="font-mono text-[10px]">
                &lt;{picked.tag}&gt;
              </Badge>
              {picked.hasBgColor && (
                <Badge variant="info" className="font-mono text-[10px]">
                  bgcolor=&quot;{picked.hasBgColor}&quot;
                </Badge>
              )}
              {picked.imageSrc && (
                <Badge
                  variant="neutral"
                  className="max-w-44 truncate font-mono text-[10px]"
                >
                  img: {picked.imageSrc}
                </Badge>
              )}
            </div>
            {picked.textPreview && (
              <span className="max-w-xs truncate text-[11px] text-muted-foreground">
                &ldquo;{picked.textPreview}&rdquo;
              </span>
            )}
          </div>

          <p className="text-[10px] text-muted-foreground">
            {activePickerField ? (
              <>
                Click any candidate below to bind directly to{" "}
                <strong className="text-foreground">
                  {formatPickerTarget(activePickerField)}
                </strong>
                . <span className="text-success-foreground">1x</span> = unique
                metadata match; <span className="text-accent-text">Nx</span> =
                repeating question/row match.
              </>
            ) : (
              "Click any candidate below to copy its selector, or pick a Target field above to bind directly."
            )}
          </p>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                CSS Candidates
              </p>
              <div className="flex flex-col gap-1">
                {picked.cssCandidates.map((expr, i) => (
                  <div key={`css:${expr}`} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => bindCandidate("css", expr)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded border border-border bg-background px-2 py-1 text-left font-mono text-[11px] transition-colors hover:border-accent hover:bg-accent-soft"
                    >
                      <span className="truncate">{expr}</span>
                      {renderMatchBadge(picked.cssMatchCounts?.[i])}
                    </button>
                    <button
                      type="button"
                      aria-label={`Copy ${expr}`}
                      onClick={() => void copySelector(expr)}
                      className="rounded border border-border bg-background p-1 text-muted-foreground hover:text-foreground"
                    >
                      {copiedExpr === expr ? (
                        <Check className="h-3 w-3 text-success" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                XPath Candidates
              </p>
              <div className="flex flex-col gap-1">
                {picked.xpathCandidates.map((expr, i) => (
                  <div key={`xp:${expr}`} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => bindCandidate("xpath", expr)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded border border-border bg-background px-2 py-1 text-left font-mono text-[11px] transition-colors hover:border-accent hover:bg-accent-soft"
                    >
                      <span className="truncate">{expr}</span>
                      {renderMatchBadge(picked.xpathMatchCounts?.[i])}
                    </button>
                    <button
                      type="button"
                      aria-label={`Copy ${expr}`}
                      onClick={() => void copySelector(expr)}
                      className="rounded border border-border bg-background p-1 text-muted-foreground hover:text-foreground"
                    >
                      {copiedExpr === expr ? (
                        <Check className="h-3 w-3 text-success" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Sandboxed Sheet Viewer */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-inner">
        <iframe
          ref={iframeRef}
          title="Safe Sandboxed Response Sheet DOM Inspector"
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className="h-[34rem] w-full border-0 bg-[Canvas] [color-scheme:light]"
        />
      </div>
    </div>
  );
}
