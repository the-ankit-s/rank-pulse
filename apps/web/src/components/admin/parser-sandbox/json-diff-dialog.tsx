"use client";

import type { ParserProfileConfig } from "@repo/shared";
import { useMemo } from "react";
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
import { cn } from "@/lib/utils";

interface DiffLine {
  lineNo: number;
  text: string;
  kind: "same" | "added" | "removed";
}

function buildLineDiff(
  beforeStr: string,
  afterStr: string,
): {
  beforeLines: DiffLine[];
  afterLines: DiffLine[];
  changedCount: number;
} {
  const beforeArr = beforeStr.split("\n");
  const afterArr = afterStr.split("\n");
  const beforeSet = new Set(beforeArr);
  const afterSet = new Set(afterArr);

  const beforeLines: DiffLine[] = beforeArr.map((text, idx) => ({
    lineNo: idx + 1,
    text,
    kind: afterSet.has(text) ? "same" : "removed",
  }));
  const afterLines: DiffLine[] = afterArr.map((text, idx) => ({
    lineNo: idx + 1,
    text,
    kind: beforeSet.has(text) ? "same" : "added",
  }));

  const changedCount =
    beforeLines.filter((l) => l.kind !== "same").length +
    afterLines.filter((l) => l.kind !== "same").length;

  return { beforeLines, afterLines, changedCount };
}

interface JsonDiffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  activeLabel: string;
  activeProfile: ParserProfileConfig | null;
  draftProfile: ParserProfileConfig;
  mode: "diff" | "publish";
  publishNotes?: string;
  onPublishNotesChange?: (notes: string) => void;
  onConfirmPublish?: () => void;
  publishing?: boolean;
}

export function JsonDiffDialog({
  open,
  onOpenChange,
  title,
  description,
  activeLabel,
  activeProfile,
  draftProfile,
  mode,
  publishNotes = "",
  onPublishNotesChange,
  onConfirmPublish,
  publishing = false,
}: JsonDiffDialogProps) {
  const diff = useMemo(() => {
    const beforeStr = activeProfile
      ? JSON.stringify(activeProfile, null, 2)
      : "{}";
    const afterStr = JSON.stringify(draftProfile, null, 2);
    return buildLineDiff(beforeStr, afterStr);
  }, [activeProfile, draftProfile]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          <Badge variant={diff.changedCount > 0 ? "warning" : "safe"}>
            {diff.changedCount === 0
              ? "Identical to Active"
              : `${diff.changedCount} line change(s)`}
          </Badge>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="border-b border-border bg-surface-muted/60 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
              Active ({activeLabel})
            </div>
            <pre className="max-h-80 overflow-auto bg-background p-2 font-mono text-[11px] leading-relaxed">
              {diff.beforeLines.map((line) => (
                <div
                  key={`b-${line.lineNo}`}
                  className={cn(
                    "whitespace-pre px-1.5",
                    line.kind === "removed" &&
                      "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200",
                  )}
                >
                  <span className="mr-2 inline-block w-7 select-none text-right text-[10px] opacity-40 tabular-nums">
                    {line.lineNo}
                  </span>
                  {line.kind === "removed" ? "- " : "  "}
                  {line.text}
                </div>
              ))}
            </pre>
          </div>

          <div className="overflow-hidden rounded-lg border border-border">
            <div className="border-b border-border bg-surface-muted/60 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
              Draft (Candidate Release)
            </div>
            <pre className="max-h-80 overflow-auto bg-background p-2 font-mono text-[11px] leading-relaxed">
              {diff.afterLines.map((line) => (
                <div
                  key={`a-${line.lineNo}`}
                  className={cn(
                    "whitespace-pre px-1.5",
                    line.kind === "added" &&
                      "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <span className="mr-2 inline-block w-7 select-none text-right text-[10px] opacity-40 tabular-nums">
                    {line.lineNo}
                  </span>
                  {line.kind === "added" ? "+ " : "  "}
                  {line.text}
                </div>
              ))}
            </pre>
          </div>
        </div>

        {mode === "publish" && (
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="publish-release-notes" className="text-xs">
              Release Notes (recorded in audit log)
            </Label>
            <Input
              id="publish-release-notes"
              placeholder="e.g., Added Eduquity 7-row PART-D fallback selectors"
              value={publishNotes}
              onChange={(e) => onPublishNotesChange?.(e.target.value)}
            />
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {mode === "publish" && (
            <Button disabled={publishing} onClick={onConfirmPublish}>
              {publishing ? "Publishing..." : "Confirm & Publish"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
