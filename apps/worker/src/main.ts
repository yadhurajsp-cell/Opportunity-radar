// Long-running worker: schedules discovery and runs it.
//   pnpm worker
// Jobs live in Postgres (pg-boss), so nothing else needs installing. If the worker was off when a
// run was due, the schedule simply runs at the next slot.
import { PgBoss } from "pg-boss";
import { createDb, schema } from "@radar/db";
import { ADAPTERS } from "@radar/adapters";
import { DATABASE_URL } from "./env";
import { runSource, SourceNotRunnableError } from "./run-source";
import { providerFromEnv } from "@radar/ai";
import { describeResult, enrichPending } from "./enrich";
import { geocodeEvents } from "./geocode";
import { digestAll, notifyAll } from "@radar/catalog";
import { createMailer, redactSmtpUrl } from "@radar/mail";

const QUEUE = "discover-source";
const SCHEDULE_QUEUE = "discover-all";
const ENRICH_QUEUE = "enrich-pending";
const NOTIFY_QUEUE = "notify";
const APP_URL = process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000";
const mailer = createMailer(process.env);
// Checked every hour; each source runs only when it is due (Unstop 6 h, Kaggle 12 h, conferences 24 h).
// Override the check with DISCOVERY_CRON (standard 5-field cron, India time).
const CRON = process.env.DISCOVERY_CRON || "15 * * * *";

const { db, client } = createDb(DATABASE_URL, { max: 4 });
const boss = new PgBoss(DATABASE_URL);
boss.on("error", (e) => console.error("[worker] queue error:", e));

await boss.start();
// singleton: at most one queued or running job per source, so runs never overlap.
await boss.createQueue(QUEUE, { policy: "singleton", retryLimit: 2, retryDelay: 600, retryBackoff: true, expireInSeconds: 1800 });
await boss.createQueue(SCHEDULE_QUEUE, { policy: "singleton" });
await boss.schedule(SCHEDULE_QUEUE, CRON, null, { tz: "Asia/Kolkata" });
// AI reading runs after each discovery run and every hour at minute 45 to catch up. One at a time.
const ai = providerFromEnv();
await boss.createQueue(ENRICH_QUEUE, { policy: "singleton", expireInSeconds: 3600 });
if (ai) await boss.schedule(ENRICH_QUEUE, "45 * * * *", null, { tz: "Asia/Kolkata" });
else await boss.unschedule(ENRICH_QUEUE).catch(() => {});

// Notifications every 15 minutes (cheap: no network) and after discovery; the digest goes out at each
// person's chosen local hour, at most once a day.
await boss.createQueue(NOTIFY_QUEUE, { policy: "singleton", expireInSeconds: 900 });
await boss.schedule(NOTIFY_QUEUE, "*/15 * * * *", null, { tz: "Asia/Kolkata" });
await boss.work(NOTIFY_QUEUE, async () => {
  const n = await notifyAll(db, new Date(), (m) => console.log(`[worker]${m}`));
  if (n.newMatches || n.deadlines || n.changes)
    console.log(`[worker] Notifications: ${n.newMatches} new match, ${n.deadlines} deadline, ${n.changes} change`);
  const d = await digestAll(db, mailer, APP_URL, new Date(), (m) => console.log(`[worker]${m}`));
  if (d.sent || d.failed) console.log(`[worker] Digest emails: ${d.sent} sent, ${d.failed} failed`);
});

let lastAiProblem: string | null = null;
await boss.work(ENRICH_QUEUE, async () => {
  if (!ai) return;
  const r = await enrichPending(db, ai, { limit: 25 });
  // Say a setup problem once, not every hour.
  if (r.stoppedBecause && r.stoppedBecause === lastAiProblem && r.read === 0) return;
  lastAiProblem = r.stoppedBecause;
  if (r.read || r.stoppedBecause) console.log(`[worker] ${describeResult(r, ai)}`);
});

// The schedule fans out into one job per due source, so one slow or failing source doesn't hold up the others.
await boss.work(SCHEDULE_QUEUE, async () => {
  const sources = await db.select().from(schema.source);
  for (const [slug, adapter] of Object.entries(ADAPTERS)) {
    const row = sources.find((x) => x.slug === slug);
    if (!row?.enabled) continue;
    if (adapter.configProblem?.(process.env)) continue; // e.g. Kaggle without a token: announced once at start-up
    const last = row.lastSuccessAt?.getTime() ?? 0;
    // A failed source is retried at the next hourly check instead of waiting a full interval.
    if (Date.now() - last < adapter.runEveryHours * 3_600_000 - 5 * 60_000 && row.consecutiveFailures === 0) continue;
    await boss.send(QUEUE, { slug }, { singletonKey: slug });
  }
});

await boss.work<{ slug: string }>(QUEUE, async ([job]) => {
  const adapter = ADAPTERS[job!.data.slug];
  if (!adapter) return;
  try {
    const r = await runSource(db, adapter, { log: (m) => console.log(`[worker] ${m}`) });
    // A run that fetched nothing at all is retried later by the queue.
    if (r.status === "failed") throw new Error(r.errorMessage ?? "run failed");
    if (r.created || r.updated) await geocodeEvents(db);
    if (r.created || r.updated) await boss.send(NOTIFY_QUEUE, null);
    if (ai && (r.created || r.updated)) await boss.send(ENRICH_QUEUE, null);
  } catch (e) {
    if (e instanceof SourceNotRunnableError) {
      console.warn(`[worker] ${e.message}`);
      return;
    }
    throw e;
  }
});

for (const a of Object.values(ADAPTERS)) {
  const problem = a.configProblem?.(process.env);
  if (problem) console.log(`[worker] ${a.name} is off for now. ${problem}`);
}
console.log(
  `[worker] running. Checks every hour ("${CRON}", Asia/Kolkata). Sources: ${Object.values(ADAPTERS)
    .map((a) => `${a.slug} every ${a.runEveryHours} h`)
    .join(", ")}.`,
);
console.log(ai ? `[worker] AI reading: ${ai.name} (${ai.model}), after each discovery and hourly.` : "[worker] AI reading is off (AI_PROVIDER=none).");
console.log(
  mailer.kind === "smtp"
    ? `[worker] Email: SMTP ${redactSmtpUrl(process.env.SMTP_URL!)}`
    : "[worker] Email: no SMTP_URL set, so digests are printed here instead of sent.",
);
console.log("[worker] Tip: run `pnpm discover` and `pnpm enrich` for an immediate run.");

async function shutdown() {
  console.log("[worker] stopping…");
  await boss.stop({ graceful: true, timeout: 30_000 });
  await client.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
