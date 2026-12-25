"use client";

import {
  GENDERS,
  HORIZONTAL_CATEGORIES,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  RRB_ZONES,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EXAM_CYCLE_CONFIGS, type ExamCycleUiConfig } from "@/lib/exam-configs";

export interface CandidateFieldValues {
  examCycleId: string;
  verticalCategory: string;
  horizontalCategory: string;
  gender: string;
  regionCode: string;
  paperLanguage: string;
  password: string;
  extraFields: Record<string, string | boolean>;
}

interface DynamicCandidateFieldsProps {
  config: ExamCycleUiConfig;
  values: CandidateFieldValues;
  onChange: (patch: Partial<CandidateFieldValues>) => void;
  onCycleChange: (cycleId: string) => void;
  onExtraChange: (key: string, value: string | boolean) => void;
}

export function DynamicCandidateFields({
  config,
  values,
  onChange,
  onCycleChange,
  onExtraChange,
}: DynamicCandidateFieldsProps) {
  const regionOptions =
    config.regionType === "RRB_ZONES_21" ? RRB_ZONES : INDIAN_STATES_UTS;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="examCycleId">Exam Cycle</Label>
          <Select value={values.examCycleId} onValueChange={onCycleChange}>
            <SelectTrigger id="examCycleId">
              <SelectValue placeholder="Select exam cycle" />
            </SelectTrigger>
            <SelectContent>
              {EXAM_CYCLE_CONFIGS.map((cycle) => (
                <SelectItem key={cycle.id} value={cycle.id}>
                  {cycle.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="regionCode">
            {config.regionType === "RRB_ZONES_21"
              ? "RRB Zone (21)"
              : "State / UT (36)"}
          </Label>
          <Select
            value={values.regionCode}
            onValueChange={(v) => onChange({ regionCode: v })}
          >
            <SelectTrigger id="regionCode">
              <SelectValue
                placeholder={
                  config.regionType === "RRB_ZONES_21"
                    ? "Select RRB Zone"
                    : "Select State / UT"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {regionOptions.map((region) => (
                <SelectItem key={region.code} value={region.code}>
                  {region.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="verticalCategory">Category</Label>
          <Select
            value={values.verticalCategory}
            onValueChange={(v) => onChange({ verticalCategory: v })}
          >
            <SelectTrigger id="verticalCategory">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VERTICAL_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="horizontalCategory">Horizontal Tag</Label>
          <Select
            value={values.horizontalCategory}
            onValueChange={(v) => onChange({ horizontalCategory: v })}
          >
            <SelectTrigger id="horizontalCategory">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HORIZONTAL_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="gender">Gender</Label>
          <Select
            value={values.gender}
            onValueChange={(v) => onChange({ gender: v })}
          >
            <SelectTrigger id="gender">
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

        <div className="space-y-1.5">
          <Label htmlFor="paperLanguage">Paper Language (15)</Label>
          <Select
            value={values.paperLanguage}
            onValueChange={(v) => onChange({ paperLanguage: v })}
          >
            <SelectTrigger id="paperLanguage">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAPER_LANGUAGES.filter((lang) =>
                config.supportedLanguages.includes(lang.code),
              ).map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  {lang.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="optionalPassword">
          Optional Scorecard Password (Argon2id protected)
        </Label>
        <Input
          id="optionalPassword"
          type="password"
          placeholder="Optional — leave blank if not needed"
          value={values.password}
          onChange={(e) => onChange({ password: e.target.value })}
        />
      </div>

      {config.extraFields.length > 0 && (
        <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
          <p className="mb-2.5 text-xs font-medium text-foreground">
            Exam-Specific Fields ({config.name})
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {config.extraFields.map((field) => {
              const current = values.extraFields[field.key];
              if (field.type === "boolean") {
                return (
                  <label
                    key={field.key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(current)}
                      onChange={(e) =>
                        onExtraChange(field.key, e.target.checked)
                      }
                      className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                    />
                    <span>{field.label}</span>
                  </label>
                );
              }
              return (
                <div key={field.key} className="space-y-1.5">
                  <Label htmlFor={`extra-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`extra-${field.key}`}
                    inputMode={field.type === "decimal" ? "decimal" : "text"}
                    placeholder={
                      field.type === "decimal" ? "e.g. 72.50" : "Enter value"
                    }
                    value={typeof current === "string" ? current : ""}
                    onChange={(e) => onExtraChange(field.key, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
