import postgres from "postgres";
import { requireEnv } from "../src/env";
import { runMigrations } from "../src/run-migrations";

/** Wipes the TEST database (never the dev one) and applies all migrations from scratch. */
export async function resetTestDatabase(): Promise<string> {
  const url = requireEnv("TEST_DATABASE_URL");
  if (url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL: tests wipe their database.");
  }
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE;
      DROP SCHEMA IF EXISTS drizzle CASCADE;
      CREATE SCHEMA public;
    `);
  } finally {
    await sql.end();
  }
  await runMigrations(url);
  return url;
}
