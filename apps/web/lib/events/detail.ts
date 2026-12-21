// Everything the event detail page shows, with where each fact came from.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { loadEventCards, type DashboardPrefs, type EventCard } from "./queries";

export interface EventDetail {
  card: EventCard;
  description: string | null;
  venue: string | null;
  state: string | null;
  country: string | null;
  registrationUrl: string | null;
  organizerUrl: string | null;
  registrationFeeAmount: string | null;
  feeStatus: string;
  lastVerifiedAt: Date | null;
  /** Every deadline, past ones included, in date order. */
  deadlines: { type: string; label: string | null; dueAt: Date; timeKnown: boolean; passed: boolean }[];
  sources: { name: string; url: string; verifiedSource: boolean; firstSeenAt: Date; lastSeenAt: Date }[];
  /** The AI reading, when there is a successful one: what it filled in, with quotes. */
  ai: { provider: string; model: string; readAt: Date; evidence: { field: string; value: unknown; quote: string }[]; dropped: number } | null;
  changes: { field: string; oldValue: unknown; newValue: unknown; detectedAt: Date; sourceName: string | null }[];
  /** Distance to each of the person's saved places (PostGIS), nearest first. */
  distances: { from: string; km: number; radiusKm: number }[];
  /** Why the event is no longer open, if it isn't. */
  closedBecause: string | null;
}

export async function getEventDetail(db: Database, id: number, prefs: DashboardPrefs, now = new Date()): Promise<EventDetail | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const { cards } = await loadEventCards(db, now, prefs, { ids: [id], includeClosed: true });
  const card = cards[0];
  if (!card) return null;
  const { topicSlugs: _t, ...plain } = card;

  const [[row], deadlines, sources, [ai], changes, distances] = await Promise.all([
    db
      .select({
        description: s.event.description,
        venue: s.event.venue,
        state: s.event.state,
        country: s.event.country,
        registrationUrl: s.event.registrationUrl,
        organizerUrl: s.event.organizerUrl,
        registrationFeeAmount: s.event.registrationFeeAmount,
        feeStatus: s.event.feeStatus,
        lastVerifiedAt: s.event.lastVerifiedAt,
      })
      .from(s.event)
      .where(eq(s.event.id, id)),
    db.select().from(s.eventDeadline).where(eq(s.eventDeadline.eventId, id)).orderBy(asc(s.eventDeadline.dueAt)),
    db
      .select({ name: s.source.name, url: s.eventSourceRef.sourceUrl, slug: s.source.slug, firstSeenAt: s.eventSourceRef.firstSeenAt, lastSeenAt: s.eventSourceRef.lastSeenAt })
      .from(s.eventSourceRef)
      .innerJoin(s.source, eq(s.source.id, s.eventSourceRef.sourceId))
      .where(eq(s.eventSourceRef.eventId, id)),
    db.select().from(s.eventEnrichment).where(and(eq(s.eventEnrichment.eventId, id), eq(s.eventEnrichment.status, "succeeded"))),
    db
      .select({ field: s.eventChange.field, oldValue: s.eventChange.oldValue, newValue: s.eventChange.newValue, detectedAt: s.eventChange.detectedAt, sourceName: s.source.name })
      .from(s.eventChange)
      .leftJoin(s.source, eq(s.source.id, s.eventChange.sourceId))
      .where(eq(s.eventChange.eventId, id))
      .orderBy(desc(s.eventChange.detectedAt))
      .limit(20),
    Promise.all(
      prefs.locations.map(async (p) => {
        const [r] = await db
          .select({
            km: sql<number | null>`case when ${s.event.point} is null then null else ST_Distance(ST_SetSRID(${s.event.point}, 4326)::geography, ST_SetSRID(ST_MakePoint(${p.lon}, ${p.lat}), 4326)::geography) / 1000 end`,
          })
          .from(s.event)
          .where(eq(s.event.id, id));
        return r?.km === null || r?.km === undefined ? null : { from: p.label, km: Number(r.km), radiusKm: p.radiusKm };
      }),
    ),
  ]);

  const registrationPassed = deadlines.some((d) => d.type === "registration" && d.dueAt < now);
  const submissions = deadlines.filter((d) => d.type === "final_submission");
  const closedBecause =
    card.endsAt && card.endsAt < now
      ? "This event has ended."
      : registrationPassed
        ? "Registration has closed."
        : submissions.length && submissions.every((d) => d.dueAt < now)
          ? "The submission deadline has passed."
          : null;

  return {
    card: plain,
    ...row!,
    deadlines: deadlines.map((d) => ({ type: d.type, label: d.label, dueAt: d.dueAt, timeKnown: d.timeKnown, passed: d.dueAt < now })),
    // Only the organisers' own platforms count as verified (see SOURCE_STATUS.md); community lists don't.
    sources: sources.map((x) => ({ name: x.name, url: x.url, verifiedSource: x.slug !== "ccf-deadlines", firstSeenAt: x.firstSeenAt, lastSeenAt: x.lastSeenAt })),
    ai: ai
      ? { provider: ai.provider, model: ai.model, readAt: ai.updatedAt, evidence: ai.evidence, dropped: ai.rejected.length }
      : null,
    changes,
    distances: distances.filter((d): d is NonNullable<typeof d> => d !== null).sort((a, b) => a.km - b.km),
    closedBecause,
  };
}
