"use client";

import type { SubmissionOutcome } from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { FileCode2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { EXAM_CYCLE_CONFIGS, getExamCycleConfig } from "@/lib/exam-configs";
import { apiHttp, extractApiError } from "@/lib/http";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import {
  type CandidateFieldValues,
  DynamicCandidateFields,
} from "./dynamic-candidate-fields";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export function HtmlUploadForm() {
  const router = useRouter();
  const setActiveSubmission = useDiagnosticsStore((s) => s.setActiveSubmission);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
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

  const mutation = useMutation({
    mutationFn: async (selectedFile: File) => {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("examCycleId", fields.examCycleId);
      formData.append("verticalCategory", fields.verticalCategory);
      formData.append("horizontalCategory", fields.horizontalCategory);
      formData.append("gender", fields.gender);
      formData.append("regionCode", fields.regionCode);
      formData.append("paperLanguage", fields.paperLanguage);
      if (fields.password) formData.append("password", fields.password);
      formData.append("extraFields", JSON.stringify(fields.extraFields));

      return apiHttp<SubmissionOutcome>("/api/submissions/upload", {
        method: "POST",
        body: formData,
      });
    },
    onSuccess: (data) => {
      setActiveSubmission(data, fields.examCycleId);
      toast.success("Uploaded HTML parsed cleanly");
      router.push("/scorecard");
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  function handleFileChange(nextFile: File | null) {
    setFileError(null);
    if (!nextFile) {
      setFile(null);
      return;
    }
    const lower = nextFile.name.toLowerCase();
    if (!lower.endsWith(".html") && !lower.endsWith(".htm")) {
      setFile(null);
      setFileError("Only .html or .htm response-sheet files are allowed.");
      return;
    }
    if (nextFile.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setFileError("File exceeds the strict 2 MB upload limit.");
      return;
    }
    setFile(nextFile);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) {
          setFileError("Please select a saved .html response sheet.");
          return;
        }
        mutation.mutate(file);
      }}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <Label htmlFor="html-file">
          Saved Response Sheet (.html / .htm, max 2 MB)
        </Label>
        <label
          htmlFor="html-file"
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface-muted/40 px-4 py-6 text-center transition-colors hover:bg-surface-muted"
        >
          <FileCode2 className="h-6 w-6 text-muted-foreground" />
          <span className="text-sm font-medium">
            {file ? file.name : "Click to choose your saved .html file"}
          </span>
          <span className="text-xs text-muted-foreground">
            {file
              ? `${(file.size / 1024).toFixed(1)} KB`
              : "Parsed inertly on the server — full student fields preserved privately"}
          </span>
          <input
            id="html-file"
            type="file"
            accept=".html,.htm,text/html"
            className="sr-only"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
        </label>
        {fileError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {fileError}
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

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Uploading & Parsing..." : "Upload & Check Score"}
      </Button>
    </form>
  );
}
