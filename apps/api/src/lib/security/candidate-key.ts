import { createHmac } from "node:crypto";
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
