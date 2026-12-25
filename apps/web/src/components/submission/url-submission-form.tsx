"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type {
  Gender,
  HorizontalCategory,
  PaperLanguage,
  RegionCode,
  SubmissionOutcome,
  VerticalCategory,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { Link2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EXAM_CYCLE_CONFIGS, getExamCycleConfig } from "@/lib/exam-configs";
import { apiHttp, extractApiError } from "@/lib/http";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import {
  type CandidateFieldValues,
  DynamicCandidateFields,
} from "./dynamic-candidate-fields";

const urlFormSchema = z.object({
  url: z.url("Enter a valid official response-sheet URL"),
});

type UrlFormValues = z.infer<typeof urlFormSchema>;

export function UrlSubmissionForm({
  onSwitchToUpload,
}: {
  onSwitchToUpload: () => void;
}) {
  const router = useRouter();
  const setActiveSubmission = useDiagnosticsStore((s) => s.setActiveSubmission);
  const [fields, setFields] = useState<CandidateFieldValues>({
    examCycleId: EXAM_CYCLE_CONFIGS[0]?.id ?? "",
    verticalCategory: "UR",
    horizontalCategory: "NONE",
    gender: "NONE",
    regionCode: "DL",
    paperLanguage: "EN",
    password: "",
    extraFields: {},
  });

  const activeConfig = getExamCycleConfig(fields.examCycleId);
  const form = useForm<UrlFormValues>({
    resolver: zodResolver(urlFormSchema),
    defaultValues: { url: "" },
  });

  const mutation = useMutation({
    mutationFn: async (values: UrlFormValues) => {
      return apiHttp<SubmissionOutcome>("/api/submissions/fetch-url", {
        method: "POST",
        body: {
          examCycleId: fields.examCycleId,
          url: values.url,
          verticalCategory: fields.verticalCategory as VerticalCategory,
          horizontalCategory: fields.horizontalCategory as HorizontalCategory,
          gender: fields.gender as Gender,
          regionCode: fields.regionCode as RegionCode,
          paperLanguage: fields.paperLanguage as PaperLanguage,
          password: fields.password || undefined,
          extraFields: fields.extraFields,
        },
      });
    },
    onSuccess: (data) => {
      setActiveSubmission(data, fields.examCycleId);
      toast.success("Response sheet parsed successfully");
      router.push("/scorecard");
    },
    onError: (err) => {
      const info = extractApiError(err);
      toast.error(info.message, {
        action: {
          label: "Upload .html",
          onClick: onSwitchToUpload,
        },
      });
    },
  });

  return (
    <form
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <Label htmlFor="sheet-url">
          Official Answer-Key / Response-Sheet URL
        </Label>
        <div className="relative">
          <Link2 className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="sheet-url"
            type="url"
            className="pl-9"
            placeholder="https://ssc.digialm.com/.../response-sheet.html"
            {...form.register("url")}
          />
        </div>
        {form.formState.errors.url && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {form.formState.errors.url.message}
          </p>
        )}
      </div>

      <DynamicCandidateFields
        config={activeConfig}
        values={fields}
        onChange={(patch) => setFields((prev) => ({ ...prev, ...patch }))}
        onCycleChange={(cycleId) => {
          const next = getExamCycleConfig(cycleId);
          setFields((prev) => ({
            ...prev,
            examCycleId: cycleId,
            regionCode:
              next.regionType === "RRB_ZONES_21" ? "RRB_PRAYAGRAJ" : "DL",
            extraFields: {},
          }));
        }}
        onExtraChange={(key, value) =>
          setFields((prev) => ({
            ...prev,
            extraFields: { ...prev.extraFields, [key]: value },
          }))
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Fetching & Parsing..." : "Check Scorecard"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSwitchToUpload}
        >
          <Upload className="h-3.5 w-3.5" />
          URL blocked? Upload .html instead
        </Button>
      </div>
    </form>
  );
}
