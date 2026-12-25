import { and, createDb, type Database, desc, eq } from "@repo/db";
import * as schema from "@repo/db/schema";
import { env } from "../env";

type DbHandle = ReturnType<typeof createDb>;

let dbHandle: DbHandle | null = null;

export { and, createDb, desc, eq, schema };

export function getDb(): Database | null {
  if (!env.DATABASE_URL) return null;
  if (!dbHandle) {
    dbHandle = createDb(env.DATABASE_URL);
  }
  return dbHandle.db;
}

export async function disconnectDb(): Promise<void> {
  if (!dbHandle) return;
  const { client } = dbHandle;
  dbHandle = null;
  await client.end({ timeout: 5 });
}
