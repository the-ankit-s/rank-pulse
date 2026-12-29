"use client";

import type { LatestExamExtraTable } from "@repo/shared";
import { ChevronDown, ChevronUp, Clock, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const COLLAPSE_THRESHOLD = 10;
const DEFAULT_VISIBLE = 8;
const PLACEHOLDER_RE = /^(?:soon|tba|coming\s*soon|pending|n\/?a|-|—|\?)$/i;

function isAllPlaceholderBreakdown(table: LatestExamExtraTable): boolean {
  if (table.rows.length === 0) return true;
  return table.rows.every((row) => {
    // Check middle columns (skip post name at index 0 and total at last index).
    const middle = row.length >= 3 ? row.slice(1, -1) : row.slice(1);
    return (
      middle.length > 0 &&
      middle.every((cell) => PLACEHOLDER_RE.test(cell.trim()))
    );
  });
}

function cleanHeading(heading: string): string {
  return heading
    .replace(/\s*details\s*$/i, "")
    .replace(/\bwise\b/i, "Wise")
    .trim();
}

export function LatestExamBreakdownTable({
  table,
}: {
  table: LatestExamExtraTable;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const placeholderOnly = isAllPlaceholderBreakdown(table);
  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return table.rows;
    return table.rows.filter((cells) =>
      cells.some((c) => c.toLowerCase().includes(q)),
    );
  }, [query, table.rows]);

  const canCollapse = !query.trim() && filteredRows.length > COLLAPSE_THRESHOLD;
  const visibleRows =
    canCollapse && !expanded
      ? filteredRows.slice(0, DEFAULT_VISIBLE)
      : filteredRows;

  const keyedRows = useMemo(() => {
    const rowCounts = new Map<string, number>();
    return visibleRows.map((cells) => {
      const sig = cells.join("|");
      const occ = (rowCounts.get(sig) ?? 0) + 1;
      rowCounts.set(sig, occ);
      const cellCounts = new Map<string, number>();
      const keyedCells = cells.map((val, cIdx) => {
        const hdr = table.headers[cIdx] ?? `col${cIdx}`;
        const cSig = `${hdr}::${val}`;
        const cOcc = (cellCounts.get(cSig) ?? 0) + 1;
        cellCounts.set(cSig, cOcc);
        return {
          key: `${sig}::occ${occ}::${cSig}::occ${cOcc}`,
          val,
          isFirst: cIdx === 0,
          isLast: cIdx === cells.length - 1,
          isNumeric: cIdx > 0 && /^\d[\d,]*$/.test(val.trim()),
        };
      });
      return { key: `${sig}::occ${occ}`, cells: keyedCells };
    });
  }, [visibleRows, table.headers]);

  const headingLabel = cleanHeading(table.heading);

  if (placeholderOnly) {
    const totalCol = table.rows[0]?.at(-1)?.trim();
    return (
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground">{headingLabel}</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-info-border/70 bg-info-soft px-2.5 py-0.5 text-[11px] font-medium text-info-foreground">
            <Clock className="h-3 w-3" />
            Pending official split
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          The detailed category or zone-wise breakup has not been published yet
          {totalCol && /^\d[\d,]*$/.test(totalCol) ? (
            <>
              {" "}
              — total announced vacancies remain{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {Number.parseInt(totalCol.replace(/,/g, ""), 10).toLocaleString(
                  "en-IN",
                )}
              </strong>{" "}
              posts.
            </>
          ) : (
            ". Check back once the board releases the full notice."
          )}
        </p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-sm font-bold text-foreground">{headingLabel}</h2>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {filteredRows.length}{" "}
            {filteredRows.length === 1 ? "entry" : "entries"}
          </p>
        </div>

        {table.rows.length > 6 && (
          <div className="relative w-full sm:w-56 print:hidden">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={`Filter ${headingLabel}`}
              placeholder="Search state, city, post..."
              className="h-8 rounded-lg pl-8 text-xs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="overflow-x-auto border-t border-border/70">
        <table className="w-full text-left text-xs sm:text-[13px]">
          <thead className="bg-surface-muted/45 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
            <tr>
              {table.headers.map((h, idx) => (
                <th
                  key={h}
                  className={cn(
                    "px-5 py-2.5 sm:px-6",
                    idx === table.headers.length - 1 && "text-right",
                  )}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {keyedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(table.headers.length, 1)}
                  className="px-5 py-6 text-center text-xs text-muted-foreground"
                >
                  No rows match &ldquo;{query}&rdquo;.
                </td>
              </tr>
            ) : (
              keyedRows.map((row) => (
                <tr
                  key={row.key}
                  className="transition-colors hover:bg-surface-muted/30"
                >
                  {row.cells.map((cell) => (
                    <td
                      key={cell.key}
                      className={cn(
                        "px-5 py-2.5 sm:px-6",
                        cell.isFirst
                          ? "font-medium text-foreground"
                          : "text-muted-foreground",
                        cell.isNumeric && "font-mono tabular-nums",
                        cell.isLast &&
                          "text-right font-mono font-bold text-foreground tabular-nums",
                      )}
                    >
                      {cell.val || "—"}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {canCollapse && (
        <div className="flex justify-center border-t border-border/60 bg-background/40 px-4 py-2 print:hidden">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-[11px] font-semibold text-accent-text"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Show fewer
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Show all {filteredRows.length} rows
              </>
            )}
          </Button>
        </div>
      )}
    </section>
  );
}
