import type { FetchJobStatus } from "@repo/shared";

export const QUEUE_STATUS_META: Record<
  FetchJobStatus,
  {
    label: string;
    badge: "info" | "warning" | "safe" | "reach" | "neutral";
  }
> = {
  QUEUED: { label: "Queued", badge: "info" },
  FETCHING: { label: "Fetching", badge: "info" },
  REQUEUED: { label: "Requeued", badge: "warning" },
  COMPLETED: { label: "Completed", badge: "safe" },
  FAILED: { label: "Failed", badge: "reach" },
};

const ERROR_CODE_TIPS: Record<string, string> = {
  SERVER_BUSY_PAGE:
    "Exam portal returned HTTP 200 with a 'server busy' HTML message. The completeness gate protected the DB — retrying later is safe.",
  TRUNCATED_HTML:
    "Response HTML was cut off mid-stream (missing closing tags or unexpectedly short). Re-fetch once the portal stabilizes.",
  MISSING_ROLL_NUMBER:
    "Roll number was blank or missing from the fetched sheet. Check whether the portal changed layout or returned a login screen.",
  MISSING_SECTIONS:
    "One or more expected sections were missing or short on the fetched sheet. Verify all multi-part links and parser rules.",
  INCOMPLETE_QUESTION_COUNT:
    "Parsed question count did not match the parser profile's expected count. Check if the portal sent a partial sheet or changed markup.",
  FETCH_TIMEOUT:
    "Upstream portal exceeded the configured fetch timeout. Lower Host Parallelism or raise Fetch Timeout in Settings (/admin/settings).",
  UPSTREAM_CONNECTION_RESET:
    "Upstream server closed the TCP connection mid-request. Worker retries automatically; check host stability if repeated.",
  UPSTREAM_ERROR:
    "Portal returned HTTP 429/5xx or dropped the connection. Host circuit breaker automatically slows down and pauses on bursts.",
  SSRF_BLOCKED:
    "URL redirected to or resolved to a blocked host/private IP. Verify the exam cycle's Allowed Hosts before retrying.",
  PARSER_NOT_ASSIGNED:
    "No active parser profile is assigned to this exam cycle. Assign one under Exam Cycles or Parser Sandbox before retrying.",
  ADMIN_CANCELLED:
    "Manually cancelled by an admin operator. Use Retry Now to place it back in the queue.",
};

export function getQueueErrorTip(code?: string | null): string | null {
  if (!code) return null;
  return ERROR_CODE_TIPS[code] ?? null;
}

/**
 * Masks sensitive query tokens (enckey, token, key, sig) in candidate response-sheet URLs
 * so admin screenshots or screen-shares never leak live student sheets.
 */
export function maskSheetUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    for (const [k, v] of u.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (
        lower === "enckey" ||
        lower === "token" ||
        lower === "key" ||
        lower === "sig"
      ) {
        const masked =
          v.length > 4 ? `${"•".repeat(6)}${v.slice(-3)}` : "••••••";
        u.searchParams.set(k, masked);
      }
    }
    const decoded = decodeURIComponent(u.toString());
    return decoded;
  } catch {
    return rawUrl.replace(/(enckey|token|key|sig)=([^&\s]+)/gi, "$1=••••••");
  }
}

export function formatQueueUrlSummary(rawUrl: string): {
  endpoint: string;
  maskedKey: string | null;
  fullMasked: string;
} {
  const fullMasked = maskSheetUrl(rawUrl);
  try {
    const u = new URL(rawUrl);
    const segments = u.pathname.split("/").filter(Boolean);
    const endpoint = segments[segments.length - 1] || u.hostname;
    let maskedKey: string | null = null;
    for (const [k, v] of u.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (
        lower === "enckey" ||
        lower === "token" ||
        lower === "key" ||
        lower === "sig"
      ) {
        maskedKey = v.length > 4 ? `••••${v.slice(-4)}` : "••••";
        break;
      }
    }
    return { endpoint, maskedKey, fullMasked };
  } catch {
    return { endpoint: rawUrl, maskedKey: null, fullMasked };
  }
}

export function formatAttemptLabel(
  attemptCount: number,
  requeueRound: number,
  maxAttemptsPerWave = 3,
): { primary: string; round: string | null } {
  const round = requeueRound > 0 ? `R${requeueRound}` : null;
  if (attemptCount === 0 && requeueRound > 0) {
    return { primary: "Retry queued", round };
  }
  const primary =
    attemptCount === 0
      ? "1st try"
      : `Retry ${attemptCount}/${maxAttemptsPerWave}`;
  return { primary, round };
}

export function formatAgeShort(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${seconds % 60}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export function formatBreakerCountdown(
  pausedUntil: string | null | undefined,
): string | null {
  if (!pausedUntil) return null;
  const ms = new Date(pausedUntil).getTime() - Date.now();
  if (ms <= 0) return "probing soon";
  return `resumes in ${Math.ceil(ms / 1000)}s`;
}
