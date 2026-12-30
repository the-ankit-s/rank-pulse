import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { logger } from "../../logger";

interface BunPasswordApi {
  hash(
    password: string,
    options?: {
      algorithm?: "argon2id";
      memoryCost?: number;
      timeCost?: number;
    },
  ): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LEN = 32;
const SCRYPT_PREFIX = "$scrypt$";

function getOptionalBunPassword(): BunPasswordApi | null {
  const bunRuntime = (
    globalThis as unknown as { Bun?: { password?: BunPasswordApi } }
  ).Bun;
  return bunRuntime?.password ?? null;
}

function deriveScrypt(
  password: string,
  salt: Buffer,
  keyLen: number,
  n: number,
  r: number,
  p: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keyLen, { N: n, r, p }, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey as Buffer);
    });
  });
}

export async function hashPasswordScrypt(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveScrypt(
    password,
    salt,
    SCRYPT_KEY_LEN,
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
  );
  return `${SCRYPT_PREFIX}n=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPasswordScrypt(
  password: string,
  storedHash: string,
): Promise<boolean> {
  if (!storedHash.startsWith(SCRYPT_PREFIX)) return false;
  const parts = storedHash.slice(SCRYPT_PREFIX.length).split("$");
  if (parts.length !== 3) return false;
  const [paramsRaw, saltB64, hashB64] = parts;
  if (!paramsRaw || !saltB64 || !hashB64) return false;

  const params = Object.fromEntries(
    paramsRaw.split(",").map((pair) => {
      const [k, v] = pair.split("=");
      return [k, Number(v)];
    }),
  ) as { n?: number; r?: number; p?: number };

  if (
    !params.n ||
    !params.r ||
    !params.p ||
    !Number.isInteger(params.n) ||
    !Number.isInteger(params.r) ||
    !Number.isInteger(params.p)
  ) {
    return false;
  }

  try {
    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    if (salt.length === 0 || expected.length === 0) return false;
    const actual = await deriveScrypt(
      password,
      salt,
      expected.length,
      params.n,
      params.r,
      params.p,
    );
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Hashes roll-number passwords with Argon2id on Bun runtimes and automatically
 * falls back to Node.js `crypto.scrypt` on serverless Node runtimes (e.g. AWS Amplify SSR).
 */
export async function hashPasswordArgon2id(password: string): Promise<string> {
  const bunPassword = getOptionalBunPassword();
  if (bunPassword) {
    return bunPassword.hash(password, {
      algorithm: "argon2id",
      memoryCost: 65_536,
      timeCost: 2,
    });
  }
  return hashPasswordScrypt(password);
}

/**
 * Verifies both `$argon2id$` (when running under Bun) and `$scrypt$` hashes
 * across Bun and Node.js runtimes.
 */
export async function verifyPasswordArgon2id(
  password: string,
  hash: string,
): Promise<boolean> {
  if (hash.startsWith(SCRYPT_PREFIX)) {
    return verifyPasswordScrypt(password, hash);
  }
  const bunPassword = getOptionalBunPassword();
  if (bunPassword) {
    return bunPassword.verify(password, hash);
  }
  logger.warn(
    "Cannot verify legacy Argon2id password hash on Node.js runtime without Bun.password",
  );
  return false;
}
