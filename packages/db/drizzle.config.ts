import { defineConfig } from "drizzle-kit";
import "./src/env";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://radar:radar@localhost:5432/radar" },
  // PostGIS creates its own tables; keep them out of drizzle's diff.
  extensionsFilters: ["postgis"],
});
