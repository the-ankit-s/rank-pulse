import {
  and,
  asc,
  createDb,
  type Database,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "@repo/db";
import * as schema from "@repo/db/schema";
import { env } from "../../env";

type DbHandle = ReturnType<typeof createDb>;

const globalForDb = globalThis as typeof globalThis & {
  __rankPulseDbHandle?: DbHandle | null;
};

let dbHandle: DbHandle | null = globalForDb.__rankPulseDbHandle ?? null;

function ensureDbHandle(): DbHandle | null {
  if (!env.DATABASE_URL) return null;
  if (!dbHandle) {
    dbHandle = createDb(env.DATABASE_URL, { max: env.DB_POOL_MAX });
    globalForDb.__rankPulseDbHandle = dbHandle;
  }
  return dbHandle;
}

export {
  and,
  asc,
  createDb,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  schema,
  sql,
};

export function getDb(): Database | null {
  return ensureDbHandle()?.db ?? null;
}

export function getDbClient(): DbHandle["client"] | null {
  return ensureDbHandle()?.client ?? null;
}

export async function disconnectDb(): Promise<void> {
  if (!dbHandle) return;
  const { client } = dbHandle;
  dbHandle = null;
  globalForDb.__rankPulseDbHandle = null;
  await client.end({ timeout: 5 });
}
