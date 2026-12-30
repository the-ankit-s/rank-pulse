import { Hono } from "hono";
import { env } from "../../../env";
import { and, desc, eq, getDb, schema } from "../../../lib/infra/db";
import { readUnstrippedCapture } from "../../../lib/storage/capture-storage";
import { type AuthVariables, requireRole } from "../../../middleware/rbac";
import { uuidParamSchema } from "../../shared/params";

export const adminParserFailedCapturesRouter = new Hono<{
  Variables: AuthVariables;
}>()
  .get(
    "/failed-captures",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const examCycleId = c.req.query("examCycleId");
      const captures = examCycleId
        ? await db
            .select()
            .from(schema.quarantine)
            .where(
              and(
                eq(schema.quarantine.examCycleId, examCycleId),
                eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
              ),
            )
            .orderBy(desc(schema.quarantine.createdAt))
            .limit(100)
        : await db
            .select()
            .from(schema.quarantine)
            .where(eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"))
            .orderBy(desc(schema.quarantine.createdAt))
            .limit(100);

      return c.json({ captures });
    },
  )
  .get(
    "/failed-captures/:quarantineId/html",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    async (c) => {
      const quarantineId = c.req.param("quarantineId");
      if (!uuidParamSchema.safeParse(quarantineId).success) {
        return c.json({ error: "Invalid quarantineId UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [row] = await db
        .select()
        .from(schema.quarantine)
        .where(eq(schema.quarantine.id, quarantineId))
        .limit(1);

      if (!row?.rawHtmlStorageKey) {
        return c.json({ error: "Captured HTML not found" }, 404);
      }

      const html = await readUnstrippedCapture({
        storageKey: row.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });

      const safeFilename = `capture-${row.id.replace(/[^a-zA-Z0-9_-]/g, "")}.html`;
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `attachment; filename="${safeFilename}"`,
          "Cache-Control": "no-store",
        },
      });
    },
  );
