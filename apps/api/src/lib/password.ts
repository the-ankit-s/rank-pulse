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

function getBunPassword(): BunPasswordApi {
  const bunRuntime = (
    globalThis as unknown as { Bun?: { password?: BunPasswordApi } }
  ).Bun;
  if (!bunRuntime?.password) {
    throw new Error("Bun.password is required for Argon2id password hashing");
  }
  return bunRuntime.password;
}

export async function hashPasswordArgon2id(password: string): Promise<string> {
  return getBunPassword().hash(password, {
    algorithm: "argon2id",
    memoryCost: 65_536,
    timeCost: 2,
  });
}

export async function verifyPasswordArgon2id(
  password: string,
  hash: string,
): Promise<boolean> {
  return getBunPassword().verify(password, hash);
}
