"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  GENDERS,
  type Gender,
  HORIZONTAL_CATEGORIES,
  type HorizontalCategory,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type PaperLanguage,
  type RegionCode,
  RRB_ZONES,
  type SubmissionOutcome,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  CloudUpload,
  FileCode2,
  IdCard,
  Link2,
  Play,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiHttp, extractApiError } from "@/lib/http";
import type { PublicExamCycle } from "@/lib/public-api";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

const urlSchema = z.object({
  url: z.url("Enter a valid official TCS iON or Eduquity answer-key URL"),
});

const rollLoginSchema = z.object({
  rollNumber: z.string().trim().min(1, "Roll number is required").max(64),
  password: z.string().optional(),
});

export function ExamSubmissionCard({ exam }: { exam: PublicExamCycle }) {
  const router = useRouter();
  const setActiveSubmission = useDiagnosticsStore((s) => s.setActiveSubmission);

  const [tab, setTab] = useState("url");
  const [loginExpanded, setLoginExpanded] = useState(false);
  const [consentChecked, setConsentChecked] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [verticalCategory, setVerticalCategory] = useState<string>("UR");
  const [horizontalCategory, setHorizontalCategory] = useState<string>("NONE");
  const [gender, setGender] = useState<string>("NONE");
  const [regionCode, setRegionCode] = useState<string>(
    exam.regionType === "RRB_ZONES_21" ? "RRB_PRAYAGRAJ" : "DL",
  );
  const [paperLanguage, setPaperLanguage] = useState<string>(
    exam.supportedLanguages[0] ?? "EN",
  );
  const [password, setPassword] = useState<string>("");
  const [extraFields, setExtraFields] = useState<
    Record<string, string | boolean>
  >({});

  const urlForm = useForm<z.infer<typeof urlSchema>>({
    resolver: zodResolver(urlSchema),
    defaultValues: { url: "" },
  });

  const loginForm = useForm<z.infer<typeof rollLoginSchema>>({
    resolver: zodResolver(rollLoginSchema),
    defaultValues: { rollNumber: "", password: "" },
  });

  const regionOptions =
    exam.regionType === "RRB_ZONES_21" ? RRB_ZONES : INDIAN_STATES_UTS;

  const urlMutation = useMutation({
    mutationFn: async (values: z.infer<typeof urlSchema>) =>
      apiHttp<SubmissionOutcome>("/api/submissions/fetch-url", {
        method: "POST",
        body: {
          examCycleId: exam.id,
          url: values.url,
          verticalCategory: verticalCategory as VerticalCategory,
          horizontalCategory: horizontalCategory as HorizontalCategory,
          gender: gender as Gender,
          regionCode: regionCode as RegionCode,
          paperLanguage: paperLanguage as PaperLanguage,
          password: password || undefined,
          extraFields,
        },
      }),
    onSuccess: (data) => {
      setActiveSubmission(data, exam.id);
      toast.success("Response sheet parsed successfully");
      if (data.submissionId) {
        router.push(`/scorecard/${data.submissionId}`);
      }
    },
    onError: (err) => {
      toast.error(extractApiError(err).message, {
        action: {
          label: "Upload HTML",
          onClick: () => setTab("upload"),
        },
      });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (selectedFile: File) => {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("examCycleId", exam.id);
      formData.append("verticalCategory", verticalCategory);
      formData.append("horizontalCategory", horizontalCategory);
      formData.append("gender", gender);
      formData.append("regionCode", regionCode);
      formData.append("paperLanguage", paperLanguage);
      if (password) formData.append("password", password);
      formData.append("extraFields", JSON.stringify(extraFields));

      return apiHttp<SubmissionOutcome>("/api/submissions/upload", {
        method: "POST",
        body: formData,
      });
    },
    onSuccess: (data) => {
      setActiveSubmission(data, exam.id);
      toast.success("HTML response sheet parsed successfully");
      if (data.submissionId) {
        router.push(`/scorecard/${data.submissionId}`);
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const loginMutation = useMutation({
    mutationFn: async (values: z.infer<typeof rollLoginSchema>) =>
      apiHttp<{
        submission: {
          id: string;
          candidateName: string;
          rollNumber: string;
          shiftKey: string;
        };
      }>("/api/submissions/login", {
        method: "POST",
        body: {
          examCycleId: exam.id,
          rollNumber: values.rollNumber,
          password: values.password || undefined,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Loaded scorecard for ${res.submission.candidateName}`);
      router.push(`/scorecard/${res.submission.id}`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.info("Clipboard is empty");
        return;
      }
      urlForm.setValue("url", text.trim(), { shouldValidate: true });
      toast.success("URL pasted from clipboard");
    } catch {
      toast.error("Clipboard access denied — paste manually with Ctrl+V");
    }
  };

  const handleFileChange = (nextFile: File | null) => {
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
  };

  const candidateDetailsGrid = (
    <div className="space-y-3 pt-2">
      <h3 className="text-[11px] font-bold tracking-wider text-blue-700 uppercase dark:text-blue-400">
        Your Details
      </h3>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="sub-cat" className="text-[11px] uppercase">
            Category <span className="text-rose-500">*</span>
          </Label>
          <Select value={verticalCategory} onValueChange={setVerticalCategory}>
            <SelectTrigger id="sub-cat">
              <SelectValue placeholder="Choose" />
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
          <Label htmlFor="sub-hcat" className="text-[11px] uppercase">
            Horizontal Category
          </Label>
          <Select
            value={horizontalCategory}
            onValueChange={setHorizontalCategory}
          >
            <SelectTrigger id="sub-hcat">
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
          <Label htmlFor="sub-gender" className="text-[11px] uppercase">
            Gender <span className="text-rose-500">*</span>
          </Label>
          <Select value={gender} onValueChange={setGender}>
            <SelectTrigger id="sub-gender">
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
          <Label htmlFor="sub-region" className="text-[11px] uppercase">
            {exam.regionType === "RRB_ZONES_21"
              ? "RRB Zone (21)"
              : "State / UT"}
          </Label>
          <Select value={regionCode} onValueChange={setRegionCode}>
            <SelectTrigger id="sub-region">
              <SelectValue placeholder="Choose" />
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

        <div className="space-y-1">
          <Label htmlFor="sub-lang" className="text-[11px] uppercase">
            Paper Language
          </Label>
          <Select value={paperLanguage} onValueChange={setPaperLanguage}>
            <SelectTrigger id="sub-lang">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAPER_LANGUAGES.filter((l) =>
                exam.supportedLanguages.includes(l.code),
              ).map((l) => (
                <SelectItem key={l.code} value={l.code}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="sub-pass" className="text-[11px] uppercase">
            Access Passcode (Optional)
          </Label>
          <Input
            id="sub-pass"
            type="password"
            autoComplete="new-password"
            placeholder="Min 4 chars (for Roll Login later)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>

      {exam.extraFieldsSchema.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
          <p className="mb-2.5 text-[11px] font-bold tracking-wider text-blue-700 uppercase dark:text-blue-400">
            Exam-Specific Fields
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {exam.extraFieldsSchema.map((field) => {
              const current = extraFields[field.key];
              if (field.type === "boolean") {
                return (
                  <label
                    key={field.key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(current)}
                      onChange={(e) =>
                        setExtraFields((prev) => ({
                          ...prev,
                          [field.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-blue-600"
                    />
                    {field.label}
                  </label>
                );
              }
              return (
                <div key={field.key} className="space-y-1">
                  <Label htmlFor={`extra-${field.key}`} className="text-xs">
                    {field.label}
                  </Label>
                  <Input
                    id={`extra-${field.key}`}
                    inputMode={field.type === "decimal" ? "decimal" : "text"}
                    value={typeof current === "string" ? current : ""}
                    onChange={(e) =>
                      setExtraFields((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      <label className="flex cursor-pointer items-start gap-2 pt-1 text-[11px] text-muted-foreground">
        <input
          type="checkbox"
          checked={consentChecked}
          onChange={(e) => setConsentChecked(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded accent-blue-600"
        />
        <span>
          By submitting this form, you agree that your exam data will be used to
          generate personalized reports and aggregated insights.
        </span>
      </label>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-foreground sm:text-base">
              {exam.name}
            </h1>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Marking: +{Number(exam.markingScheme.rightMarks)} / -
              {Math.abs(Number(exam.markingScheme.wrongMarks))} &bull;{" "}
              {exam.candidateCount.toLocaleString()} evaluated
            </p>
          </div>
        </div>
        <Link
          href="/"
          className="hidden text-xs font-medium text-muted-foreground hover:text-blue-600 sm:inline"
        >
          All Exams
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-100 bg-rose-50/90 px-5 py-3 dark:border-rose-950 dark:bg-rose-950/35">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white">
            <Play className="ml-0.5 h-3 w-3 fill-current" />
          </span>
          <div className="text-xs">
            <p className="font-bold text-rose-700 dark:text-rose-300">
              How To Check Marks &amp; Score on RankMitra?
            </p>
            <p className="text-[11px] text-rose-600/90 dark:text-rose-300/80">
              RankMitra पर Marks और Rank कैसे देखें?
            </p>
          </div>
        </div>
        <a
          href="#exam-video-guide"
          className="inline-flex items-center text-[11px] font-semibold text-rose-700 hover:underline dark:text-rose-300"
        >
          Watch
          <ChevronRight className="h-3 w-3" />
        </a>
      </div>

      <div className="p-5 sm:p-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="url" className="gap-1.5 text-xs">
              <Link2 className="h-3.5 w-3.5" />
              By URL
            </TabsTrigger>
            <TabsTrigger value="upload" className="gap-1.5 text-xs">
              <CloudUpload className="h-3.5 w-3.5" />
              By HTML File
            </TabsTrigger>
          </TabsList>

          <TabsContent value="url" className="mt-5">
            <form
              onSubmit={urlForm.handleSubmit((values) => {
                if (!consentChecked) {
                  toast.error("Please accept the data usage checkbox");
                  return;
                }
                urlMutation.mutate(values);
              })}
              className="space-y-4"
            >
              <div className="space-y-2">
                <h3 className="text-[11px] font-bold tracking-wider text-blue-700 uppercase dark:text-blue-400">
                  Answer Key
                </h3>
                <Label
                  htmlFor="answer-key-url"
                  className="text-[11px] uppercase"
                >
                  Answer Key URL <span className="text-rose-500">*</span>
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="answer-key-url"
                    type="url"
                    autoComplete="url"
                    placeholder="Paste your answer key URL here"
                    {...urlForm.register("url")}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handlePaste()}
                    className="h-9 shrink-0 border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Paste
                  </Button>
                </div>
                {urlForm.formState.errors.url && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {urlForm.formState.errors.url.message}
                  </p>
                )}
              </div>

              {candidateDetailsGrid}

              <Button
                type="submit"
                disabled={urlMutation.isPending}
                className="h-10 w-full bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
              >
                {urlMutation.isPending ? "Fetching & Parsing..." : "Submit"}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="upload" className="mt-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!consentChecked) {
                  toast.error("Please accept the data usage checkbox");
                  return;
                }
                if (!file) {
                  setFileError("Please select a saved .html response sheet.");
                  return;
                }
                uploadMutation.mutate(file);
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <h3 className="text-[11px] font-bold tracking-wider text-blue-700 uppercase dark:text-blue-400">
                  Response Sheet HTML (Max 2 MB)
                </h3>
                <label
                  htmlFor="exam-html-upload"
                  className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-muted/40 px-4 py-7 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                >
                  <FileCode2 className="h-7 w-7 text-blue-600" />
                  <span className="text-xs font-semibold text-foreground">
                    {file ? file.name : "Click to upload saved .html / .htm"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {file
                      ? `${(file.size / 1024).toFixed(1)} KB`
                      : "Parsed inertly — full unstripped student fields preserved privately"}
                  </span>
                  <input
                    id="exam-html-upload"
                    type="file"
                    accept=".html,.htm,text/html"
                    className="sr-only"
                    onChange={(e) =>
                      handleFileChange(e.target.files?.[0] ?? null)
                    }
                  />
                </label>
                {fileError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {fileError}
                  </p>
                )}
              </div>

              {candidateDetailsGrid}

              <Button
                type="submit"
                disabled={uploadMutation.isPending}
                className="h-10 w-full bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
              >
                {uploadMutation.isPending
                  ? "Uploading & Parsing..."
                  : "Upload & Submit"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
          <div className="h-px flex-1 bg-border" />
          OR
          <div className="h-px flex-1 bg-border" />
        </div>

        <div className="overflow-hidden rounded-xl border border-blue-100 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/25">
          <button
            type="button"
            onClick={() => setLoginExpanded((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-blue-50 dark:hover:bg-blue-950/40"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 shadow-2xs ring-1 ring-blue-100 dark:bg-slate-900 dark:ring-blue-900">
                <IdCard className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Login With Roll Number
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Already Submitted? See Your Result Without Submitting Again.
                </p>
              </div>
            </div>
            {loginExpanded ? (
              <ChevronDown className="h-4 w-4 text-blue-700 dark:text-blue-300" />
            ) : (
              <ChevronRight className="h-4 w-4 text-blue-700 dark:text-blue-300" />
            )}
          </button>

          {loginExpanded && (
            <form
              onSubmit={loginForm.handleSubmit((v) => loginMutation.mutate(v))}
              className="space-y-3 border-t border-blue-100 bg-surface p-4 dark:border-blue-900/50"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="quick-roll" className="text-xs">
                    Roll Number
                  </Label>
                  <Input
                    id="quick-roll"
                    placeholder="Enter your roll number"
                    {...loginForm.register("rollNumber")}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="quick-pass" className="text-xs">
                    Passcode (if set)
                  </Label>
                  <Input
                    id="quick-pass"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Optional passcode"
                    {...loginForm.register("password")}
                  />
                </div>
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={loginMutation.isPending}
                className="w-full bg-blue-600 text-white hover:bg-blue-700"
              >
                {loginMutation.isPending
                  ? "Retrieving..."
                  : "Retrieve Saved Scorecard"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </motion.div>
  );
}
