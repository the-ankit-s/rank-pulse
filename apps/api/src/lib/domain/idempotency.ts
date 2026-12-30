import { createHash } from "node:crypto";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { logger } from "../../logger";
import { and, eq, getDb, schema, sql } from "../infra/db";

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_:-]{8,128}$/;
const DEFAULT_TTL_MS = 24 * 3_600_000; // 24 hours

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) sorted[k] = canonicalize(v);
    }
    return sorted;
  }
  return value;
}

export function hashIdempotencyPayload(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(payload)))
    .digest("hex");
}

export function parseIdempotencyKeyHeader(
  raw: string | null | undefined,
): { ok: true; key: string | null } | { ok: false; error: string } {
  if (!raw) return { ok: true, key: null };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, key: null };
  if (!IDEMPOTENCY_KEY_RE.test(trimmed)) {
    return {
      ok: false,
      error:
        "Invalid Idempotency-Key header (expected 8–128 chars: letters, digits, _, :, -).",
    };
  }
  return { ok: true, key: trimmed };
}

export async function runWithIdempotency(params: {
  c: Context;
  scope: "fetch_url" | "upload" | "generic_calc" | "profile_change";
  payloadForHash: unknown;
  execute: () => Promise<{ status: ContentfulStatusCode; body: unknown }>;
}): Promise<Response> {
  const { c, scope, payloadForHash, execute } = params;
  const parsed = parseIdempotencyKeyHeader(c.req.header("Idempotency-Key"));
  if (!parsed.ok) {
    return c.json(
      { error: parsed.error, code: "INVALID_IDEMPOTENCY_KEY" },
      400,
    );
  }

  const key = parsed.key;
  const db = getDb();
  if (!key || !db) {
    const out = await execute();
    return c.json(out.body, out.status);
  }

  const requestHash = hashIdempotencyPayload(payloadForHash);
  const expiresAt = new Date(Date.now() + DEFAULT_TTL_MS);

  // Clean up any expired record for this exact (scope, key) before atomic claim.
  await db
    .delete(schema.idempotencyKeys)
    .where(
      and(
        eq(schema.idempotencyKeys.scope, scope),
        eq(schema.idempotencyKeys.key, key),
        sql`${schema.idempotencyKeys.expiresAt} < now()`,
      ),
    );

  const inserted = await db
    .insert(schema.idempotencyKeys)
    .values({
      scope,
      key,
      requestHash,
      status: "IN_PROGRESS",
      expiresAt,
    })
    .onConflictDoNothing({
      target: [schema.idempotencyKeys.scope, schema.idempotencyKeys.key],
    })
    .returning({ key: schema.idempotencyKeys.key });

  if (inserted.length === 0) {
    const [existing] = await db
      .select()
      .from(schema.idempotencyKeys)
      .where(
        and(
          eq(schema.idempotencyKeys.scope, scope),
          eq(schema.idempotencyKeys.key, key),
        ),
      )
      .limit(1);

    if (existing) {
      if (existing.requestHash !== requestHash) {
        return c.json(
          {
            error:
              "Idempotency-Key was already used with a different request payload.",
            code: "IDEMPOTENCY_KEY_REUSED",
          },
          409,
        );
      }
      if (existing.status === "COMPLETED" && existing.responseStatus !== null) {
        c.header("X-Idempotent-Replay", "true");
        return c.json(
          existing.responseBody,
          existing.responseStatus as ContentfulStatusCode,
        );
      }
      return c.json(
        {
          error:
            "A matching submission is already being processed. Please wait a moment.",
          code: "IDEMPOTENCY_REQUEST_IN_PROGRESS",
        },
        409,
      );
    }
  }

  try {
    const out = await execute();
    if (out.status >= 500) {
      await db
        .delete(schema.idempotencyKeys)
        .where(
          and(
            eq(schema.idempotencyKeys.scope, scope),
            eq(schema.idempotencyKeys.key, key),
          ),
        );
    } else {
      await db
        .update(schema.idempotencyKeys)
        .set({
          status: "COMPLETED",
          responseStatus: out.status,
          responseBody: out.body as unknown,
        })
        .where(
          and(
            eq(schema.idempotencyKeys.scope, scope),
            eq(schema.idempotencyKeys.key, key),
          ),
        );
    }
    return c.json(out.body, out.status);
  } catch (err) {
    try {
      await db
        .delete(schema.idempotencyKeys)
        .where(
          and(
            eq(schema.idempotencyKeys.scope, scope),
            eq(schema.idempotencyKeys.key, key),
          ),
        );
    } catch (cleanupErr) {
      logger.warn(
        { cleanupErr, scope, key },
        "Failed to clear in-progress idempotency key after error",
      );
    }
    throw err;
  }
}

export async function purgeExpiredIdempotencyKeys(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  const rows = await db
    .delete(schema.idempotencyKeys)
    .where(sql`${schema.idempotencyKeys.expiresAt} < now()`)
    .returning({ key: schema.idempotencyKeys.key });
  return rows.length;
}
