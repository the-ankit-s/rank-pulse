"use client";

import {
  type FieldTransform,
  type HtmlPreTransform,
  NORMALIZED_SUBJECTS,
  type NormalizedSubject,
  PARSER_STRATEGY_TYPES,
  type ParserSelectorChain,
  type ParserStrategyType,
} from "@repo/shared";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Code2,
  Crosshair,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  type MetadataFieldKey,
  type PickerTargetKey,
  type QuestionChainKey,
  useParserSandboxStore,
} from "@/stores/parser-sandbox-store";

const METADATA_FIELDS: { key: MetadataFieldKey; label: string }[] = [
  { key: "candidateName", label: "Candidate Name" },
  { key: "rollNumber", label: "Roll Number" },
  { key: "dob", label: "Date of Birth (DOB)" },
  { key: "examDate", label: "Exam Date" },
  { key: "examTime", label: "Exam Time / Shift" },
  { key: "venue", label: "Venue / Centre Name" },
  { key: "examSubject", label: "Exam / Subject" },
];

const QUESTION_FIELDS: { key: QuestionChainKey; label: string }[] = [
  { key: "container", label: "Question Block Container" },
  { key: "questionId", label: "Question ID" },
  { key: "section", label: "Section (Inside Question)" },
  { key: "sectionFallback", label: "Section Fallback (Page Level)" },
  { key: "optionRows", label: "Option Rows (Structural)" },
  { key: "chosenOption", label: "Chosen Option" },
  { key: "officialKey", label: "Official Key" },
  { key: "optionTexts", label: "Option Texts / Images" },
  { key: "statusToken", label: "Status Token" },
];

const FIELD_TRANSFORMS: FieldTransform[] = [
  "trim",
  "lower",
  "upper",
  "digits_only",
  "remove_spaces",
  "normalize_unicode",
];

const PRE_TRANSFORMS: { id: HtmlPreTransform; label: string }[] = [
  { id: "strip_comments", label: "Strip Comments" },
  { id: "strip_scripts", label: "Strip Scripts" },
  { id: "strip_styles", label: "Strip Styles" },
  { id: "strip_hidden", label: "Strip Hidden DOM" },
];

const TOKEN_BUCKETS: {
  key: "right" | "wrong" | "unattempted" | "bonus" | "dropped";
  label: string;
  badge: "safe" | "reach" | "neutral" | "info" | "warning";
}[] = [
  { key: "right", label: "Right", badge: "safe" },
  { key: "wrong", label: "Wrong", badge: "reach" },
  { key: "unattempted", label: "Unattempted", badge: "neutral" },
  { key: "bonus", label: "Bonus", badge: "info" },
  { key: "dropped", label: "Dropped", badge: "warning" },
];

function SelectorChainCard({
  label,
  target,
  chain,
  onPickInSheet,
}: {
  label: string;
  target: PickerTargetKey;
  chain: ParserSelectorChain | undefined;
  onPickInSheet: (target: PickerTargetKey) => void;
}) {
  const activePickerField = useParserSandboxStore((s) => s.activePickerField);
  const addSelector = useParserSandboxStore((s) => s.addSelector);
  const removeSelector = useParserSandboxStore((s) => s.removeSelector);
  const moveSelector = useParserSandboxStore((s) => s.moveSelector);
  const updateSelector = useParserSandboxStore((s) => s.updateSelector);
  const updateChainMeta = useParserSandboxStore((s) => s.updateChainMeta);
  const rowKeysRef = useRef<string[]>([]);

  const isArmed =
    activePickerField?.group === target.group &&
    activePickerField?.field === target.field;

  const selectors = chain?.selectors ?? [];
  const transforms = chain?.transforms ?? [];
  while (rowKeysRef.current.length < selectors.length) {
    rowKeysRef.current.push(
      `${target.group}-${target.field}-${Math.random().toString(36).slice(2, 9)}`,
    );
  }
  if (rowKeysRef.current.length > selectors.length) {
    rowKeysRef.current.length = selectors.length;
  }

  const toggleTransform = (tr: FieldTransform) => {
    const next = transforms.includes(tr)
      ? transforms.filter((t) => t !== tr)
      : [...transforms, tr];
    updateChainMeta(target, { transforms: next });
  };

  return (
    <div
      className={cn(
        "space-y-2 rounded-lg border bg-background p-3 transition-colors",
        isArmed ? "border-blue-500 ring-1 ring-blue-500/30" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">{label}</span>
          {chain?.optional && (
            <Badge variant="neutral" className="text-[10px]">
              Optional
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-muted-foreground">
            <input
              type="checkbox"
              checked={Boolean(chain?.optional)}
              onChange={(e) =>
                updateChainMeta(target, { optional: e.target.checked })
              }
              className="accent-blue-600"
            />
            Optional
          </label>
          <Button
            type="button"
            size="sm"
            variant={isArmed ? "default" : "outline"}
            className="h-6 gap-1 px-2 text-[10px]"
            onClick={() => onPickInSheet(target)}
          >
            <Crosshair className="h-3 w-3" />
            {isArmed ? "Picking..." : "Pick in Sheet"}
          </Button>
        </div>
      </div>

      {selectors.length === 0 ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          onClick={() => addSelector(target, { type: "css", expr: "" })}
        >
          <Plus className="h-3 w-3" /> Add selector chain
        </Button>
      ) : (
        <div className="space-y-1.5">
          {selectors.map((sel, idx) => (
            <div
              key={
                rowKeysRef.current[idx] ?? `${target.group}-${target.field}-row`
              }
              className="flex items-center gap-1.5"
            >
              <span className="w-5 shrink-0 text-center font-mono text-[10px] text-muted-foreground">
                #{idx + 1}
              </span>
              <select
                aria-label={`${label} selector ${idx + 1} type`}
                value={sel.type}
                onChange={(e) =>
                  updateSelector(target, idx, {
                    type: e.target.value as "css" | "xpath",
                  })
                }
                className="h-7 rounded-md border border-border bg-surface px-1.5 text-[10px] font-semibold uppercase"
              >
                <option value="css">CSS</option>
                <option value="xpath">XPath</option>
              </select>
              <Input
                aria-label={`${label} selector ${idx + 1} expression`}
                className="h-7 flex-1 font-mono text-[11px]"
                placeholder={
                  sel.type === "xpath"
                    ? "//tr[contains(.,'Label')]/td[2]"
                    : ".css-selector"
                }
                value={sel.expr}
                onChange={(e) =>
                  updateSelector(target, idx, { expr: e.target.value })
                }
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                disabled={idx === 0}
                aria-label="Move selector up"
                onClick={() => moveSelector(target, idx, "up")}
              >
                <ArrowUp className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                disabled={idx === selectors.length - 1}
                aria-label="Move selector down"
                onClick={() => moveSelector(target, idx, "down")}
              >
                <ArrowDown className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                disabled={selectors.length <= 1}
                aria-label="Remove selector"
                onClick={() => removeSelector(target, idx)}
              >
                <Trash2 className="h-3 w-3 text-rose-500" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-1.5 text-[10px] text-muted-foreground"
            onClick={() => addSelector(target, { type: "css", expr: "" })}
          >
            <Plus className="h-3 w-3" /> Add fallback selector
          </Button>
        </div>
      )}

      {selectors.length > 0 && (
        <div className="space-y-1.5 border-t border-border/60 pt-2">
          <div className="grid gap-1.5 sm:grid-cols-[1fr_70px_110px]">
            <Input
              aria-label={`${label} bounded regex`}
              className="h-7 font-mono text-[10px]"
              placeholder="Optional bounded regex (max 200 chars)"
              value={chain?.regex ?? ""}
              onChange={(e) =>
                updateChainMeta(target, { regex: e.target.value })
              }
            />
            <Input
              aria-label={`${label} regex group`}
              type="number"
              min={0}
              max={10}
              className="h-7 font-mono text-[10px] tabular-nums"
              value={chain?.regexGroup ?? 1}
              onChange={(e) =>
                updateChainMeta(target, {
                  regexGroup: Number(e.target.value) || 0,
                })
              }
            />
            <Input
              aria-label={`${label} HTML attribute`}
              className="h-7 font-mono text-[10px]"
              placeholder="attr (e.g. src)"
              value={chain?.attribute ?? ""}
              onChange={(e) =>
                updateChainMeta(target, { attribute: e.target.value })
              }
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {FIELD_TRANSFORMS.map((tr) => {
              const active = transforms.includes(tr);
              return (
                <button
                  key={tr}
                  type="button"
                  onClick={() => toggleTransform(tr)}
                  className={cn(
                    "rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors",
                    active
                      ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-200"
                      : "border-border bg-surface text-muted-foreground hover:bg-surface-muted",
                  )}
                >
                  {tr}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function VisualBuilder({
  onPickInSheet,
}: {
  onPickInSheet: (target: PickerTargetKey) => void;
}) {
  const draftProfile = useParserSandboxStore((s) => s.draftProfile);
  const rawJson = useParserSandboxStore((s) => s.rawJson);
  const jsonError = useParserSandboxStore((s) => s.jsonError);
  const zodIssues = useParserSandboxStore((s) => s.zodIssues);
  const editorMode = useParserSandboxStore((s) => s.editorMode);
  const setEditorMode = useParserSandboxStore((s) => s.setEditorMode);
  const setRawJson = useParserSandboxStore((s) => s.setRawJson);

  const updateFetch = useParserSandboxStore((s) => s.updateFetch);
  const togglePreTransform = useParserSandboxStore((s) => s.togglePreTransform);
  const setSkipUnknownSections = useParserSandboxStore(
    (s) => s.setSkipUnknownSections,
  );
  const setSectionMap = useParserSandboxStore((s) => s.setSectionMap);
  const setDefaultSubject = useParserSandboxStore((s) => s.setDefaultSubject);
  const setStrategyType = useParserSandboxStore((s) => s.setStrategyType);
  const updateFingerprint = useParserSandboxStore((s) => s.updateFingerprint);
  const updateOptionNormalizer = useParserSandboxStore(
    (s) => s.updateOptionNormalizer,
  );
  const updateTokenList = useParserSandboxStore((s) => s.updateTokenList);
  const updateIntegrity = useParserSandboxStore((s) => s.updateIntegrity);
  const toggleEduquityColorMode = useParserSandboxStore(
    (s) => s.toggleEduquityColorMode,
  );

  const [newHost, setNewHost] = useState("");
  const [newHeaderKey, setNewHeaderKey] = useState("");
  const [newHeaderVal, setNewHeaderVal] = useState("");
  const [newSecKey, setNewSecKey] = useState("");
  const [newSecVal, setNewSecVal] = useState<NormalizedSubject>("Subject-1");
  const [tokenDrafts, setTokenDrafts] = useState<Record<string, string>>({});
  const [sampleOptionRaw, setSampleOptionRaw] = useState("A)   New   Delhi  ");

  const normalizedOptionPreview = useMemo(() => {
    const n = draftProfile.optionNormalizer;
    let out = sampleOptionRaw.normalize("NFC");
    if (n.trim) out = out.trim();
    if (n.collapseWhitespace) out = out.replace(/\s+/g, " ");
    if (n.stripPrefixRegex) {
      try {
        out = out.replace(new RegExp(n.stripPrefixRegex, "i"), "");
        if (n.trim) out = out.trim();
      } catch {
        return "(invalid stripPrefixRegex)";
      }
    }
    if (n.caseFold) out = out.toLowerCase();
    return out;
  }, [sampleOptionRaw, draftProfile.optionNormalizer]);

  const addHost = () => {
    const h = newHost.trim().toLowerCase();
    if (!h) return;
    if (!draftProfile.fetch.allowedHosts.includes(h)) {
      updateFetch({ allowedHosts: [...draftProfile.fetch.allowedHosts, h] });
    }
    setNewHost("");
  };

  const addHeader = () => {
    const k = newHeaderKey.trim();
    if (!k) return;
    updateFetch({
      allowedHeaders: {
        ...draftProfile.fetch.allowedHeaders,
        [k]: newHeaderVal.trim(),
      },
    });
    setNewHeaderKey("");
    setNewHeaderVal("");
  };

  const addSectionEntry = () => {
    const k = newSecKey.trim();
    if (!k) return;
    setSectionMap({ ...draftProfile.sectionMap, [k]: newSecVal });
    setNewSecKey("");
  };

  const addToken = (bucket: (typeof TOKEN_BUCKETS)[number]["key"]) => {
    const val = (tokenDrafts[bucket] ?? "").trim();
    if (!val) return;
    const current = draftProfile.tokenMap[bucket];
    if (!current.includes(val)) {
      updateTokenList(bucket, [...current, val]);
    }
    setTokenDrafts((prev) => ({ ...prev, [bucket]: "" }));
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      {/* Mode Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/40 px-3 py-2">
        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => setEditorMode("visual")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              editorMode === "visual"
                ? "bg-[#2563EB] text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Visual Builder
          </button>
          <button
            type="button"
            onClick={() => setEditorMode("json")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              editorMode === "json"
                ? "bg-[#2563EB] text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Code2 className="h-3.5 w-3.5" />
            Raw JSON
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={draftProfile.strategyType}
            onValueChange={(v) => setStrategyType(v as ParserStrategyType)}
          >
            <SelectTrigger
              aria-label="Parser strategy type"
              className="h-7 w-48 font-mono text-[11px]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PARSER_STRATEGY_TYPES.map((st) => (
                <SelectItem key={st} value={st} className="font-mono text-xs">
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Badge
            variant={jsonError || zodIssues.length > 0 ? "reach" : "safe"}
            className="text-[10px]"
          >
            {jsonError
              ? "JSON Syntax Error"
              : zodIssues.length > 0
                ? `${zodIssues.length} Schema Issue(s)`
                : "Zod Valid · v1"}
          </Badge>
        </div>
      </div>

      {/* Live Zod / JSON Validation Banner */}
      {(jsonError || zodIssues.length > 0) && (
        <div className="border-b border-rose-200 bg-rose-50/70 px-3 py-2 text-[11px] text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="space-y-0.5">
              {jsonError && <p className="font-mono">{jsonError}</p>}
              {zodIssues.slice(0, 5).map((issue) => (
                <p key={`${issue.path}:${issue.message}`} className="font-mono">
                  <span className="font-semibold">
                    {issue.path || "(root)"}:
                  </span>{" "}
                  {issue.message}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {editorMode === "json" ? (
        <div className="p-3">
          <Textarea
            id="parser-raw-json-editor"
            aria-label="Declarative parser profile JSON"
            className="min-h-[34rem] font-mono text-xs leading-relaxed"
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
          />
        </div>
      ) : (
        <Tabs defaultValue="metadata" className="p-3">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="fetch" className="text-xs">
              Fetch
            </TabsTrigger>
            <TabsTrigger value="metadata" className="text-xs">
              Metadata (7)
            </TabsTrigger>
            <TabsTrigger value="questions" className="text-xs">
              Questions
            </TabsTrigger>
            <TabsTrigger value="tokens" className="text-xs">
              Tokens
            </TabsTrigger>
          </TabsList>

          {/* FETCH TAB */}
          <TabsContent value="fetch" className="mt-3 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Allowed Hosts</Label>
              <div className="flex gap-2">
                <Input
                  className="h-8 flex-1 font-mono text-xs"
                  placeholder="e.g., sscexams.cbexams.com"
                  value={newHost}
                  onChange={(e) => setNewHost(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addHost();
                    }
                  }}
                />
                <Button type="button" size="sm" onClick={addHost}>
                  Add Host
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {draftProfile.fetch.allowedHosts.map((host) => (
                  <Badge key={host} variant="info" className="gap-1 font-mono">
                    {host}
                    <button
                      type="button"
                      aria-label={`Remove ${host}`}
                      onClick={() =>
                        updateFetch({
                          allowedHosts: draftProfile.fetch.allowedHosts.filter(
                            (h) => h !== host,
                          ),
                        })
                      }
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="pf-timeout" className="text-xs">
                  Timeout (ms)
                </Label>
                <Input
                  id="pf-timeout"
                  type="number"
                  className="h-8 font-mono text-xs tabular-nums"
                  value={draftProfile.fetch.timeoutMs}
                  onChange={(e) =>
                    updateFetch({
                      timeoutMs: Math.min(
                        30_000,
                        Math.max(500, Number(e.target.value) || 10_000),
                      ),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pf-retry" className="text-xs">
                  Retry Count (0–3)
                </Label>
                <Input
                  id="pf-retry"
                  type="number"
                  min={0}
                  max={3}
                  className="h-8 font-mono text-xs tabular-nums"
                  value={draftProfile.fetch.retryCount ?? 0}
                  onChange={(e) =>
                    updateFetch({
                      retryCount: Math.min(
                        3,
                        Math.max(0, Number(e.target.value) || 0),
                      ),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pf-encoding" className="text-xs">
                  Encoding
                </Label>
                <Select
                  value={draftProfile.fetch.encoding ?? "utf-8"}
                  onValueChange={(v) => updateFetch({ encoding: v })}
                >
                  <SelectTrigger id="pf-encoding" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="utf-8">utf-8</SelectItem>
                    <SelectItem value="latin1">latin1</SelectItem>
                    <SelectItem value="windows-1252">windows-1252</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <Label className="text-xs font-semibold">Allowed Headers</Label>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="Header (e.g. accept-language)"
                  value={newHeaderKey}
                  onChange={(e) => setNewHeaderKey(e.target.value)}
                />
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="Value"
                  value={newHeaderVal}
                  onChange={(e) => setNewHeaderVal(e.target.value)}
                />
                <Button type="button" size="sm" onClick={addHeader}>
                  Add
                </Button>
              </div>
              <div className="space-y-1">
                {Object.entries(draftProfile.fetch.allowedHeaders).map(
                  ([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 rounded border border-border bg-background px-2.5 py-1 font-mono text-[11px]"
                    >
                      <span className="truncate">
                        <strong>{k}:</strong> {v}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove header ${k}`}
                        onClick={() => {
                          const next = { ...draftProfile.fetch.allowedHeaders };
                          delete next[k];
                          updateFetch({ allowedHeaders: next });
                        }}
                      >
                        <X className="h-3 w-3 text-muted-foreground hover:text-rose-500" />
                      </button>
                    </div>
                  ),
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <Label className="text-xs font-semibold">
                Fingerprint Rules (Auto-Detect Router)
              </Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="fp-hosts" className="text-[11px]">
                    Host Patterns (comma-separated)
                  </Label>
                  <Input
                    id="fp-hosts"
                    className="h-7 font-mono text-[11px]"
                    placeholder="*.digialm.com, sscexams.cbexams.com"
                    value={(draftProfile.fingerprint?.hostPatterns ?? []).join(
                      ", ",
                    )}
                    onChange={(e) =>
                      updateFingerprint({
                        hostPatterns: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fp-markers" className="text-[11px]">
                    Text Markers (comma-separated)
                  </Label>
                  <Input
                    id="fp-markers"
                    className="h-7 font-mono text-[11px]"
                    placeholder="Q.No:, PART-"
                    value={(draftProfile.fingerprint?.textMarkers ?? []).join(
                      ", ",
                    )}
                    onChange={(e) =>
                      updateFingerprint({
                        textMarkers: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="fp-min-q" className="text-[11px]">
                  Min Question Count (invariant fallback gate)
                </Label>
                <Input
                  id="fp-min-q"
                  type="number"
                  min={1}
                  className="h-7 w-32 font-mono text-[11px] tabular-nums"
                  value={draftProfile.fingerprint?.minQuestionCount ?? ""}
                  onChange={(e) =>
                    updateFingerprint({
                      minQuestionCount: e.target.value
                        ? Math.max(1, Number(e.target.value))
                        : undefined,
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <Label className="text-xs font-semibold">
                In-Memory HTML Pre-Transforms
              </Label>
              <div className="flex flex-wrap gap-2">
                {PRE_TRANSFORMS.map((pt) => {
                  const active = (draftProfile.preTransforms ?? []).includes(
                    pt.id,
                  );
                  return (
                    <label
                      key={pt.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => togglePreTransform(pt.id)}
                        className="accent-blue-600"
                      />
                      {pt.label}
                    </label>
                  );
                })}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draftProfile.integrity.rejectScriptTags}
                  onChange={(e) =>
                    updateIntegrity({ rejectScriptTags: e.target.checked })
                  }
                  className="accent-blue-600"
                />
                Quarantine sheets containing `&lt;script&gt;` tags (keep OFF for
                Eduquity)
              </label>
            </div>
          </TabsContent>

          {/* METADATA TAB */}
          <TabsContent
            value="metadata"
            className="mt-3 max-h-[34rem] space-y-2.5 overflow-y-auto pr-1"
          >
            {METADATA_FIELDS.map(({ key, label }) => (
              <SelectorChainCard
                key={key}
                label={label}
                target={{ group: "metadata", field: key }}
                chain={draftProfile.metadata[key]}
                onPickInSheet={onPickInSheet}
              />
            ))}
          </TabsContent>

          {/* QUESTIONS & SECTIONS TAB (Strategy-Adaptive) */}
          <TabsContent
            value="questions"
            className="mt-3 max-h-[34rem] space-y-3 overflow-y-auto pr-1"
          >
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-muted/30 p-2.5 text-xs">
              <Badge variant="info" className="font-mono text-[10px]">
                strategy: {draftProfile.strategyType}
              </Badge>
              {draftProfile.strategyType === "nested_block" && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(draftProfile.questionBlock.colorStatus)}
                    onChange={(e) => toggleEduquityColorMode(e.target.checked)}
                    className="accent-blue-600"
                  />
                  Eduquity `bgcolor` Status Mode
                </label>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(draftProfile.skipUnknownSections)}
                  onChange={(e) => setSkipUnknownSections(e.target.checked)}
                  className="accent-blue-600"
                />
                Skip Unknown Sections
              </label>
            </div>

            {draftProfile.strategyType === "nested_block" ? (
              QUESTION_FIELDS.map(({ key, label }) => (
                <SelectorChainCard
                  key={key}
                  label={label}
                  target={{ group: "questionBlock", field: key }}
                  chain={draftProfile.questionBlock[key]}
                  onPickInSheet={onPickInSheet}
                />
              ))
            ) : (
              <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/20">
                <p className="font-semibold">
                  Active Strategy Configuration:{" "}
                  <code className="font-mono">{draftProfile.strategyType}</code>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {draftProfile.strategyType === "flat_stream" &&
                    "Uses linear DOM sibling traversal between sectionStart and questionStart boundaries. Switch to Raw JSON to fine-tune stream selectors."}
                  {draftProfile.strategyType === "table_matrix" &&
                    "Matches table header labels via headerAliases and maps columns deterministically. Switch to Raw JSON to customize columns and aliases."}
                  {draftProfile.strategyType === "embedded_json" &&
                    "Extracts JSON with a ReDoS-safe bounded regex, parses with pure JSON.parse(), and traverses prototype-safe dot-paths (zero eval). Switch to Raw JSON to edit path maps."}
                  {draftProfile.strategyType === "response_plus_master_key" &&
                    "Extracts candidate roll & chosenOption rows and joins against the active cycle shift master key. Switch to Raw JSON to customize row selectors."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => setEditorMode("json")}
                >
                  Open `{draftProfile.strategyType}` JSON Config
                </Button>
              </div>
            )}

            {/* Section Mapping Table */}
            <div className="space-y-2 rounded-lg border border-border bg-background p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  Subject-1..4 Section Mapping
                </Label>
                <Select
                  value={draftProfile.defaultSubject ?? "NONE"}
                  onValueChange={(v) =>
                    setDefaultSubject(
                      v === "NONE" ? undefined : (v as NormalizedSubject),
                    )
                  }
                >
                  <SelectTrigger className="h-7 w-36 text-[11px]">
                    <SelectValue placeholder="Default subject" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No default</SelectItem>
                    {NORMALIZED_SUBJECTS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                {Object.entries(draftProfile.sectionMap).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1 text-[11px]"
                  >
                    <span className="truncate font-mono">{k}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="info" className="text-[10px]">
                        {v}
                      </Badge>
                      <button
                        type="button"
                        aria-label={`Remove section ${k}`}
                        onClick={() => {
                          const next = { ...draftProfile.sectionMap };
                          delete next[k];
                          setSectionMap(next);
                        }}
                      >
                        <X className="h-3 w-3 text-muted-foreground hover:text-rose-500" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Input
                  className="h-7 flex-1 text-[11px]"
                  placeholder="Section heading match (e.g. PART-A)"
                  value={newSecKey}
                  onChange={(e) => setNewSecKey(e.target.value)}
                />
                <Select
                  value={newSecVal}
                  onValueChange={(v) => setNewSecVal(v as NormalizedSubject)}
                >
                  <SelectTrigger className="h-7 w-28 text-[11px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NORMALIZED_SUBJECTS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  className="h-7"
                  onClick={addSectionEntry}
                >
                  Add
                </Button>
              </div>
            </div>

            {/* Option Normalizer + Live Raw -> Normalized Preview */}
            <div className="space-y-2 rounded-lg border border-border bg-background p-3">
              <Label className="text-xs font-semibold">
                Option-Text Normalizer (Live Preview)
              </Label>
              <div className="flex flex-wrap gap-3 text-[11px]">
                {(["trim", "collapseWhitespace", "caseFold"] as const).map(
                  (key) => (
                    <label
                      key={key}
                      className="inline-flex cursor-pointer items-center gap-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={draftProfile.optionNormalizer[key]}
                        onChange={(e) =>
                          updateOptionNormalizer({ [key]: e.target.checked })
                        }
                        className="accent-blue-600"
                      />
                      {key}
                    </label>
                  ),
                )}
              </div>
              <Input
                className="h-7 font-mono text-[11px]"
                placeholder="stripPrefixRegex (e.g. ^(?:\(?[A-D1-4][).:]\s*))"
                value={draftProfile.optionNormalizer.stripPrefixRegex ?? ""}
                onChange={(e) =>
                  updateOptionNormalizer({
                    stripPrefixRegex: e.target.value.trim() || undefined,
                  })
                }
              />
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                <Input
                  aria-label="Sample raw option text"
                  className="h-7 font-mono text-[11px]"
                  value={sampleOptionRaw}
                  onChange={(e) => setSampleOptionRaw(e.target.value)}
                />
                <div className="flex h-7 items-center rounded border border-emerald-200 bg-emerald-50/40 px-2 font-mono text-[11px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                  → {normalizedOptionPreview}
                </div>
              </div>
            </div>
          </TabsContent>

          {/* TOKENS TAB */}
          <TabsContent value="tokens" className="mt-3 space-y-3">
            {TOKEN_BUCKETS.map(({ key, label, badge }) => (
              <div
                key={key}
                className="space-y-2 rounded-lg border border-border bg-background p-3"
              >
                <div className="flex items-center justify-between">
                  <Badge variant={badge}>{label}</Badge>
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {draftProfile.tokenMap[key].length} token(s)
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftProfile.tokenMap[key].map((tok) => (
                    <span
                      key={tok}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted/60 px-2 py-0.5 font-mono text-[11px]"
                    >
                      {tok}
                      <button
                        type="button"
                        aria-label={`Remove token ${tok}`}
                        disabled={
                          (key === "right" ||
                            key === "wrong" ||
                            key === "unattempted") &&
                          draftProfile.tokenMap[key].length <= 1
                        }
                        onClick={() =>
                          updateTokenList(
                            key,
                            draftProfile.tokenMap[key].filter((t) => t !== tok),
                          )
                        }
                      >
                        <X className="h-3 w-3 text-muted-foreground hover:text-rose-500" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <Input
                    className="h-7 flex-1 font-mono text-[11px]"
                    placeholder={`Add ${label.toLowerCase()} token...`}
                    value={tokenDrafts[key] ?? ""}
                    onChange={(e) =>
                      setTokenDrafts((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addToken(key);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => addToken(key)}
                  >
                    Add
                  </Button>
                </div>
              </div>
            ))}
          </TabsContent>
        </Tabs>
      )}
    </Card>
  );
}
