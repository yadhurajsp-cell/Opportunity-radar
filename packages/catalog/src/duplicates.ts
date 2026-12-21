import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";

export type DuplicatePair = {
  id: number;
  score: number;
  reason: string;
  status: string;
  createdAt: Date;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  keptEventId: number | null;
  events: [DuplicateSide, DuplicateSide];
};

export type DuplicateSide = {
  id: number;
  title: string;
  organizer: string | null;
  city: string | null;
  country: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  description: string | null;
  prizePoolAmount: string | null;
  prizePoolCurrency: string | null;
  verified: boolean;
  discoveredAt: Date;
  mergedIntoId: number | null;
  /** Every source that lists this event, so a reviewer can see whether it really is one opportunity. */
  listings: { sourceName: string; url: string; firstSeenAt: Date }[];
  /** How many people have saved it — merging moves these, so the reviewer should see the number. */
  savedBy: number;
};

const SIDE_COLUMNS = {
  id: s.event.id,
  title: s.event.title,
  organizer: s.event.organizer,
  city: s.event.city,
  country: s.event.country,
  startsAt: s.event.startsAt,
  endsAt: s.event.endsAt,
  description: s.event.description,
  prizePoolAmount: s.event.prizePoolAmount,
  prizePoolCurrency: s.event.prizePoolCurrency,
  verified: s.event.verified,
  discoveredAt: s.event.discoveredAt,
  mergedIntoId: s.event.mergedIntoId,
};

/**
 * Pairs the discovery run thought might be the same opportunity. Nothing here has been acted on:
 * a person decides every one of them.
 */
export async function listDuplicatePairs(db: Database, opts: { status?: string; limit?: number } = {}): Promise<DuplicatePair[]> {
  const status = opts.status ?? "pending";
  const rows = await db
    .select()
    .from(s.duplicateCandidate)
    .where(eq(s.duplicateCandidate.status, status))
    .orderBy(desc(s.duplicateCandidate.score), asc(s.duplicateCandidate.id))
    .limit(opts.limit ?? 50);
  if (!rows.length) return [];

  const ids = [...new Set(rows.flatMap((r) => [r.eventId, r.otherEventId]))];
  const [events, listings, saves] = await Promise.all([
    db.select(SIDE_COLUMNS).from(s.event).where(inArray(s.event.id, ids)),
    db
      .select({ eventId: s.eventSourceRef.eventId, sourceName: s.source.name, url: s.eventSourceRef.sourceUrl, firstSeenAt: s.eventSourceRef.firstSeenAt })
      .from(s.eventSourceRef)
      .innerJoin(s.source, eq(s.source.id, s.eventSourceRef.sourceId))
      .where(inArray(s.eventSourceRef.eventId, ids)),
    db
      .select({ eventId: s.userEventTracking.eventId, n: sql<number>`count(*)::int` })
      .from(s.userEventTracking)
      .where(inArray(s.userEventTracking.eventId, ids))
      .groupBy(s.userEventTracking.eventId),
  ]);

  const savedBy = new Map(saves.map((r) => [r.eventId, Number(r.n)]));
  const byId = new Map(
    events.map((e) => [
      e.id,
      {
        ...e,
        listings: listings.filter((l) => l.eventId === e.id).map(({ sourceName, url, firstSeenAt }) => ({ sourceName, url, firstSeenAt })),
        savedBy: savedBy.get(e.id) ?? 0,
      } satisfies DuplicateSide,
    ]),
  );

  return rows.flatMap((r) => {
    const a = byId.get(r.eventId);
    const b = byId.get(r.otherEventId);
    if (!a || !b) return []; // one of them was deleted since it was flagged
    return [
      {
        id: r.id,
        score: Number(r.score),
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt,
        reviewedAt: r.reviewedAt,
        reviewedBy: r.reviewedBy,
        keptEventId: r.keptEventId,
        events: [a, b] as [DuplicateSide, DuplicateSide],
      },
    ];
  });
}

export async function countPendingDuplicates(db: Database): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.duplicateCandidate)
    .where(eq(s.duplicateCandidate.status, "pending"));
  return Number(row?.n ?? 0);
}

export class DuplicateReviewError extends Error {}

/**
 * Folds one event into another after a person has confirmed they are the same opportunity.
 *
 * Nothing is deleted. The merged event keeps every field it had and only gains `merged_into_id`,
 * which hides it from every list and sends its page to the one that was kept. Saves and notes are
 * moved across so nobody loses what they tracked; where someone had saved both, their own entry on
 * the kept event wins. Undoing the merge restores the listing but cannot put those saves back.
 */
export async function mergeDuplicate(
  db: Database,
  { pairId, keepId, reviewerId, now = new Date() }: { pairId: number; keepId: number; reviewerId: string; now?: Date },
): Promise<{ keptId: number; mergedId: number; movedSaves: number }> {
  return db.transaction(async (tx) => {
    const [pair] = await tx.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, pairId)).for("update");
    if (!pair) throw new DuplicateReviewError("That pair no longer exists.");
    if (pair.status !== "pending") throw new DuplicateReviewError("Someone has already reviewed this pair.");
    if (keepId !== pair.eventId && keepId !== pair.otherEventId) throw new DuplicateReviewError("That event is not part of this pair.");
    const mergedId = keepId === pair.eventId ? pair.otherEventId : pair.eventId;

    const sides = await tx.select({ id: s.event.id, mergedIntoId: s.event.mergedIntoId }).from(s.event).where(inArray(s.event.id, [keepId, mergedId]));
    if (sides.length !== 2) throw new DuplicateReviewError("One of these events no longer exists.");
    if (sides.some((e) => e.mergedIntoId !== null)) throw new DuplicateReviewError("One of these events has already been merged into another.");

    // Move saves, except where the same person already tracks the event we are keeping.
    const moved = await tx
      .update(s.userEventTracking)
      .set({ eventId: keepId })
      .where(
        and(
          eq(s.userEventTracking.eventId, mergedId),
          sql`not exists (select 1 from ${s.userEventTracking} keep where keep.user_id = ${s.userEventTracking.userId} and keep.event_id = ${keepId})`,
        ),
      )
      .returning({ userId: s.userEventTracking.userId });

    await tx.update(s.event).set({ mergedIntoId: keepId, updatedAt: now }).where(eq(s.event.id, mergedId));
    await tx
      .update(s.duplicateCandidate)
      .set({ status: "merged", reviewedBy: reviewerId, reviewedAt: now, keptEventId: keepId })
      .where(eq(s.duplicateCandidate.id, pairId));
    // Any other pending pair pointing at the hidden event is no longer a question worth asking.
    await tx
      .update(s.duplicateCandidate)
      .set({ status: "superseded", reviewedBy: reviewerId, reviewedAt: now })
      .where(
        and(
          eq(s.duplicateCandidate.status, "pending"),
          ne(s.duplicateCandidate.id, pairId),
          or(eq(s.duplicateCandidate.eventId, mergedId), eq(s.duplicateCandidate.otherEventId, mergedId)),
        ),
      );

    return { keptId: keepId, mergedId, movedSaves: moved.length };
  });
}

/** Records that a person looked at the pair and decided they are different opportunities. */
export async function rejectDuplicate(
  db: Database,
  { pairId, reviewerId, now = new Date() }: { pairId: number; reviewerId: string; now?: Date },
): Promise<void> {
  const updated = await db
    .update(s.duplicateCandidate)
    .set({ status: "rejected", reviewedBy: reviewerId, reviewedAt: now })
    .where(and(eq(s.duplicateCandidate.id, pairId), eq(s.duplicateCandidate.status, "pending")))
    .returning({ id: s.duplicateCandidate.id });
  if (!updated.length) throw new DuplicateReviewError("That pair has already been reviewed.");
}

/**
 * Brings a merged event back into the lists. The saves that moved stay where they moved to:
 * they belong to people, and moving them a second time would be guessing on their behalf.
 */
export async function undoMerge(
  db: Database,
  { pairId, reviewerId, now = new Date() }: { pairId: number; reviewerId: string; now?: Date },
): Promise<{ restoredId: number }> {
  return db.transaction(async (tx) => {
    const [pair] = await tx.select().from(s.duplicateCandidate).where(eq(s.duplicateCandidate.id, pairId)).for("update");
    if (!pair || pair.status !== "merged" || pair.keptEventId === null) throw new DuplicateReviewError("That pair is not merged.");
    const restoredId = pair.keptEventId === pair.eventId ? pair.otherEventId : pair.eventId;
    await tx.update(s.event).set({ mergedIntoId: null, updatedAt: now }).where(eq(s.event.id, restoredId));
    await tx
      .update(s.duplicateCandidate)
      .set({ status: "pending", reviewedBy: reviewerId, reviewedAt: now, keptEventId: null })
      .where(eq(s.duplicateCandidate.id, pairId));
    return { restoredId };
  });
}

/** Where a merged event's page should send the reader. Follows a chain, and never loops. */
export async function resolveMergedEvent(db: Database, id: number): Promise<number> {
  let current = id;
  const seen = new Set<number>([id]);
  for (let hops = 0; hops < 10; hops++) {
    const [row] = await db.select({ mergedIntoId: s.event.mergedIntoId }).from(s.event).where(eq(s.event.id, current));
    const next = row?.mergedIntoId;
    if (next == null || seen.has(next)) return current;
    seen.add(next);
    current = next;
  }
  return current;
}

/** Merged events are hidden everywhere they would otherwise be listed. */
export const notMerged = () => isNull(s.event.mergedIntoId);
