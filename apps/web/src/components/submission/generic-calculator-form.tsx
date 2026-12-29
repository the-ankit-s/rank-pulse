"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type GenericCalcResponse, numericStringSchema } from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { Calculator, CheckCircle2, Sparkles } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiHttp, extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";
import {
  normalizeDecimalInput,
  UNIVERSAL_CALC_PRESETS,
} from "./exam-submission-helpers";

const calcFormSchema = z.object({
  rightMarks: numericStringSchema,
  wrongMarks: numericStringSchema,
  rightCount: z.string().regex(/^\d+$/, "Enter whole number"),
  wrongCount: z.string().regex(/^\d+$/, "Enter whole number"),
  unattemptedCount: z.string().regex(/^\d+$/, "Enter whole number"),
  bonusMarks: numericStringSchema,
  bonusIncludedInTotal: z.boolean(),
});

type CalcFormValues = z.infer<typeof calcFormSchema>;

export function GenericCalculatorForm() {
  const [activePresetId, setActivePresetId] = useState<string>("ssc-cgl");
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const form = useForm<CalcFormValues>({
    resolver: zodResolver(calcFormSchema),
    defaultValues: {
      rightMarks: "2",
      wrongMarks: "0.5",
      rightCount: "75",
      wrongCount: "13",
      unattemptedCount: "12",
      bonusMarks: "0",
      bonusIncludedInTotal: false,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: CalcFormValues) => {
      const body = {
        rightMarks: normalizeDecimalInput(values.rightMarks),
        wrongMarks: normalizeDecimalInput(values.wrongMarks),
        rightCount: Number(values.rightCount),
        wrongCount: Number(values.wrongCount),
        unattemptedCount: Number(values.unattemptedCount),
        bonusMarks: normalizeDecimalInput(values.bonusMarks),
        bonusIncludedInTotal: values.bonusIncludedInTotal,
      };
      const sig = JSON.stringify(body);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = {
          sig,
          key:
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? `calc-${crypto.randomUUID()}`
              : `calc-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
        };
      }
      return apiHttp<GenericCalcResponse>(
        "/api/submissions/generic-calculate",
        {
          method: "POST",
          headers: { "Idempotency-Key": idemRef.current.key },
          body,
        },
      );
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  const applyPreset = (id: string) => {
    const preset = UNIVERSAL_CALC_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActivePresetId(preset.id);
    form.setValue("rightMarks", preset.rightMarks, { shouldValidate: true });
    form.setValue("wrongMarks", preset.wrongMarks, { shouldValidate: true });
    if (preset.id !== "custom") {
      form.setValue("rightCount", preset.sampleRight, { shouldValidate: true });
      form.setValue("wrongCount", preset.sampleWrong, { shouldValidate: true });
      form.setValue("unattemptedCount", preset.sampleUnattempted, {
        shouldValidate: true,
      });
    }
  };

  const result = mutation.data;
  const displayScore = result ? Number(result.totalScore) : null;
  const displayAcc = result ? Number(result.accuracyPct) : null;
  const displayBonus = result ? Number(result.bonusMarks) : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-5">
        {/* 1-Click Exam Presets */}
        <div className="space-y-2">
          <span className="text-[11px] font-bold tracking-wider text-accent-text uppercase">
            Quick Marking Presets
          </span>
          <div className="flex flex-wrap gap-1.5">
            {UNIVERSAL_CALC_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={cn(
                    "relative rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "border-transparent text-accent-foreground"
                      : "border-border bg-background text-foreground hover:border-accent-border hover:bg-accent-soft/50",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="universal-preset-pill"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                      className="absolute inset-0 rounded-full bg-accent shadow-xs"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span>{preset.label}</span>
                    <span
                      className={cn(
                        "font-mono text-[10px]",
                        active ? "opacity-85" : "text-muted-foreground",
                      )}
                    >
                      {preset.tag}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          className="space-y-4"
        >
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label
                htmlFor="calc-right-marks"
                className="text-xs font-semibold"
              >
                Positive Marks (+)
              </Label>
              <Input
                id="calc-right-marks"
                inputMode="decimal"
                placeholder="e.g. 2"
                {...form.register("rightMarks")}
                onChange={(e) => {
                  setActivePresetId("custom");
                  void form.register("rightMarks").onChange(e);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="calc-wrong-marks"
                className="text-xs font-semibold"
              >
                Negative Marks (−)
              </Label>
              <Input
                id="calc-wrong-marks"
                inputMode="decimal"
                placeholder="e.g. 0.5"
                {...form.register("wrongMarks")}
                onChange={(e) => {
                  setActivePresetId("custom");
                  void form.register("wrongMarks").onChange(e);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="calc-bonus" className="text-xs font-semibold">
                Bonus Marks
              </Label>
              <Input
                id="calc-bonus"
                inputMode="decimal"
                placeholder="e.g. 0"
                {...form.register("bonusMarks")}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="calc-right-count"
                className="text-xs font-semibold"
              >
                Right Count
              </Label>
              <Input
                id="calc-right-count"
                inputMode="numeric"
                {...form.register("rightCount")}
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="calc-wrong-count"
                className="text-xs font-semibold"
              >
                Wrong Count
              </Label>
              <Input
                id="calc-wrong-count"
                inputMode="numeric"
                {...form.register("wrongCount")}
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="calc-unatt-count"
                className="text-xs font-semibold"
              >
                Unattempted
              </Label>
              <Input
                id="calc-unatt-count"
                inputMode="numeric"
                {...form.register("unattemptedCount")}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              {...form.register("bonusIncludedInTotal")}
            />
            <span>
              Include bonus marks in total score{" "}
              <strong className="text-foreground">(exact BigInt math)</strong>
            </span>
          </label>

          <Button
            type="submit"
            disabled={mutation.isPending}
            loading={mutation.isPending}
            loadingText="Calculating..."
            className="h-11 w-full rounded-xl bg-accent text-sm font-bold text-accent-foreground shadow-sm hover:bg-accent/90"
          >
            <Calculator className="h-4 w-4" />
            Calculate Exact Score
          </Button>
        </form>

        {/* Animated Result Breakdown Card */}
        <AnimatePresence mode="wait">
          {result && (
            <motion.div
              key={`${result.totalScore}-${result.accuracyPct}-${result.bonusIncludedInTotal}`}
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4 rounded-2xl border border-accent-border bg-accent-soft/45 p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold tracking-wide text-accent-text uppercase">
                    Exact Calculated Score
                  </p>
                  <ActionTooltip
                    content={`Exact fixed-point value: ${result.totalScore}`}
                  >
                    <p className="mt-1 cursor-help font-mono text-3xl font-extrabold tracking-tight text-foreground tabular-nums">
                      {displayScore !== null && Number.isFinite(displayScore)
                        ? displayScore.toFixed(2)
                        : result.totalScore}
                    </p>
                  </ActionTooltip>
                </div>
                <Badge
                  variant={result.bonusIncludedInTotal ? "safe" : "warning"}
                  className="text-[10.5px]"
                >
                  {result.bonusIncludedInTotal
                    ? "Bonus included"
                    : "Bonus separate"}
                </Badge>
              </div>

              {/* Animated Accuracy Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-foreground">
                    Accuracy
                  </span>
                  <ActionTooltip
                    content={`Exact percentage: ${result.accuracyPct}%`}
                  >
                    <span className="cursor-help font-mono font-bold text-success-foreground">
                      {displayAcc !== null && Number.isFinite(displayAcc)
                        ? `${displayAcc.toFixed(1)}%`
                        : `${result.accuracyPct}%`}
                    </span>
                  </ActionTooltip>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{
                      width: `${Math.max(0, Math.min(100, displayAcc ?? 0))}%`,
                    }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full bg-success"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-success-border bg-surface p-2.5 text-center">
                  <p className="text-[10px] font-medium text-muted-foreground">
                    Right
                  </p>
                  <p className="font-mono text-sm font-extrabold text-success-foreground tabular-nums">
                    {result.rightCount}
                  </p>
                </div>
                <div className="rounded-xl border border-danger-border bg-surface p-2.5 text-center">
                  <p className="text-[10px] font-medium text-muted-foreground">
                    Wrong
                  </p>
                  <p className="font-mono text-sm font-extrabold text-danger-foreground tabular-nums">
                    {result.wrongCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-2.5 text-center">
                  <p className="text-[10px] font-medium text-muted-foreground">
                    Skipped
                  </p>
                  <p className="font-mono text-sm font-extrabold text-foreground tabular-nums">
                    {result.unattemptedCount}
                  </p>
                </div>
                <ActionTooltip content={`Exact bonus: ${result.bonusMarks}`}>
                  <div className="cursor-help rounded-xl border border-border bg-surface p-2.5 text-center">
                    <p className="text-[10px] font-medium text-muted-foreground">
                      Bonus
                    </p>
                    <p className="font-mono text-sm font-extrabold text-accent-text tabular-nums">
                      {displayBonus !== null && Number.isFinite(displayBonus)
                        ? `+${displayBonus.toFixed(2)}`
                        : result.bonusMarks}
                    </p>
                  </div>
                </ActionTooltip>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

export function UniversalCalculatorSidebar() {
  return (
    <aside className="space-y-4 lg:sticky lg:top-20">
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <h2 className="text-xs font-bold tracking-wide text-foreground uppercase">
            Formula Reference
          </h2>
        </div>

        <div className="rounded-xl border border-border bg-background/70 p-3 font-mono text-xs text-foreground">
          Raw = (Right × +m) − (Wrong × n)
          <br />
          <span className="text-muted-foreground">
            + Bonus (only when included)
          </span>
        </div>

        <ul className="mt-3.5 space-y-2 text-xs text-muted-foreground">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            <span>
              <strong className="text-foreground">Zero rounding bugs:</strong>{" "}
              Calculated on our server using fixed-point{" "}
              <code className="font-mono text-[11px]">BigInt</code> decimals (5
              decimal places).
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            <span>
              <strong className="text-foreground">Negative marking tip:</strong>{" "}
              Enter <code className="font-mono text-[11px]">0.33333</code> for
              1/3rd penalty exams such as RRB NTPC or Group-D.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            <span>
              Hover over any 2-decimal result badge to inspect its full
              5-decimal exact value.
            </span>
          </li>
        </ul>
      </section>

      <section className="rounded-2xl border border-accent-border bg-accent-soft/45 p-5 text-xs">
        <h2 className="font-bold text-foreground">
          Want shift ranks &amp; normalization?
        </h2>
        <p className="mt-1 text-muted-foreground">
          Submit your official TCS iON or SSC Eduquity response sheet URL on an
          active exam cycle to unlock live percentiles, shift difficulty, and
          friend comparison.
        </p>
        <Link
          href="/"
          className="mt-3 inline-flex h-9 items-center justify-center rounded-xl bg-accent px-4 text-xs font-bold text-accent-foreground hover:bg-accent/90"
        >
          Browse Active Exams →
        </Link>
      </section>
    </aside>
  );
}
