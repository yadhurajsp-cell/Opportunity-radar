import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { unstopAdapter, ccfAdapter, kaggleAdapter, ADAPTERS } from "@radar/adapters";
import { readFileSync } from "node:fs";
import path from "node:path";
import ccfListing from "../../../packages/adapters/test/fixtures/ccf/listing.json";
import fixture from "../../../packages/adapters/test/fixtures/unstop-hackathons-page1.json";
import { runSource, SourceNotRunnableError } from "../src/run-source";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];

type Item = (typeof fixture.data.data)[number];
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** A fake Unstop that serves the given hackathon listings and no competitions. */
function fakeUnstop(items: Item[]): typeof fetch {
  return (async (u: string | URL) => {
    const type = new URL(String(u)).searchParams.get("opportunity");
    const data = type === "hackathons" ? items : [];
    return new Response(JSON.stringify({ data: { current_page: 1, last_page: 1, data } }), { status: 200 });
  }) as typeof fetch;
}
const noSleep = async () => {};

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
});
afterAll(async () => {
  await conn.client.end();
});

describe("discovery run against recorded Unstop listings", () => {
  it("creates events for AI listings, skips the rest, and records the run", async () => {
    const r = await runSource(db, unstopAdapter, { fetchImpl: fakeUnstop(fixture.data.data), sleep: noSleep });
    expect(r).toMatchObject({ status: "succeeded", fetched: 4, created: 2, skipped: 2, failed: 0 });

    const events = await db.select().from(s.event);
    expect(events.map((e) => e.title).sort()).toEqual(["Ai Agent Sprint Hackathon", "Cloudathon"]);

    const cloud = events.find((e) => e.title === "Cloudathon")!;
    expect(cloud).toMatchObject({ city: "Coimbatore", format: "offline", isFree: false, verified: true, status: "upcoming" });
    expect(cloud.missingFields).toEqual(expect.arrayContaining(["start date", "fee amount"]));

    const raw = await db.select().from(s.rawDocument);
    expect(raw).toHaveLength(4); // raw listings are kept even when skipped

    const [src] = await db.select().from(s.source).where(eq(s.source.slug, "unstop"));
    expect(src).toMatchObject({ consecutiveFailures: 0, lastItemCount: 4, lastError: null });
    expect(src?.lastSuccessAt).toBeTruthy();
  });

  it("stores deadlines with honest times and tags topics", async () => {
    const [ev] = await db.select().from(s.event).where(eq(s.event.title, "Ai Agent Sprint Hackathon"));
    const deadlines = await db.select().from(s.eventDeadline).where(eq(s.eventDeadline.eventId, ev!.id));
    expect(deadlines.find((d) => d.type === "registration")?.timeKnown).toBe(true);
    expect(deadlines.find((d) => d.type === "registration_open")?.timeKnown).toBe(false);
    const topics = await db
      .select({ slug: s.topic.slug })
      .from(s.eventTopic)
      .innerJoin(s.topic, eq(s.topic.id, s.eventTopic.topicId))
      .where(eq(s.eventTopic.eventId, ev!.id));
    expect(topics.map((t) => t.slug)).toContain("ai-agents");
  });

  it("a second identical run changes nothing and stores no new raw copies", async () => {
    const r = await runSource(db, unstopAdapter, { fetchImpl: fakeUnstop(fixture.data.data), sleep: noSleep });
    expect(r).toMatchObject({ status: "succeeded", created: 0, updated: 0, unchanged: 2 });
    expect(await db.select().from(s.event)).toHaveLength(2);
    expect(await db.select().from(s.rawDocument)).toHaveLength(4);
    expect(await db.select().from(s.eventChange)).toHaveLength(0);
  });

  it("records a deadline extension and a prize change as changes, without creating a new event", async () => {
    const items = clone(fixture.data.data);
    const ai = items.find((i) => i.id === 1867476)!;
    ai.regnRequirements.end_regn_dt = "2027-01-03T23:59:00+05:30";
    ai.end_date = "2027-01-03T23:59:00+05:30";
    ai.prizes = ai.prizes.slice(0, 1);

    const r = await runSource(db, unstopAdapter, { fetchImpl: fakeUnstop(items), sleep: noSleep });
    expect(r).toMatchObject({ created: 0, updated: 1, unchanged: 1 });

    const changes = await db.select().from(s.eventChange);
    const fields = changes.map((c) => c.field).sort();
    expect(fields).toEqual(expect.arrayContaining(["endsAt", "prizePoolAmount"]));
    expect(fields.some((f) => f.startsWith("deadline:registration"))).toBe(true);
    const prize = changes.find((c) => c.field === "prizePoolAmount")!;
    expect(prize.oldValue).toBe(100000);
    expect(prize.newValue).toBe(25000);
    expect(await db.select().from(s.event)).toHaveLength(2);
    expect(await db.select().from(s.rawDocument)).toHaveLength(5); // one new raw version
  });

  it("flags a near-identical event from elsewhere as a possible duplicate, without merging", async () => {
    await db.insert(s.event).values({
      title: "AI Agent Sprint Hackathon",
      dedupeKey: "ai agent sprint hackathon",
      organizer: "Product Space",
      endsAt: new Date("2027-01-03T18:29:00Z"),
    });
    const items = clone(fixture.data.data);
    const copy = { ...items.find((i) => i.id === 1867476)!, id: 999001 };
    copy.regnRequirements = { ...copy.regnRequirements, end_regn_dt: "2027-01-03T23:59:00+05:30" };
    copy.end_date = "2027-01-03T23:59:00+05:30";
    await runSource(db, unstopAdapter, { fetchImpl: fakeUnstop([copy]), sleep: noSleep });

    const dups = await db.select().from(s.duplicateCandidate);
    expect(dups.length).toBeGreaterThanOrEqual(1);
    expect(dups.every((d) => d.status === "pending")).toBe(true);
    expect(dups[0]!.reason).toMatch(/title/);
  });

  it("keeps going when one listing is broken, and reports the run as partial", async () => {
    const items = [...clone(fixture.data.data), { id: 777, title: "" } as unknown as Item];
    const r = await runSource(db, unstopAdapter, { fetchImpl: fakeUnstop(items), sleep: noSleep });
    expect(r.status).toBe("partial");
    expect(r.failed).toBe(1);
    expect(r.errorMessage).toMatch(/^Some listings failed: 777/);
  });

  it("marks the source unhealthy when the source can't be reached", async () => {
    const down = (async () => new Response("maintenance", { status: 503 })) as typeof fetch;
    const r = await runSource(db, unstopAdapter, { fetchImpl: down, sleep: noSleep });
    expect(r.status).toBe("failed");
    const [src] = await db.select().from(s.source).where(eq(s.source.slug, "unstop"));
    expect(src?.consecutiveFailures).toBe(1);
    expect(src?.lastError).toMatch(/503/);
    const runs = await db.select().from(s.discoveryRun);
    expect(runs.at(-1)?.status).toBe("failed");
  });

  it("refuses to run a source that is disabled, and has no adapter for blocked sources", async () => {
    await db.update(s.source).set({ enabled: false }).where(eq(s.source.slug, "unstop"));
    await expect(runSource(db, unstopAdapter, { fetchImpl: fakeUnstop([]), sleep: noSleep })).rejects.toBeInstanceOf(SourceNotRunnableError);
    await db.update(s.source).set({ enabled: true }).where(eq(s.source.slug, "unstop"));
    expect(Object.keys(ADAPTERS).sort()).toEqual(["ccf-deadlines", "hack2skill", "kaggle", "unstop"]);
  });
});

describe("other sources", () => {
  it("won't start Kaggle without a token, and records no run", async () => {
    const before = (await db.select().from(s.discoveryRun)).length;
    await expect(runSource(db, kaggleAdapter, { env: {}, sleep: noSleep })).rejects.toThrow(/KAGGLE_API_TOKEN/);
    expect(await db.select().from(s.discoveryRun)).toHaveLength(before);
  });

  it("stores conference editions from ccf-deadlines as listed (not verified)", async () => {
    const dir = path.join(import.meta.dirname, "../../../packages/adapters/test/fixtures/ccf");
    const fake = (async (u: string | URL) => {
      const url = String(u);
      if (url.startsWith("https://api.github.com/")) return new Response(JSON.stringify(ccfListing.items), { status: 200 });
      return new Response(readFileSync(path.join(dir, url.split("/").pop()!), "utf8"), { status: 200 });
    }) as typeof fetch;
    const now = new Date("2026-12-16T06:00:00Z");
    const r = await runSource(db, ccfAdapter, { fetchImpl: fake, sleep: noSleep, now: () => now });
    expect(r.status).toBe("succeeded");
    expect(r.created).toBeGreaterThan(0);
    const cvpr = (await db.select().from(s.event)).find((e) => e.title === "CVPR 2027");
    expect(cvpr).toMatchObject({ verified: false, city: "Seattle" });
    expect(cvpr?.officialUrl).toMatch(/^https:\/\/cvpr\.thecvf\.com/);
  });
});
