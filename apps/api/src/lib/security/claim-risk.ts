import { storage } from "../storage/cache";

export type ClaimRiskSignal =
  | "MULTI_ROLL_SAME_CYCLE"
  | "PAST_DOB_MISMATCH"
  | "EXISTING_PASSCODE_SET"
  | "PAST_NAME_MISMATCH"
  | "HIGH_FAILED_VELOCITY"
  | "RAPID_MULTI_CLAIM"
  | "NAME_MISMATCH"
  | "PAST_GENDER_MISMATCH"
  | "PAST_CATEGORY_MISMATCH"
  | "PAST_IDENTITY_MATCH";

export interface PastOwnedSubmissionSummary {
  examCycleId: string;
  candidateKey: string | null;
  candidateName: string;
  dobIso: string | null;
  gender: string;
  verticalCategory: string;
}

export interface ClaimRiskEvaluation {
  score: number;
  verdict: "ALLOW" | "WARN" | "BLOCK";
  signals: ClaimRiskSignal[];
  userMessage: string | null;
}

const HONORIFIC_AND_NOISE = new Set([
  "MR",
  "MS",
  "MRS",
  "MISS",
  "SMT",
  "SHRI",
  "SRI",
  "KM",
  "KUM",
  "KUMARI",
  "DR",
  "PROF",
  "MD",
  "MOHD",
]);

function extractMeaningfulTokens(name: string | null | undefined): string[] {
  if (!name) return [];
  const raw = name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !HONORIFIC_AND_NOISE.has(t));
  return [...new Set(raw)];
}

/**
 * Checks whether two names share at least one meaningful token (handles middle
 * names, initials, order swaps, and honorifics without brittle exact matching).
 */
export function namesShareMeaningfulToken(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const ta = extractMeaningfulTokens(a);
  const tb = extractMeaningfulTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const setB = new Set(tb);
  if (ta.some((t) => setB.has(t))) return true;
  // Tolerate minor 1-letter spelling differences on longer tokens (e.g. ANKIT vs ANKITH).
  return ta.some((x) =>
    tb.some((y) => {
      if (x.length < 4 || y.length < 4) return false;
      const maxLen = Math.max(x.length, y.length);
      if (Math.abs(x.length - y.length) > 1) return false;
      let mismatches = 0;
      const minLen = Math.min(x.length, y.length);
      for (let i = 0; i < minLen; i++) {
        if (x[i] !== y[i]) mismatches++;
        if (mismatches > 1) return false;
      }
      return mismatches + (maxLen - minLen) <= 1;
    }),
  );
}

/** Deterministic cross-exam claim legitimacy & fake-claim scorer. */
export function evaluateClaimRisk(params: {
  isAdminBypass?: boolean;
  accountName: string | null | undefined;
  target: {
    examCycleId: string;
    candidateKey: string | null;
    candidateName: string;
    dobIso: string | null;
    gender: string;
    verticalCategory: string;
    hasExistingPasscode: boolean;
  };
  providedPasscodeVerified?: boolean;
  pastOwned: PastOwnedSubmissionSummary[];
  recentFailedAttempts: number;
  recentSuccessfulClaims: number;
}): ClaimRiskEvaluation {
  const signals: ClaimRiskSignal[] = [];
  let score = 0;

  // Never bypass passcode on existing passcode-protected rows.
  if (params.target.hasExistingPasscode && !params.providedPasscodeVerified) {
    signals.push("EXISTING_PASSCODE_SET");
    score += 60;
  }

  // SUPER_ADMIN accounts skip multi-roll & cross-exam identity blocks for QA testing.
  if (!params.isAdminBypass) {
    const hasDifferentRollInSameCycle = params.pastOwned.some(
      (p) =>
        p.examCycleId === params.target.examCycleId &&
        Boolean(params.target.candidateKey) &&
        Boolean(p.candidateKey) &&
        p.candidateKey !== params.target.candidateKey,
    );
    if (hasDifferentRollInSameCycle) {
      signals.push("MULTI_ROLL_SAME_CYCLE");
      score += 70;
    }

    const otherOwned = params.pastOwned.filter(
      (p) =>
        !(
          p.examCycleId === params.target.examCycleId &&
          p.candidateKey &&
          p.candidateKey === params.target.candidateKey
        ),
    );

    if (otherOwned.length > 0) {
      // Strongest cross-exam official signal: DOB mismatch when BOTH sheets parsed a real DOB.
      if (params.target.dobIso) {
        const dobRows = otherOwned.filter((p) => Boolean(p.dobIso));
        if (
          dobRows.length > 0 &&
          !dobRows.some((p) => p.dobIso === params.target.dobIso)
        ) {
          signals.push("PAST_DOB_MISMATCH");
          score += 65;
        }
      }

      // Primary 100%-present official anchor: legal candidateName from HTML.
      const matchedNameRow = otherOwned.find((p) =>
        namesShareMeaningfulToken(p.candidateName, params.target.candidateName),
      );
      if (matchedNameRow) {
        signals.push("PAST_IDENTITY_MATCH");
        // Only grant the name-match trust discount when no hard official disqualifier fired.
        if (
          !signals.includes("MULTI_ROLL_SAME_CYCLE") &&
          !signals.includes("PAST_DOB_MISMATCH")
        ) {
          score -= 25;
        }
      } else {
        signals.push("PAST_NAME_MISMATCH");
        score += 50;
      }

      // Gentle self-reported soft checks (answer keys omit gender; category can change).
      if (
        params.target.gender === "MALE" ||
        params.target.gender === "FEMALE"
      ) {
        const explicitGenderRows = otherOwned.filter(
          (p) => p.gender === "MALE" || p.gender === "FEMALE",
        );
        if (
          explicitGenderRows.length > 0 &&
          !explicitGenderRows.some((p) => p.gender === params.target.gender)
        ) {
          signals.push("PAST_GENDER_MISMATCH");
          score += 15;
        }
      }

      if (
        params.target.verticalCategory &&
        !otherOwned.some(
          (p) => p.verticalCategory === params.target.verticalCategory,
        )
      ) {
        signals.push("PAST_CATEGORY_MISMATCH");
        score += 10;
      }
    }

    // Soft check against Google/account display name (handles nicknames/handles safely).
    if (
      params.accountName &&
      !namesShareMeaningfulToken(
        params.accountName,
        params.target.candidateName,
      )
    ) {
      signals.push("NAME_MISMATCH");
      score += 20;
    }

    if (params.recentFailedAttempts >= 3) {
      signals.push("HIGH_FAILED_VELOCITY");
      score += 40;
    }

    if (params.recentSuccessfulClaims >= 4) {
      signals.push("RAPID_MULTI_CLAIM");
      score += 30;
    }
  }

  const boundedScore = Math.max(0, score);
  let verdict: ClaimRiskEvaluation["verdict"] = "ALLOW";
  if (boundedScore >= 60) verdict = "BLOCK";
  else if (boundedScore >= 20) verdict = "WARN";

  let userMessage: string | null = null;
  if (verdict === "BLOCK") {
    if (signals.includes("EXISTING_PASSCODE_SET")) {
      userMessage =
        "This scorecard is protected by a passcode. Enter its passcode on the Roll + Passcode tab to claim it.";
    } else if (signals.includes("MULTI_ROLL_SAME_CYCLE")) {
      userMessage =
        "Your account already owns a different scorecard in this exam cycle. Each student account can only claim one roll number per exam.";
    } else if (signals.includes("PAST_DOB_MISMATCH")) {
      userMessage =
        "This scorecard's Date of Birth does not match the scorecards already linked to your account.";
    } else if (signals.includes("PAST_NAME_MISMATCH")) {
      userMessage =
        "This scorecard's candidate details do not match your previously saved scorecards on this account.";
    } else {
      userMessage =
        "Too many suspicious or repeated claim attempts detected. Please wait 15 minutes and try again.";
    }
  } else if (verdict === "WARN") {
    userMessage =
      "Your account name differs from the candidate name on this scorecard. Make sure you are claiming your own sheet.";
  }

  return { score: boundedScore, verdict, signals, userMessage };
}

const CLAIM_VELOCITY_WINDOW_SEC = 15 * 60;
const FAILED_KEY_PREFIX = "claim-risk:failed:";
const SUCCESS_KEY_PREFIX = "claim-risk:success:";

async function readWindowCount(key: string): Promise<number> {
  const nowMs = Date.now();
  const entry = await storage.getItem<{ count?: number; expiresAt?: number }>(
    key,
  );
  if (
    !entry ||
    typeof entry.expiresAt !== "number" ||
    entry.expiresAt <= nowMs
  ) {
    return 0;
  }
  return typeof entry.count === "number" ? entry.count : 0;
}

async function incrementWindowCount(key: string): Promise<number> {
  const nowMs = Date.now();
  const current = await readWindowCount(key);
  const next = current + 1;
  await storage.setItem(
    key,
    { count: next, expiresAt: nowMs + CLAIM_VELOCITY_WINDOW_SEC * 1000 },
    { ttl: CLAIM_VELOCITY_WINDOW_SEC },
  );
  return next;
}

export async function getFailedClaimAttempts(userId: string): Promise<number> {
  return readWindowCount(`${FAILED_KEY_PREFIX}${userId}`);
}

export async function recordFailedClaimAttempt(
  userId: string,
): Promise<number> {
  return incrementWindowCount(`${FAILED_KEY_PREFIX}${userId}`);
}

export async function getRecentSuccessfulClaims(
  userId: string,
): Promise<number> {
  return readWindowCount(`${SUCCESS_KEY_PREFIX}${userId}`);
}

export async function recordSuccessfulClaim(userId: string): Promise<number> {
  return incrementWindowCount(`${SUCCESS_KEY_PREFIX}${userId}`);
}
