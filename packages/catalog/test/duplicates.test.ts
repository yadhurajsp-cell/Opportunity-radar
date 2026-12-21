import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import {
  DuplicateReviewError,
  countPendingDuplicates,
  listDuplicatePairs,
  getTrackedCards,
  loadEventCards,
  mergeDuplicate,
  rejectDuplicate,
  resolveMergedEvent,
  setTrackingStatus,
  undoMerge,
} from "../src";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
let unstopId = 0;
let keep = 0;
let dup = 0;
let pairId = 0;

const PREFS = { topicIds: [], categoryIds: [], formats: [], educationLevel: null, locations: [] };

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await db.insert(s.user).values([
    { id: "admin", name: "Admin", email: "admin@example.test", role: "admin" },
    { id: "asha", name: "Asha", email: "asha@example.test" },
    { id: "ravi", name: "Ravi", email: "ravi@example.test" },
  ]);
  const [src] = await db.select({ id: s.source.id }).from(s.source).where(eq(s.source.slug, "unstop"));
  unstopId = src!.id;
});
afterAll(async () => {
  await conn.client.end();
});

/** The same hackathon listed twice, with one person saving each copy. */
beforeEach(async () => {
  await db.delete(s.duplicateCandidate);
  await db.delete(s.userEventTracking);
  await db.delete(s.eventSourceRef);
  await db.delete(s.event);
  const rows = await db
    .insert(s.event)
    .values([
      { title: "Smart India Hackathon 2027", organizer: "MoE", city: "Delhi", verified: true },
      { title: "Smart India Hackathon 2027 (SIH)", organizer: "Ministry of Education", city: "Delhi" },
    ])
    .returning({ id: s.event.id });
  keep = rows[0]!.id;
  dup = rows[1]!.id;
  await db.insert(s.eventSourceRef).values([
    { eventId: keep, sourceId: unstopId, externalId: "a", sourceUrl: "https://unstop.com/a" },
    { eventId: dup, sourceId: unstopId, externalId: "b", sourceUrl: "https://unstop.com/b" },
  ]);
  await setTrackingStatus(db, "asha", dup, "interested");
  await setTrackingStatus(db, "ravi", dup, "registered");
  await setTrackingStatus(db, "ravi", keep, "participating"); // already tracks the one we keep
  const [p] = await db
    .insert(s.duplicateCandidate)
    .values({ eventId: keep, otherEventId: dup, score: "0.910", reason: "same title; same city" })
    .returning({ id: s.duplicateCandidate.id });
  pairId = p!.id;
});

describe("duplicate review", () => {
  it("shows a reviewer both listings, with what a merge would move", async () => {
    const [pair] = await listDuplicatePairs(db);
    expect(await countPendingDuplicates(db)).toBe(1);
    expect(pair).toMatchObject({ id: pairId, score: 0.91, status: "pending", reason: "same title; same city" });
    const [a, b] = pair!.events;
    expect(a.title).toBe("Smart India Hackathon 2027");
    expect(a.listings).toEqual([expect.objectContaining({ sourceName: "Unstop", url: "https://unstop.com/a" })]);
    expect(b.savedBy).toBe(2); // Asha and Ravi
    expect(a.savedBy).toBe(1);
  });

  it("merges without deleting anything, moving saves but never overwriting one", async () => {
    const result = await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    expect(result).toEqual({ keptId: keep, mergedId: dup, movedSaves: 1 }); // Asha's moved; Ravi already had one

    const [merged] = await db.select().from(s.event).where(eq(s.event.id, dup));
    expect(merged).toMatchObject({ mergedIntoId: keep, title: "Smart India Hackathon 2027 (SIH)" }); // still there, in full

    // Nothing is deleted: Ravi's row on the hidden event stays, and his own status on the kept one wins.
    const tracking = await db.select().from(s.userEventTracking);
    expect(tracking.map((t) => [t.userId, t.eventId, t.status]).sort()).toEqual(
      [
        ["asha", keep, "interested"],
        ["ravi", keep, "participating"],
        ["ravi", dup, "registered"],
      ].sort(),
    );
    // What Ravi actually sees in Saved: one card, not two.
    expect((await getTrackedCards(db, { ...PREFS, userId: "ravi" }, new Date())).map((c) => c.id)).toEqual([keep]);

    const [row] = await db.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, pairId));
    expect(row).toMatchObject({ status: "merged", reviewedBy: "admin", keptEventId: keep });
    expect(row!.reviewedAt).toBeInstanceOf(Date);
    expect(await countPendingDuplicates(db)).toBe(0);
  });

  it("hides the merged listing everywhere and sends its page to the one that was kept", async () => {
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    const { cards } = await loadEventCards(db, new Date(), { ...PREFS, userId: "asha" }, { includeClosed: true });
    expect(cards.map((c) => c.id)).toEqual([keep]);
    expect(await resolveMergedEvent(db, dup)).toBe(keep);
    expect(await resolveMergedEvent(db, keep)).toBe(keep);
  });

  it("follows a chain of merges, and survives one that points at itself", async () => {
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    const [third] = await db.insert(s.event).values({ title: "SIH 2027 national" }).returning({ id: s.event.id });
    await db.update(s.event).set({ mergedIntoId: third!.id }).where(eq(s.event.id, keep));
    expect(await resolveMergedEvent(db, dup)).toBe(third!.id);
    await db.update(s.event).set({ mergedIntoId: dup }).where(eq(s.event.id, third!.id));
    expect(await resolveMergedEvent(db, dup)).toBeTypeOf("number"); // a loop returns, it does not hang
  });

  it("refuses a second review of the same pair, and a merge of the wrong event", async () => {
    await expect(mergeDuplicate(db, { pairId, keepId: 999_999, reviewerId: "admin" })).rejects.toThrow(DuplicateReviewError);
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    await expect(mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" })).rejects.toThrow(/already reviewed/i);
    await expect(rejectDuplicate(db, { pairId, reviewerId: "admin" })).rejects.toThrow(DuplicateReviewError);
  });

  it("retires other pending questions about an event once it is hidden", async () => {
    const [third] = await db.insert(s.event).values({ title: "Smart India Hackathon 2027 — finals" }).returning({ id: s.event.id });
    const [other] = await db
      .insert(s.duplicateCandidate)
      .values({ eventId: dup, otherEventId: third!.id, score: "0.800", reason: "same title" })
      .returning({ id: s.duplicateCandidate.id });
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    const [row] = await db.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, other!.id));
    expect(row).toMatchObject({ status: "superseded", reviewedBy: "admin" });
  });

  it("records 'not duplicates' without touching either event", async () => {
    await rejectDuplicate(db, { pairId, reviewerId: "admin" });
    const [row] = await db.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, pairId));
    expect(row).toMatchObject({ status: "rejected", reviewedBy: "admin", keptEventId: null });
    const events = await db.select({ id: s.event.id, mergedIntoId: s.event.mergedIntoId }).from(s.event);
    expect(events.every((e) => e.mergedIntoId === null)).toBe(true);
    expect((await listDuplicatePairs(db, { status: "rejected" })).map((p) => p.id)).toEqual([pairId]);
  });

  it("undoes a merge, bringing the listing back but leaving moved saves where they are", async () => {
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    expect(await undoMerge(db, { pairId, reviewerId: "admin" })).toEqual({ restoredId: dup });
    const [restored] = await db.select().from(s.event).where(eq(s.event.id, dup));
    expect(restored!.mergedIntoId).toBeNull();
    const [row] = await db.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, pairId));
    expect(row).toMatchObject({ status: "pending", keptEventId: null });
    // Asha's save stayed on the event that was kept: it is hers, not ours to move twice.
    const asha = await db.select().from(s.userEventTracking).where(eq(s.userEventTracking.userId, "asha"));
    expect(asha.map((t) => t.eventId)).toEqual([keep]);
    await expect(undoMerge(db, { pairId, reviewerId: "admin" })).rejects.toThrow(/not merged/i);
  });

  it("will not merge an event that is already hidden behind another", async () => {
    await mergeDuplicate(db, { pairId, keepId: keep, reviewerId: "admin" });
    const [third] = await db.insert(s.event).values({ title: "SIH again" }).returning({ id: s.event.id });
    const [p2] = await db
      .insert(s.duplicateCandidate)
      .values({ eventId: dup, otherEventId: third!.id, score: "0.700", reason: "same title" })
      .returning({ id: s.duplicateCandidate.id });
    await db.update(s.duplicateCandidate).set({ status: "pending" }).where(eq(s.duplicateCandidate.id, p2!.id));
    await expect(mergeDuplicate(db, { pairId: p2!.id, keepId: third!.id, reviewerId: "admin" })).rejects.toThrow(/already been merged/i);
  });
});
