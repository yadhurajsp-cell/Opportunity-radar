// CLI: run discovery once, now, and print what happened.
//   pnpm discover            all enabled sources
//   pnpm discover unstop     one source (also: ccf-deadlines, kaggle)
import { createDb } from "@radar/db";
import { ADAPTERS } from "@radar/adapters";
import { DATABASE_URL } from "./env";
import { runSource, SourceNotRunnableError } from "./run-source";
import { describeGeocode, geocodeEvents } from "./geocode";

const wanted = process.argv[2];
const slugs = wanted ? [wanted] : Object.keys(ADAPTERS);
const { db, client } = createDb(DATABASE_URL, { max: 2 });
let exitCode = 0;

try {
  for (const slug of slugs) {
    const adapter = ADAPTERS[slug];
    if (!adapter) {
      console.error(`No adapter called "${slug}". Available: ${Object.keys(ADAPTERS).join(", ")}`);
      exitCode = 1;
      continue;
    }
    try {
      const r = await runSource(db, adapter, { log: (m) => console.log(m) });
      if (r.status === "failed") exitCode = 1;
    } catch (e) {
      if (e instanceof SourceNotRunnableError) {
        // Running everything: a source that isn't set up (e.g. no Kaggle token) is skipped, not a failure.
        if (wanted) {
          console.error(e.message);
          exitCode = 1;
        } else console.log(`Skipped ${adapter.name}: ${e.message}`);
      } else throw e;
    }
  }
  // Place new in-person events on the map (local city list, takes a moment).
  console.log(describeGeocode(await geocodeEvents(db, { log: (m) => console.log(m) })));
} finally {
  await client.end();
}
process.exit(exitCode);
