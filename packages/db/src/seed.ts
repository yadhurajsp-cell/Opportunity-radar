// CLI: `pnpm db:seed` — applies any pending migrations, then inserts categories, topics and sources.
// Migrating first means seeding after pulling new code can't fail on a column the database doesn't have yet.
import { requireEnv } from "./env";
import { createDb } from "./client";
import { runMigrations } from "./run-migrations";
import { seedDatabase } from "./seed-data";
import { seedPlaces } from "./places-seed";

const url = requireEnv("DATABASE_URL");
await runMigrations(url);
const { db, client } = createDb(url, { max: 1 });
try {
  await seedDatabase(db);
  const places = await seedPlaces(db, { log: (m) => console.log(m) });
  if (places.loaded) console.log(`City list loaded: ${places.total.toLocaleString("en")} places.`);
  console.log("Seed complete.");
} finally {
  await client.end();
}
