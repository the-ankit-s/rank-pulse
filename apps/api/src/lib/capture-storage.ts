import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

const DEFAULT_CAPTURE_ROOT = resolve(process.cwd(), ".private-captures");

export interface StoredCapture {
  storageKey: string;
  sha256: string;
  byteLength: number;
  encrypted: boolean;
}

function resolveKeyBuffer(keyBase64?: string): Buffer | null {
  if (!keyBase64) return null;
  const buf = Buffer.from(keyBase64, "base64");
  if (buf.length !== 32) {
    throw new Error(
      "CAPTURE_ENCRYPTION_KEY must be a base64-encoded 32-byte key",
    );
  }
  return buf;
}

function sanitizeSegment(segment: string): string {
  const cleaned = segment.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error(`Invalid capture storage segment: "${segment}"`);
  }
  return cleaned;
}

function assertInsideRoot(root: string, target: string): void {
  const rel = relative(root, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error("Capture storage path escapes private root directory");
  }
}

export function sha256Hex(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

/**
 * Stores a complete, unstripped `.html` response sheet privately inside internal storage.
 * Never strips student fields or markup; encrypts with AES-256-GCM when key is configured.
 */
export async function storeUnstrippedCapture(options: {
  examCycleId: string;
  html: string;
  reasonTag: string;
  encryptionKeyBase64?: string;
  rootDir?: string;
}): Promise<StoredCapture> {
  const root = resolve(options.rootDir ?? DEFAULT_CAPTURE_ROOT);
  const rawBytes = Buffer.from(options.html, "utf8");
  const sha256 = sha256Hex(rawBytes);
  const safeCycle = sanitizeSegment(options.examCycleId);
  const safeTag = sanitizeSegment(options.reasonTag);
  const key = resolveKeyBuffer(options.encryptionKeyBase64);
  const ext = key ? ".html.enc" : ".html";
  const storageKey = `${safeCycle}/${Date.now()}-${safeTag}-${sha256.slice(0, 16)}${ext}`;
  const fullPath = resolve(root, storageKey);
  assertInsideRoot(root, fullPath);

  await mkdir(dirname(fullPath), { recursive: true, mode: 0o700 });

  if (key) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(rawBytes), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, authTag, ciphertext]);
    await writeFile(fullPath, payload, { mode: 0o600 });
  } else {
    await writeFile(fullPath, rawBytes, { mode: 0o600 });
  }

  return {
    storageKey,
    sha256,
    byteLength: rawBytes.byteLength,
    encrypted: Boolean(key),
  };
}

/** Private admin-only reader (never expose via public routes). */
export async function readUnstrippedCapture(options: {
  storageKey: string;
  encryptionKeyBase64?: string;
  rootDir?: string;
}): Promise<string> {
  const root = resolve(options.rootDir ?? DEFAULT_CAPTURE_ROOT);
  const fullPath = resolve(root, options.storageKey);
  assertInsideRoot(root, fullPath);

  const fileBytes = await readFile(fullPath);
  if (options.storageKey.endsWith(".enc")) {
    const key = resolveKeyBuffer(options.encryptionKeyBase64);
    if (!key) {
      throw new Error(
        "CAPTURE_ENCRYPTION_KEY is required to decrypt captured HTML",
      );
    }
    const iv = fileBytes.subarray(0, 12);
    const authTag = fileBytes.subarray(12, 28);
    const ciphertext = fileBytes.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  }

  return fileBytes.toString("utf8");
}
