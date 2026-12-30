import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { env } from "../../env";
import { eq, getDb, schema } from "../infra/db";

const DEFAULT_CAPTURE_ROOT = resolve(process.cwd(), ".private-captures");
const DB_KEY_PREFIX = "db:";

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

function encryptBytes(raw: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(raw), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]);
}

function decryptBytes(payload: Buffer, key: Buffer): Buffer {
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sha256Hex(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

/**
 * Stores a complete, unstripped `.html` response sheet privately inside internal storage.
 * Never strips student fields or markup; encrypts with AES-256-GCM when key is configured.
 * Supports local/volume filesystem (`fs`) and lossless gzip+AES PostgreSQL storage (`db`)
 * for serverless runtimes like AWS Amplify SSR.
 */
export async function storeUnstrippedCapture(options: {
  examCycleId: string;
  html: string;
  reasonTag: string;
  encryptionKeyBase64?: string;
  rootDir?: string;
  storageMode?: "fs" | "db";
}): Promise<StoredCapture> {
  const rawBytes = Buffer.from(options.html, "utf8");
  const sha256 = sha256Hex(rawBytes);
  const safeCycle = sanitizeSegment(options.examCycleId);
  const safeTag = sanitizeSegment(options.reasonTag);
  const key = resolveKeyBuffer(options.encryptionKeyBase64);
  const mode = options.rootDir
    ? "fs"
    : (options.storageMode ?? env.CAPTURE_STORAGE_MODE);

  if (mode === "db") {
    const db = getDb();
    if (!db) {
      throw new Error("DATABASE_URL is required when CAPTURE_STORAGE_MODE=db");
    }
    const compressed = gzipSync(rawBytes);
    const payload = key ? encryptBytes(compressed, key) : compressed;
    const ext = key ? ".html.gz.enc" : ".html.gz";
    const storageKey = `${DB_KEY_PREFIX}${safeCycle}/${Date.now()}-${safeTag}-${sha256.slice(0, 16)}${ext}`;

    await db.insert(schema.privateHtmlCaptures).values({
      storageKey,
      examCycleId: options.examCycleId,
      reasonTag: options.reasonTag,
      sha256,
      byteLength: rawBytes.byteLength,
      encoding: "gzip",
      encrypted: Boolean(key),
      payloadBase64: payload.toString("base64"),
    });

    return {
      storageKey,
      sha256,
      byteLength: rawBytes.byteLength,
      encrypted: Boolean(key),
    };
  }

  const root = resolve(
    /*turbopackIgnore: true*/ options.rootDir ?? DEFAULT_CAPTURE_ROOT,
  );
  const ext = key ? ".html.enc" : ".html";
  const storageKey = `${safeCycle}/${Date.now()}-${safeTag}-${sha256.slice(0, 16)}${ext}`;
  const fullPath = resolve(/*turbopackIgnore: true*/ root, storageKey);
  assertInsideRoot(root, fullPath);

  await mkdir(/*turbopackIgnore: true*/ dirname(fullPath), {
    recursive: true,
    mode: 0o700,
  });

  if (key) {
    await writeFile(
      /*turbopackIgnore: true*/ fullPath,
      encryptBytes(rawBytes, key),
      {
        mode: 0o600,
      },
    );
  } else {
    await writeFile(/*turbopackIgnore: true*/ fullPath, rawBytes, {
      mode: 0o600,
    });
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
  if (options.storageKey.startsWith(DB_KEY_PREFIX)) {
    const db = getDb();
    if (!db) {
      throw new Error("DATABASE_URL is required to read db-backed captures");
    }
    const [row] = await db
      .select()
      .from(schema.privateHtmlCaptures)
      .where(eq(schema.privateHtmlCaptures.storageKey, options.storageKey))
      .limit(1);
    if (!row) {
      throw new Error("Captured HTML record not found in private storage");
    }
    let payload: Buffer = Buffer.from(row.payloadBase64, "base64");
    if (row.encrypted || options.storageKey.endsWith(".enc")) {
      const key = resolveKeyBuffer(options.encryptionKeyBase64);
      if (!key) {
        throw new Error(
          "CAPTURE_ENCRYPTION_KEY is required to decrypt captured HTML",
        );
      }
      payload = decryptBytes(payload, key);
    }
    if (row.encoding === "gzip") {
      return gunzipSync(payload).toString("utf8");
    }
    return payload.toString("utf8");
  }

  const root = resolve(
    /*turbopackIgnore: true*/ options.rootDir ?? DEFAULT_CAPTURE_ROOT,
  );
  const fullPath = resolve(/*turbopackIgnore: true*/ root, options.storageKey);
  assertInsideRoot(root, fullPath);

  const fileBytes = await readFile(/*turbopackIgnore: true*/ fullPath);
  if (options.storageKey.endsWith(".enc")) {
    const key = resolveKeyBuffer(options.encryptionKeyBase64);
    if (!key) {
      throw new Error(
        "CAPTURE_ENCRYPTION_KEY is required to decrypt captured HTML",
      );
    }
    return decryptBytes(fileBytes, key).toString("utf8");
  }

  return fileBytes.toString("utf8");
}
