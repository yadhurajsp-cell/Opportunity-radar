// CLI: `pnpm db:migrate` — applies pending migrations to DATABASE_URL.
import { requireEnv } from "./env";
import { runMigrations } from "./run-migrations";

const url = requireEnv("DATABASE_URL");
await runMigrations(url);
console.log("Migrations applied.");
