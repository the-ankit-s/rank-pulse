"use client";

import type { NormalizedSubject } from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, CheckCircle2, Clock, XCircle } from "lucide-react";
import { useMemo, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { ParserSandboxResult } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

const ALL_SUBJECTS: NormalizedSubject[] = [
  "Subject-1",
  "Subject-2",
  "Subject-3",
  "Subject-4",
];

const METADATA_LABELS: {
  key: keyof NonNullable<ParserSandboxResult["metadata"]>;
  label: string;
}[] = [
  { key: "candidateName", label: "Candidate Name" },
  { key: "rollNumber", label: "Roll Number" },
  { key: "dob", label: "DOB" },
  { key: "examDate", label: "Exam Date" },
  { key: "examTime", label: "Exam Time / Shift" },
  { key: "venue", label: "Venue / Centre" },
  { key: "examSubject", label: "Exam / Subject" },
];

export function PreviewDiagnostics({
  result,
  expectedSectionCounts,
}: {
  result: ParserSandboxResult | null;
  expectedSectionCounts?: Partial<Record<NormalizedSubject, number>>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const questions = result?.sampleQuestions ?? [];
  const rowVirtualizer = useVirtualizer({
    count: questions.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 86,
    overscan: 6,
  });

  const sectionTotals = useMemo(() => {
    const map = new Map<
      NormalizedSubject,
      { total: number; right: number; wrong: number; unattempted: number }
    >();
    for (const s of ALL_SUBJECTS) {
      map.set(s, { total: 0, right: 0, wrong: 0, unattempted: 0 });
    }
    for (const q of questions) {
      const bucket = map.get(q.normalizedSubject);
      if (!bucket) continue;
      bucket.total += 1;
      if (q.status === "RIGHT") bucket.right += 1;
      else if (q.status === "WRONG") bucket.wrong += 1;
      else if (q.status === "UNATTEMPTED") bucket.unattempted += 1;
    }
    return map;
  }, [questions]);

  const maxTraceMs = useMemo(() => {
    const vals = (result?.trace ?? []).map((t) => t.durationMs);
    return Math.max(...vals, 0.1);
  }, [result?.trace]);

  if (!result) {
    return (
      <Card className="p-10 text-center text-xs text-muted-foreground">
        Load a sample response sheet above and press{" "}
        <span className="font-semibold text-foreground">
          Run Preview (Ctrl+Enter)
        </span>{" "}
        to inspect all 7 unstripped candidate fields, selector waterfall trace,
        section totals, and raw vs. normalized options.
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Failure Callout (with partial waterfall still shown below!) */}
      {!result.ok && (
        <Card className="border-rose-300 bg-rose-50/70 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">
                Parse Failed{result.code ? ` (${result.code})` : ""}
              </p>
              <p className="mt-0.5 text-[11px]">{result.error}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Warnings Banner */}
      {result.warnings && result.warnings.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">
                Section Validation Warnings ({result.warnings.length})
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                {result.warnings.map((w) => (
                  <li key={`${w.type}:${w.subject}`}>{w.detail}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* 7-Field Unstripped Metadata Verification Grid */}
      {result.ok && result.metadata && (
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              Unstripped Student Metadata (All 7 Fields)
            </h2>
            <div className="flex items-center gap-2">
              {result.durationMs !== undefined && (
                <Badge variant="neutral" className="gap-1 tabular-nums">
                  <Clock className="h-3 w-3" />
                  {result.durationMs} ms
                </Badge>
              )}
              <Badge variant="safe" className="tabular-nums">
                {result.questionCount ?? questions.length} questions
              </Badge>
            </div>
          </div>
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            {METADATA_LABELS.map(({ key, label }) => {
              const val = result.metadata?.[key] ?? "";
              const traceRow = result.trace?.find(
                (t) => t.field === `metadata.${key}`,
              );
              const isOptionalEmpty =
                !val && traceRow?.status === "OPTIONAL_EMPTY";
              return (
                <div
                  key={key}
                  className={cn(
                    "rounded-lg border p-2.5",
                    val
                      ? "border-emerald-200/80 bg-emerald-50/30 dark:border-emerald-900/60 dark:bg-emerald-950/15"
                      : isOptionalEmpty
                        ? "border-border bg-surface-muted/30"
                        : "border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/20",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">
                      {label}
                    </dt>
                    {traceRow && (
                      <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                        {traceRow.matchedIndex !== null
                          ? `#${traceRow.matchedIndex + 1} ${(traceRow.matchedType ?? "").toUpperCase()} · ${traceRow.durationMs}ms`
                          : traceRow.status}
                      </span>
                    )}
                  </div>
                  <dd className="mt-1 break-all font-mono text-xs text-foreground">
                    {val || (isOptionalEmpty ? "— (optional)" : "Missing")}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>
      )}

      {/* Section Totals Strip */}
      {result.ok && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ALL_SUBJECTS.map((subject) => {
            const stat = sectionTotals.get(subject);
            const expected = expectedSectionCounts?.[subject];
            return (
              <Card key={subject} className="p-3">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {subject}
                  </span>
                  {expected ? (
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      /{expected}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  {stat?.total ?? 0} Qs
                </p>
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {stat?.right ?? 0}R · {stat?.wrong ?? 0}W ·{" "}
                  {stat?.unattempted ?? 0}U
                </p>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selector Waterfall Trace */}
      {result.trace && result.trace.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-surface-muted/40 px-4 py-2.5">
            <h3 className="text-xs font-semibold">
              Selector-Chain Waterfall Trace
            </h3>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              Total parse: {result.durationMs ?? 0} ms
            </span>
          </div>
          <div className="divide-y divide-border/70">
            {result.trace.map((row) => {
              const barPct = Math.min(
                100,
                Math.max(4, (row.durationMs / maxTraceMs) * 100),
              );
              return (
                <div
                  key={row.field}
                  className="grid grid-cols-[minmax(0,1.2fr)_110px_70px_minmax(0,1fr)] items-center gap-2 px-4 py-2 text-[11px]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {row.status === "MATCHED" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : row.status === "OPTIONAL_EMPTY" ? (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    )}
                    <span className="truncate font-mono font-medium">
                      {row.field}
                    </span>
                  </div>

                  <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    {row.matchedIndex !== null
                      ? `Fallback ${row.matchedIndex + 1}/${row.selectorCount} (${row.matchedType?.toUpperCase()})`
                      : `Missed (0/${row.selectorCount})`}
                  </span>

                  <span className="text-right font-mono text-[10px] text-muted-foreground tabular-nums">
                    {row.matchCount} hit{row.matchCount === 1 ? "" : "s"}
                  </span>

                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          row.status === "MATCHED"
                            ? "bg-emerald-500"
                            : row.status === "OPTIONAL_EMPTY"
                              ? "bg-slate-400"
                              : "bg-rose-500",
                        )}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <span className="w-12 shrink-0 text-right font-mono text-[10px] tabular-nums">
                      {row.durationMs}ms
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Virtualized Question List with Raw vs Normalized Options */}
      {result.ok && questions.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-surface-muted/40 px-4 py-2.5">
            <h3 className="text-xs font-semibold">
              Parsed Questions — Raw vs. Normalized Options ({questions.length})
            </h3>
            <span className="text-[10px] text-muted-foreground">
              Virtualized via @tanstack/react-virtual
            </span>
          </div>
          <section
            ref={scrollRef}
            className="h-96 overflow-y-auto px-3 py-2 [scrollbar-gutter:stable]"
            aria-label="Parsed questions raw vs normalized options"
          >
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                position: "relative",
                width: "100%",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const q = questions[vRow.index];
                if (!q) return null;
                return (
                  <div
                    key={q.questionId}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="pb-2"
                  >
                    <div className="flex h-full flex-col justify-between rounded-lg border border-border bg-background px-3 py-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">
                            Q.{q.questionId}
                          </span>
                          <Badge variant="neutral" className="text-[10px]">
                            {q.normalizedSubject}
                          </Badge>
                          <Badge
                            variant={
                              q.status === "RIGHT"
                                ? "safe"
                                : q.status === "WRONG"
                                  ? "reach"
                                  : q.status === "BONUS"
                                    ? "info"
                                    : "neutral"
                            }
                            className="text-[10px]"
                          >
                            {q.status}
                          </Badge>
                        </div>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          Chosen: {q.chosenOption || "—"} · Key:{" "}
                          {q.officialKey || "—"}
                        </span>
                      </div>

                      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                        {q.options.length === 0 ? (
                          <span className="text-[10px] text-muted-foreground">
                            No option nodes extracted
                          </span>
                        ) : (
                          q.options.map((opt) => (
                            <div
                              key={`${q.questionId}-${opt.index}`}
                              className="shrink-0 rounded border border-border/80 bg-surface-muted/40 px-2 py-0.5 font-mono text-[10px]"
                              title={`Canonical key: ${opt.canonicalOptionKey}`}
                            >
                              <span className="text-muted-foreground">
                                {opt.index}:
                              </span>{" "}
                              {opt.rawText || "—"}{" "}
                              <span className="text-muted-foreground">→</span>{" "}
                              <span className="font-semibold text-foreground">
                                {opt.normalizedText || "—"}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </Card>
      )}
    </div>
  );
}
