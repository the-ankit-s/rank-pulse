/**
 * Opt-in raw HTML retention purge CLI (defaults to --dry-run).
 *
 * Deletes expired `.html` / `.html.enc` files inside `.private-captures` and nulls
 * `raw_html_storage_key` on `submissions`, `quarantine`, and `fetch_jobs` while
 * preserving all candidate records, parsed responses, and score snapshots.
 *
 * Usage:
 *   bun --env-file=.env scripts/purge-expired-html.ts            # dry-run preview
 *   bun --env-file=.env scripts/purge-expired-html.ts --execute  # delete expired files + audit log
 *   bun --env-file=.env scripts/purge-expired-html.ts --days=30 --execute
 */

import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { createDb, schema, sql } from "../apps/api/src/lib/infra/db";

const CAPTURE_ROOT = resolve(process.cwd(), ".private-captures");

function parseArgs(argv: string[]): {
  execute: boolean;
  daysOverride: number | null;
} {
  let execute = false;
  let daysOverride: number | null = null;
  for (const arg of argv) {
    if (arg === "--execute") execute = true;
    else if (arg === "--dry-run") execute = false;
    else if (arg.startsWith("--days=")) {
      const parsed = Number(arg.slice("--days=".length));
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
        throw new Error(`Invalid --days value: ${arg}`);
      }
      daysOverride = parsed;
    }
  }
  return { execute, daysOverride };
}

function resolveSafeCapturePath(storageKey: string): string | null {
  const target = resolve(CAPTURE_ROOT, storageKey);
  const rel = relative(CAPTURE_ROOT, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    return null;
  }
  return target;
}

async function main() {
  const { execute, daysOverride } = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is not set.");
    process.exit(1);
  }

  const { db, client } = createDb(databaseUrl, { max: 2 });
  try {
    const [rt] = await db
      .select({ retentionDays: schema.runtimeSettings.rawHtmlRetentionDays })
      .from(schema.runtimeSettings)
      .where(sql`${schema.runtimeSettings.id} = 1`)
      .limit(1);

    const envDays = Number(process.env.RAW_HTML_RETENTION_DAYS ?? 30);
    const retentionDays =
      daysOverride ??
      rt?.retentionDays ??
      (Number.isInteger(envDays) && envDays > 0 ? envDays : 30);
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

    const [expiredSubs, expiredQuarantine, expiredJobs] = await Promise.all([
      db
        .select({
          id: schema.submissions.id,
          storageKey: schema.submissions.rawHtmlStorageKey,
        })
        .from(schema.submissions)
        .where(
          sql`${schema.submissions.rawHtmlStorageKey} IS NOT NULL AND ${schema.submissions.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        ),
      db
        .select({
          id: schema.quarantine.id,
          storageKey: schema.quarantine.rawHtmlStorageKey,
        })
        .from(schema.quarantine)
        .where(
          sql`${schema.quarantine.rawHtmlStorageKey} IS NOT NULL AND ${schema.quarantine.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        ),
      db
        .select({
          id: schema.fetchJobs.id,
          storageKey: schema.fetchJobs.rawHtmlStorageKey,
        })
        .from(schema.fetchJobs)
        .where(
          sql`${schema.fetchJobs.rawHtmlStorageKey} IS NOT NULL AND ${schema.fetchJobs.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        ),
    ]);

    const uniqueKeys = new Set<string>();
    for (const row of [...expiredSubs, ...expiredQuarantine, ...expiredJobs]) {
      if (row.storageKey) uniqueKeys.add(row.storageKey);
    }

    const summary = {
      mode: execute ? "EXECUTE" : "DRY_RUN",
      retentionDays,
      cutoffIso: cutoff.toISOString(),
      expiredSubmissions: expiredSubs.length,
      expiredQuarantine: expiredQuarantine.length,
      expiredFetchJobs: expiredJobs.length,
      uniqueFiles: uniqueKeys.size,
      deletedFiles: 0,
      missingFiles: 0,
      unsafePathsSkipped: 0,
    };

    if (!execute) {
      console.log(JSON.stringify(summary, null, 2));
      console.log(
        "Dry run only. Re-run with --execute to delete expired files and null storage keys.",
      );
      return;
    }

    for (const key of uniqueKeys) {
      const safePath = resolveSafeCapturePath(key);
      if (!safePath) {
        summary.unsafePathsSkipped += 1;
        continue;
      }
      if (!existsSync(safePath)) {
        summary.missingFiles += 1;
        continue;
      }
      await unlink(safePath);
      summary.deletedFiles += 1;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(schema.submissions)
        .set({ rawHtmlStorageKey: null })
        .where(
          sql`${schema.submissions.rawHtmlStorageKey} IS NOT NULL AND ${schema.submissions.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        );
      await tx
        .update(schema.quarantine)
        .set({ rawHtmlStorageKey: null })
        .where(
          sql`${schema.quarantine.rawHtmlStorageKey} IS NOT NULL AND ${schema.quarantine.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        );
      await tx
        .update(schema.fetchJobs)
        .set({ rawHtmlStorageKey: null })
        .where(
          sql`${schema.fetchJobs.rawHtmlStorageKey} IS NOT NULL AND ${schema.fetchJobs.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        );
      await tx.insert(schema.auditLogs).values({
        actorUserId: "system-cli",
        actorRole: "SUPER_ADMIN",
        action: "RAW_HTML_RETENTION_PURGE",
        targetType: "runtime_settings",
        targetId: "1",
        beforeJson: null,
        afterJson: summary,
        requestId: null,
      });
    });

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await client.end({ timeout: 5 });
  }
}

void main();
