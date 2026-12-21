import "server-only";
import { createDb } from "@radar/db";
import { env } from "./env";

// On a serverless platform every function instance gets its own pool, and there can be many of
// them at once — so each holds a single connection and lets it go when idle, instead of the ten
// a long-running server can safely keep. Getting this wrong exhausts the database's connection
// limit under quite ordinary traffic.
const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const settings = serverless ? { max: 1, idleTimeout: 20 } : {};

// One pool per instance, kept across warm invocations and across hot reloads in development.
const globalForDb = globalThis as unknown as { radarDb?: ReturnType<typeof createDb> };

const conn = globalForDb.radarDb ?? createDb(env.DATABASE_URL, settings);
globalForDb.radarDb = conn;

export const db = conn.db;
