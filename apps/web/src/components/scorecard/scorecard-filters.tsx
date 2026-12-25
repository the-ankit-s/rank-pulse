"use client";

import {
  GENDERS,
  HORIZONTAL_CATEGORIES,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  RRB_ZONES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ALL_REGION_OPTIONS = [
  ...INDIAN_STATES_UTS.map((s) => ({ code: s.code, label: s.label })),
  ...RRB_ZONES.map((z) => ({ code: z.code, label: `RRB ${z.label}` })),
];

export const scorecardFilterParsers = {
  category: parseAsStringLiteral(VERTICAL_CATEGORIES).withDefault("UR"),
  horizontal: parseAsStringLiteral(HORIZONTAL_CATEGORIES).withDefault("NONE"),
  gender: parseAsStringLiteral(GENDERS).withDefault("NONE"),
  region: parseAsString.withDefault("ALL"),
  language: parseAsString.withDefault("ALL"),
  shift: parseAsString.withDefault("ALL"),
  view: parseAsStringLiteral(["raw", "normalized"] as const).withDefault(
    "normalized",
  ),
};

export function ScorecardFilters({
  availableShifts = [],
}: {
  availableShifts?: string[];
}) {
  const [filters, setFilters] = useQueryStates(scorecardFilterParsers);

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          URL-Synced Filters (shareable via{" "}
          <code className="text-foreground">nuqs</code>)
        </p>
        <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-muted p-0.5">
          {(["raw", "normalized"] as const).map((mode) => (
            <Button
              key={mode}
              size="sm"
              variant={filters.view === mode ? "default" : "ghost"}
              className="h-7 px-2.5 text-xs capitalize"
              onClick={() => void setFilters({ view: mode })}
            >
              {mode}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="space-y-1">
          <Label>Category</Label>
          <Select
            value={filters.category}
            onValueChange={(v) =>
              void setFilters({
                category: v as (typeof VERTICAL_CATEGORIES)[number],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VERTICAL_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Horizontal</Label>
          <Select
            value={filters.horizontal}
            onValueChange={(v) =>
              void setFilters({
                horizontal: v as (typeof HORIZONTAL_CATEGORIES)[number],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HORIZONTAL_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Gender</Label>
          <Select
            value={filters.gender}
            onValueChange={(v) =>
              void setFilters({ gender: v as (typeof GENDERS)[number] })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GENDERS.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>State / RRB Zone</Label>
          <Select
            value={filters.region}
            onValueChange={(v) => void setFilters({ region: v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Regions</SelectItem>
              {ALL_REGION_OPTIONS.map((r) => (
                <SelectItem key={r.code} value={r.code}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Language</Label>
          <Select
            value={filters.language}
            onValueChange={(v) => void setFilters({ language: v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Languages</SelectItem>
              {PAPER_LANGUAGES.map((l) => (
                <SelectItem key={l.code} value={l.code}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Shift</Label>
          <Select
            value={filters.shift}
            onValueChange={(v) => void setFilters({ shift: v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Shifts</SelectItem>
              {availableShifts.map((s) => (
                <SelectItem key={s} value={s}>
                  {s.replace("|", " · ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </Card>
  );
}
