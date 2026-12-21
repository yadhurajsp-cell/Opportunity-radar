import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { listNotifications, loadUserForNotify, markRead, notifyUser, setTrackingStatus, unreadCount } from "../src";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
const NOW = new Date("2026-12-16T06:00:00Z");
const DAY = 86_400_000;
const ids: Record<string, number> = {};

async function addEvent(key: string, title: string, discoveredAt: Date, topicSlugs: string[] = []) {
  const [e] = await db.insert(s.event).values({ title, format: "online", discoveredAt, description: "x".repeat(300) }).returning({ id: s.event.id });
  ids[key] = e!.id;
  for (const slug of topicSlugs) {
    const [t] = await db.select().from(s.topic).where(eq(s.topic.slug, slug));
    await db.insert(s.eventTopic).values({ eventId: e!.id, topicId: t!.id });
  }
}

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await db.insert(s.user).values([
    { id: "asha", name: "Asha", email: "asha@example.test", createdAt: new Date(NOW.getTime() - 5 * DAY) },
    { id: "ravi", name: "Ravi", email: "ravi@example.test", createdAt: new Date(NOW.getTime() - 5 * DAY) },
  ]);
  const topics = await db.select().from(s.topic);
  const pick = topics.filter((t) => ["llms", "ai-agents"].includes(t.slug));
  await db.insert(s.userTopic).values(pick.map((t) => ({ userId: "asha", topicId: t.id })));
  await addEvent("fresh", "Fresh Agents Hack", new Date(NOW.getTime() - DAY), ["llms", "ai-agents"]);
  await addEvent("old", "Before You Joined", new Date(NOW.getTime() - 10 * DAY), ["llms", "ai-agents"]);
  await addEvent("weak", "Unrelated Robotics", new Date(NOW.getTime() - DAY), ["robotics"]);
  await addEvent("tracked", "Tracked Conf", new Date(NOW.getTime() - 20 * DAY));
});
afterAll(async () => {
  await conn.client.end();
});

const user = async (id: string) => (await loadUserForNotify(db, id))!;

describe("notifications", () => {
  it("tells you about strong new matches found after you joined, once", async () => {
    const r = await notifyUser(db, await user("asha"), NOW);
    expect(r.newMatches).toBe(1);
    const notes = await listNotifications(db, "asha");
    expect(notes.map((n) => n.title)).toEqual(["New match: Fresh Agents Hack"]);
    expect(notes[0]!.body).toMatch(/^\d+% match · Matches your topics/);
    expect((await notifyUser(db, await user("asha"), NOW)).newMatches).toBe(0); // dedupe
  });

  it("reminds you of tracked deadlines inside your window, once per deadline, again if it moves", async () => {
    await setTrackingStatus(db, "asha", ids.tracked!, "registered");
    // Tracking starts "now" for this test's purposes.
    await db.update(s.userEventTracking).set({ createdAt: new Date(NOW.getTime() - DAY) }).where(eq(s.userEventTracking.eventId, ids.tracked!));
    await db.insert(s.eventDeadline).values([
      { eventId: ids.tracked!, type: "final_submission", label: "Paper deadline", dueAt: new Date(NOW.getTime() + 2 * DAY), timeKnown: true },
      { eventId: ids.tracked!, type: "other", label: "Notification", dueAt: new Date(NOW.getTime() + 30 * DAY), timeKnown: true },
    ]);
    const r = await notifyUser(db, await user("asha"), NOW);
    expect(r.deadlines).toBe(1);
    expect((await listNotifications(db, "asha", { type: "deadline" }))[0]!.title).toBe("Paper deadline in 2 days: Tracked Conf");
    expect((await notifyUser(db, await user("asha"), NOW)).deadlines).toBe(0);
    await db
      .update(s.eventDeadline)
      .set({ dueAt: new Date(NOW.getTime() + 3 * DAY) })
      .where(eq(s.eventDeadline.label, "Paper deadline"));
    expect((await notifyUser(db, await user("asha"), NOW)).deadlines).toBe(1);
  });

  it("alerts on important changes made after you started tracking, not on noise or old changes", async () => {
    await db.insert(s.eventChange).values([
      { eventId: ids.tracked!, field: "deadline:final_submission|Paper deadline", oldValue: "2027-01-05T18:29:00.000Z", newValue: "2027-01-12T18:29:00.000Z", detectedAt: new Date(NOW.getTime() - 3600_000) },
      { eventId: ids.tracked!, field: "description", oldValue: "a", newValue: "b", detectedAt: new Date(NOW.getTime() - 3600_000) },
      { eventId: ids.tracked!, field: "city", oldValue: "Pune", newValue: "Mumbai", detectedAt: new Date(NOW.getTime() - 2 * DAY) }, // before tracking
    ]);
    const r = await notifyUser(db, await user("asha"), NOW);
    expect(r.changes).toBe(1);
    const [n] = await listNotifications(db, "asha", { type: "change" });
    expect(n!.title).toBe("Tracked Conf: Paper deadline changed");
    expect(n!.body).toBe("Jan 5, 2027, 11:59 PM → Jan 12, 2027, 11:59 PM"); // in the person's time zone (IST)
    expect((await notifyUser(db, await user("asha"), NOW)).changes).toBe(0);
  });

  it("doesn't notify about events you skipped or stopped tracking", async () => {
    await setTrackingStatus(db, "asha", ids.tracked!, "skipped");
    await db.insert(s.eventDeadline).values({ eventId: ids.tracked!, type: "registration", label: "Late registration", dueAt: new Date(NOW.getTime() + DAY), timeKnown: true });
    expect((await notifyUser(db, await user("asha"), NOW)).deadlines).toBe(0);
  });

  it("keeps notifications private and marks them read", async () => {
    await notifyUser(db, await user("ravi"), NOW);
    const before = await unreadCount(db, "asha");
    expect(before).toBeGreaterThan(0);
    const ravisBefore = await unreadCount(db, "ravi");
    const [first] = await listNotifications(db, "asha");
    await markRead(db, "ravi", first!.id); // someone else's id: no effect
    expect(await unreadCount(db, "asha")).toBe(before);
    await markRead(db, "asha", first!.id);
    expect(await unreadCount(db, "asha")).toBe(before - 1);
    await markRead(db, "asha");
    expect(await unreadCount(db, "asha")).toBe(0);
    expect(await unreadCount(db, "ravi")).toBe(ravisBefore);
  });
});
