import { describe, expect, it } from "bun:test";
import {
  decryptSecret,
  deriveSecretBoxKey,
  encryptSecret,
  maskSecretHint,
} from "../security/secret-box";

describe("secret-box AES-256-GCM", () => {
  it("encrypts and decrypts secrets roundtrip and rejects wrong key", () => {
    const key = deriveSecretBoxKey("a-very-strong-local-secret-value-123456");
    const otherKey = deriveSecretBoxKey("different-strong-secret-value-987654");
    const token = "123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw";

    const enc = encryptSecret(token, key);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain(token);
    expect(decryptSecret(enc, key)).toBe(token);
    expect(() => decryptSecret(enc, otherKey)).toThrow();
  });

  it("throws actionable error if no server secret is configured", () => {
    expect(() => deriveSecretBoxKey(undefined)).toThrow(
      "CAPTURE_ENCRYPTION_KEY",
    );
  });

  it("masks secret hints showing only the last 4 chars", () => {
    expect(maskSecretHint("123456:ABCDEF9876")).toBe("••••9876");
    expect(maskSecretHint("")).toBeNull();
    expect(maskSecretHint(null)).toBeNull();
  });
});
