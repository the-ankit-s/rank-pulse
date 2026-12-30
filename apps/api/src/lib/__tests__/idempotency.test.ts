import { describe, expect, test } from "bun:test";
import {
  hashIdempotencyPayload,
  parseIdempotencyKeyHeader,
} from "../domain/idempotency";

describe("idempotency helpers", () => {
  test("parseIdempotencyKeyHeader allows empty, accepts valid UUID/keys, and rejects malformed values", () => {
    expect(parseIdempotencyKeyHeader(undefined)).toEqual({
      ok: true,
      key: null,
    });
    expect(parseIdempotencyKeyHeader("   ")).toEqual({ ok: true, key: null });
    expect(parseIdempotencyKeyHeader("sub_12345678-abcd")).toEqual({
      ok: true,
      key: "sub_12345678-abcd",
    });
    expect(parseIdempotencyKeyHeader("short").ok).toBe(false);
    expect(parseIdempotencyKeyHeader("bad key with spaces!").ok).toBe(false);
    expect(parseIdempotencyKeyHeader("a".repeat(129)).ok).toBe(false);
  });

  test("hashIdempotencyPayload is order-invariant across object keys", () => {
    const h1 = hashIdempotencyPayload({
      a: 1,
      b: { y: 2, x: 3 },
      c: undefined,
    });
    const h2 = hashIdempotencyPayload({
      b: { x: 3, y: 2 },
      a: 1,
    });
    const h3 = hashIdempotencyPayload({ a: 2, b: { x: 3, y: 2 } });
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
