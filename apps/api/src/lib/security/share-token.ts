import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../../env";

const uuidSchema = z.uuid();

const DEV_FALLBACK_SHARE_SECRET =
  "rankpulse-dev-share-token-secret-change-in-production";

function getShareSecret(): string {
  return (
    env.CANDIDATE_HMAC_SECRET ??
    env.BETTER_AUTH_SECRET ??
    DEV_FALLBACK_SHARE_SECRET
  );
}

function toBase64Url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function fromBase64Url(str: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const padded = str.replaceAll("-", "+").replaceAll("_", "/");
  const mod = padded.length % 4;
  const withPad = mod === 0 ? padded : `${padded}${"=".repeat(4 - mod)}`;
  return Buffer.from(withPad, "base64");
}

function computeSignature(body: string): Buffer {
  return createHmac("sha256", getShareSecret()).update(body).digest();
}

/**
 * Produces an unforgeable, stateless share token encoding only the submission ID.
 * Zero DB schema changes required; public routes return only safe masked metrics.
 */
export function signShareToken(submissionId: string): string {
  const payload = toBase64Url(
    Buffer.from(JSON.stringify({ id: submissionId })),
  );
  const body = `v1.${payload}`;
  const sig = toBase64Url(computeSignature(body));
  return `${body}.${sig}`;
}

export function verifyShareToken(
  token: string,
): { submissionId: string } | null {
  if (typeof token !== "string" || token.length < 20 || token.length > 260) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const payloadPart = parts[1];
  const sigPart = parts[2];
  if (!payloadPart || !sigPart) return null;

  const actualSig = fromBase64Url(sigPart);
  if (!actualSig) return null;

  const expectedSig = computeSignature(`v1.${payloadPart}`);
  if (
    actualSig.length !== expectedSig.length ||
    !timingSafeEqual(actualSig, expectedSig)
  ) {
    return null;
  }

  const rawPayload = fromBase64Url(payloadPart);
  if (!rawPayload) return null;

  try {
    const parsed = JSON.parse(rawPayload.toString("utf8")) as { id?: unknown };
    const validated = uuidSchema.safeParse(parsed.id);
    if (!validated.success) return null;
    return { submissionId: validated.data };
  } catch {
    return null;
  }
}
