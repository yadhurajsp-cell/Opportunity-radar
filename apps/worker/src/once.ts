// One full cycle, then exit:
//   pnpm --filter @radar/worker once
//
// This is the worker for places that cannot keep a process running — on Vercel, a scheduled
// GitHub Actions job calls it. It does exactly what `pnpm worker` does when its timers fire,
// in order and without a queue: ask each source that is due, place new events on the map, read
// the new listings with AI, then send notifications and any digests that are owed.
//
// Safe to run as often as you like. Each source has its own interval and is skipped until it is
// due, so an hourly run does not mean an hourly request to anybody.
//
// Exit code 0 means the cycle finished. A source that fails is reported and does not stop the
// others, because a broken source should not hold up notifications.
import { createDb, schema } from "@radar/db";
import { ADAPTERS } from "@radar/adapters";
import { providerFromEnv } from "@radar/ai";
import { digestAll, notifyAll } from "@radar/catalog";
import { createMailer, redactSmtpUrl } from "@radar/mail";
import { DATABASE_URL } from "./env";
import { runSource, SourceNotRunnableError } from "./run-source";
import { describeResult, enrichPending } from "./enrich";
import { geocodeEvents } from "./geocode";

const APP_URL = process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000";
const log = (m: string) => console.log(`[once] ${m}`);

const { db, client } = createDb(DATABASE_URL, { max: 2 });
const started = Date.now();
let failures = 0;

try {
  const mailer = createMailer(process.env);
  log(mailer.kind === "smtp" ? `Email: SMTP ${redactSmtpUrl(process.env.SMTP_URL!)}` : "Email: no SMTP_URL set, so nothing will be sent.");

  // ---- 1. sources that are due ---------------------------------------------
  const sources = await db.select().from(schema.source);
  let changed = 0;

  for (const [slug, adapter] of Object.entries(ADAPTERS)) {
    const row = sources.find((x) => x.slug === slug);
    if (!row?.enabled) continue;

    const problem = adapter.configProblem?.(process.env);
    if (problem) {
      log(`${adapter.name} is off for now. ${problem}`);
      continue;
    }

    // Same rule as the long-running worker: wait out the interval, but retry a failing
    // source at the next run rather than making it wait the full gap again.
    const last = row.lastSuccessAt?.getTime() ?? 0;
    const due = Date.now() - last >= adapter.runEveryHours * 3_600_000 - 5 * 60_000 || row.consecutiveFailures > 0;
    if (!due) {
      log(`${adapter.name}: not due yet (every ${adapter.runEveryHours} h).`);
      continue;
    }

    try {
      const r = await runSource(db, adapter, { log: (m) => log(m) });
      if (r.status === "failed") {
        failures++;
        log(`${adapter.name} failed: ${r.errorMessage ?? "no reason given"}`);
      } else {
        changed += r.created + r.updated;
      }
    } catch (e) {
      if (e instanceof SourceNotRunnableError) {
        log(e.message); // e.g. their robots.txt now says no: not a failure on our side
      } else {
        failures++;
        log(`${adapter.name} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  // ---- 2. put new events on the map ----------------------------------------
  if (changed) {
    const g = await geocodeEvents(db);
    if (g.placed || g.notFound) log(`Map: ${g.placed} placed, ${g.notFound} with no match for their city.`);
  }

  // ---- 3. AI reading --------------------------------------------------------
  const ai = providerFromEnv();
  if (ai) {
    const r = await enrichPending(db, ai, { limit: 25 });
    if (r.read || r.stoppedBecause) log(describeResult(r, ai));
  } else {
    log("AI reading is off, so listings show source facts only.");
  }

  // ---- 4. notifications and digests -----------------------------------------
  const n = await notifyAll(db, new Date(), (m) => log(m.trim()));
  log(`Notifications: ${n.newMatches} new match, ${n.deadlines} deadline, ${n.changes} change.`);
  const d = await digestAll(db, mailer, APP_URL, new Date(), (m) => log(m.trim()));
  if (d.sent || d.failed) log(`Digest emails: ${d.sent} sent, ${d.failed} failed.`);

  log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s${failures ? `, with ${failures} source failure(s)` : ""}.`);
} catch (e) {
  console.error("[once] The cycle stopped early:", e);
  process.exitCode = 1;
} finally {
  await client.end();
}
