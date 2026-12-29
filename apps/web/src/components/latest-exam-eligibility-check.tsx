"use client";

import { checkAgeEligibility, type LatestExamAge } from "@repo/shared";
import { CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function LatestExamEligibilityCheck({
  ageLimit,
}: {
  ageLimit: LatestExamAge;
}) {
  const [dob, setDob] = useState("");
  const [manualAge, setManualAge] = useState("");

  const result = useMemo(() => {
    if (!dob && !manualAge.trim()) return null;
    const parsedAge = manualAge.trim()
      ? Number.parseInt(manualAge.trim(), 10)
      : null;
    return checkAgeEligibility({
      dobIso: dob || null,
      ageYears:
        parsedAge !== null && Number.isFinite(parsedAge) ? parsedAge : null,
      ageLimit,
    });
  }, [dob, manualAge, ageLimit]);

  if (!ageLimit.minAge && !ageLimit.maxAge) return null;

  return (
    <div className="space-y-2.5 border-t border-border/70 pt-3.5 print:hidden">
      <p className="text-[11px] font-semibold text-foreground">
        Check your eligibility
      </p>

      <div className="grid grid-cols-[80px_minmax(0,1fr)] gap-2">
        <div className="space-y-1">
          <Label
            htmlFor="quick-age-input"
            className="text-[10px] text-muted-foreground"
          >
            Age (yrs)
          </Label>
          <Input
            id="quick-age-input"
            type="number"
            min={14}
            max={65}
            placeholder="24"
            className="h-8 text-xs tabular-nums"
            value={manualAge}
            onChange={(e) => {
              setManualAge(e.target.value);
              if (e.target.value) setDob("");
            }}
          />
        </div>
        <div className="space-y-1">
          <Label
            htmlFor="quick-dob-input"
            className="text-[10px] text-muted-foreground"
          >
            Or date of birth
          </Label>
          <Input
            id="quick-dob-input"
            type="date"
            className="h-8 text-xs"
            value={dob}
            onChange={(e) => {
              setDob(e.target.value);
              if (e.target.value) setManualAge("");
            }}
          />
        </div>
      </div>

      {result && result.computedAge !== null && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl border px-3 py-2 text-[11.5px] leading-snug font-medium",
            result.status === "ELIGIBLE" &&
              "border-success-border/80 bg-success-soft text-success-foreground",
            (result.status === "BELOW_MIN" || result.status === "ABOVE_MAX") &&
              "border-warning-border/80 bg-warning-soft text-warning-foreground",
            result.status === "UNKNOWN" &&
              "border-border bg-surface-muted/60 text-muted-foreground",
          )}
        >
          {result.status === "ELIGIBLE" ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : result.status === "BELOW_MIN" || result.status === "ABOVE_MAX" ? (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {result.status === "ELIGIBLE"
              ? `${result.computedAge} yrs — eligible under general limit (${result.minAge ?? "—"}–${result.maxAge ?? "—"} yrs).`
              : result.status === "BELOW_MIN"
                ? `${result.computedAge} yrs — below minimum (${result.minAge} yrs).`
                : result.status === "ABOVE_MAX"
                  ? `${result.computedAge} yrs — above UR max (${result.maxAge} yrs). Check category relaxation.`
                  : `${result.computedAge} yrs — verify exact rules in official PDF.`}
          </span>
        </div>
      )}
    </div>
  );
}
