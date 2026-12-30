import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DRIZZLE_DIR = resolve(__dirname, "../../drizzle");

/**
 * Applies additive SQL migrations 0018+ that sit outside meta/_journal.json
 * (idempotent IF NOT EXISTS statements) so fresh cloud databases (e.g. AWS
 * Amplify PostgreSQL 17) reach full schema parity after `drizzle-kit migrate`.
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is required.");
    process.exit(1);
  }

  const files = (await readdir(DRIZZLE_DIR))
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort((a, b) => a.localeCompare(b));

  const journalRaw = await readFile(
    join(DRIZZLE_DIR, "meta", "_journal.json"),
    "utf8",
  );
  const journal = JSON.parse(journalRaw) as {
    entries: Array<{ tag: string }>;
  };
  const trackedTags = new Set(journal.entries.map((e) => `${e.tag}.sql`));
  const extras = files.filter((f) => !trackedTags.has(f));

  if (extras.length === 0) {
    console.log("No untracked additive migrations to apply.");
    return;
  }

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    await client`
      CREATE TABLE IF NOT EXISTS "__rankpulse_additive_migrations" (
        "filename" text PRIMARY KEY NOT NULL,
        "applied_at" timestamp with time zone DEFAULT now() NOT NULL
      )
    `;

    const existing = await client<Array<{ filename: string }>>`
      SELECT "filename" FROM "__rankpulse_additive_migrations"
    `;
    const applied = new Set(existing.map((r) => r.filename));

    for (const file of extras) {
      if (applied.has(file)) {
        console.log(`[skip] ${file}`);
        continue;
      }
      const sqlText = await readFile(join(DRIZZLE_DIR, file), "utf8");
      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);

      await client.begin(async (tx) => {
        for (const stmt of statements) {
          await tx.unsafe(stmt);
        }
        await tx`
          INSERT INTO "__rankpulse_additive_migrations" ("filename")
          VALUES (${file})
          ON CONFLICT ("filename") DO NOTHING
        `;
      });
      console.log(`[applied] ${file}`);
    }
    console.log("Additive migrations complete.");
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("Additive migration failed:", err);
  process.exit(1);
});
