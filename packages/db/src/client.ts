import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export interface DbClientOptions {
  max?: number;
  prepare?: boolean;
}

export function createDb(connectionString: string, options?: DbClientOptions) {
  const client = postgres(connectionString, {
    max: options?.max ?? 10,
    prepare: options?.prepare ?? false,
  });

  const db = drizzle(client, { schema });
  return { db, client };
}

export type Database = ReturnType<typeof createDb>["db"];
