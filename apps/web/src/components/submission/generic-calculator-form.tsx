"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type GenericCalcResponse, numericStringSchema } from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiHttp, extractApiError } from "@/lib/http";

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
  const form = useForm<CalcFormValues>({
    resolver: zodResolver(calcFormSchema),
    defaultValues: {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      rightCount: "75",
      wrongCount: "13",
      unattemptedCount: "12",
      bonusMarks: "0.00000",
      bonusIncludedInTotal: false,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: CalcFormValues) =>
      apiHttp<GenericCalcResponse>("/api/submissions/generic-calculate", {
        method: "POST",
        body: {
          rightMarks: values.rightMarks,
          wrongMarks: values.wrongMarks,
          rightCount: Number(values.rightCount),
          wrongCount: Number(values.wrongCount),
          unattemptedCount: Number(values.unattemptedCount),
          bonusMarks: values.bonusMarks,
          bonusIncludedInTotal: values.bonusIncludedInTotal,
        },
      }),
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  return (
    <form
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="calc-right-marks">Positive Marks (+)</Label>
          <Input id="calc-right-marks" {...form.register("rightMarks")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="calc-wrong-marks">Negative Marks (-)</Label>
          <Input id="calc-wrong-marks" {...form.register("wrongMarks")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="calc-bonus">Bonus Marks</Label>
          <Input id="calc-bonus" {...form.register("bonusMarks")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="calc-right-count">Right Count</Label>
          <Input
            id="calc-right-count"
            inputMode="numeric"
            {...form.register("rightCount")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="calc-wrong-count">Wrong Count</Label>
          <Input
            id="calc-wrong-count"
            inputMode="numeric"
            {...form.register("wrongCount")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="calc-unatt-count">Unattempted</Label>
          <Input
            id="calc-unatt-count"
            inputMode="numeric"
            {...form.register("unattemptedCount")}
          />
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
          {...form.register("bonusIncludedInTotal")}
        />
        Include bonus marks in total score (computed with exact BigInt math)
      </label>

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Calculating..." : "Calculate Exact Score"}
      </Button>

      {mutation.data && (
        <div className="grid gap-3 rounded-lg border border-border bg-surface-muted/50 p-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Total Score</p>
            <p className="font-mono text-lg font-semibold">
              {mutation.data.totalScore}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Accuracy</p>
            <p className="font-mono text-lg font-semibold">
              {mutation.data.accuracyPct}%
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Bonus Marks</p>
            <p className="font-mono text-lg font-semibold">
              {mutation.data.bonusMarks}
            </p>
          </div>
          <div className="flex items-center">
            <Badge
              variant={mutation.data.bonusIncludedInTotal ? "safe" : "warning"}
            >
              {mutation.data.bonusIncludedInTotal
                ? "Included in total"
                : "Shown separately"}
            </Badge>
          </div>
        </div>
      )}
    </form>
  );
}
