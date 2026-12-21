import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import {
  getTracking,
  listTracked,
  recentActivity,
  removeTracking,
  saveTrackingNote,
  setTrackingStatus,
  trackedCounts,
  TrackingError,
  type TrackStatus,
} from "@/lib/tracking/data";
import { getDashboardEvents } from "@/lib/events/queries";
import { getTrackerSummary } from "@/lib/tracking/dashboard";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
let a = 0;
let b = 0;

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await db.insert(s.user).values([
    { id: "alice", name: "Alice", email: "alice@example.test" },
    { id: "bob", name: "Bob", email: "bob@example.test" },
  ]);
  [{ id: a }, { id: b }] = (await db.insert(s.event).values([{ title: "Event A" }, { title: "Event B" }]).returning({ id: s.event.id })) as [{ id: number }, { id: number }];
});
afterAll(async () => {
  await conn.client.end();
});

describe("tracking", () => {
  it("saves, changes status, and records each change once", async () => {
    await setTrackingStatus(db, "alice", a, "saved");
    await setTrackingStatus(db, "alice", a, "saved"); // same status: no new history row
    await setTrackingStatus(db, "alice", a, "registered");
    expect((await getTracking(db, "alice", [a, b])).get(a)?.status).toBe("registered");
    const log = await recentActivity(db, "alice");
    expect(log.map((x) => [x.fromStatus, x.toStatus])).toEqual([
      ["saved", "registered"],
      [null, "saved"],
    ]);
  });

  it("keeps each person's tracking private", async () => {
    await setTrackingStatus(db, "bob", a, "skipped");
    expect((await getTracking(db, "alice", [a])).get(a)?.status).toBe("registered");
    expect((await getTracking(db, "bob", [a])).get(a)?.status).toBe("skipped");
    await saveTrackingNote(db, "bob", a, "Bob's note");
    expect((await getTracking(db, "alice", [a])).get(a)?.note).toBeNull();
    await removeTracking(db, "bob", a);
    expect((await getTracking(db, "alice", [a])).size).toBe(1); // Bob removing his doesn't touch Alice's
    expect(await recentActivity(db, "alice")).toHaveLength(2);
  });

  it("counts by status, with active ones totalled", async () => {
    await setTrackingStatus(db, "alice", b, "interested");
    expect(await trackedCounts(db, "alice")).toMatchObject({ registered: 1, interested: 1, total: 2, active: 2 });
    expect((await listTracked(db, "alice")).map((x) => x.eventId).sort()).toEqual([a, b].sort());
  });

  it("notes need a tracked event, and are trimmed and capped", async () => {
    await expect(saveTrackingNote(db, "bob", b, "hi")).rejects.toThrow(TrackingError);
    await saveTrackingNote(db, "alice", b, `  ${"x".repeat(1200)}  `);
    expect((await getTracking(db, "alice", [b])).get(b)?.note).toHaveLength(1000);
    await saveTrackingNote(db, "alice", b, "   ");
    expect((await getTracking(db, "alice", [b])).get(b)?.note).toBeNull();
  });

  it("refuses unknown events and statuses, and records stopping", async () => {
    await expect(setTrackingStatus(db, "alice", 999_999, "saved")).rejects.toThrow("no longer exists");
    await expect(setTrackingStatus(db, "alice", a, "discovered" as TrackStatus)).rejects.toThrow(TrackingError);
    await removeTracking(db, "alice", b);
    expect((await recentActivity(db, "alice"))[0]).toMatchObject({ eventId: b, fromStatus: "interested", toStatus: null });
    await removeTracking(db, "alice", b); // already gone: nothing new recorded
    expect((await recentActivity(db, "alice")).filter((x) => x.eventId === b)).toHaveLength(2);
  });
});

describe("tracking on Home", () => {
  const prefs = (userId: string) => ({ topicIds: [], categoryIds: [], formats: [], educationLevel: null, locations: [], userId });
  it("drops events you skipped from your matches, and shows your status on cards", async () => {
    const now = new Date();
    await setTrackingStatus(db, "bob", a, "skipped");
    await setTrackingStatus(db, "bob", b, "interested");
    const home = await getDashboardEvents(db, prefs("bob"), now);
    expect(home.matches.map((c) => c.title)).toEqual(["Event B"]);
    expect(home.matches[0]!.tracking?.status).toBe("interested");
    expect(home.recent.find((c) => c.title === "Event A")?.tracking?.status).toBe("skipped"); // still listed, with status
    const alice = await getDashboardEvents(db, prefs("alice"), now);
    expect(alice.matches.map((c) => c.title).sort()).toEqual(["Event A", "Event B"]); // Bob's choices don't affect Alice
  });

  it("lists upcoming deadlines of active tracked events only", async () => {
    const now = new Date();
    await db.insert(s.eventDeadline).values([
      { eventId: a, type: "registration", label: "Reg A", dueAt: new Date(now.getTime() + 86_400_000), timeKnown: true },
      { eventId: b, type: "registration", label: "Reg B", dueAt: new Date(now.getTime() + 2 * 86_400_000), timeKnown: true },
    ]);
    const t = await getTrackerSummary(db, prefs("bob"), now);
    expect(t.upcoming.map((c) => c.nextDeadline?.label)).toEqual(["Reg B"]); // A is skipped
    expect(t.counts).toMatchObject({ skipped: 1, interested: 1, active: 1 });
  });
});

