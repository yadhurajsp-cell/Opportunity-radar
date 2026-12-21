// CLI: `pnpm perf` — measures the real queries against a realistic volume of events.
//
// The data this generates is synthetic and is NEVER written to your own database: it goes to a
// separate one (PERF_DATABASE_URL, or <your database>_perf), which is dropped and rebuilt on every
// run. Nothing here is ever shown to anyone as an opportunity.
import { randomInt } from "node:crypto";
import postgres from "postgres";
import { createDb, runMigrations, seedDatabase, schema as s, type Database } from "@radar/db";
import { getDashboardEvents, getTrackerSummary, listDuplicatePairs, loadEventCards } from "@radar/catalog";
import { sql } from "drizzle-orm";

const EVENTS = Number(process.env.PERF_EVENTS ?? 5000);
const USERS = Number(process.env.PERF_USERS ?? 200);
const RUNS = Number(process.env.PERF_RUNS ?? 20);

const CITIES: [string, string, string, number, number][] = [
  ["Bengaluru", "Karnataka", "IN", 12.97, 77.59],
  ["Delhi", "Delhi", "IN", 28.61, 77.21],
  ["Mumbai", "Maharashtra", "IN", 19.08, 72.88],
  ["Chennai", "Tamil Nadu", "IN", 13.08, 80.27],
  ["Hyderabad", "Telangana", "IN", 17.39, 78.49],
  ["Tiruchirappalli", "Tamil Nadu", "IN", 10.79, 78.7],
  ["Pune", "Maharashtra", "IN", 18.52, 73.86],
  ["Kolkata", "West Bengal", "IN", 22.57, 88.36],
];
const WORDS = ["AI", "ML", "agents", "vision", "robotics", "data", "quantum", "edge", "LLM", "safety", "health", "climate"];
const pick = <T>(xs: readonly T[]) => xs[randomInt(xs.length)]!;

async function generate(db: Database) {
  const categories = await db.select({ id: s.category.id, slug: s.category.slug }).from(s.category);
  const topics = await db.select({ id: s.topic.id }).from(s.topic);
  const [source] = await db.select({ id: s.source.id }).from(s.source).limit(1);
  const now = Date.now();

  for (let batch = 0; batch < EVENTS; batch += 500) {
    const size = Math.min(500, EVENTS - batch);
    const values = Array.from({ length: size }, (_, i) => {
      const n = batch + i;
      const [city, state, country, lat, lon] = pick(CITIES);
      const ends = new Date(now + randomInt(-30, 120) * 86_400_000);
      return {
        title: `${pick(WORDS)} ${pick(WORDS)} ${pick(["Hackathon", "Challenge", "Summit", "Bootcamp"])} ${2026 + (n % 2)} #${n}`,
        description: `A synthetic listing for performance testing. ${WORDS.join(" ")} `.repeat(randomInt(1, 6)),
        organizer: `Org ${n % 400}`,
        categoryId: pick(categories).id,
        format: pick(["online", "offline", "hybrid"] as const),
        city,
        state,
        country,
        point: { x: lon + randomInt(-50, 50) / 100, y: lat + randomInt(-50, 50) / 100 },
        startsAt: new Date(ends.getTime() - 2 * 86_400_000),
        endsAt: ends,
        prizePoolAmount: randomInt(0, 2) ? String(randomInt(10, 500) * 1000) : null,
        prizePoolCurrency: "INR",
        isFree: randomInt(0, 10) > 1,
        dedupeKey: `perf ${pick(WORDS)} ${n % 900}`.toLowerCase(),
        verified: randomInt(0, 2) === 1,
        discoveredAt: new Date(now - randomInt(0, 90) * 86_400_000),
      };
    });
    const rows = await db.insert(s.event).values(values).returning({ id: s.event.id });
    await db.insert(s.eventDeadline).values(
      rows.map((r, i) => ({
        eventId: r.id,
        type: "registration" as const,
        label: "Registration closes",
        dueAt: new Date(values[i]!.endsAt.getTime() - 7 * 86_400_000),
        timeKnown: true,
      })),
    );
    await db.insert(s.eventTopic).values(rows.flatMap((r) => [{ eventId: r.id, topicId: pick(topics).id }, { eventId: r.id, topicId: pick(topics).id }])).onConflictDoNothing();
    if (source) {
      await db.insert(s.eventSourceRef).values(rows.map((r) => ({ eventId: r.id, sourceId: source.id, externalId: `perf-${r.id}`, sourceUrl: `https://example.test/${r.id}` })));
    }
    process.stdout.write(`\r  events: ${batch + size}/${EVENTS}`);
  }
  process.stdout.write("\n");

  const users = Array.from({ length: USERS }, (_, i) => ({ id: `perf-${i}`, name: `Perf ${i}`, email: `perf-${i}@example.test` }));
  await db.insert(s.user).values(users);
  const someEvents = await db.select({ id: s.event.id }).from(s.event).limit(400);
  await db
    .insert(s.userEventTracking)
    .values(users.flatMap((u) => Array.from({ length: 8 }, () => ({ userId: u.id, eventId: pick(someEvents).id, status: pick(["interested", "saved", "registered"] as const) }))))
    .onConflictDoNothing();
  await db.insert(s.userLocation).values(users.map((u) => ({ userId: u.id, label: "Bengaluru", point: { x: 77.59, y: 12.97 }, radiusKm: 250 })));
  await db.insert(s.userTopic).values(users.flatMap((u) => topics.slice(0, 4).map((t) => ({ userId: u.id, topicId: t.id })))).onConflictDoNothing();
}

async function time(label: string, fn: () => Promise<unknown>) {
  await fn(); // warm the plan cache, as a running server would be
  const ms: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    await fn();
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  const p = (q: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * q))]!.toFixed(0);
  console.log(`  ${label.padEnd(42)} p50 ${p(0.5).padStart(5)} ms   p95 ${p(0.95).padStart(5)} ms   max ${ms.at(-1)!.toFixed(0).padStart(5)} ms`);
  return Number(p(0.95));
}

async function main() {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL is not set.");
  const url = process.env.PERF_DATABASE_URL ?? base.replace(/\/([^/?]+)(\?|$)/, "/$1_perf$2");
  const dbName = new URL(url).pathname.slice(1);
  if (!process.env.PERF_DATABASE_URL && !dbName.endsWith("_perf")) throw new Error("Refusing to run: could not work out a separate _perf database name.");

  console.log(`Rebuilding ${dbName} (synthetic data only)…`);
  const admin = postgres(base, { max: 1 });
  await admin.unsafe(`drop database if exists "${dbName}" with (force)`);
  await admin.unsafe(`create database "${dbName}"`);
  await admin.end();

  await runMigrations(url);
  const conn = createDb(url, { max: 4 });
  const db = conn.db;
  await seedDatabase(db);

  console.log(`Generating ${EVENTS} events, ${USERS} users…`);
  const t0 = performance.now();
  await generate(db);
  console.log(`  generated in ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);

  // The queries the app actually runs, through the same code the pages use.
  const prefs = {
    topicIds: (await db.select({ id: s.topic.id }).from(s.topic)).slice(0, 4).map((t) => t.id),
    categoryIds: (await db.select({ id: s.category.id }).from(s.category)).slice(0, 3).map((c) => c.id),
    formats: ["online", "hybrid"],
    educationLevel: "undergraduate",
    locations: [{ label: "Bengaluru", lat: 12.97, lon: 77.59, radiusKm: 250, country: "IN" }],
    userId: "perf-1",
  };
  const now = new Date();

  console.log(`Query timings over ${RUNS} runs:`);
  const results = {
    home: await time("Home dashboard (scored, with tracking)", () => getDashboardEvents(db, prefs, now)),
    explore: await time("Explore, no filters", () => loadEventCards(db, now, prefs)),
    search: await time('Explore search ("ai agents")', () => loadEventCards(db, now, prefs, { search: "ai agents" })),
    closed: await time("Explore including closed", () => loadEventCards(db, now, prefs, { includeClosed: true })),
    saved: await time("Saved / tracker summary", () => getTrackerSummary(db, prefs, now)),
    duplicates: await time("Duplicate review queue", () => listDuplicatePairs(db)),
  };

  console.log("\nRow counts:");
  for (const [name, table] of [["event", s.event], ["event_deadline", s.eventDeadline], ["event_topic", s.eventTopic], ["user_event_tracking", s.userEventTracking]] as const) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(table);
    console.log(`  ${name.padEnd(22)} ${r?.n}`);
  }

  const slow = Object.entries(results).filter(([, p95]) => p95 > 400);
  console.log(slow.length ? `\nSlower than 400 ms at p95: ${slow.map(([k]) => k).join(", ")}` : "\nEvery query is under 400 ms at p95.");
  await conn.client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
