// Entry point for the migration runner that ships inside the web Docker image.
//
// The image holds only the built Next server: no pnpm, no TypeScript, and not every library
// as a resolvable module. So this file is bundled by esbuild into a single self-contained
// `migrate.mjs` at image build time (see docker/web.Dockerfile). It uses the same Drizzle
// migrator and the same SQL files as `pnpm db:migrate`, so the two cannot drift.
//
// Render runs it as the web service's preDeployCommand: if it fails the deploy stops and the
// previous version keeps serving, rather than new code meeting an old schema.
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set, so there is nothing to migrate.");
  process.exit(1);
}

// The SQL files sit next to the bundled file, where the Dockerfile puts them.
const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "migrations");
const client = postgres(url, { max: 1 });

try {
  await migrate(drizzle(client), { migrationsFolder });
  console.log("Migrations applied.");
} catch (error) {
  console.error("Migrations failed, so this deploy is being stopped.");
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.end();
}
