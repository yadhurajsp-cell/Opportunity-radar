import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDb>["db"];

export interface CreateDbOptions {
  /** Connections this pool may open. One long-lived server can hold several; a serverless
   *  function should hold one, because there may be hundreds of instances. */
  max?: number;
  /** Close a connection after this many idle seconds. Serverless instances are frozen between
   *  requests, so without this they hold connections they are not using. */
  idleTimeout?: number;
}

/**
 * A connection pool and a Drizzle client for it.
 *
 * Prepared statements are turned off automatically when the host looks like a transaction-mode
 * pooler (Neon's `-pooler` endpoint, Supabase's `pgbouncer=true`). Such a pooler hands each
 * statement to whichever backend is free, so a statement prepared on one connection is not
 * there on the next, and queries fail with "prepared statement does not exist".
 */
export function createDb(url: string, options: CreateDbOptions = {}) {
  const pooled = /-pooler\./.test(url) || /[?&]pgbouncer=true/.test(url);
  const client = postgres(url, {
    max: options.max ?? 10,
    idle_timeout: options.idleTimeout,
    prepare: pooled ? false : undefined,
    onnotice: () => {},
  });
  const db = drizzle(client, { schema });
  return { db, client };
}
