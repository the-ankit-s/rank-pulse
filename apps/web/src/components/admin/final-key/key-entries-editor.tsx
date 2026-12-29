"use client";

import type { CycleShiftSummary, FinalKeyEntry } from "@repo/shared";
import {
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { downloadTextFile } from "@/lib/download";
import { cn } from "@/lib/utils";
import {
  FINAL_KEY_CSV_TEMPLATE,
  parseKeyEntriesImport,
} from "./key-import-utils";

const TRANSITION_BADGE: Record<
  FinalKeyEntry["transition"],
  { label: string; tone: string }
> = {
  RIGHT: {
    label: "RIGHT",
    tone: "text-success",
  },
  BONUS: {
    label: "BONUS",
    tone: "text-warning",
  },
  DROPPED: {
    label: "DROPPED",
    tone: "text-danger",
  },
};

export function KeyEntriesEditor({
  entries,
  onChange,
  cycleShifts,
}: {
  entries: FinalKeyEntry[];
  onChange: (next: FinalKeyEntry[]) => void;
  cycleShifts: CycleShiftSummary[];
}) {
  const [mode, setMode] = useState<"visual" | "json">("visual");
  const [rawJson, setRawJson] = useState(() =>
    JSON.stringify(entries, null, 2),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importPreview, setImportPreview] = useState<{
    entries: FinalKeyEntry[];
    errors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultShift = cycleShifts[0]?.shiftKey ?? "2026-09-10-S1";

  const syncMode = (nextMode: string) => {
    if (nextMode === "json") {
      setRawJson(JSON.stringify(entries, null, 2));
      setJsonError(null);
      setMode("json");
    } else {
      setMode("visual");
    }
  };

  const handleJsonChange = (val: string) => {
    setRawJson(val);
    const parsed = parseKeyEntriesImport(val);
    if (parsed.errors.length > 0) {
      setJsonError(parsed.errors[0] ?? "Invalid JSON");
      return;
    }
    setJsonError(null);
    onChange(parsed.entries);
  };

  const addEntry = () => {
    onChange([
      ...entries,
      {
        shiftKey: defaultShift,
        questionId: `Q${entries.length + 1}`,
        officialKey: "A",
        transition: "RIGHT",
      },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<FinalKeyEntry>) => {
    onChange(entries.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const duplicateRow = (idx: number) => {
    const src = entries[idx];
    if (!src) return;
    onChange([
      ...entries.slice(0, idx + 1),
      { ...src },
      ...entries.slice(idx + 1),
    ]);
  };

  const removeRow = (idx: number) => {
    onChange(entries.filter((_, i) => i !== idx));
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    setImportPreview(parseKeyEntriesImport(text));
    e.target.value = "";
  };

  const applyImport = (replace: boolean) => {
    if (!importPreview || importPreview.entries.length === 0) return;
    onChange(
      replace ? importPreview.entries : [...entries, ...importPreview.entries],
    );
    toast.success(
      `${replace ? "Replaced with" : "Appended"} ${importPreview.entries.length} key entries`,
    );
    setImportOpen(false);
    setImportText("");
    setImportPreview(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={mode} onValueChange={syncMode}>
          <TabsList className="h-8">
            <TabsTrigger value="visual" className="text-xs">
              Visual Builder ({entries.length})
            </TabsTrigger>
            <TabsTrigger value="json" className="text-xs">
              Raw JSON
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() =>
              downloadTextFile("final-key-template.csv", FINAL_KEY_CSV_TEMPLATE)
            }
          >
            <Download className="h-3.5 w-3.5" />
            Template CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => setImportOpen(true)}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Import CSV / JSON
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={addEntry}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </Button>
        </div>
      </div>

      <Tabs value={mode}>
        <TabsContent value="visual" className="mt-0">
          {cycleShifts.length > 0 && (
            <datalist id="final-key-known-shifts">
              {cycleShifts.map((s) => (
                <option key={s.shiftKey} value={s.shiftKey}>
                  {s.candidateCount} candidates
                </option>
              ))}
            </datalist>
          )}
          <VirtualTable
            rows={entries}
            getRowKey={(r, i) => `${r.shiftKey}:${r.questionId}:${i}`}
            ariaLabel="Final key revision entries editor"
            heightClassName="h-72"
            emptyMessage="No revised key entries yet. Click 'Add Entry' or 'Import CSV / JSON'."
            columns={[
              {
                key: "shift",
                header: "Shift Key",
                width: "1.3fr",
                render: (r, idx) => (
                  <Input
                    list={
                      cycleShifts.length > 0
                        ? "final-key-known-shifts"
                        : undefined
                    }
                    className="h-7 font-mono text-xs"
                    placeholder="Select or type shift key"
                    value={r.shiftKey}
                    onChange={(e) =>
                      updateRow(idx, { shiftKey: e.target.value })
                    }
                  />
                ),
              },
              {
                key: "qid",
                header: "Question ID",
                width: "130px",
                render: (r, idx) => (
                  <Input
                    className="h-7 font-mono text-xs"
                    placeholder="Q101"
                    value={r.questionId}
                    onChange={(e) =>
                      updateRow(idx, { questionId: e.target.value })
                    }
                  />
                ),
              },
              {
                key: "key",
                header: "Official Key",
                width: "110px",
                render: (r, idx) => (
                  <Input
                    className="h-7 font-mono text-xs"
                    placeholder="B / BONUS"
                    value={r.officialKey}
                    onChange={(e) =>
                      updateRow(idx, { officialKey: e.target.value })
                    }
                  />
                ),
              },
              {
                key: "transition",
                header: "Transition",
                width: "120px",
                render: (r, idx) => (
                  <Select
                    value={r.transition}
                    onValueChange={(v) => {
                      const transition = v as FinalKeyEntry["transition"];
                      updateRow(idx, {
                        transition,
                        ...(transition !== "RIGHT" &&
                        (r.officialKey === "A" ||
                          r.officialKey === "B" ||
                          r.officialKey === "C" ||
                          r.officialKey === "D")
                          ? { officialKey: transition }
                          : {}),
                      });
                    }}
                  >
                    <SelectTrigger
                      className={cn(
                        "h-7 font-mono text-xs font-semibold",
                        TRANSITION_BADGE[r.transition].tone,
                      )}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="RIGHT">RIGHT</SelectItem>
                      <SelectItem value="BONUS">BONUS</SelectItem>
                      <SelectItem value="DROPPED">DROPPED</SelectItem>
                    </SelectContent>
                  </Select>
                ),
              },
              {
                key: "actions",
                header: "",
                width: "84px",
                align: "right",
                render: (_r, idx) => (
                  <div className="flex justify-end gap-0.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      aria-label="Duplicate row"
                      onClick={() => duplicateRow(idx)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-danger"
                      aria-label="Delete row"
                      onClick={() => removeRow(idx)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="json" className="mt-0 space-y-1.5">
          <Textarea
            aria-label="Final key entries JSON"
            className="min-h-56 font-mono text-xs"
            value={rawJson}
            onChange={(e) => handleJsonChange(e.target.value)}
          />
          {jsonError && <p className="text-xs text-danger">{jsonError}</p>}
        </TabsContent>
      </Tabs>

      {/* Import CSV / JSON Modal */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Import Answer-Key Revisions</DialogTitle>
          <DialogDescription>
            Paste CSV (<code>shiftKey,questionId,officialKey,transition</code>)
            or JSON array, or upload a file.
          </DialogDescription>

          <div className="mt-3 space-y-3">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.txt"
                className="hidden"
                onChange={handleFileUpload}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                Choose CSV / JSON File
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setImportText(FINAL_KEY_CSV_TEMPLATE);
                  setImportPreview(
                    parseKeyEntriesImport(FINAL_KEY_CSV_TEMPLATE),
                  );
                }}
              >
                Load Example
              </Button>
            </div>

            <Textarea
              className="min-h-36 font-mono text-xs"
              placeholder="shiftKey,questionId,officialKey,transition"
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportPreview(parseKeyEntriesImport(e.target.value));
              }}
            />

            {importPreview && (
              <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/30 p-3 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant="safe">
                    {importPreview.entries.length} valid
                  </Badge>
                  {importPreview.errors.length > 0 && (
                    <Badge variant="reach">
                      {importPreview.errors.length} error(s)
                    </Badge>
                  )}
                </div>
                {importPreview.errors.slice(0, 4).map((err) => (
                  <p key={err} className="font-mono text-[11px] text-danger">
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="outline"
                disabled={!importPreview?.entries.length}
                onClick={() => applyImport(false)}
              >
                Append Valid
              </Button>
              <Button
                disabled={!importPreview?.entries.length}
                onClick={() => applyImport(true)}
              >
                Replace All
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
