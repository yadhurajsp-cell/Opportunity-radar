// Turns normalised listings into events in the shared catalogue.
// - The raw listing is stored (a new row only when its content changed).
// - A listing already known from the same source updates its event; changed fields are recorded.
// - A new listing creates an event, then is compared with existing events to flag possible duplicates.
//   Duplicates across sources are only flagged for review, never merged automatically.
import { createHash } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import {
  dedupeKey,
  diffDeadlines,
  diffFields,
  duplicateScore,
  DUPLICATE_REVIEW_THRESHOLD,
  type NormalizedEvent,
} from "@radar/core";

export type IngestOutcome = "created" | "updated" | "unchanged";

function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function contentHash(raw: unknown) {
  return createHash("sha256").update(stableStringify(raw)).digest("hex");
}

function eventStatus(e: NormalizedEvent, now: Date): "upcoming" | "ended" | "unknown" {
  if (e.endsAt) return e.endsAt < now ? "ended" : "upcoming";
  return "unknown";
}

/** Facts a participant would want that the source didn't give. Shown as "not stated" in the UI. */
function missingFields(e: NormalizedEvent): string[] {
  const missing: string[] = [];
  if (!e.startsAt) missing.push("start date");
  if (e.format && e.format !== "online" && !e.venue) missing.push("venue");
  if (e.prizeStatus !== "known") missing.push("prize");
  if (e.isFree === false && e.registrationFeeAmount == null) missing.push("fee amount");
  if (e.format == null) missing.push("format");
  return missing;
}

function eventColumns(e: NormalizedEvent, categoryId: number | null, now: Date, verified: boolean) {
  return {
    title: e.title,
    description: e.description,
    categoryId,
    organizer: e.organizer,
    organizerUrl: e.organizerUrl,
    officialUrl: e.officialUrl,
    registrationUrl: e.registrationUrl,
    format: e.format,
    formatStatus: e.format ? ("known" as const) : ("unknown" as const),
    venue: e.venue,
    city: e.city,
    state: e.state,
    country: e.country,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    prizePoolAmount: e.prizePoolAmount == null ? null : String(e.prizePoolAmount),
    prizePoolCurrency: e.prizePoolCurrency,
    prizeStatus: e.prizeStatus,
    registrationFeeAmount: e.registrationFeeAmount == null ? null : String(e.registrationFeeAmount),
    feeStatus: e.feeStatus,
    isFree: e.isFree,
    teamMin: e.teamMin,
    teamMax: e.teamMax,
    eligibility: e.eligibility,
    dedupeKey: dedupeKey(e.title),
    status: eventStatus(e, now),
    verified, // true only when read from the organiser's own platform
    missingFields: missingFields(e),
    lastVerifiedAt: now,
    updatedAt: now,
  };
}

export class Ingestor {
  private categoryIds = new Map<string, number>();
  private topicIds = new Map<string, number>();

  constructor(
    private db: Database,
    private sourceId: number,
    private runId: number,
    private now: () => Date = () => new Date(),
    private verified = true,
  ) {}

  private async loadTaxonomy() {
    if (this.categoryIds.size) return;
    for (const c of await this.db.select().from(s.category)) this.categoryIds.set(c.slug, c.id);
    for (const t of await this.db.select().from(s.topic)) this.topicIds.set(t.slug, t.id);
  }

  async storeRaw(externalId: string, raw: unknown) {
    await this.db
      .insert(s.rawDocument)
      .values({ sourceId: this.sourceId, externalId, contentHash: contentHash(raw), payload: raw as object, runId: this.runId })
      .onConflictDoNothing();
  }

  async ingest(e: NormalizedEvent): Promise<{ outcome: IngestOutcome; eventId: number }> {
    await this.loadTaxonomy();
    const now = this.now();
    const categoryId = this.categoryIds.get(e.categorySlug) ?? null;
    const columns = eventColumns(e, categoryId, now, this.verified);
    const topicIds = e.topicSlugs.map((slug) => this.topicIds.get(slug)).filter((x): x is number => x != null);

    const [ref] = await this.db
      .select()
      .from(s.eventSourceRef)
      .where(and(eq(s.eventSourceRef.sourceId, this.sourceId), eq(s.eventSourceRef.externalId, e.externalId)));

    if (ref) {
      return this.db.transaction(async (tx) => {
        const [before] = await tx.select().from(s.event).where(eq(s.event.id, ref.eventId));
        const oldDeadlines = await tx.select().from(s.eventDeadline).where(eq(s.eventDeadline.eventId, ref.eventId));
        const changes = [
          ...diffFields(
            { ...before, registrationOpen: undefined },
            { ...columns, registrationOpen: undefined },
          ),
          ...diffDeadlines(oldDeadlines, e.deadlines),
        ];

        await tx.update(s.event).set(columns).where(eq(s.event.id, ref.eventId));
        await tx.update(s.eventSourceRef).set({ lastSeenAt: now, sourceUrl: e.sourceUrl }).where(eq(s.eventSourceRef.id, ref.id));
        if (!changes.length) return { outcome: "unchanged" as const, eventId: ref.eventId };

        await tx.delete(s.eventDeadline).where(eq(s.eventDeadline.eventId, ref.eventId));
        if (e.deadlines.length) await tx.insert(s.eventDeadline).values(e.deadlines.map((d) => ({ ...d, eventId: ref.eventId })));
        await tx.delete(s.eventTopic).where(eq(s.eventTopic.eventId, ref.eventId));
        if (topicIds.length) await tx.insert(s.eventTopic).values(topicIds.map((topicId) => ({ eventId: ref.eventId, topicId })));
        await tx.insert(s.eventChange).values(
          changes.map((c) => ({ eventId: ref.eventId, sourceId: this.sourceId, field: c.field, oldValue: c.oldValue as object, newValue: c.newValue as object, detectedAt: now })),
        );
        return { outcome: "updated" as const, eventId: ref.eventId };
      });
    }

    const eventId = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(s.event)
        .values({ ...columns, discoveredAt: now })
        .returning({ id: s.event.id });
      const id = created!.id;
      await tx.insert(s.eventSourceRef).values({ eventId: id, sourceId: this.sourceId, externalId: e.externalId, sourceUrl: e.sourceUrl, firstSeenAt: now, lastSeenAt: now });
      if (e.deadlines.length) await tx.insert(s.eventDeadline).values(e.deadlines.map((d) => ({ ...d, eventId: id })));
      if (topicIds.length) await tx.insert(s.eventTopic).values(topicIds.map((topicId) => ({ eventId: id, topicId })));
      return id;
    });
    await this.flagDuplicates(eventId, e);
    return { outcome: "created", eventId };
  }

  /** Compares a new event with similar titles already stored and records likely duplicates for review. */
  private async flagDuplicates(eventId: number, e: NormalizedEvent) {
    const key = dedupeKey(e.title);
    const candidates = await this.db
      .select({ id: s.event.id, title: s.event.title, organizer: s.event.organizer, city: s.event.city, endsAt: s.event.endsAt })
      .from(s.event)
      .where(and(ne(s.event.id, eventId), sql`similarity(${s.event.dedupeKey}, ${key}) > 0.45`))
      .orderBy(sql`similarity(${s.event.dedupeKey}, ${key}) desc`)
      .limit(10);
    for (const c of candidates) {
      const { score, reasons } = duplicateScore({ title: e.title, organizer: e.organizer, city: e.city, endsAt: e.endsAt }, c);
      if (score < DUPLICATE_REVIEW_THRESHOLD) continue;
      const [a, b] = eventId < c.id ? [eventId, c.id] : [c.id, eventId];
      await this.db
        .insert(s.duplicateCandidate)
        .values({ eventId: a, otherEventId: b, score: score.toFixed(3), reason: reasons.join("; ") })
        .onConflictDoNothing();
    }
  }
}
