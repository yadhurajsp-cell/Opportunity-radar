import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { getDashboardEvents, loadEventCards } from "@/lib/events/queries";
import { getEventDetail } from "@/lib/events/detail";
import { countdown, formatDeadline, formatMoney } from "@/lib/events/format";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
const NOW = new Date("2026-12-16T06:00:00Z"); // 11:30 IST
const H = 3_600_000;
const DAY = 24 * H;
let topic: Record<string, number> = {};
let hackathons = 0;
type Place = { label: string; lat: number; lon: number; radiusKm: number };
const P = (p: { topicIds?: number[]; categoryIds?: number[]; formats?: string[]; educationLevel?: string | null; locations?: Place[] } = {}) => ({
  topicIds: p.topicIds ?? [],
  categoryIds: p.categoryIds ?? [],
  formats: p.formats ?? [],
  educationLevel: p.educationLevel ?? null,
  locations: p.locations ?? [],
});

async function addEvent(
  title: string,
  opts: { topics?: string[]; regDue?: Date; endsAt?: Date; category?: number | null; paperDue?: Date; verified?: boolean },
) {
  const [src] = await db.select().from(s.source).where(eq(s.source.slug, "unstop"));
  const [e] = await db
    .insert(s.event)
    .values({ title, verified: opts.verified ?? true, endsAt: opts.endsAt ?? null, categoryId: opts.category === undefined ? hackathons : opts.category, discoveredAt: NOW })
    .returning({ id: s.event.id });
  await db.insert(s.eventSourceRef).values({ eventId: e!.id, sourceId: src!.id, externalId: title, sourceUrl: `https://unstop.com/${encodeURIComponent(title)}` });
  if (opts.regDue) await db.insert(s.eventDeadline).values({ eventId: e!.id, type: "registration", dueAt: opts.regDue, timeKnown: true });
  if (opts.paperDue)
    await db.insert(s.eventDeadline).values({ eventId: e!.id, type: "final_submission", label: "Paper deadline", dueAt: opts.paperDue, timeKnown: true });
  for (const t of opts.topics ?? []) await db.insert(s.eventTopic).values({ eventId: e!.id, topicId: topic[t]! });
  return e!.id;
}

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  topic = Object.fromEntries((await db.select().from(s.topic)).map((t) => [t.slug, t.id]));
  hackathons = (await db.select().from(s.category)).find((c) => c.slug === "hackathons")!.id;

  await addEvent("Agents soon", { topics: ["ai-agents"], regDue: new Date(NOW.getTime() + 30 * H) });
  await addEvent("Agents later", { topics: ["ai-agents", "llms"], regDue: new Date(NOW.getTime() + 10 * 24 * H) });
  await addEvent("Vision", { topics: ["computer-vision"], regDue: new Date(NOW.getTime() + 20 * H) });
  await addEvent("Registration closed", { topics: ["ai-agents"], regDue: new Date(NOW.getTime() - H) });
  await addEvent("Already ended", { topics: ["ai-agents"], endsAt: new Date(NOW.getTime() - 24 * H) });
  await addEvent("No deadline given", { topics: ["llms"], category: null });
  const conferences = (await db.select().from(s.category)).find((c) => c.slug === "conferences")!.id;
  await addEvent("Conf open", { topics: ["computer-vision"], paperDue: new Date(NOW.getTime() + 40 * 24 * H), category: conferences, verified: false });
  await addEvent("Conf papers closed", { topics: ["computer-vision"], paperDue: new Date(NOW.getTime() - 24 * H), category: conferences, verified: false });
});
afterAll(async () => {
  await conn.client.end();
});

describe("dashboard events", () => {
  it("with no preferences, shows every open event and hides closed or ended ones", async () => {
    const r = await getDashboardEvents(db, P({ topicIds: [], categoryIds: [] }), NOW);
    expect(r.matchCount).toBe(5);
    expect(r.recent.map((e) => e.title)).not.toContain("Registration closed");
    expect(r.recent.map((e) => e.title)).not.toContain("Already ended");
    expect(r.recent.map((e) => e.title)).not.toContain("Conf papers closed");
    expect(r.closingCount).toBe(2); // "Agents soon" and "Vision" close within 72 hours
  });

  it("matches by topic, best match first, then soonest deadline", async () => {
    const r = await getDashboardEvents(db, P({ topicIds: [topic["ai-agents"]!, topic["llms"]!] }), NOW);
    // "Agents later" shares both chosen topics, so it ranks above "Agents soon", which shares one.
    expect(r.matches.map((e) => e.title)).toEqual(["Agents later", "Agents soon", "No deadline given"]);
    expect(r.matchCount).toBe(3);
    expect(r.closingCount).toBe(1);
    expect(r.matches[0]!.topics.sort()).toEqual(["AI Agents", "Large Language Models"]);
    expect(r.matches[0]!.match.reasons[0]).toBe("Matches your topics: Large Language Models and AI Agents");
    expect(r.matches[0]!.match.score).toBeGreaterThan(r.matches[1]!.match.score);
  });

  it("narrows by kind of event", async () => {
    const r = await getDashboardEvents(db, P({ topicIds: [], categoryIds: [hackathons] }), NOW);
    expect(r.matches.map((e) => e.title)).not.toContain("No deadline given");
  });

  it("returns source name and link for each card", async () => {
    const r = await getDashboardEvents(db, P({ topicIds: [topic["computer-vision"]!], categoryIds: [] }), NOW);
    expect(r.matches[0]).toMatchObject({ title: "Vision", sourceName: "Unstop", categoryName: "Hackathons" });
    expect(r.matches[0]!.sourceUrl).toMatch(/^https:\/\/unstop\.com\//);
    expect(r.matches[0]!.nextDeadline).toMatchObject({ type: "registration", label: "Registration closes" });
  });

  it("uses a conference's paper deadline when there is no registration deadline, and keeps it unverified", async () => {
    const r = await getDashboardEvents(db, P({ topicIds: [topic["computer-vision"]!], categoryIds: [] }), NOW);
    const conf = r.matches.find((e) => e.title === "Conf open")!;
    expect(conf.verified).toBe(false);
    expect(conf.nextDeadline).toMatchObject({ type: "final_submission", label: "Paper deadline" });
    expect(r.matches.map((e) => e.title)).toEqual(["Vision", "Conf open"]);
    expect(conf.quality.gaps).toContain("verified source");
  });

  it("keeps in-person events only within a saved radius, and never filters online ones", async () => {
    const add = async (title: string, format: "online" | "offline", lat?: number, lon?: number, note?: string) => {
      const [e] = await db
        .insert(s.event)
        .values({ title, format, discoveredAt: NOW, categoryId: hackathons, point: lat !== undefined ? { x: lon!, y: lat } : null, locationNote: note ?? null })
        .returning({ id: s.event.id });
      await db.insert(s.eventTopic).values({ eventId: e!.id, topicId: topic["robotics"]! });
    };
    await add("Robots in Mumbai", "offline", 19.07, 72.88); // ~120 km from Pune
    await add("Robots in Delhi", "offline", 28.61, 77.21); // ~1,170 km from Pune
    await add("Robots somewhere", "offline", undefined, undefined, 'Couldn\'t find "Atlantis" in the city list');
    await add("Robots online", "online");
    const robotics = { topicIds: [topic["robotics"]!] };

    const none = await getDashboardEvents(db, P(robotics), NOW);
    expect(none.matches.map((e) => e.title)).toEqual(["Robots online"]);
    expect(none.outOfReachCount).toBe(3); // no place saved: in-person events can't be judged

    const pune = await getDashboardEvents(db, P({ ...robotics, locations: [{ label: "Pune", lat: 18.52, lon: 73.86, radiusKm: 250 }] }), NOW);
    expect(pune.matches.map((e) => e.title).sort()).toEqual(["Robots in Mumbai", "Robots online", "Robots somewhere"]);
    expect(pune.outOfReachCount).toBe(1);
    const mumbai = pune.matches.find((e) => e.title === "Robots in Mumbai")!;
    expect(mumbai.distance?.from).toBe("Pune");
    expect(mumbai.distance!.km).toBeGreaterThan(110);
    expect(mumbai.distance!.km).toBeLessThan(130);
    expect(mumbai.match.reasons).toContain(`${Math.round(mumbai.distance!.km)} km from Pune`);
    expect(pune.matches.find((e) => e.title === "Robots somewhere")!.match.cautions[0]).toMatch(/^Location not confirmed/);
    expect(pune.mapMatches.map((e) => e.title)).toEqual(["Robots in Mumbai"]);

    // A second saved place brings Delhi in, measured from Delhi.
    const both = await getDashboardEvents(
      db,
      P({ ...robotics, locations: [{ label: "Pune", lat: 18.52, lon: 73.86, radiusKm: 250 }, { label: "Noida", lat: 28.54, lon: 77.39, radiusKm: 50 }] }),
      NOW,
    );
    expect(both.outOfReachCount).toBe(0);
    expect(both.matches.find((e) => e.title === "Robots in Delhi")!.distance!.from).toBe("Noida");
    await db.delete(s.event).where(sql`${s.event.title} like 'Robots%'`);
  });

  it("uses what AI read only to fill gaps, and says so", async () => {
    const [ev] = await db.select().from(s.event).where(eq(s.event.title, "No deadline given"));
    await db.insert(s.eventEnrichment).values({
      eventId: ev!.id,
      inputHash: "x",
      provider: "ollama",
      model: "test",
      status: "succeeded",
      summary: "A test listing.",
      categorySlug: "hackathons",
      topicSlugs: ["ai-agents"],
      facts: { isFree: true, format: "online" },
    });
    // Now a hackathon about AI agents (from the AI reading), so it joins the hackathon matches.
    const r = await getDashboardEvents(db, P({ topicIds: [topic["ai-agents"]!], categoryIds: [hackathons], formats: ["online"] }), NOW);
    const card = r.matches.find((e) => e.title === "No deadline given")!;
    expect(card).toMatchObject({ summary: "A test listing.", isFree: true, format: "online", categoryName: "Hackathons" });
    expect(card.aiFilled).toEqual(["format", "fee"]);
    expect(card.match.reasons).toContain("Online, as you prefer");
    // A failed reading is never shown.
    await db.update(s.eventEnrichment).set({ status: "failed" }).where(eq(s.eventEnrichment.eventId, ev!.id));
    const r2 = await getDashboardEvents(db, P({ topicIds: [topic["ai-agents"]!] }), NOW);
    expect(r2.matches.find((e) => e.title === "No deadline given")).toBeUndefined();
  });
});

describe("formatting", () => {
  it("shows a time only when the source gave one, in the viewer's time zone", () => {
    const d = new Date("2026-12-27T18:29:00Z");
    expect(formatDeadline(d, true, "Asia/Kolkata")).toBe("Dec 27, 2026, 11:59 PM");
    expect(formatDeadline(d, false, "Asia/Kolkata")).toBe("Dec 27, 2026");
  });

  it("counts whole days left in the viewer's time zone", () => {
    expect(countdown(new Date("2026-12-16T17:00:00Z"), NOW, "Asia/Kolkata")).toMatchObject({ text: "Closes today", urgent: true });
    expect(countdown(new Date("2026-12-19T10:00:00Z"), NOW, "Asia/Kolkata")).toMatchObject({ text: "3d left", urgent: true });
    expect(countdown(new Date("2026-12-26T10:00:00Z"), NOW, "Asia/Kolkata")).toMatchObject({ text: "10d left", urgent: false });
    expect(countdown(new Date("2026-12-15T10:00:00Z"), NOW, "Asia/Kolkata")).toMatchObject({ text: "Closed", past: true });
  });

  it("formats rupees the Indian way and never invents an amount", () => {
    expect(formatMoney("100000.00", "INR")).toBe("₹1,00,000");
    expect(formatMoney(null, "INR")).toBeNull();
  });
});

describe("explore search and the detail page", () => {
  it("finds events by every search word, in title, organiser, description or AI summary", async () => {
    const [e] = await db
      .insert(s.event)
      .values({ title: "Vector Search Sprint", organizer: "Example Labs", description: "Build retrieval pipelines over open data.", discoveredAt: NOW })
      .returning({ id: s.event.id });
    await db.insert(s.eventEnrichment).values({ eventId: e!.id, inputHash: "h", provider: "ollama", model: "m", status: "succeeded", summary: "A weekend sprint on multilingual retrieval." });
    const find = async (q: string) => (await loadEventCards(db, NOW, P(), { search: q })).cards.map((c) => c.title);
    expect(await find("vector")).toEqual(["Vector Search Sprint"]);
    expect(await find("EXAMPLE retrieval")).toEqual(["Vector Search Sprint"]);
    expect(await find("multilingual")).toEqual(["Vector Search Sprint"]); // from the AI summary
    expect(await find("vector quantum")).toEqual([]); // every word must match
    expect(await find("100%_")).not.toContain(undefined); // wildcards are treated as text, not patterns
  });

  it("shows every deadline, past ones too, says why a closed event is closed, and 404s unknown ids", async () => {
    const [e] = await db
      .insert(s.event)
      .values({ title: "Closed Hack", description: "x", discoveredAt: NOW, endsAt: new Date(NOW.getTime() + 10 * DAY) })
      .returning({ id: s.event.id });
    await db.insert(s.eventDeadline).values([
      { eventId: e!.id, type: "registration", label: "Registration closes", dueAt: new Date(NOW.getTime() - DAY), timeKnown: true },
      { eventId: e!.id, type: "final_submission", label: "Final submission", dueAt: new Date(NOW.getTime() + 5 * DAY), timeKnown: false },
    ]);
    const d = (await getEventDetail(db, e!.id, P({ locations: [] }), NOW))!;
    expect(d.closedBecause).toBe("Registration has closed.");
    expect(d.deadlines.map((x) => [x.label, x.passed])).toEqual([
      ["Registration closes", true],
      ["Final submission", false],
    ]);
    expect(d.card.title).toBe("Closed Hack");
    expect(await getEventDetail(db, 999_999, P(), NOW)).toBeNull();
    expect(await getEventDetail(db, -1, P(), NOW)).toBeNull();
  });
});
