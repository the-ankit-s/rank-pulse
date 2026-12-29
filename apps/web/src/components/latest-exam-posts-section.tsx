"use client";

import { formatPostCount, type LatestExamVacancyRow } from "@repo/shared";
import { LayoutGrid, List, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function inferRowQualificationLabel(
  postName: string,
  eligibility: string[],
): string | null {
  const hay = `${postName} ${eligibility.join(" ")}`.toLowerCase();
  if (
    /m\.?e\.?|m\.?tech|master|m\.?a\.?\s|m\.?sc|mba|mca|post\s*grad/.test(hay)
  ) {
    return "Post Grad";
  }
  if (/b\.?e\.?\s|b\.?tech|engineering/.test(hay)) return "B.Tech / BE";
  if (/b\.?ed|lt\s+training|\bpgt\b|\btgt\b|teacher/.test(hay)) {
    return "Graduate + B.Ed";
  }
  if (/bachelor|graduat|bca|b\.?sc|b\.?com/.test(hay)) return "Graduate";
  if (/diploma|polytechnic/.test(hay)) return "Diploma";
  if (/intermediate|12th|10\+2/.test(hay)) return "12th Pass";
  if (/\biti\b/.test(hay)) return "10th / ITI";
  if (/10th|matric|high\s*school/.test(hay)) return "10th Pass";
  if (/8th/.test(hay)) return "8th Pass";
  return null;
}

function splitEligibilityBullets(bullets: string[]): {
  academic: string[];
  physical: { male: string[]; female: string[] } | null;
} {
  const academic: string[] = [];
  const male: string[] = [];
  const female: string[] = [];
  let section: "academic" | "male" | "female" = "academic";

  for (const raw of bullets) {
    const line = raw.trim();
    if (!line) continue;
    if (/^physical\s+eligibility\s*:?$/i.test(line)) continue;
    if (/^male\s*:/i.test(line)) {
      section = "male";
      male.push(line.replace(/^male\s*:\s*/i, ""));
      continue;
    }
    if (/^female\s*:/i.test(line)) {
      section = "female";
      female.push(line.replace(/^female\s*:\s*/i, ""));
      continue;
    }
    if (/^only\s+for\s+one\s+chance$/i.test(line)) {
      if (section === "male" && male.length > 0) {
        male.push("Single attempt only");
      } else if (section === "female" && female.length > 0) {
        female.push("Single attempt only");
      }
      continue;
    }
    if (section === "male") male.push(line);
    else if (section === "female") female.push(line);
    else academic.push(line);
  }

  return {
    academic,
    physical: male.length > 0 || female.length > 0 ? { male, female } : null,
  };
}

export function LatestExamPostsSection({
  rows,
}: {
  rows: LatestExamVacancyRow[];
}) {
  const prefersReducedMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.postName.toLowerCase().includes(q) ||
        r.eligibility.some((e) => e.toLowerCase().includes(q)),
    );
  }, [query, rows]);

  if (rows.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-sm font-bold text-foreground">
            Posts &amp; Eligibility
          </h2>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {rows.length} {rows.length === 1 ? "post group" : "post groups"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {rows.length > 5 && (
            <div className="relative w-44 sm:w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Filter posts"
                placeholder="Filter posts..."
                className="h-8 rounded-lg pl-8 text-xs"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}

          {rows.length > 1 && (
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              {(["table", "cards"] as const).map((mode) => {
                const active = viewMode === mode;
                const Icon = mode === "table" ? List : LayoutGrid;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(mode)}
                    className={cn(
                      "relative inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors",
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="posts-view-mode-pill"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 450, damping: 32 }
                        }
                        className="absolute inset-0 rounded-md bg-surface shadow-2xs"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">
                      {mode === "table" ? "Table" : "Cards"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="border-t border-border/70 px-5 py-6 text-center text-xs text-muted-foreground">
          No posts match &ldquo;{query}&rdquo;.
        </p>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          {viewMode === "table" ? (
            <motion.div
              key="table"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-x-auto border-t border-border/70"
            >
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="bg-surface-muted/45 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th className="px-5 py-2.5 sm:px-6">Post Name</th>
                    <th className="px-3 py-2.5 text-right">Posts</th>
                    <th className="min-w-[190px] px-5 py-2.5 sm:px-6">
                      Eligibility
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filtered.map((row) => {
                    const split = splitEligibilityBullets(row.eligibility);
                    const qualLabel = inferRowQualificationLabel(
                      row.postName,
                      row.eligibility,
                    );
                    return (
                      <tr
                        key={`${row.postName}::${row.totalPost}`}
                        className="align-top transition-colors hover:bg-surface-muted/25"
                      >
                        <td className="px-5 py-3 sm:px-6">
                          <p className="font-semibold text-foreground">
                            {row.postName}
                          </p>
                          {qualLabel && (
                            <Badge
                              variant="neutral"
                              className="mt-1 px-2 py-0 text-[10px]"
                            >
                              {qualLabel}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold whitespace-nowrap text-foreground tabular-nums">
                          {formatPostCount(row.totalPost)}
                        </td>
                        <td className="px-5 py-3 text-muted-foreground sm:px-6">
                          {split.academic.length === 0 && !split.physical ? (
                            <span className="italic opacity-75">
                              See official notification
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {split.academic.map((line) => (
                                <p key={line} className="leading-relaxed">
                                  {line}
                                </p>
                              ))}
                              {split.physical && (
                                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                                  {split.physical.male.length > 0 && (
                                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-foreground/85">
                                      <strong>Male PET:</strong>{" "}
                                      {split.physical.male.join(" · ")}
                                    </span>
                                  )}
                                  {split.physical.female.length > 0 && (
                                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-foreground/85">
                                      <strong>Female PET:</strong>{" "}
                                      {split.physical.female.join(" · ")}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </motion.div>
          ) : (
            <motion.div
              key="cards"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="divide-y divide-border/70 border-t border-border/70 px-5 sm:px-6"
            >
              {filtered.map((row) => {
                const split = splitEligibilityBullets(row.eligibility);
                const qualLabel = inferRowQualificationLabel(
                  row.postName,
                  row.eligibility,
                );
                return (
                  <div
                    key={`${row.postName}::${row.totalPost}`}
                    className="space-y-3 py-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[13px] font-bold text-foreground">
                          {row.postName}
                        </h3>
                        {qualLabel && (
                          <Badge variant="neutral" className="text-[10px]">
                            {qualLabel}
                          </Badge>
                        )}
                      </div>
                      <span className="rounded-full border border-border bg-surface-muted/60 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground tabular-nums">
                        {formatPostCount(row.totalPost)}
                      </span>
                    </div>

                    {split.academic.length === 0 && !split.physical ? (
                      <p className="text-xs italic text-muted-foreground">
                        Refer to the official notification for post-specific
                        criteria.
                      </p>
                    ) : (
                      split.academic.length > 0 && (
                        <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                          {split.academic.map((line) => (
                            <li key={line} className="flex items-start gap-2">
                              <span
                                aria-hidden="true"
                                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70"
                              />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      )
                    )}

                    {split.physical && (
                      <div className="grid gap-3 pt-1 sm:grid-cols-2">
                        {split.physical.male.length > 0 && (
                          <div className="rounded-xl border border-border/80 bg-background/60 p-3.5">
                            <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                              Physical · Male
                            </p>
                            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-foreground/90">
                              {split.physical.male.map((m) => (
                                <li key={m}>{m}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {split.physical.female.length > 0 && (
                          <div className="rounded-xl border border-border/80 bg-background/60 p-3.5">
                            <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                              Physical · Female
                            </p>
                            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-foreground/90">
                              {split.physical.female.map((f) => (
                                <li key={f}>{f}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </section>
  );
}
