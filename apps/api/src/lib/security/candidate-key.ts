import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../env";

const DEV_FALLBACK_HMAC_SECRET = "dev-only-rankmitra-candidate-hmac-secret";

function getHmacSecret(secretOverride?: string): string {
  return (
    secretOverride ??
    env.CANDIDATE_HMAC_SECRET ??
    env.BETTER_AUTH_SECRET ??
    DEV_FALLBACK_HMAC_SECRET
  );
}

/**
 * Computes a server-secret HMAC-SHA256 candidate key from a normalized roll number.
 * Prevents offline dictionary guessing of plain roll-number hashes while enforcing
 * unique counting per (exam_cycle_id, candidate_key).
 */
export function computeCandidateKey(
  rollNumber: string,
  secretOverride?: string,
): string {
  const normalized = rollNumber.trim().toUpperCase();
  return createHmac("sha256", getHmacSecret(secretOverride))
    .update(normalized)
    .digest("hex");
}

/**
 * Issues a deterministic server-signed owner token proving a browser submitted
 * this scorecard originally (used for one-time 24h self-correction auto-approval).
 */
export function computeSubmissionOwnerToken(
  submissionId: string,
  secretOverride?: string,
): string {
  return createHmac("sha256", getHmacSecret(secretOverride))
    .update(`owner:${submissionId}`)
    .digest("hex");
}

export function verifySubmissionOwnerToken(
  submissionId: string,
  token: string | undefined | null,
  secretOverride?: string,
): boolean {
  if (!token || typeof token !== "string") return false;
  const expected = computeSubmissionOwnerToken(submissionId, secretOverride);
  if (token.length !== expected.length) return false;
  try {
    return timingSafeEqual(
      Buffer.from(token, "hex"),
      Buffer.from(expected, "hex"),
    );
  } catch {
    return false;
  }
}
