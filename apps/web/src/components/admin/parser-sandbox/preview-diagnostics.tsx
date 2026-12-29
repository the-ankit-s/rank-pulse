"use client";

import type { NormalizedSubject } from "@repo/shared";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  XCircle,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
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

type QuestionFilter =
  "ALL" | "RIGHT" | "WRONG" | "UNATTEMPTED" | NormalizedSubject;

const FILTER_OPTIONS: { id: QuestionFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "RIGHT", label: "Right" },
  { id: "WRONG", label: "Wrong" },
  { id: "UNATTEMPTED", label: "Unattempted" },
  { id: "Subject-1", label: "S1" },
  { id: "Subject-2", label: "S2" },
  { id: "Subject-3", label: "S3" },
  { id: "Subject-4", label: "S4" },
];

function computeAccuracyLabel(right: number, wrong: number): string {
  const attempted = right + wrong;
  if (attempted <= 0) return "—";
  // Exact scaled BigInt ROUND_HALF_UP to 1 decimal place (no IEEE-754 drift).
  const scaledTenths =
    (BigInt(right) * 1000n + BigInt(attempted) / 2n) / BigInt(attempted);
  const whole = scaledTenths / 10n;
  const frac = scaledTenths % 10n;
  return `${whole.toString()}.${frac.toString()}%`;
}

export function PreviewDiagnostics({
  result,
  expectedSectionCounts,
}: {
  result: ParserSandboxResult | null;
  expectedSectionCounts?: Partial<Record<NormalizedSubject, number>>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<QuestionFilter>("ALL");
  const [traceExpanded, setTraceExpanded] = useState<boolean | null>(null);

  const questions = result?.sampleQuestions ?? [];

  const totals = useMemo(() => {
    let right = 0;
    let wrong = 0;
    let unattempted = 0;
    const bySubject = new Map<
      NormalizedSubject,
      { total: number; right: number; wrong: number; unattempted: number }
    >();
    for (const s of ALL_SUBJECTS) {
      bySubject.set(s, { total: 0, right: 0, wrong: 0, unattempted: 0 });
    }
    for (const q of questions) {
      if (q.status === "RIGHT") right += 1;
      else if (q.status === "WRONG") wrong += 1;
      else if (q.status === "UNATTEMPTED") unattempted += 1;
      const bucket = bySubject.get(q.normalizedSubject);
      if (!bucket) continue;
      bucket.total += 1;
      if (q.status === "RIGHT") bucket.right += 1;
      else if (q.status === "WRONG") bucket.wrong += 1;
      else if (q.status === "UNATTEMPTED") bucket.unattempted += 1;
    }
    return { right, wrong, unattempted, bySubject };
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    if (filter === "ALL") return questions;
    if (filter === "RIGHT" || filter === "WRONG" || filter === "UNATTEMPTED") {
      return questions.filter((q) => q.status === filter);
    }
    return questions.filter((q) => q.normalizedSubject === filter);
  }, [questions, filter]);

  const rowVirtualizer = useVirtualizer({
    count: filteredQuestions.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 82,
    overscan: 6,
  });

  const traceSummary = useMemo(() => {
    const trace = result?.trace ?? [];
    let matched = 0;
    let optional = 0;
    let failed = 0;
    let maxMs = 0.1;
    for (const t of trace) {
      if (t.status === "MATCHED") matched += 1;
      else if (t.status === "OPTIONAL_EMPTY") optional += 1;
      else failed += 1;
      if (t.durationMs > maxMs) maxMs = t.durationMs;
    }
    return { total: trace.length, matched, optional, failed, maxMs };
  }, [result?.trace]);

  const isTraceOpen = traceExpanded ?? (!result?.ok || traceSummary.failed > 0);

  if (!result) {
    return (
      <Card className="flex min-h-[26rem] flex-col items-center justify-center p-8 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-muted-foreground">
          <Clock className="h-6 w-6" />
        </span>
        <h3 className="mt-3 text-sm font-semibold">No Preview Results Yet</h3>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">
          Load a sample response sheet above and press{" "}
          <span className="font-semibold text-foreground">
            Run Preview (Ctrl+Enter)
          </span>{" "}
          to verify all 7 unstripped candidate fields, subject progress,
          selector trace, and filterable questions.
        </p>
      </Card>
    );
  }

  const isPartialMetadata = result.code === "INCOMPLETE_PART_METADATA";
  const hasQuestions = questions.length > 0;
  const canShowQuestions = result.ok || isPartialMetadata;

  return (
    <div className="space-y-3">
      {/* Top KPI Summary Strip */}
      <Card className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              result.ok ? "safe" : isPartialMetadata ? "warning" : "reach"
            }
          >
            {result.ok
              ? "Parsed OK"
              : isPartialMetadata
                ? "Partial Part (Metadata Blank)"
                : "Parse Failed"}
          </Badge>
          <span className="font-semibold tabular-nums">
            {result.questionCount ?? questions.length} Qs
          </span>
          <span className="text-muted-foreground tabular-nums">
            <span className="font-semibold text-success-foreground">
              {totals.right}R
            </span>{" "}
            ·{" "}
            <span className="font-semibold text-danger-foreground">
              {totals.wrong}W
            </span>{" "}
            · {totals.unattempted}U
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] tabular-nums">
          <span>
            Acc:{" "}
            <strong className="text-foreground">
              {computeAccuracyLabel(totals.right, totals.wrong)}
            </strong>
          </span>
          {result.durationMs !== undefined && (
            <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
              <Clock className="h-3 w-3" />
              {result.durationMs} ms
            </span>
          )}
        </div>
      </Card>

      {/* Partial Eduquity PART-A Notice vs Hard Failure Callout */}
      {!result.ok && isPartialMetadata && (
        <Card className="border-warning-border bg-warning-soft p-3 text-xs text-warning-foreground">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-1">
              <p className="font-semibold">
                Questions Parsed, Candidate Metadata Blank on This Page
              </p>
              <p className="text-[11px] leading-relaxed">{result.error}</p>
              {result.watermarkRollHint && (
                <p className="font-mono text-[10px] text-warning-foreground">
                  Watermark roll detected: {result.watermarkRollHint}
                </p>
              )}
            </div>
          </div>
        </Card>
      )}
      {!result.ok && !isPartialMetadata && (
        <Card className="border-danger-border bg-danger-soft p-3 text-xs text-danger-foreground">
          <div className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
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
        <Card className="border-warning-border bg-warning-soft p-3 text-xs text-warning-foreground">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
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

      {/* 7-Field Unstripped Metadata Grid (no duplicate timings inside each card) */}
      {result.ok && result.metadata && (
        <Card className="p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold">
              Unstripped Student Metadata (7 Fields)
            </h2>
            <span className="text-[10px] text-muted-foreground">
              Full private retention
            </span>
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
                    "rounded-md border px-2.5 py-2",
                    val
                      ? "border-success-border/80 bg-success-soft"
                      : isOptionalEmpty
                        ? "border-border bg-surface-muted/30"
                        : "border-danger-border bg-danger-soft",
                    key === "examSubject" && "sm:col-span-2",
                  )}
                >
                  <dt className="flex items-center justify-between gap-2 text-[10px] font-medium text-muted-foreground uppercase">
                    <span>{label}</span>
                    {val ? (
                      <CheckCircle2 className="h-3 w-3 text-success" />
                    ) : isOptionalEmpty ? (
                      <span className="font-mono text-[9px] normal-case">
                        optional
                      </span>
                    ) : (
                      <XCircle className="h-3 w-3 text-danger" />
                    )}
                  </dt>
                  <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                    {val || (isOptionalEmpty ? "—" : "Missing")}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>
      )}

      {/* Subject-1..4 Cards with Progress Bars */}
      {canShowQuestions && hasQuestions && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ALL_SUBJECTS.map((subject) => {
            const stat = totals.bySubject.get(subject);
            const count = stat?.total ?? 0;
            const expected = expectedSectionCounts?.[subject] ?? 0;
            const pct =
              expected > 0
                ? Math.min(100, Math.round((count / expected) * 100))
                : count > 0
                  ? 100
                  : 0;
            return (
              <Card key={subject} className="space-y-1.5 p-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {subject}
                  </span>
                  {expected > 0 && (
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {count}/{expected}
                    </span>
                  )}
                </div>
                <p className="text-base font-bold tabular-nums">{count} Qs</p>
                <div className="h-1 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      count === 0
                        ? "bg-border"
                        : expected > 0 && count !== expected
                          ? "bg-warning"
                          : "bg-success",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {stat?.right ?? 0}R · {stat?.wrong ?? 0}W ·{" "}
                  {stat?.unattempted ?? 0}U
                </p>
              </Card>
            );
          })}
        </div>
      )}

      {/* Collapsible Selector Waterfall Trace */}
      {result.trace && result.trace.length > 0 && (
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setTraceExpanded(!isTraceOpen)}
            aria-expanded={isTraceOpen}
            className="flex w-full items-center justify-between gap-2 bg-surface-muted/40 px-3.5 py-2 text-left text-xs hover:bg-surface-muted/70"
          >
            <span className="flex items-center gap-1.5 font-semibold">
              {isTraceOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              )}
              Selector Trace
              <span className="font-normal text-muted-foreground tabular-nums">
                ({traceSummary.matched}/{traceSummary.total} matched
                {traceSummary.optional > 0
                  ? ` · ${traceSummary.optional} opt`
                  : ""}
                {traceSummary.failed > 0
                  ? ` · ${traceSummary.failed} failed`
                  : ""}
                )
              </span>
            </span>
            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {result.durationMs ?? 0} ms
            </span>
          </button>

          {isTraceOpen && (
            <div className="divide-y divide-border/70 border-t border-border">
              {result.trace.map((row) => {
                const barPct = Math.min(
                  100,
                  Math.max(4, (row.durationMs / traceSummary.maxMs) * 100),
                );
                return (
                  <div
                    key={row.field}
                    className="grid grid-cols-[minmax(0,1.2fr)_105px_58px_minmax(0,1fr)] items-center gap-2 px-3.5 py-1.5 text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      {row.status === "MATCHED" ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-success" />
                      ) : row.status === "OPTIONAL_EMPTY" ? (
                        <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                      ) : (
                        <XCircle className="h-3 w-3 shrink-0 text-danger" />
                      )}
                      <span className="truncate font-mono font-medium">
                        {row.field}
                      </span>
                    </div>

                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {row.matchedIndex !== null
                        ? `#${row.matchedIndex + 1}/${row.selectorCount} ${(row.matchedType ?? "").toUpperCase()}`
                        : `0/${row.selectorCount}`}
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
                              ? "bg-success"
                              : row.status === "OPTIONAL_EMPTY"
                                ? "bg-muted-foreground/50"
                                : "bg-danger",
                          )}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <span className="w-11 shrink-0 text-right font-mono text-[10px] tabular-nums">
                        {row.durationMs}ms
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Filterable Virtualized Question List */}
      {canShowQuestions && hasQuestions && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/40 px-3.5 py-2">
            <h3 className="text-xs font-semibold tabular-nums">
              Questions ({filteredQuestions.length}/{questions.length})
            </h3>
            <div className="flex flex-wrap gap-1">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setFilter(opt.id);
                    scrollRef.current?.scrollTo({ top: 0 });
                  }}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                    filter === opt.id
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredQuestions.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No questions match filter{" "}
              <span className="font-semibold text-foreground">{filter}</span>.
            </div>
          ) : (
            <section
              ref={scrollRef}
              className="h-80 overflow-y-auto px-3 py-2 [scrollbar-gutter:stable]"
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
                  const q = filteredQuestions[vRow.index];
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
                      className="pb-1.5"
                    >
                      <div className="flex h-full flex-col justify-between rounded-lg border border-border bg-background px-3 py-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold">
                              Q.{q.questionId}
                            </span>
                            <Badge variant="neutral" className="text-[9px]">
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
                              className="text-[9px]"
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
                              <ActionTooltip
                                key={`${q.questionId}-${opt.index}`}
                                content={`Canonical key: ${opt.canonicalOptionKey}`}
                              >
                                <div className="shrink-0 rounded border border-border/80 bg-surface-muted/40 px-2 py-0.5 font-mono text-[10px]">
                                  <span className="text-muted-foreground">
                                    {opt.index}:
                                  </span>{" "}
                                  {opt.rawText || "—"}{" "}
                                  <span className="text-muted-foreground">
                                    →
                                  </span>{" "}
                                  <span className="font-semibold text-foreground">
                                    {opt.normalizedText || "—"}
                                  </span>
                                </div>
                              </ActionTooltip>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </Card>
      )}
    </div>
  );
}
