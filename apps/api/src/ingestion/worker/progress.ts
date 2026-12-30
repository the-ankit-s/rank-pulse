import type {
  FetchJobStatus,
  Gender,
  HorizontalCategory,
  PaperLanguage,
  ParsedResponseSheet,
  RegionCode,
  SubmissionPartialProgress,
  VerticalCategory,
} from "@repo/shared";
import { NORMALIZED_SUBJECTS } from "@repo/shared";

export interface EnqueueMeta {
  examCycleId: string;
  url: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode?: RegionCode;
  paperLanguage: PaperLanguage;
  password?: string;
  extraFields: Record<string, unknown>;
  /** When true, bypasses local cached HTML once to fetch a newly republished SSC final key. */
  forceRefetch?: boolean;
  /** When set (refresh-final-key), strictly binds the queued job & waiter to this candidateKey. */
  expectedCandidateKey?: string;
  /** Links a refresh-final-key waiter to its originating submission. */
  refreshSubmissionId?: string;
  /** Authenticated better-auth user.id to auto-link newly created submissions. */
  userId?: string | null;
}

export function estimateWaitSeconds(
  position: number,
  hostConcurrency: number,
): number {
  const effectiveSlots = Math.max(1, hostConcurrency);
  return Math.max(2, Math.ceil(((position + 1) / effectiveSlots) * 4));
}

export function buildStatusMessage(params: {
  status: FetchJobStatus;
  position: number;
  hostState: "CLOSED" | "OPEN" | "HALF_OPEN";
  attemptCount: number;
  maxAttemptsPerWave?: number;
  loadedParts?: number;
  totalParts?: number | null;
  hasSubmission?: boolean;
}): string {
  if (params.status === "COMPLETED") {
    return "Your answer sheet is ready.";
  }
  if (params.status === "FAILED") {
    return "SSC's server could not respond after multiple automatic retries. You can upload the saved HTML file directly as an unverified score.";
  }
  if (
    params.totalParts &&
    params.totalParts > 1 &&
    (params.loadedParts ?? 0) > 0 &&
    (params.loadedParts ?? 0) < params.totalParts
  ) {
    if (params.hasSubmission === false) {
      return `Loaded ${params.loadedParts} of ${params.totalParts} sections safely — waiting for the next section with your Roll No. & Name before opening your scorecard.`;
    }
    return `Loaded ${params.loadedParts} of ${params.totalParts} sections — fetching remaining sections automatically from SSC.`;
  }
  if (params.hostState === "OPEN") {
    return "SSC server is busy right now — fetching is paused briefly and your link is safely waiting in queue.";
  }
  if (params.status === "REQUEUED") {
    return "SSC server is slow right now — your sheet is requeued and we'll automatically retry shortly.";
  }
  if (params.status === "FETCHING") {
    return "Fetching your response sheet from SSC...";
  }
  if (params.attemptCount > 0) {
    const cap = params.maxAttemptsPerWave ?? 3;
    return `Waiting to retry automatically (attempt ${params.attemptCount + 1} of ${cap})...`;
  }
  return params.position > 0
    ? `Waiting in queue (${params.position} ahead of you)...`
    : "Waiting in queue — starting shortly...";
}

export function computeSiblingConcurrency(params: {
  breakerState: "CLOSED" | "OPEN" | "HALF_OPEN";
  currentConcurrency: number;
  remainingCount: number;
}): number {
  if (params.remainingCount <= 0) return 0;
  if (params.breakerState !== "CLOSED") return 1;
  return Math.min(
    2,
    Math.max(1, params.currentConcurrency),
    params.remainingCount,
  );
}

/**
 * Computes progressive section completion metadata for partial multi-part fetches.
 */
export function computePartialProgress(params: {
  loadedQuestions: ParsedResponseSheet["questions"];
  expectedSectionCounts?: Record<string, number | undefined>;
  loadedParts: number;
  totalParts: number;
  jobId: string | null;
  lastError: string | null;
}): SubmissionPartialProgress {
  const countsBySection = new Map<string, number>();
  for (const q of params.loadedQuestions) {
    countsBySection.set(
      q.normalizedSubject,
      (countsBySection.get(q.normalizedSubject) ?? 0) + 1,
    );
  }

  const targetSections = params.expectedSectionCounts
    ? Object.keys(params.expectedSectionCounts).filter(
        (s) => params.expectedSectionCounts?.[s] !== undefined,
      )
    : [...NORMALIZED_SUBJECTS];

  const loadedSections: string[] = [];
  const pendingSections: string[] = [];
  for (const sec of targetSections) {
    const got = countsBySection.get(sec) ?? 0;
    const needed = params.expectedSectionCounts?.[sec] ?? 1;
    if (got >= needed && got > 0) {
      loadedSections.push(sec);
    } else if (got > 0 && params.loadedParts >= params.totalParts) {
      loadedSections.push(sec);
    } else {
      pendingSections.push(sec);
    }
  }

  return {
    loadedParts: params.loadedParts,
    totalParts: Math.max(params.totalParts, params.loadedParts, 1),
    loadedSections,
    pendingSections,
    jobId: params.jobId,
    lastError: params.lastError,
    updatedAt: new Date().toISOString(),
  };
}

/** Checks whether merged metadata has all non-optional core fields required to display a partial scorecard. */
export function hasDisplayableMetadata(
  metadata: ParsedResponseSheet["metadata"],
): boolean {
  return (
    metadata.rollNumber.trim().length > 0 &&
    metadata.candidateName.trim().length > 0 &&
    metadata.examDate.trim().length > 0 &&
    metadata.examTime.trim().length > 0
  );
}

/**
 * Shared persistence helper for a fully parsed (and optionally verified) sheet.
 * Always stores `rawHtmlStorageKey` so local re-parses never re-hit SSC.
 */
