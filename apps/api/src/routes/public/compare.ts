import { Hono } from "hono";
import { getDb } from "../../lib/infra/db";
import { buildSafeSharedSummary } from "./scorecards";

export const publicCompareRouter = new Hono().get("/compare", async (c) => {
  const db = getDb();
  if (!db) {
    return c.json({ error: "Database is not configured" }, 503);
  }
  const rawTokens = (c.req.query("tokens") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const uniqueTokens = [...new Set(rawTokens)].slice(0, 4);
  if (uniqueTokens.length === 0) {
    return c.json({ error: "Provide at least one share token" }, 400);
  }

  const resolved = await Promise.all(
    uniqueTokens.map((t) => buildSafeSharedSummary(t)),
  );
  const participants = resolved.filter(
    (item): item is NonNullable<typeof item> => item !== null,
  );
  if (participants.length === 0) {
    return c.json({ error: "No valid shared scorecards found" }, 404);
  }

  const cycleId = participants[0]?.examCycle.id;
  const mismatch = participants.some((p) => p.examCycle.id !== cycleId);
  if (mismatch) {
    return c.json(
      { error: "All friends must be from the same exam cycle to compare." },
      400,
    );
  }

  const subjectOrder: string[] = [];
  for (const p of participants) {
    for (const s of p.subjects) {
      if (!subjectOrder.includes(s.subject)) {
        subjectOrder.push(s.subject);
      }
    }
  }

  c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json({
    examCycle: participants[0]?.examCycle,
    participants,
    subjectOrder,
    subjectLabels: participants[0]?.subjectLabels ?? {},
    invalidCount: uniqueTokens.length - participants.length,
  });
});
