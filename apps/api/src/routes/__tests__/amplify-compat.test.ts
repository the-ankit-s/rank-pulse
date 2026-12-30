import { describe, expect, it } from "bun:test";
import { app } from "../../app";
import {
  hashPasswordScrypt,
  verifyPasswordArgon2id,
  verifyPasswordScrypt,
} from "../../lib/security/password";

describe("AWS Amplify Node.js compatibility helpers", () => {
  it("hashes and verifies passwords via Node crypto.scrypt fallback", async () => {
    const hash = await hashPasswordScrypt("rank-pulse-node-secret");
    expect(hash.startsWith("$scrypt$n=16384,r=8,p=1$")).toBe(true);
    expect(await verifyPasswordScrypt("rank-pulse-node-secret", hash)).toBe(
      true,
    );
    expect(await verifyPasswordScrypt("wrong-password", hash)).toBe(false);
    expect(await verifyPasswordScrypt("rank-pulse-node-secret", "bad")).toBe(
      false,
    );
    // verifyPasswordArgon2id transparently validates $scrypt$ hashes across runtimes
    expect(await verifyPasswordArgon2id("rank-pulse-node-secret", hash)).toBe(
      true,
    );
    expect(await verifyPasswordArgon2id("nope", hash)).toBe(false);
  });

  it("exposes /api/health and keeps /api/internal/cron/* fail-closed when CRON_SECRET is unset", async () => {
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as { status: string };
    expect(body.status).toBe("ok");

    const cronRes = await app.request("/api/internal/cron/tick", {
      method: "POST",
    });
    // Fails closed: 503 if CRON_SECRET unset in test env, 401 if set without header
    expect([401, 503]).toContain(cronRes.status);
  });
});
