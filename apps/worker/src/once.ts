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
import { and, eq, lt } from "drizzle-orm";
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

// How long the source-fetching part of a cycle may take. Sources are asked at a deliberate
// 2 seconds apart, so a full sweep of everything takes far longer than people expect: Unstop
// alone is up to 20 pages per category. When the budget runs out the cycle stops asking new
// sources and goes on to notifications, rather than being killed part-way through by the job
// timeout — which would leave a run marked "running" forever and skip the emails entirely.
// Whatever was missed is still due on the next run.
const budgetMinutes = Number(process.env.ONCE_BUDGET_MINUTES?.trim() || 40);
const BUDGET_MS = (Number.isFinite(budgetMinutes) && budgetMinutes > 0 ? budgetMinutes : 40) * 60_000;
const log = (m: string) => console.log(`[once] ${m}`);

const { db, client } = createDb(DATABASE_URL, { max: 2 });
const started = Date.now();
let failures = 0;

try {
  const mailer = createMailer(process.env);
  log(mailer.kind === "smtp" ? `Email: SMTP ${redactSmtpUrl(process.env.SMTP_URL!)}` : "Email: no SMTP_URL set, so nothing will be sent.");

  // A job cancelled mid-run leaves its row saying "running" with nothing to finish it.
  // Close those off first, so the admin page shows what actually happened.
  const stale = await db
    .update(schema.discoveryRun)
    .set({ status: "failed", finishedAt: new Date(), errorMessage: "The run did not finish: the job was stopped before this source completed." })
    .where(and(eq(schema.discoveryRun.status, "running"), lt(schema.discoveryRun.startedAt, new Date(Date.now() - 2 * 3_600_000))))
    .returning({ id: schema.discoveryRun.id });
  if (stale.length) log(`Closed ${stale.length} run(s) left behind by a stopped job.`);

  // ---- 1. sources that are due ---------------------------------------------
  const sources = await db.select().from(schema.source);
  let changed = 0;
  let outOfTime = false;

  // Least recently fetched first, so one slow source cannot keep the others from ever running.
  // A source that has never succeeded sorts first.
  const order = Object.entries(ADAPTERS).sort(
    ([a], [b]) =>
      (sources.find((x) => x.slug === a)?.lastSuccessAt?.getTime() ?? 0) -
      (sources.find((x) => x.slug === b)?.lastSuccessAt?.getTime() ?? 0),
  );

  for (const [slug, adapter] of order) {
    if (Date.now() - started > BUDGET_MS) {
      outOfTime = true;
      log(`Out of time after ${Math.round((Date.now() - started) / 60_000)} min; the rest stay due for the next run.`);
      break;
    }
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
  // Kept inside its own try: summaries are a bonus, and losing them must never cost somebody
  // the deadline reminder that comes next.
  try {
    const ai = providerFromEnv();
    if (ai) {
      const r = await enrichPending(db, ai, { limit: 25 });
      if (r.read || r.stoppedBecause) log(describeResult(r, ai));
    } else {
      log("AI reading is off, so listings show source facts only.");
    }
  } catch (e) {
    log(`AI reading was skipped: ${e instanceof Error ? e.message : String(e)}`);
  }

  // ---- 4. notifications and digests -----------------------------------------
  const n = await notifyAll(db, new Date(), (m) => log(m.trim()));
  log(`Notifications: ${n.newMatches} new match, ${n.deadlines} deadline, ${n.changes} change.`);
  const d = await digestAll(db, mailer, APP_URL, new Date(), (m) => log(m.trim()));
  if (d.sent || d.failed) log(`Digest emails: ${d.sent} sent, ${d.failed} failed.`);

  log(
    `Done in ${((Date.now() - started) / 60_000).toFixed(1)} min` +
      `${failures ? `, with ${failures} source failure(s)` : ""}` +
      `${outOfTime ? ", and sources left for next time" : ""}.`,
  );
} catch (e) {
  console.error("[once] The cycle stopped early:", e);
  process.exitCode = 1;
} finally {
  await client.end();
}
