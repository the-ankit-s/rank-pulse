"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type FetchJobEnqueuedResponse,
  type FetchJobStatusResponse,
  type Gender,
  HORIZONTAL_CATEGORIES,
  type HorizontalCategory,
  INDIAN_STATES_UTS,
  PAPER_LANGUAGES,
  type PaperLanguage,
  PUBLIC_HTML_UPLOAD_ENABLED,
  type RegionCode,
  RRB_ZONES,
  type SubmissionOutcome,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Clock,
  CloudUpload,
  FileCode2,
  GitCompareArrows,
  HelpCircle,
  IdCard,
  Link2,
  Loader2,
  LogOut,
  Play,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FetchError } from "ofetch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ClaimScorecardDialog } from "@/components/auth/claim-scorecard-dialog";
import { QuickAuthModal } from "@/components/auth/quick-auth-modal";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSession } from "@/lib/auth-client";
import { apiHttp, extractApiError } from "@/lib/http";
import type { PublicExamCycle } from "@/lib/public-api";
import { cn } from "@/lib/utils";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { detectPortalHost } from "./exam-submission-helpers";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

const urlSchema = z.object({
  url: z.url("Enter a valid official TCS iON or Eduquity answer-key URL"),
});

const rollLoginSchema = z.object({
  rollNumber: z.string().trim().min(1, "Roll number is required").max(64),
  password: z.string().optional(),
});

type EntryTab = "url" | "upload" | "login";

const GENDER_PILLS: Array<{ value: Gender; label: string }> = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "NONE", label: "Prefer not" },
];

export function ExamSubmissionCard({ exam }: { exam: PublicExamCycle }) {
  const router = useRouter();
  const { data: sessionData } = useSession();
  const isSignedIn = Boolean(sessionData?.user);
  const setActiveSubmission = useDiagnosticsStore((s) => s.setActiveSubmission);
  const categoryGroupRef = useRef<HTMLDivElement>(null);
  const regionFieldRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<EntryTab>("url");
  const [consentChecked, setConsentChecked] = useState(true);
  const [consentOpen, setConsentOpen] = useState(false);
  const [formExpanded, setFormExpanded] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    submissionId: string;
    candidateName?: string;
    rollNumber?: string;
  } | null>(null);
  const [savedShareToken, setSavedShareToken] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUrl, setResetUrl] = useState("");
  const [resetNewPass, setResetNewPass] = useState("");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [examMismatch, setExamMismatch] = useState<{
    message: string;
    attemptedUrl: string;
    suggestedCycle?: { id: string; slug: string; name: string } | null;
  } | null>(null);
  const [loginNeedsUrlHint, setLoginNeedsUrlHint] = useState<string | null>(
    null,
  );

  const storageKey = `rm-fetch-job:${exam.id}`;
  const lastResultKey = `rm-last-result:${exam.id}`;
  const lastShareTokenKey = `rm-last-share-token:${exam.id}`;

  const saveLastResult = useCallback(
    (entry: {
      submissionId: string;
      candidateName?: string;
      rollNumber?: string;
    }) => {
      setLastResult(entry);
      try {
        window.localStorage.setItem(lastResultKey, JSON.stringify(entry));
      } catch {
        // Ignore storage errors in private mode.
      }
    },
    [lastResultKey],
  );

  const clearLastResult = () => {
    setLastResult(null);
    setSavedShareToken(null);
    setFormExpanded(true);
    try {
      window.localStorage.removeItem(lastResultKey);
      window.localStorage.removeItem(lastShareTokenKey);
    } catch {
      // Ignore storage errors.
    }
    toast.success("Logged out — you can submit another answer key.");
  };

  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [notifSupported, setNotifSupported] = useState(false);
  const [notifyEnabled, setNotifyEnabled] = useState(false);

  useEffect(() => {
    try {
      setNotifSupported(
        typeof window !== "undefined" && "Notification" in window,
      );
      const saved =
        window.localStorage.getItem(storageKey) ??
        window.sessionStorage.getItem(storageKey);
      if (saved) {
        setActiveJobId(saved);
        // Migrate legacy sessionStorage key into localStorage so closing the tab keeps tracking.
        window.localStorage.setItem(storageKey, saved);
        window.sessionStorage.removeItem(storageKey);
      }
      const rawLast = window.localStorage.getItem(lastResultKey);
      if (rawLast) {
        const parsed = JSON.parse(rawLast) as {
          submissionId?: string;
          candidateName?: string;
          rollNumber?: string;
        };
        if (parsed.submissionId) {
          setLastResult({
            submissionId: parsed.submissionId,
            candidateName: parsed.candidateName,
            rollNumber: parsed.rollNumber,
          });
          // Keep form open if tracking a queued job.
          if (!saved) setFormExpanded(false);
        }
      }
      const rawToken = window.localStorage.getItem(lastShareTokenKey);
      if (rawToken?.trim()) {
        setSavedShareToken(rawToken.trim());
      }
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }, [storageKey, lastResultKey, lastShareTokenKey]);

  // 1s live heartbeat while waiting so countdowns and "Checked Xs ago" never look frozen.
  useEffect(() => {
    if (!activeJobId) return;
    setNowTickMs(Date.now());
    const t = window.setInterval(() => setNowTickMs(Date.now()), 1_000);
    return () => window.clearInterval(t);
  }, [activeJobId]);

  const setPersistedJobId = useCallback(
    (jobId: string | null) => {
      setActiveJobId(jobId);
      if (!jobId) setNotifyEnabled(false);
      try {
        window.sessionStorage.removeItem(storageKey);
        if (jobId) window.localStorage.setItem(storageKey, jobId);
        else window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage access errors.
      }
    },
    [storageKey],
  );

  const handleToggleNotify = async () => {
    if (notifyEnabled) {
      setNotifyEnabled(false);
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setNotifyEnabled(true);
      toast.success("Browser alert enabled — we'll ping you when ready.");
      return;
    }
    if (Notification.permission === "denied") {
      toast.info(
        "Browser notifications are blocked in site settings. You can still leave this tab open or check later.",
      );
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        setNotifyEnabled(true);
        toast.success("Browser alert enabled — we'll ping you when ready.");
      } else {
        toast.info("Notification permission skipped — no worries!");
      }
    } catch {
      toast.info("Could not enable notifications in this browser.");
    }
  };

  // Start empty so students explicitly confirm their category (zero silent UR mistakes).
  const [verticalCategory, setVerticalCategory] = useState<
    VerticalCategory | ""
  >("");
  const [horizontalCategory, setHorizontalCategory] =
    useState<HorizontalCategory>("NONE");
  const [gender, setGender] = useState<Gender>("NONE");
  const isRrbExam = exam.regionType === "RRB_ZONES_21";
  // Start empty so students explicitly pick their applied/domicile State/UT or RRB Zone (never venue-guessed).
  const [regionCode, setRegionCode] = useState<string>("");
  const [paperLanguage, setPaperLanguage] = useState<PaperLanguage>(
    exam.supportedLanguages[0] ?? "EN",
  );
  const [password, setPassword] = useState<string>("");
  const [extraFields, setExtraFields] = useState<
    Record<string, string | boolean>
  >({});

  // Durable Idempotency-Key per logical form intent so retries/double-clicks replay safely.
  const urlIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const uploadIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const getStableIdemKey = (
    ref: React.MutableRefObject<{ sig: string; key: string } | null>,
    sig: string,
  ): string => {
    if (!ref.current || ref.current.sig !== sig) {
      ref.current = {
        sig,
        key:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? `rm-${crypto.randomUUID()}`
            : `rm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
      };
    }
    return ref.current.key;
  };

  const urlForm = useForm<z.infer<typeof urlSchema>>({
    resolver: zodResolver(urlSchema),
    defaultValues: { url: "" },
  });
  const watchedUrl = urlForm.watch("url");
  const portalInfo = useMemo(() => detectPortalHost(watchedUrl), [watchedUrl]);

  // Pre-fill URL when redirected from an EXAM_MISMATCH safeguard banner on another exam cycle.
  useEffect(() => {
    try {
      const prefill = new URLSearchParams(window.location.search).get(
        "prefillUrl",
      );
      if (prefill?.trim()) {
        urlForm.setValue("url", prefill.trim(), { shouldValidate: true });
        setTab("url");
      }
    } catch {
      // Ignore URL parse errors.
    }
  }, [urlForm]);

  useEffect(() => {
    if (examMismatch && watchedUrl.trim() !== examMismatch.attemptedUrl) {
      setExamMismatch(null);
    }
  }, [watchedUrl, examMismatch]);

  const loginForm = useForm<z.infer<typeof rollLoginSchema>>({
    resolver: zodResolver(rollLoginSchema),
    defaultValues: { rollNumber: "", password: "" },
  });

  const regionOptions =
    exam.regionType === "RRB_ZONES_21" ? RRB_ZONES : INDIAN_STATES_UTS;

  const ensureCategoryAndConsent = (): {
    verticalCategory: VerticalCategory;
    regionCode: RegionCode;
  } | null => {
    if (!verticalCategory) {
      setCategoryError("Please select your category before submitting.");
      categoryGroupRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      toast.error("Please select your Category (UR / OBC / EWS / SC / ST).");
      return null;
    }
    if (!regionCode) {
      const label = isRrbExam ? "RRB Zone" : "State / UT";
      setRegionError(`Please choose your ${label} before submitting.`);
      regionFieldRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      toast.error(`Please choose your ${label}.`);
      return null;
    }
    if (!consentChecked) {
      toast.error("Please accept the data usage checkbox.");
      return null;
    }
    return { verticalCategory, regionCode: regionCode as RegionCode };
  };

  const jobQuery = useQuery({
    queryKey: ["fetch-job", activeJobId],
    queryFn: () =>
      apiHttp<FetchJobStatusResponse>(`/api/submissions/jobs/${activeJobId}`),
    enabled: Boolean(activeJobId),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return 2_000;
      if (data.status === "COMPLETED" || data.status === "FAILED") return false;
      const updates = query.state.dataUpdateCount;
      const backoffMs = updates < 2 ? 2_000 : updates < 5 ? 4_000 : 8_000;
      if (data.status === "REQUEUED" || data.hostState === "OPEN") {
        return Math.max(backoffMs, 5_000);
      }
      return backoffMs;
    },
  });

  // Clear stale/expired job IDs automatically if backend returns 404.
  useEffect(() => {
    if (!activeJobId || !jobQuery.isError) return;
    setPersistedJobId(null);
  }, [activeJobId, jobQuery.isError, setPersistedJobId]);

  useEffect(() => {
    const job = jobQuery.data;
    if (!job?.submissionId) return;
    const sendBrowserPing = (title: string, body: string) => {
      if (
        !notifyEnabled ||
        typeof window === "undefined" ||
        !("Notification" in window) ||
        Notification.permission !== "granted"
      ) {
        return;
      }
      try {
        const n = new Notification(title, { body });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      } catch {
        // Some mobile browsers require ServiceWorker notifications.
      }
    };
    if (job.status === "COMPLETED") {
      sendBrowserPing(
        "Your Scorecard Is Ready!",
        `${exam.name} response sheet has been parsed. Click to view your marks and rank.`,
      );
      toast.success("Response sheet parsed successfully");
      setPersistedJobId(null);
      saveLastResult({ submissionId: job.submissionId });
      router.push(`/scorecard/${job.submissionId}`);
      return;
    }
    if (job.isPartial) {
      const loaded = job.loadedParts ?? 1;
      const total = job.totalParts ?? 4;
      sendBrowserPing(
        `${loaded}/${total} Sections Ready`,
        `Opening your ${exam.name} scorecard while remaining sections finish loading.`,
      );
      toast.info(
        `Loaded ${loaded} of ${total} sections — remaining sections are loading automatically.`,
      );
      setPersistedJobId(null);
      saveLastResult({ submissionId: job.submissionId });
      router.push(`/scorecard/${job.submissionId}`);
    }
  }, [
    jobQuery.data,
    router,
    saveLastResult,
    setPersistedJobId,
    notifyEnabled,
    exam.name,
  ]);

  const urlMutation = useMutation({
    mutationFn: async (params: {
      url: string;
      chosenCategory: VerticalCategory;
      chosenRegion: RegionCode;
    }) => {
      const body = {
        examCycleId: exam.id,
        url: params.url,
        verticalCategory: params.chosenCategory,
        horizontalCategory,
        gender,
        regionCode: params.chosenRegion,
        paperLanguage,
        password: password || undefined,
        extraFields,
      };
      const idemKey = getStableIdemKey(
        urlIdemRef,
        JSON.stringify({ ...body, password: Boolean(body.password) }),
      );
      return apiHttp<SubmissionOutcome | FetchJobEnqueuedResponse>(
        "/api/submissions/fetch-url",
        {
          method: "POST",
          headers: { "Idempotency-Key": idemKey },
          body,
        },
      );
    },
    onSuccess: (data) => {
      urlIdemRef.current = null;
      if ("queued" in data) {
        if (data.status === "COMPLETED" && data.submissionId) {
          saveLastResult({ submissionId: data.submissionId });
          toast.success("Loaded from saved encrypted copy");
          router.push(`/scorecard/${data.submissionId}`);
          return;
        }
        setPersistedJobId(data.jobId);
        toast.info(
          data.deduplicated
            ? "Already waiting in queue — we merged your request"
            : "Added to polite fetch queue — waiting for SSC",
        );
        return;
      }
      setActiveSubmission(data, exam.id);
      if (data.detailsUnchanged && data.submissionId && data.requestedDetails) {
        try {
          window.sessionStorage.setItem(
            `rm-change-draft:${data.submissionId}`,
            JSON.stringify(data.requestedDetails),
          );
        } catch {
          // Ignore storage errors.
        }
      }
      if (data.autoLinkStatus === "SKIPPED_OTHER_OWNER") {
        toast.info("Loaded scorecard (already linked to another account).");
      } else if (data.autoLinkStatus === "SKIPPED_PASSCODE") {
        toast.info(
          "Loaded scorecard. Enter its passcode in Claim to link it to your account.",
        );
      } else if (data.autoLinkStatus === "SKIPPED_SUSPICIOUS") {
        toast.warning(
          "Loaded scorecard, but didn't auto-link it because it didn't match your account's saved scorecards.",
        );
      } else if (data.detailsUnchanged) {
        toast.info(
          "Already submitted — original details kept. You can ask to change them on your scorecard.",
        );
      } else if (data.autoLinkStatus === "LINKED") {
        toast.success("Response sheet parsed & saved to your profile!");
      } else {
        toast.success("Response sheet parsed successfully");
      }
      if (data.submissionId) {
        saveLastResult({
          submissionId: data.submissionId,
          candidateName: data.metadata?.candidateName,
          rollNumber: data.metadata?.rollNumber,
        });
        router.push(`/scorecard/${data.submissionId}`);
      }
    },
    onError: (err) => {
      const info = extractApiError(err);
      if (info.code === "EXAM_MISMATCH") {
        const data =
          err instanceof FetchError
            ? (err.data as {
                suggestedCycle?: {
                  id: string;
                  slug: string;
                  name: string;
                } | null;
              })
            : undefined;
        setExamMismatch({
          message: info.message,
          attemptedUrl: urlForm.getValues("url").trim(),
          suggestedCycle: data?.suggestedCycle ?? null,
        });
        toast.error(info.message);
        return;
      }
      setExamMismatch(null);
      toast.error(
        info.message,
        PUBLIC_HTML_UPLOAD_ENABLED
          ? {
              action: {
                label: "Upload HTML",
                onClick: () => setTab("upload"),
              },
            }
          : undefined,
      );
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (params: {
      selectedFiles: File[];
      chosenCategory: VerticalCategory;
      chosenRegion: RegionCode;
    }) => {
      const formData = new FormData();
      for (const f of params.selectedFiles) {
        formData.append("file", f);
      }
      formData.append("examCycleId", exam.id);
      formData.append("verticalCategory", params.chosenCategory);
      formData.append("horizontalCategory", horizontalCategory);
      formData.append("gender", gender);
      formData.append("regionCode", params.chosenRegion);
      formData.append("paperLanguage", paperLanguage);
      if (password) formData.append("password", password);
      formData.append("extraFields", JSON.stringify(extraFields));

      const sig = JSON.stringify({
        cycle: exam.id,
        cat: params.chosenCategory,
        hcat: horizontalCategory,
        gender,
        region: params.chosenRegion,
        lang: paperLanguage,
        files: params.selectedFiles.map(
          (f) => `${f.name}:${f.size}:${f.lastModified}`,
        ),
      });
      const idemKey = getStableIdemKey(uploadIdemRef, sig);

      return apiHttp<SubmissionOutcome>("/api/submissions/upload", {
        method: "POST",
        headers: { "Idempotency-Key": idemKey },
        body: formData,
      });
    },
    onSuccess: (data) => {
      uploadIdemRef.current = null;
      setActiveSubmission(data, exam.id);
      if (data.autoLinkStatus === "SKIPPED_OTHER_OWNER") {
        toast.info("Loaded scorecard (already linked to another account).");
      } else if (data.autoLinkStatus === "SKIPPED_PASSCODE") {
        toast.info(
          "Loaded scorecard. Enter its passcode in Claim to link it to your account.",
        );
      } else if (data.autoLinkStatus === "SKIPPED_SUSPICIOUS") {
        toast.warning(
          "Loaded scorecard, but didn't auto-link it because it didn't match your account's saved scorecards.",
        );
      } else if (data.autoLinkStatus === "LINKED") {
        toast.success("HTML sheet parsed & saved to your profile!");
      } else {
        toast.success("HTML response sheet parsed successfully");
      }
      if (data.submissionId) {
        saveLastResult({
          submissionId: data.submissionId,
          candidateName: data.metadata?.candidateName,
          rollNumber: data.metadata?.rollNumber,
        });
        router.push(`/scorecard/${data.submissionId}`);
      }
    },
    onError: (err) => {
      const info = extractApiError(err);
      if (info.code === "EXAM_MISMATCH") {
        const data =
          err instanceof FetchError
            ? (err.data as {
                suggestedCycle?: {
                  id: string;
                  slug: string;
                  name: string;
                } | null;
              })
            : undefined;
        setExamMismatch({
          message: info.message,
          attemptedUrl: "",
          suggestedCycle: data?.suggestedCycle ?? null,
        });
      }
      toast.error(info.message);
    },
  });

  const loginMutation = useMutation({
    mutationFn: async (values: z.infer<typeof rollLoginSchema>) =>
      apiHttp<{
        accessMode: "full" | "guest_preview";
        shareToken: string | null;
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
      setLoginNeedsUrlHint(null);
      if (res.accessMode === "guest_preview" && res.shareToken) {
        toast.info(
          "Opened masked guest preview — sign in & claim for full details.",
        );
        router.push(`/s/${res.shareToken}`);
        return;
      }
      saveLastResult({
        submissionId: res.submission.id,
        candidateName: res.submission.candidateName,
        rollNumber: res.submission.rollNumber,
      });
      toast.success(`Loaded scorecard for ${res.submission.candidateName}`);
      router.push(`/scorecard/${res.submission.id}`);
    },
    onError: (err) => {
      const info = extractApiError(err);
      if (info.code === "URL_OR_PASSCODE_REQUIRED") {
        setLoginNeedsUrlHint(info.message);
        return;
      }
      setLoginNeedsUrlHint(null);
      toast.error(info.message);
    },
  });

  const resetPasscodeMutation = useMutation({
    mutationFn: () =>
      apiHttp<{ submissionId: string; passcodeSet: boolean }>(
        "/api/submissions/reset-passcode",
        {
          method: "POST",
          body: {
            examCycleId: exam.id,
            sourceUrl: resetUrl.trim(),
            newPassword: resetNewPass.trim() || undefined,
          },
        },
      ),
    onSuccess: (res) => {
      toast.success(
        res.passcodeSet
          ? "Passcode updated! You can now sign in with your new passcode."
          : "Passcode cleared! Reopen anytime using your saved answer-key link.",
      );
      setResetOpen(false);
      setResetUrl("");
      setResetNewPass("");
    },
    onError: (err) => {
      const info = extractApiError(err);
      if (info.code === "CLAIM_REQUIRED") {
        setClaimModalOpen(true);
      } else if (info.status === 401) {
        setAuthModalOpen(true);
      }
      toast.error(info.message);
    },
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

  const handleFilesChange = (fileList: FileList | null) => {
    setFileError(null);
    if (!fileList || fileList.length === 0) {
      setFiles([]);
      return;
    }
    const selected = Array.from(fileList);
    if (selected.length > 4) {
      setFiles([]);
      setFileError(
        "Select at most 4 response-sheet HTML files (PART-A..PART-D).",
      );
      return;
    }
    const bad = selected.find((f) => {
      const lower = f.name.toLowerCase();
      return !lower.endsWith(".html") && !lower.endsWith(".htm");
    });
    if (bad) {
      setFiles([]);
      setFileError(`"${bad.name}" is not a .html or .htm file.`);
      return;
    }
    const totalBytes = selected.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes > MAX_UPLOAD_BYTES) {
      setFiles([]);
      setFileError(
        "Selected HTML files exceed the strict 2 MB combined limit.",
      );
      return;
    }
    setFiles(selected.sort((a, b) => a.name.localeCompare(b.name)));
  };

  const candidateDetailsGrid = (
    <div className="space-y-4 pt-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold tracking-wider text-accent-text uppercase">
          Your Details
        </h3>
        <span className="text-[10.5px] text-muted-foreground">
          Used for category &amp; shift rank
        </span>
      </div>

      {/* Category Pill Group (explicit selection — prevents accidental UR mistakes) */}
      <div
        ref={categoryGroupRef}
        className={cn(
          "space-y-2 rounded-xl border p-3.5 transition-colors",
          categoryError
            ? "border-danger-border bg-danger-soft/35"
            : "border-border bg-background/60",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            Category <span className="text-danger">*</span>
          </span>
          {!verticalCategory ? (
            <span className="text-[10.5px] font-medium text-warning-foreground">
              Required — pick yours
            </span>
          ) : (
            <span className="text-[10.5px] font-semibold text-success-foreground">
              Selected: {verticalCategory}
            </span>
          )}
        </div>
        <div
          role="radiogroup"
          aria-label="Vertical Category"
          className="flex flex-wrap gap-2"
        >
          {VERTICAL_CATEGORIES.map((cat) => {
            const active = verticalCategory === cat;
            return (
              <motion.button
                key={cat}
                type="button"
                role="radio"
                aria-checked={active}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  setVerticalCategory(cat);
                  setCategoryError(null);
                }}
                className={cn(
                  "min-w-[60px] flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition-all sm:flex-none",
                  active
                    ? "border-accent bg-accent text-accent-foreground shadow-xs ring-2 ring-accent/25"
                    : "border-border bg-surface text-foreground hover:border-accent-border hover:bg-accent-soft/50",
                )}
              >
                {cat}
              </motion.button>
            );
          })}
        </div>
        {categoryError && (
          <p className="flex items-center gap-1 text-[11px] font-medium text-danger-foreground">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {categoryError}
          </p>
        )}
      </div>

      {/* Gender Pill Group */}
      <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">Gender</span>
          <span className="text-[10.5px] text-muted-foreground">
            For gender-wise ranks
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="Gender"
          className="grid grid-cols-3 gap-2"
        >
          {GENDER_PILLS.map((opt) => {
            const active = gender === opt.value;
            return (
              <motion.button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                whileTap={{ scale: 0.96 }}
                onClick={() => setGender(opt.value)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-xs font-semibold transition-all",
                  active
                    ? "border-accent bg-accent text-accent-foreground shadow-xs"
                    : "border-border bg-surface text-foreground hover:border-accent-border hover:bg-accent-soft/50",
                )}
              >
                {opt.label}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Fast Defaults Row */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div ref={regionFieldRef} className="space-y-1.5">
          <Label htmlFor="sub-region" className="text-xs font-semibold">
            {isRrbExam ? "RRB Zone (21)" : "State / UT"}{" "}
            <span className="text-danger">*</span>
          </Label>
          <Select
            value={regionCode}
            onValueChange={(v) => {
              setRegionCode(v);
              setRegionError(null);
            }}
          >
            <SelectTrigger
              id="sub-region"
              className={cn(
                regionError && "border-danger-border bg-danger-soft/25",
              )}
            >
              <SelectValue
                placeholder={
                  isRrbExam ? "Choose RRB Zone" : "Choose State / UT"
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
          {regionError ? (
            <p className="flex items-center gap-1 text-[11px] font-medium text-danger-foreground">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {regionError}
            </p>
          ) : (
            <p className="text-[10.5px] text-muted-foreground">
              {isRrbExam
                ? "Choose the RRB Zone you applied under — not your exam center."
                : "Choose the state/UT from your application/domicile — not your exam center."}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sub-lang" className="text-xs font-semibold">
            Paper Language
          </Label>
          <Select
            value={paperLanguage}
            onValueChange={(v) => setPaperLanguage(v as PaperLanguage)}
          >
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

        <div className="space-y-1.5">
          <Label htmlFor="sub-hcat" className="text-xs font-semibold">
            Horizontal Category
          </Label>
          <Select
            value={horizontalCategory}
            onValueChange={(v) =>
              setHorizontalCategory(v as HorizontalCategory)
            }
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

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="sub-pass" className="text-xs font-semibold">
              Access Passcode{" "}
              <span className="font-normal text-muted-foreground">
                (Optional)
              </span>
            </Label>
            <ActionTooltip content="Set a passcode so you can reopen later with Roll No. Login (important for SSC Eduquity sheets, which omit DOB). Or sign in with Google to save across devices.">
              <button
                type="button"
                aria-label="Passcode help"
                className="text-muted-foreground hover:text-foreground"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </ActionTooltip>
          </div>
          <Input
            id="sub-pass"
            type="password"
            autoComplete="new-password"
            placeholder="Min 4 chars (for Roll Login)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>

      {exam.extraFieldsSchema.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
          <p className="mb-2.5 text-[11px] font-bold tracking-wider text-accent-text uppercase">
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
                      className="h-4 w-4 accent-accent"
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

      {/* Live Verification Summary Strip */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[11px] font-medium",
          verticalCategory
            ? "border-success-border bg-success-soft/60 text-success-foreground"
            : "border-warning-border bg-warning-soft/60 text-warning-foreground",
        )}
      >
        {verticalCategory && regionCode ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warning" />
        )}
        <span>
          {!verticalCategory ? (
            "Tap your Category (UR / OBC / EWS / SC / ST) above before submitting."
          ) : !regionCode ? (
            isRrbExam ? (
              "Choose your applied RRB Zone above before submitting."
            ) : (
              "Choose your application/domicile State / UT above before submitting."
            )
          ) : (
            <>
              Submitting as:{" "}
              <strong className="font-mono">
                {verticalCategory}
                {horizontalCategory !== "NONE"
                  ? ` (${horizontalCategory})`
                  : ""}
                {" · "}
                {gender === "NONE" ? "Gender: Unset" : gender}
                {" · "}
                {regionCode}
                {" · "}
                {paperLanguage}
              </strong>
            </>
          )}
        </span>
      </div>

      <label className="flex cursor-pointer items-start gap-2 pt-0.5 text-[11px] text-muted-foreground">
        <input
          type="checkbox"
          checked={consentChecked}
          onChange={(e) => setConsentChecked(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded accent-accent"
        />
        <span>
          By submitting this form, you agree that your exam data will be used to
          generate personalized reports and aggregated insights.{" "}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setConsentOpen(true);
            }}
            className="font-bold text-accent-text hover:underline"
          >
            View More
          </button>
        </span>
      </label>
    </div>
  );

  const tabItems: Array<{
    key: EntryTab;
    label: string;
    icon: typeof Link2;
  }> = [
    { key: "url", label: "By URL", icon: Link2 },
    ...(PUBLIC_HTML_UPLOAD_ENABLED
      ? [{ key: "upload" as const, label: "Upload HTML", icon: CloudUpload }]
      : []),
    { key: "login", label: "Roll No. Login", icon: IdCard },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4">
        {/* Enhanced Returning-Candidate Banner */}
        <AnimatePresence>
          {lastResult && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-2xl border border-success-border bg-success-soft p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success text-on-solid shadow-xs">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-success-foreground">
                      Your Result Is Ready
                    </h2>
                    <p className="mt-0.5 text-xs text-success-foreground/90">
                      Jump straight back to your saved scorecard — no need to
                      submit again.
                    </p>
                    {(lastResult.candidateName || lastResult.rollNumber) && (
                      <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-success-border bg-surface/80 px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                        {lastResult.candidateName && (
                          <span>{lastResult.candidateName}</span>
                        )}
                        {lastResult.rollNumber && (
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {lastResult.rollNumber}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFormExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-success-border bg-surface/75 px-2.5 py-1 text-[11px] font-semibold text-success-foreground transition-colors hover:bg-surface"
                >
                  {formExpanded ? "Hide form" : "Submit another"}
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform",
                      formExpanded && "rotate-180",
                    )}
                  />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <Link
                  href={`/scorecard/${lastResult.submissionId}`}
                  className="inline-flex h-10 min-w-[190px] flex-1 items-center justify-center gap-2 rounded-xl bg-success px-4 text-xs font-bold text-on-solid shadow-xs transition-colors hover:bg-success/90"
                >
                  <TrendingUp className="h-4 w-4" />
                  Check Your Rank &amp; Score
                </Link>
                {savedShareToken && (
                  <Link
                    href={`/compare?t=${encodeURIComponent(savedShareToken)}`}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-accent-border bg-surface px-3.5 text-xs font-bold text-accent-text transition-colors hover:bg-accent-soft"
                  >
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    Compare with Friend
                  </Link>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearLastResult}
                  className="h-10 border-danger-border bg-danger-soft text-xs font-bold text-danger-foreground hover:bg-danger-soft/80"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary 3-Tab Submission Workspace */}
        <AnimatePresence initial={false}>
          {formExpanded && (
            <motion.section
              key="submission-card"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs"
            >
              {/* Crisp Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 px-5 py-4 sm:px-6">
                <div className="space-y-0.5">
                  <h1 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                    {lastResult ? "Submit Another Answer Key" : exam.name}
                  </h1>
                  <p className="text-xs text-muted-foreground">
                    {PUBLIC_HTML_UPLOAD_ENABLED
                      ? "Paste your official URL, upload saved HTML, or retrieve an existing scorecard by roll number."
                      : "Paste your official answer-key URL, or reopen a saved scorecard with Roll No. + passcode."}
                  </p>
                </div>
                <a
                  href="#exam-video-guide"
                  className="inline-flex items-center gap-1 rounded-full border border-danger-border bg-danger-soft px-2.5 py-1 text-[11px] font-bold text-danger-foreground lg:hidden"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Guide
                </a>
              </div>

              {/* Entry Tabs with dynamic column count and layoutId indicator */}
              <div className="border-b border-border/70 bg-background/50 px-4 pt-3 pb-3 sm:px-6">
                <div
                  role="tablist"
                  aria-label="Scorecard entry method"
                  className={cn(
                    "grid gap-1 rounded-xl border border-border bg-surface p-1",
                    tabItems.length === 2 ? "grid-cols-2" : "grid-cols-3",
                  )}
                >
                  {tabItems.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(item.key)}
                        className={cn(
                          "relative flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors",
                          active
                            ? "text-accent-foreground"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="exam-entry-tab-pill"
                            transition={{
                              type: "spring",
                              stiffness: 380,
                              damping: 32,
                            }}
                            className="absolute inset-0 rounded-lg bg-accent shadow-xs"
                          />
                        )}
                        <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                        <span className="relative z-10 truncate">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <AnimatePresence mode="wait" initial={false}>
                  {tab === "url" && (
                    <motion.div
                      key="tab-url"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      {/* Resilient Live Queue Waiting Card (preserved 100%) */}
                      {activeJobId &&
                        jobQuery.data &&
                        (() => {
                          const job = jobQuery.data;
                          const checkedSec = jobQuery.dataUpdatedAt
                            ? Math.max(
                                0,
                                Math.floor(
                                  (nowTickMs - jobQuery.dataUpdatedAt) / 1000,
                                ),
                              )
                            : 0;
                          const targetTs =
                            job.hostState === "OPEN" && job.hostPausedUntil
                              ? new Date(job.hostPausedUntil).getTime()
                              : job.status === "REQUEUED" && job.nextRunAt
                                ? new Date(job.nextRunAt).getTime()
                                : 0;
                          const countdownSec =
                            targetTs > nowTickMs
                              ? Math.ceil((targetTs - nowTickMs) / 1000)
                              : 0;
                          const formatCountdown = (s: number) =>
                            s >= 60
                              ? `${Math.floor(s / 60)}m ${s % 60}s`
                              : `${s}s`;
                          const stepIndex =
                            job.status === "COMPLETED"
                              ? 2
                              : job.status === "FETCHING" ||
                                  (job.loadedParts ?? 0) > 0
                                ? 1
                                : 0;
                          return (
                            <div
                              className={cn(
                                "space-y-3 rounded-xl border p-4 text-xs",
                                job.status === "FAILED"
                                  ? "border-warning-border bg-warning-soft"
                                  : "border-accent-border bg-accent-soft",
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5">
                                  {job.status === "FAILED" ? (
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                                  ) : job.status === "REQUEUED" ||
                                    job.hostState === "OPEN" ? (
                                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                                  ) : (
                                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-accent" />
                                  )}
                                  <div className="space-y-1">
                                    <p className="font-bold text-foreground">
                                      {job.status === "FAILED"
                                        ? "SSC server did not respond in time"
                                        : job.hostState === "OPEN"
                                          ? "Waiting — SSC server is busy right now"
                                          : job.status === "REQUEUED"
                                            ? "Waiting — scheduled for automatic retry"
                                            : job.status === "FETCHING"
                                              ? "Fetching your answer sheet from SSC..."
                                              : "Waiting in queue"}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      {job.message}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  aria-label="Dismiss waiting status"
                                  onClick={() => setPersistedJobId(null)}
                                  className="rounded p-1 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {job.status !== "FAILED" && (
                                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                                  {[
                                    { idx: 0, label: "1. Queued" },
                                    { idx: 1, label: "2. Fetching SSC" },
                                    { idx: 2, label: "3. Ready" },
                                  ].map((step) => {
                                    const active = stepIndex === step.idx;
                                    const done = stepIndex > step.idx;
                                    return (
                                      <div
                                        key={step.label}
                                        className="space-y-1"
                                      >
                                        <div
                                          className={cn(
                                            "h-1.5 rounded-full transition-all",
                                            done
                                              ? "bg-success"
                                              : active
                                                ? "animate-pulse bg-accent"
                                                : "bg-accent-border/70",
                                          )}
                                        />
                                        <span
                                          className={cn(
                                            "block truncate font-semibold",
                                            done
                                              ? "text-success-foreground"
                                              : active
                                                ? "text-accent-text"
                                                : "text-muted-foreground",
                                          )}
                                        >
                                          {step.label}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {job.totalParts !== null &&
                                job.totalParts !== undefined &&
                                job.totalParts > 1 &&
                                (job.loadedParts ?? 0) > 0 && (
                                  <div className="space-y-1">
                                    <span className="inline-flex items-center rounded-full border border-accent-border bg-accent/15 px-2 py-0.5 font-mono text-[10px] font-bold text-accent-text tabular-nums">
                                      {job.loadedParts}/{job.totalParts}{" "}
                                      sections loaded
                                    </span>
                                    <div className="h-1.5 max-w-xs overflow-hidden rounded-full bg-accent-border">
                                      <div
                                        className="h-full rounded-full bg-accent transition-all duration-300"
                                        style={{
                                          width: `${Math.min(
                                            100,
                                            Math.round(
                                              ((job.loadedParts ?? 0) /
                                                job.totalParts) *
                                                100,
                                            ),
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                )}

                              {job.status !== "FAILED" && (
                                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground tabular-nums">
                                  <span>
                                    {countdownSec > 0
                                      ? job.hostState === "OPEN"
                                        ? `SSC pause ends in ~${formatCountdown(countdownSec)}`
                                        : `Next retry in ${formatCountdown(countdownSec)}`
                                      : `${job.position > 0 ? `${job.position} ahead · ` : ""}Est. wait ~${job.estimatedWaitSeconds}s`}
                                    {job.requeueRound > 0
                                      ? ` · retry wave ${job.requeueRound}`
                                      : ""}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-success" />
                                    Checked {checkedSec}s ago
                                  </span>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2">
                                {job.status !== "FAILED" && notifSupported && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      notifyEnabled ? "default" : "outline"
                                    }
                                    onClick={() => void handleToggleNotify()}
                                    className="h-7 gap-1.5 text-[11px]"
                                  >
                                    {notifyEnabled ? (
                                      <>
                                        <BellRing className="h-3.5 w-3.5" />
                                        Alert On
                                      </>
                                    ) : (
                                      <>
                                        <Bell className="h-3.5 w-3.5" />
                                        Notify me when ready
                                      </>
                                    )}
                                  </Button>
                                )}
                                {PUBLIC_HTML_UPLOAD_ENABLED &&
                                  job.fallbackRecommended && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setTab("upload")}
                                      className="h-7 gap-1.5 text-[11px]"
                                    >
                                      <CloudUpload className="h-3.5 w-3.5" />
                                      Upload saved HTML instead (unverified)
                                    </Button>
                                  )}
                              </div>

                              <div className="border-t border-current/10 pt-2 text-[10.5px] text-muted-foreground">
                                <p>
                                  Safe to close &amp; come back later — your
                                  tracker is saved on this browser.
                                  Re-submitting the same link anytime won&apos;t
                                  create a duplicate.
                                </p>
                                <p className="mt-0.5 opacity-85">
                                  SSC सर्वर धीमा होने पर आपका लिंक सुरक्षित कतार में
                                  रहता है। आप बाद में भी रोल नंबर या उसी लिंक से देख
                                  सकते हैं।
                                </p>
                              </div>
                            </div>
                          );
                        })()}

                      <form
                        onSubmit={urlForm.handleSubmit((values) => {
                          const req = ensureCategoryAndConsent();
                          if (!req) return;
                          urlMutation.mutate({
                            url: values.url,
                            chosenCategory: req.verticalCategory,
                            chosenRegion: req.regionCode,
                          });
                        })}
                        className="space-y-4"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label
                              htmlFor="answer-key-url"
                              className="text-[11px] font-bold tracking-wider text-accent-text uppercase"
                            >
                              Answer Key URL{" "}
                              <span className="text-danger">*</span>
                            </Label>
                            <AnimatePresence mode="wait">
                              {portalInfo.portal !== "EMPTY" && (
                                <motion.div
                                  key={portalInfo.portal}
                                  initial={{ opacity: 0, scale: 0.92 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.92 }}
                                  transition={{ duration: 0.16 }}
                                >
                                  <Badge
                                    variant={
                                      portalInfo.valid ? "safe" : "warning"
                                    }
                                    className="gap-1 text-[10px]"
                                  >
                                    {portalInfo.valid ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <AlertCircle className="h-3 w-3" />
                                    )}
                                    {portalInfo.label}
                                  </Badge>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <Input
                                id="answer-key-url"
                                type="url"
                                autoComplete="url"
                                placeholder="https://sscexams.cbexams.com/... or https://ssc.digialm.com/..."
                                className="pr-8"
                                {...urlForm.register("url")}
                              />
                              {watchedUrl && (
                                <button
                                  type="button"
                                  aria-label="Clear URL"
                                  onClick={() =>
                                    urlForm.setValue("url", "", {
                                      shouldValidate: false,
                                    })
                                  }
                                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void handlePaste()}
                              className="h-9 shrink-0 border-accent-border bg-accent-soft px-3 font-semibold text-accent-text hover:bg-accent-soft/80"
                            >
                              <ClipboardPaste className="h-3.5 w-3.5" />
                              Paste
                            </Button>
                          </div>

                          {urlForm.formState.errors.url ? (
                            <p className="text-[11px] font-medium text-danger-foreground">
                              {urlForm.formState.errors.url.message}
                            </p>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              {portalInfo.hint}
                            </p>
                          )}

                          {examMismatch && (
                            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-danger-border bg-danger-soft/75 px-3.5 py-2.5 text-xs text-danger-foreground">
                              <span className="flex min-w-0 flex-1 items-start gap-2 leading-snug">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{examMismatch.message}</span>
                              </span>
                              {examMismatch.suggestedCycle && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="shrink-0 bg-surface font-semibold text-foreground"
                                  onClick={() => {
                                    const target = examMismatch.suggestedCycle;
                                    if (!target) return;
                                    const qs = examMismatch.attemptedUrl
                                      ? `?prefillUrl=${encodeURIComponent(examMismatch.attemptedUrl)}`
                                      : "";
                                    router.push(`/exam/${target.slug}${qs}`);
                                  }}
                                >
                                  Open {examMismatch.suggestedCycle.name}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>

                        {candidateDetailsGrid}

                        {!isSignedIn && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-border/70 bg-accent-soft/45 px-3.5 py-2 text-[11px] text-accent-text">
                            <span>
                              Sign in with Google to auto-save this scorecard
                              across devices — no claiming needed later.
                            </span>
                            <button
                              type="button"
                              onClick={() => setAuthModalOpen(true)}
                              className="shrink-0 font-bold underline underline-offset-2 hover:opacity-80"
                            >
                              Sign in (1 click)
                            </button>
                          </div>
                        )}

                        <Button
                          type="submit"
                          disabled={urlMutation.isPending}
                          loading={urlMutation.isPending}
                          loadingText="Fetching & Parsing..."
                          className="h-11 w-full rounded-xl bg-accent text-sm font-bold text-accent-foreground shadow-sm hover:bg-accent/90"
                        >
                          Calculate My Score &amp; Rank
                        </Button>
                      </form>
                    </motion.div>
                  )}

                  {tab === "upload" && (
                    <motion.div
                      key="tab-upload"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                    >
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const req = ensureCategoryAndConsent();
                          if (!req) return;
                          if (files.length === 0) {
                            setFileError(
                              "Please select a saved .html response sheet.",
                            );
                            return;
                          }
                          uploadMutation.mutate({
                            selectedFiles: files,
                            chosenCategory: req.verticalCategory,
                            chosenRegion: req.regionCode,
                          });
                        }}
                        className="space-y-4"
                      >
                        <div className="space-y-2">
                          <h3 className="text-[11px] font-bold tracking-wider text-accent-text uppercase">
                            Response Sheet HTML (Max 2 MB Total)
                          </h3>
                          <motion.label
                            htmlFor="exam-html-upload"
                            animate={
                              isDragging ? { scale: 1.01 } : { scale: 1 }
                            }
                            transition={{ duration: 0.15 }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setIsDragging(false);
                              handleFilesChange(e.dataTransfer.files);
                            }}
                            className={cn(
                              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
                              isDragging
                                ? "border-accent bg-accent-soft/75 ring-2 ring-accent/25"
                                : "border-border bg-surface-muted/40 hover:border-accent hover:bg-accent-soft/45",
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-12 w-12 items-center justify-center rounded-2xl transition-colors",
                                isDragging
                                  ? "bg-accent text-accent-foreground"
                                  : "bg-accent-soft text-accent",
                              )}
                            >
                              <FileCode2 className="h-6 w-6" />
                            </span>
                            <span className="text-xs font-bold text-foreground">
                              {isDragging
                                ? "Drop your .html file(s) right here"
                                : files.length === 0
                                  ? "Drag & drop saved .html / .htm file(s), or click to browse"
                                  : files.length === 1
                                    ? files[0]?.name
                                    : `${files.length} files selected (${(files.reduce((s, f) => s + f.size, 0) / 1024).toFixed(1)} KB total)`}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              Upload 1 file (TCS iON) or all 4 PART-A..D files
                              (SSC Eduquity), &le; 2 MB combined
                            </span>
                            <input
                              id="exam-html-upload"
                              type="file"
                              accept=".html,.htm,text/html"
                              multiple
                              className="sr-only"
                              onChange={(e) => {
                                handleFilesChange(e.target.files);
                                e.target.value = "";
                              }}
                            />
                          </motion.label>

                          {files.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {files.map((f, idx) => (
                                <span
                                  key={`${f.name}-${f.size}-${f.lastModified}`}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted/60 px-2.5 py-0.5 font-mono text-[10px]"
                                >
                                  <span className="max-w-[180px] truncate">
                                    {f.name}
                                  </span>
                                  <span className="text-muted-foreground tabular-nums">
                                    {Math.round(f.size / 1024)} KB
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${f.name}`}
                                    className="text-muted-foreground hover:text-danger"
                                    onClick={() =>
                                      setFiles((prev) =>
                                        prev.filter((_, i) => i !== idx),
                                      )
                                    }
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          {fileError && (
                            <p className="text-xs font-medium text-danger-foreground">
                              {fileError}
                            </p>
                          )}

                          <p className="rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-[11px] text-warning-foreground">
                            Fallback HTML uploads calculate your score
                            immediately, but are marked{" "}
                            <strong>Unverified</strong> and excluded from
                            official ranks until fetched via an official SSC
                            link.
                          </p>
                        </div>

                        {candidateDetailsGrid}

                        <Button
                          type="submit"
                          disabled={uploadMutation.isPending}
                          loading={uploadMutation.isPending}
                          loadingText="Uploading & Parsing..."
                          className="h-11 w-full rounded-xl bg-accent text-sm font-bold text-accent-foreground shadow-sm hover:bg-accent/90"
                        >
                          Upload HTML &amp; Calculate Score
                        </Button>
                      </form>
                    </motion.div>
                  )}

                  {tab === "login" && (
                    <motion.div
                      key="tab-login"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="rounded-xl border border-accent-border bg-accent-soft/50 p-4 text-xs text-accent-text">
                        <p className="font-bold">Already submitted before?</p>
                        <p className="mt-0.5 text-[11px] opacity-90">
                          Retrieve your saved scorecard, live ranks, and updated
                          final answer-key diffs instantly without re-fetching
                          from SSC.
                        </p>
                      </div>

                      <form
                        onSubmit={loginForm.handleSubmit((v) =>
                          loginMutation.mutate(v),
                        )}
                        className="space-y-4"
                      >
                        <div className="grid items-end gap-3.5 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label
                              htmlFor="quick-roll"
                              className="flex items-baseline justify-between gap-1 text-xs font-semibold whitespace-nowrap"
                            >
                              <span>
                                Roll Number{" "}
                                <span className="text-danger">*</span>
                              </span>
                            </Label>
                            <Input
                              id="quick-roll"
                              className="font-mono tabular-nums"
                              placeholder="Enter roll number"
                              {...loginForm.register("rollNumber")}
                            />
                            {loginForm.formState.errors.rollNumber && (
                              <p className="text-[11px] text-danger-foreground">
                                {loginForm.formState.errors.rollNumber.message}
                              </p>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            <Label
                              htmlFor="quick-pass"
                              className="flex items-baseline justify-between gap-1 text-xs font-semibold whitespace-nowrap"
                            >
                              <span>Passcode</span>
                              <span className="text-[10.5px] font-normal text-muted-foreground">
                                Set on submit
                              </span>
                            </Label>
                            <Input
                              id="quick-pass"
                              type="password"
                              autoComplete="current-password"
                              placeholder="Enter passcode"
                              {...loginForm.register("password")}
                            />
                          </div>
                        </div>

                        <p className="text-[11px] leading-snug text-muted-foreground">
                          No passcode set? Entering your roll number opens a{" "}
                          <strong className="text-foreground">
                            privacy-safe guest preview
                          </strong>{" "}
                          (hides personal info). Sign in &amp;{" "}
                          <button
                            type="button"
                            onClick={() => setClaimModalOpen(true)}
                            className="font-semibold text-accent-text hover:underline"
                          >
                            claim it
                          </button>{" "}
                          anytime for full details &amp; key updates.
                        </p>

                        {loginNeedsUrlHint && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-border bg-warning-soft/70 px-3.5 py-2.5 text-xs text-warning-foreground">
                            <span className="min-w-0 flex-1 leading-snug">
                              {loginNeedsUrlHint}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setLoginNeedsUrlHint(null);
                                  setTab("url");
                                }}
                                className="bg-surface"
                              >
                                Go to By URL
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setClaimModalOpen(true)}
                                className="bg-surface"
                              >
                                Claim Now
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>
                            Sign in with an account to edit details or check
                            final keys from any device.
                          </span>
                          <button
                            type="button"
                            onClick={() => setResetOpen((prev) => !prev)}
                            className="font-semibold text-accent-text hover:underline"
                          >
                            {resetOpen ? "Hide reset form" : "Forgot passcode?"}
                          </button>
                        </div>

                        <Button
                          type="submit"
                          disabled={loginMutation.isPending}
                          loading={loginMutation.isPending}
                          loadingText="Retrieving Scorecard..."
                          className="h-11 w-full rounded-xl bg-accent text-sm font-bold text-accent-foreground shadow-sm hover:bg-accent/90"
                        >
                          Retrieve Saved Scorecard
                        </Button>
                      </form>

                      {resetOpen && (
                        <div className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4">
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-foreground">
                              Update or Clear Passcode (Owner Account Required)
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              For security, only the signed-in owner of this
                              scorecard can change or clear its passcode.
                            </p>
                          </div>
                          {!isSignedIn ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent-border/70 bg-accent-soft/50 px-3 py-2 text-[11px] text-accent-text">
                              <span>
                                Sign in first, then claim or update your
                                scorecard passcode.
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="shrink-0 bg-surface"
                                onClick={() => setAuthModalOpen(true)}
                              >
                                Sign In
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="space-y-2">
                                <Input
                                  type="url"
                                  placeholder="https://sscexams.cbexams.com/.../ViewCandResponse.aspx?enckey=..."
                                  value={resetUrl}
                                  onChange={(e) => setResetUrl(e.target.value)}
                                />
                                <Input
                                  type="password"
                                  placeholder="New passcode (optional, min 4 chars)"
                                  value={resetNewPass}
                                  onChange={(e) =>
                                    setResetNewPass(e.target.value)
                                  }
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setClaimModalOpen(true)}
                                  className="text-[11px] font-semibold text-accent-text hover:underline"
                                >
                                  Haven&apos;t claimed it yet?
                                </button>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    !resetUrl.trim() ||
                                    resetPasscodeMutation.isPending
                                  }
                                  onClick={() => resetPasscodeMutation.mutate()}
                                >
                                  {resetPasscodeMutation.isPending
                                    ? "Updating..."
                                    : "Update Passcode"}
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Bilingual Privacy & Data Usage Notice Modal */}
        <Dialog open={consentOpen} onOpenChange={setConsentOpen}>
          <DialogContent className="max-w-lg rounded-2xl">
            <div className="space-y-1 pr-6">
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck className="h-4 w-4 text-success" />
                Data Usage, Retention &amp; Privacy Notice
              </DialogTitle>
              <DialogDescription className="text-xs">
                Plain-language notice (English &amp; हिन्दी) — how your response
                sheet is processed and protected.
              </DialogDescription>
            </div>
            <div className="mt-2 space-y-3 text-xs leading-relaxed text-muted-foreground">
              <ul className="list-disc space-y-1.5 pl-4">
                <li>
                  <strong className="text-foreground">Private storage:</strong>{" "}
                  Your full response sheet and metadata are stored privately in
                  internal encrypted storage strictly to compute your marks,
                  shift ranks, and answer-key revisions.
                </li>
                <li>
                  <strong className="text-foreground">
                    No third-party sales:
                  </strong>{" "}
                  Your personal records and raw HTML files are never sold or
                  shared with third parties.
                </li>
                <li>
                  <strong className="text-foreground">
                    Public leaderboard:
                  </strong>{" "}
                  Other candidates&apos; names and roll numbers are masked on
                  the public Top Rankers board.
                </li>
                <li>
                  <strong className="text-foreground">
                    Provisional estimates:
                  </strong>{" "}
                  RankPulse is not affiliated with SSC, RRB, or any government
                  exam board.
                </li>
              </ul>
              <div className="rounded-xl border border-border bg-surface-muted/50 p-3 text-[11px]">
                आपकी रिस्पॉन्स शीट केवल आपके मार्क्स, रैंक और फाइनल की अपडेट गणना के लिए
                निजी व एन्क्रिप्टेड स्टोरेज में सुरक्षित रखी जाती है। यह किसी तीसरे पक्ष को
                नहीं बेची जाती और सार्वजनिक टॉप रैंकर्स बोर्ड पर अन्य अभ्यर्थियों के नाम
                मास्क किए जाते हैं।
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConsentOpen(false)}
                >
                  Close
                </Button>
                <Link
                  href="/privacy"
                  className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-xs font-bold text-accent-foreground hover:bg-accent/90"
                >
                  Full Privacy Policy
                </Link>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <QuickAuthModal
          open={authModalOpen}
          onOpenChange={setAuthModalOpen}
          nextPath={`/exam/${exam.slug}`}
          title="Save this scorecard automatically"
          description="Sign in once with Google to keep your scorecards, ranks, and final key updates synced across devices."
        />

        <ClaimScorecardDialog
          open={claimModalOpen}
          onOpenChange={setClaimModalOpen}
          examCycleId={exam.id}
          examName={exam.name}
          lockExamCycle
          onClaimed={(subId) => {
            saveLastResult({ submissionId: subId });
            router.push(`/scorecard/${subId}`);
          }}
        />
      </div>
    </MotionConfig>
  );
}
