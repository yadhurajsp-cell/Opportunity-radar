// A user's own tracked opportunities. Every function takes the user id from the caller (the server action gets it
// from the session), and every query is limited to that user's rows.
import { and, count, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";

export { TRACK_STATUSES, STATUS_LABELS, DISMISSED, ACTIVE, type TrackStatus } from "./statuses";
import { TRACK_STATUSES, ACTIVE, type TrackStatus } from "./statuses";

export class TrackingError extends Error {}

export interface Tracking {
  status: TrackStatus;
  note: string | null;
  updatedAt: Date;
}

export async function getTracking(db: Database, userId: string, eventIds: number[]): Promise<Map<number, Tracking>> {
  if (!eventIds.length) return new Map();
  const rows = await db
    .select({ eventId: s.userEventTracking.eventId, status: s.userEventTracking.status, note: s.userEventTracking.note, updatedAt: s.userEventTracking.updatedAt })
    .from(s.userEventTracking)
    .where(and(eq(s.userEventTracking.userId, userId), inArray(s.userEventTracking.eventId, eventIds)));
  return new Map(rows.map((r) => [r.eventId, { status: r.status as TrackStatus, note: r.note, updatedAt: r.updatedAt }]));
}

/** Starts tracking or changes the status. Records the change. No-op if the status is the same. */
export async function setTrackingStatus(db: Database, userId: string, eventId: number, status: TrackStatus) {
  if (!TRACK_STATUSES.includes(status)) throw new TrackingError("Choose a valid status.");
  await db.transaction(async (tx) => {
    const [ev] = await tx.select({ id: s.event.id }).from(s.event).where(eq(s.event.id, eventId));
    if (!ev) throw new TrackingError("That opportunity no longer exists.");
    const [cur] = await tx
      .select({ status: s.userEventTracking.status })
      .from(s.userEventTracking)
      .where(and(eq(s.userEventTracking.userId, userId), eq(s.userEventTracking.eventId, eventId)))
      .for("update");
    if (cur?.status === status) return;
    const now = new Date();
    await tx
      .insert(s.userEventTracking)
      .values({ userId, eventId, status, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: [s.userEventTracking.userId, s.userEventTracking.eventId], set: { status, updatedAt: now } });
    await tx.insert(s.userEventTrackingChange).values({ userId, eventId, fromStatus: cur?.status ?? null, toStatus: status, changedAt: now });
  });
}

/** Stops tracking (the note goes too). Records the change. */
export async function removeTracking(db: Database, userId: string, eventId: number) {
  await db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(s.userEventTracking)
      .where(and(eq(s.userEventTracking.userId, userId), eq(s.userEventTracking.eventId, eventId)))
      .returning({ status: s.userEventTracking.status });
    if (gone) await tx.insert(s.userEventTrackingChange).values({ userId, eventId, fromStatus: gone.status, toStatus: null });
  });
}

/** A private note on a tracked event. Only for events the person tracks. */
export async function saveTrackingNote(db: Database, userId: string, eventId: number, note: string | null) {
  const clean = note?.trim().slice(0, 1000) || null;
  const [row] = await db
    .update(s.userEventTracking)
    .set({ note: clean, updatedAt: new Date() })
    .where(and(eq(s.userEventTracking.userId, userId), eq(s.userEventTracking.eventId, eventId)))
    .returning({ eventId: s.userEventTracking.eventId });
  if (!row) throw new TrackingError("Save the opportunity first, then add a note.");
}

export async function listTracked(db: Database, userId: string) {
  return db
    .select({ eventId: s.userEventTracking.eventId, status: s.userEventTracking.status, note: s.userEventTracking.note, updatedAt: s.userEventTracking.updatedAt })
    .from(s.userEventTracking)
    .where(eq(s.userEventTracking.userId, userId))
    .orderBy(desc(s.userEventTracking.updatedAt));
}

export async function trackedCounts(db: Database, userId: string): Promise<Record<TrackStatus, number> & { total: number; active: number }> {
  const rows = await db
    .select({ status: s.userEventTracking.status, n: count() })
    .from(s.userEventTracking)
    .where(eq(s.userEventTracking.userId, userId))
    .groupBy(s.userEventTracking.status);
  const out = Object.fromEntries(TRACK_STATUSES.map((t) => [t, 0])) as Record<TrackStatus, number>;
  for (const r of rows) if (r.status in out) out[r.status as TrackStatus] = Number(r.n);
  const total = Object.values(out).reduce((a, b) => a + b, 0);
  return { ...out, total, active: ACTIVE.reduce((a, k) => a + out[k], 0) };
}

export async function recentActivity(db: Database, userId: string, limit = 6) {
  return db
    .select({
      eventId: s.userEventTrackingChange.eventId,
      title: s.event.title,
      fromStatus: s.userEventTrackingChange.fromStatus,
      toStatus: s.userEventTrackingChange.toStatus,
      changedAt: s.userEventTrackingChange.changedAt,
    })
    .from(s.userEventTrackingChange)
    .innerJoin(s.event, eq(s.event.id, s.userEventTrackingChange.eventId))
    .where(eq(s.userEventTrackingChange.userId, userId))
    .orderBy(desc(s.userEventTrackingChange.changedAt), desc(s.userEventTrackingChange.id))
    .limit(limit);
}
