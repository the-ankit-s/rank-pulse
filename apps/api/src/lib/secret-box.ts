import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * Symmetric AES-256-GCM envelope helper for admin-managed secrets stored in Postgres
 * (e.g., Telegram Bot Token). Envelope format: `v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`.
 */

export function deriveSecretBoxKey(
  rawSecret: string | undefined | null,
): Buffer {
  if (!rawSecret || rawSecret.trim().length < 16) {
    throw new Error(
      "Cannot encrypt secret: set CAPTURE_ENCRYPTION_KEY or BETTER_AUTH_SECRET in .env first.",
    );
  }
  return createHash("sha256").update(rawSecret.trim()).digest();
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptSecret(envelope: string, key: Buffer): string {
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted secret envelope format");
  }
  const iv = Buffer.from(parts[1] ?? "", "base64");
  const tag = Buffer.from(parts[2] ?? "", "base64");
  const ciphertext = Buffer.from(parts[3] ?? "", "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSecretHint(
  secret: string | null | undefined,
): string | null {
  if (!secret) return null;
  const trimmed = secret.trim();
  if (trimmed.length === 0) return null;
  const tail = trimmed.slice(-4);
  return `••••${tail}`;
}
