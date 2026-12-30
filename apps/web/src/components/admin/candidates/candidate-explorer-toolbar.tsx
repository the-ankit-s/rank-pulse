"use client";

import {
  CANDIDATE_SORT_OPTIONS,
  type CandidateSort,
  GENDERS,
  HORIZONTAL_CATEGORIES,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type RegionType,
  RRB_ZONES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import {
  Download,
  Filter,
  Loader2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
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
import { cn } from "@/lib/utils";
import { formatShiftParts } from "./candidate-labels";

export interface CandidateFilterState {
  q: string;
  shiftKey: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string;
  paperLanguage: string;
  status: string;
  claimStatus: string;
  sourceType: string;
  minRawScore: string;
  maxRawScore: string;
  hasFinalDiff: string;
  sort: CandidateSort;
}

const SORT_LABELS: Record<CandidateSort, string> = {
  newest: "Newest Submitted",
  raw_desc: "Raw Score (High → Low)",
  raw_asc: "Raw Score (Low → High)",
  normalized_desc: "Normalized Score (High → Low)",
  accuracy_asc: "Accuracy (Low → High)",
};

export interface CandidateExplorerToolbarProps {
  searchInput: string;
  onSearchInputChange: (val: string) => void;
  filters: CandidateFilterState;
  onFilterChange: (patch: Partial<CandidateFilterState>) => void;
  onClearAll: () => void;
  shifts: string[];
  regionType: RegionType;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  canExport: boolean;
  exporting: boolean;
  onExportCsv: () => void;
  totalMatched: number;
  allVisibleSelected: boolean;
  visibleCount: number;
  onToggleSelectAllVisible: () => void;
}

export function CandidateExplorerToolbar({
  searchInput,
  onSearchInputChange,
  filters,
  onFilterChange,
  onClearAll,
  shifts,
  regionType,
  filtersOpen,
  onToggleFilters,
  canExport,
  exporting,
  onExportCsv,
  totalMatched,
  allVisibleSelected,
  visibleCount,
  onToggleSelectAllVisible,
}: CandidateExplorerToolbarProps) {
  const regionOptions =
    regionType === "RRB_ZONES_21"
      ? RRB_ZONES.map((z) => ({ code: z.code, label: `RRB ${z.label}` }))
      : INDIAN_STATES_UTS.map((s) => ({ code: s.code, label: s.label }));

  const activeFacetCount = [
    filters.shiftKey,
    filters.verticalCategory,
    filters.horizontalCategory,
    filters.gender,
    filters.regionCode,
    filters.paperLanguage,
    filters.status,
    filters.claimStatus,
    filters.sourceType,
    filters.minRawScore,
    filters.maxRawScore,
    filters.hasFinalDiff,
  ].filter((v) => v && v.length > 0).length;

  return (
    <Card className="sticky top-[3.5rem] z-10 space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Search roll number, name, venue, or ID..."
            className="h-8 pl-8 pr-7 text-xs"
            aria-label="Search candidates"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onSearchInputChange("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Select
          value={filters.sort}
          onValueChange={(v) => onFilterChange({ sort: v as CandidateSort })}
        >
          <SelectTrigger
            className="h-8 w-52 text-xs"
            aria-label="Sort candidates"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CANDIDATE_SORT_OPTIONS.map((opt) => (
              <SelectItem key={opt} value={opt}>
                {SORT_LABELS[opt]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          size="sm"
          variant={filtersOpen || activeFacetCount > 0 ? "default" : "outline"}
          onClick={onToggleFilters}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
          {activeFacetCount > 0 && (
            <span className="ml-0.5 rounded-full bg-accent-foreground/20 px-1.5 text-[10px] font-semibold tabular-nums">
              {activeFacetCount}
            </span>
          )}
        </Button>

        {canExport && (
          <Button
            size="sm"
            variant="outline"
            disabled={exporting || totalMatched === 0}
            onClick={onExportCsv}
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Export CSV
          </Button>
        )}
      </div>

      {/* 1-Click Quick-Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            {
              key: "all",
              label: "All",
              active:
                !filters.status &&
                !filters.claimStatus &&
                !filters.sourceType &&
                !filters.hasFinalDiff,
              onClick: () =>
                onFilterChange({
                  status: "",
                  claimStatus: "",
                  sourceType: "",
                  hasFinalDiff: "",
                }),
            },
            {
              key: "active",
              label: "Active",
              active: filters.status === "ACTIVE",
              onClick: () =>
                onFilterChange({
                  status: filters.status === "ACTIVE" ? "" : "ACTIVE",
                }),
            },
            {
              key: "partial",
              label: "Partial",
              active: filters.status === "PARTIAL",
              onClick: () =>
                onFilterChange({
                  status: filters.status === "PARTIAL" ? "" : "PARTIAL",
                }),
            },
            {
              key: "quarantined",
              label: "Quarantined",
              active: filters.status === "QUARANTINED",
              onClick: () =>
                onFilterChange({
                  status: filters.status === "QUARANTINED" ? "" : "QUARANTINED",
                }),
            },
            {
              key: "diff",
              label: "Final Key Diff",
              active: filters.hasFinalDiff === "true",
              onClick: () =>
                onFilterChange({
                  hasFinalDiff: filters.hasFinalDiff === "true" ? "" : "true",
                }),
            },
            {
              key: "html",
              label: "HTML Fallback",
              active: filters.sourceType === "HTML_UPLOAD",
              onClick: () =>
                onFilterChange({
                  sourceType:
                    filters.sourceType === "HTML_UPLOAD" ? "" : "HTML_UPLOAD",
                }),
            },
            {
              key: "claimed",
              label: "Claimed",
              active: filters.claimStatus === "CLAIMED",
              onClick: () =>
                onFilterChange({
                  claimStatus:
                    filters.claimStatus === "CLAIMED" ? "" : "CLAIMED",
                }),
            },
            {
              key: "unclaimed",
              label: "Unclaimed",
              active: filters.claimStatus === "UNCLAIMED",
              onClick: () =>
                onFilterChange({
                  claimStatus:
                    filters.claimStatus === "UNCLAIMED" ? "" : "UNCLAIMED",
                }),
            },
          ] as const
        ).map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={chip.onClick}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
              chip.active
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {filtersOpen && (
        <div className="grid grid-cols-2 gap-2.5 border-t border-border/60 pt-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Shift
            </Label>
            <Select
              value={filters.shiftKey || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ shiftKey: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="All shifts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Shifts</SelectItem>
                {shifts.map((s) => {
                  const parts = formatShiftParts(s);
                  return (
                    <SelectItem key={s} value={s}>
                      {parts.time
                        ? `${parts.date} · ${parts.time}`
                        : parts.date}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Category
            </Label>
            <Select
              value={filters.verticalCategory || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ verticalCategory: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Categories</SelectItem>
                {VERTICAL_CATEGORIES.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Horizontal
            </Label>
            <Select
              value={filters.horizontalCategory || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ horizontalCategory: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Tags</SelectItem>
                {HORIZONTAL_CATEGORIES.map((h) => (
                  <SelectItem key={h} value={h}>
                    {h}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Gender
            </Label>
            <Select
              value={filters.gender || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ gender: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Genders</SelectItem>
                {GENDERS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              {regionType === "RRB_ZONES_21" ? "RRB Zone" : "State / UT"}
            </Label>
            <Select
              value={filters.regionCode || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ regionCode: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Regions</SelectItem>
                {regionOptions.map((r) => (
                  <SelectItem key={r.code} value={r.code}>
                    {r.code} · {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Language
            </Label>
            <Select
              value={filters.paperLanguage || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ paperLanguage: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Languages</SelectItem>
                {PAPER_LANGUAGES.map((l) => (
                  <SelectItem key={l.code} value={l.code}>
                    {l.code} · {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Status
            </Label>
            <Select
              value={filters.status || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ status: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Statuses</SelectItem>
                <SelectItem value="ACTIVE">Active Only</SelectItem>
                <SelectItem value="PARTIAL">Partial (In-Flight)</SelectItem>
                <SelectItem value="QUARANTINED">Quarantined Only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Source
            </Label>
            <Select
              value={filters.sourceType || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ sourceType: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">All Sources</SelectItem>
                <SelectItem value="URL">Portal URL</SelectItem>
                <SelectItem value="HTML_UPLOAD">HTML Upload</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Min Raw Score
            </Label>
            <Input
              className="h-8 font-mono text-xs tabular-nums"
              placeholder="e.g. 50"
              value={filters.minRawScore}
              onChange={(e) => onFilterChange({ minRawScore: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Max Raw Score
            </Label>
            <Input
              className="h-8 font-mono text-xs tabular-nums"
              placeholder="e.g. 180"
              value={filters.maxRawScore}
              onChange={(e) => onFilterChange({ maxRawScore: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground uppercase">
              Final Key Diff
            </Label>
            <Select
              value={filters.hasFinalDiff || "__ALL__"}
              onValueChange={(v) =>
                onFilterChange({ hasFinalDiff: v === "__ALL__" ? "" : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__ALL__">Any</SelectItem>
                <SelectItem value="true">Has Final Diff</SelectItem>
                <SelectItem value="false">No Diff Yet</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-end">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-full text-xs"
              onClick={onClearAll}
            >
              <X className="h-3.5 w-3.5" />
              Reset Filters
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
        <label className="inline-flex cursor-pointer items-center gap-2 select-none">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            disabled={visibleCount === 0}
            onChange={onToggleSelectAllVisible}
            className="h-3.5 w-3.5 rounded border-border accent-accent"
          />
          <span>
            {allVisibleSelected && visibleCount > 0
              ? `All ${visibleCount} on page selected`
              : "Select page"}
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          {filters.shiftKey && (
            <button
              type="button"
              onClick={() => onFilterChange({ shiftKey: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              Shift: {formatShiftParts(filters.shiftKey).date}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {filters.verticalCategory && (
            <button
              type="button"
              onClick={() => onFilterChange({ verticalCategory: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              {filters.verticalCategory}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {filters.horizontalCategory && (
            <button
              type="button"
              onClick={() => onFilterChange({ horizontalCategory: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              {filters.horizontalCategory}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {filters.gender && (
            <button
              type="button"
              onClick={() => onFilterChange({ gender: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              {filters.gender}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {filters.regionCode && (
            <button
              type="button"
              onClick={() => onFilterChange({ regionCode: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              {filters.regionCode}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {filters.paperLanguage && (
            <button
              type="button"
              onClick={() => onFilterChange({ paperLanguage: "" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              {filters.paperLanguage}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {(filters.minRawScore || filters.maxRawScore) && (
            <button
              type="button"
              onClick={() =>
                onFilterChange({ minRawScore: "", maxRawScore: "" })
              }
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-text hover:bg-accent-border/40"
            >
              Score: {filters.minRawScore || "min"}–
              {filters.maxRawScore || "max"}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
          {activeFacetCount > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:underline"
            >
              Reset all
            </button>
          )}
          {activeFacetCount === 0 && (
            <Badge variant="neutral" className={cn("text-[10px]")}>
              <Filter className="h-2.5 w-2.5" />
              No active filters
            </Badge>
          )}
        </div>
      </div>
    </Card>
  );
}
