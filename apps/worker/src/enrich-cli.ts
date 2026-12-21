// CLI: read listings with the AI model now.
//   pnpm enrich              up to 25 listings that haven't been read (or whose text changed)
//   pnpm enrich 100          up to 100
//   pnpm enrich --force      read again even if up to date
import { createDb } from "@radar/db";
import { providerFromEnv } from "@radar/ai";
import { DATABASE_URL } from "./env";
import { describeResult, enrichPending } from "./enrich";

const args = process.argv.slice(2);
const force = args.includes("--force");
const limit = Number(args.find((a) => /^\d+$/.test(a)) ?? 25);

let provider;
try {
  provider = providerFromEnv();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
if (!provider) {
  console.log("AI is off (AI_PROVIDER=none). Matching still works, using keyword topics only.");
  process.exit(0);
}

const { db, client } = createDb(DATABASE_URL, { max: 2 });
let exitCode = 0;
try {
  console.log(`Reading up to ${limit} listings with ${provider.name} (${provider.model})…`);
  const r = await enrichPending(db, provider, { limit, force, log: (m) => console.log(m) });
  console.log(describeResult(r, provider));
  if (r.stoppedBecause || r.failed) exitCode = 1;
} finally {
  await client.end();
}
process.exit(exitCode);
