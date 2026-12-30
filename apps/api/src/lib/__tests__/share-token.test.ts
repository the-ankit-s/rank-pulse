import { describe, expect, test } from "bun:test";
import { signShareToken, verifyShareToken } from "../security/share-token";

describe("share-token HMAC signing", () => {
  const idA = "2322c3b0-8165-45f1-a83c-b2580e32b8de";
  const idB = "20965ed1-66e1-4080-8c7b-efc6bbfefc8a";

  test("round-trips a valid submission UUID", () => {
    const token = signShareToken(idA);
    expect(token.startsWith("v1.")).toBe(true);
    expect(verifyShareToken(token)).toEqual({ submissionId: idA });
  });

  test("produces distinct tokens for distinct IDs", () => {
    expect(signShareToken(idA)).not.toBe(signShareToken(idB));
  });

  test("rejects tampered signature, modified payload, and malformed input", () => {
    const valid = signShareToken(idA);
    const [prefix, payload, sig] = valid.split(".");
    const flippedSig = `${sig?.slice(0, -1)}${sig?.endsWith("A") ? "B" : "A"}`;
    expect(verifyShareToken(`${prefix}.${payload}.${flippedSig}`)).toBeNull();

    const forgedPayload = Buffer.from(JSON.stringify({ id: idB }))
      .toString("base64")
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    expect(verifyShareToken(`${prefix}.${forgedPayload}.${sig}`)).toBeNull();

    expect(verifyShareToken("")).toBeNull();
    expect(verifyShareToken("not-a-token")).toBeNull();
    expect(verifyShareToken("v2.abc.def")).toBeNull();
  });
});
