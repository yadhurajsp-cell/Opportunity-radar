// Read-only queries over the shared event catalogue for the signed-in pages.
// Every open event is loaded once (a few hundred at most at this stage), combined with what AI read from it,
// and scored in code: a quality score (same for everyone) and a match score with reasons (for this person).
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { getTracking, DISMISSED, type Tracking } from "./tracking";
import { matchScore, qualityScore, withinReach, type MatchPrefs, type MatchScore, type QualityScore, type ScoredEvent } from "@radar/core";

export interface EventCard {
  id: number;
  title: string;
  organizer: string | null;
  format: string | null;
  city: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  prizePoolAmount: string | null;
  prizePoolCurrency: string | null;
  prizeStatus: string;
  isFree: boolean | null;
  eligibility: string[];
  teamMin: number | null;
  teamMax: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  discoveredAt: Date;
  verified: boolean;
  officialUrl: string | null;
  sourceName: string;
  sourceUrl: string;
  /** The next deadline that decides whether you can still take part (registration, abstract or submission). */
  nextDeadline: { label: string; type: string; dueAt: Date; timeKnown: boolean } | null;
  topics: string[];
  /** Short AI summary, checked against the listing (Milestone 4). */
  summary: string | null;
  /** Facts shown here that came from the AI reading rather than the source, e.g. ["fee", "format"]. */
  aiFilled: string[];
  quality: QualityScore;
  match: MatchScore;
  /** Where the event is on the map (in-person and hybrid events the city list could place). */
  point: { lat: number; lon: number } | null;
  /** Distance to the nearest of the person's saved places. */
  distance: { km: number; from: string; radiusKm: number } | null;
  locationNote: string | null;
  /** Whether the event can be a match by place (see withinReach). */
  reach: "yes" | "no" | "unknown";
  /** The viewer's own tracking of this event, if any. */
  tracking: Tracking | null;
  /** False when it has ended or closed (only loaded with includeClosed). */
  open: boolean;
}

export interface SavedPlace {
  label: string;
  lat: number;
  lon: number;
  radiusKm: number;
}

export interface DashboardPrefs {
  topicIds: number[];
  categoryIds: number[];
  formats: string[];
  educationLevel: string | null;
  locations: SavedPlace[];
  /** The viewer, for their own tracking. Omit for anonymous use (tests). */
  userId?: string;
}

/** Deadlines that close the door: once all of these have passed, the opportunity is gone. */
const ENTRY_TYPES = ["registration", "abstract", "final_submission"] as const;
const CANDIDATE_LIMIT = 1000;

/**
 * Events still worth showing: not ended, registration not closed, and, when there are submission
 * deadlines (conferences, Kaggle), at least one of them still ahead.
 */
const isOpen = (now: Date) => {
  const t = sql`${now.toISOString()}::timestamptz`;
  return and(
    or(isNull(s.event.endsAt), gt(s.event.endsAt, now)),
    sql`not exists (select 1 from ${s.eventDeadline} d where d.event_id = ${s.event.id} and d.type = 'registration' and d.due_at < ${t})`,
    sql`(not exists (select 1 from ${s.eventDeadline} d where d.event_id = ${s.event.id} and d.type = 'final_submission')
         or exists (select 1 from ${s.eventDeadline} d where d.event_id = ${s.event.id} and d.type = 'final_submission' and d.due_at > ${t}))`,
  );
};

function defaultLabel(type: string) {
  return type === "registration" ? "Registration closes" : type === "abstract" ? "Abstract deadline" : "Submission deadline";
}

export interface LoadOptions {
  /** Words that must all appear in the title, organiser, description or AI summary. */
  search?: string;
  /** Only these events (detail page). */
  ids?: number[];
  /** Include events that have ended or closed (detail page). */
  includeClosed?: boolean;
}

/** Each word as a case-insensitive substring match across the listing's text. */
function searchCondition(search: string) {
  const words = search
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[%_\\]/g, ""))
    .filter((w) => w.length >= 2)
    .slice(0, 8);
  if (!words.length) return undefined;
  return and(
    ...words.map(
      (w) => sql`(
        ${s.event.title} ilike ${`%${w}%`} or coalesce(${s.event.organizer}, '') ilike ${`%${w}%`}
        or coalesce(${s.event.description}, '') ilike ${`%${w}%`}
        or exists (select 1 from ${s.eventEnrichment} ee where ee.event_id = ${s.event.id} and ee.status = 'succeeded' and coalesce(ee.summary, '') ilike ${`%${w}%`})
      )`,
    ),
  );
}

/** Loads events as cards: source facts combined with AI-read facts, scored for this person. */
export async function loadEventCards(
  db: Database,
  now: Date,
  prefs: DashboardPrefs,
  opts: LoadOptions = {},
): Promise<{ cards: CardWithSlugs[]; wanted: MatchPrefs }> {
  const [base, allTopics, allCategories] = await Promise.all([
    db
      .select({
        id: s.event.id,
        title: s.event.title,
        organizer: s.event.organizer,
        format: s.event.format,
        city: s.event.city,
        categoryName: s.category.name,
        categorySlug: s.category.slug,
        prizePoolAmount: s.event.prizePoolAmount,
        prizePoolCurrency: s.event.prizePoolCurrency,
        prizeStatus: s.event.prizeStatus,
        isFree: s.event.isFree,
        teamMin: s.event.teamMin,
        teamMax: s.event.teamMax,
        eligibility: s.event.eligibility,
        endsAt: s.event.endsAt,
        discoveredAt: s.event.discoveredAt,
        verified: s.event.verified,
        officialUrl: s.event.officialUrl,
        startsAt: s.event.startsAt,
        point: s.event.point,
        locationNote: s.event.locationNote,
        descriptionLength: sql<number>`coalesce(length(${s.event.description}), 0)::int`,
      })
      .from(s.event)
      .leftJoin(s.category, eq(s.category.id, s.event.categoryId))
      .where(
        and(
          isNull(s.event.mergedIntoId), // folded into another listing by an admin: never shown again
          opts.includeClosed ? undefined : isOpen(now),
          opts.ids ? inArray(s.event.id, opts.ids.length ? opts.ids : [-1]) : undefined,
          opts.search ? searchCondition(opts.search) : undefined,
        ),
      )
      .orderBy(desc(s.event.discoveredAt), desc(s.event.id))
      .limit(CANDIDATE_LIMIT),
    db.select().from(s.topic).orderBy(s.topic.sortOrder),
    db.select().from(s.category).orderBy(s.category.sortOrder),
  ]);
  const wanted = {
    topicSlugs: allTopics.filter((t) => prefs.topicIds.includes(t.id)).map((t) => t.slug),
    categorySlugs: allCategories.filter((c) => prefs.categoryIds.includes(c.id)).map((c) => c.slug),
    formats: prefs.formats,
    educationLevel: prefs.educationLevel,
    hasLocations: prefs.locations.length > 0,
    topicNames: Object.fromEntries(allTopics.map((t) => [t.slug, t.name])),
    categoryNames: Object.fromEntries(allCategories.map((c) => [c.slug, c.name])),
  };
  if (!base.length) return { cards: [], wanted };

  const ids = base.map((b) => b.id);
  const [deadlines, topics, refs, ai, distances] = await Promise.all([
    db
      .select()
      .from(s.eventDeadline)
      .where(and(inArray(s.eventDeadline.eventId, ids), inArray(s.eventDeadline.type, [...ENTRY_TYPES]), gt(s.eventDeadline.dueAt, now)))
      .orderBy(s.eventDeadline.dueAt),
    db
      .select({ eventId: s.eventTopic.eventId, slug: s.topic.slug })
      .from(s.eventTopic)
      .innerJoin(s.topic, eq(s.topic.id, s.eventTopic.topicId))
      .where(inArray(s.eventTopic.eventId, ids)),
    db
      .select({ eventId: s.eventSourceRef.eventId, url: s.eventSourceRef.sourceUrl, name: s.source.name })
      .from(s.eventSourceRef)
      .innerJoin(s.source, eq(s.source.id, s.eventSourceRef.sourceId))
      .where(inArray(s.eventSourceRef.eventId, ids)),
    db
      .select()
      .from(s.eventEnrichment)
      .where(and(inArray(s.eventEnrichment.eventId, ids), eq(s.eventEnrichment.status, "succeeded"))),
    nearestPlaces(db, ids, prefs.locations),
  ]);
  const tracking = prefs.userId ? await getTracking(db, prefs.userId, ids) : new Map<number, Tracking>();
  const openIds = opts.includeClosed
    ? new Set((await db.select({ id: s.event.id }).from(s.event).where(and(inArray(s.event.id, ids), isOpen(now)))).map((r) => r.id))
    : null;

  const topicName = new Map(allTopics.map((t) => [t.slug, t.name]));
  const categoryBySlug = new Map(allCategories.map((c) => [c.slug, c]));
  const aiByEvent = new Map(ai.map((a) => [a.eventId, a]));
  const deadlineByEvent = new Map<number, (typeof deadlines)[number]>();
  for (const d of deadlines) if (!deadlineByEvent.has(d.eventId)) deadlineByEvent.set(d.eventId, d);
  // Grouped once. Scanning these arrays inside the loop below was the single slowest thing in the
  // page at a few thousand events: 1000 cards x a few thousand rows each, every request.
  const topicsByEvent = new Map<number, string[]>();
  for (const t of topics) {
    const list = topicsByEvent.get(t.eventId);
    if (list) list.push(t.slug);
    else topicsByEvent.set(t.eventId, [t.slug]);
  }
  const refByEvent = new Map<number, (typeof refs)[number]>();
  for (const r of refs) if (!refByEvent.has(r.eventId)) refByEvent.set(r.eventId, r);

  const cards = base.map((b): CardWithSlugs => {
    const a = aiByEvent.get(b.id);
    const f = a?.facts ?? {};
    const aiFilled: string[] = [];
    // The source's value always wins; an AI-read fact only fills a gap.
    const pick = <T,>(source: T | null, fromAi: T | undefined, name: string): T | null => {
      if (source !== null && !(Array.isArray(source) && source.length === 0)) return source;
      if (fromAi === undefined) return source;
      aiFilled.push(name);
      return fromAi;
    };
    const format = pick(b.format, f.format, "format");
    const isFree = pick(b.isFree, f.isFree, "fee");
    const eligibility = pick(b.eligibility, f.eligibility, "eligibility") ?? [];
    const teamMin = b.teamMin ?? f.teamMin ?? null;
    const teamMax = b.teamMax ?? f.teamMax ?? null;
    if ((b.teamMin === null && f.teamMin !== undefined) || (b.teamMax === null && f.teamMax !== undefined)) aiFilled.push("team size");
    const prizeFromAi = b.prizePoolAmount === null && f.prizePoolAmount !== undefined;
    if (prizeFromAi) aiFilled.push("prize");
    const aiCategory = !b.categorySlug && a?.categorySlug ? categoryBySlug.get(a.categorySlug) : undefined;
    const topicSlugs = [...new Set([...(topicsByEvent.get(b.id) ?? []), ...(a?.topicSlugs ?? [])])];
    const d = deadlineByEvent.get(b.id);
    const ref = refByEvent.get(b.id);
    const prizePoolAmount = prizeFromAi ? String(f.prizePoolAmount) : b.prizePoolAmount;

    const distance = distances.get(b.id) ?? null;
    const scored: ScoredEvent = {
      categorySlug: b.categorySlug ?? aiCategory?.slug ?? null,
      topicSlugs,
      format,
      city: b.city,
      isFree,
      prizeStatus: b.prizeStatus,
      hasPrizeAmount: prizePoolAmount !== null,
      eligibility,
      verified: b.verified,
      hasOfficialUrl: Boolean(b.officialUrl),
      hasSummary: Boolean(a?.summary),
      descriptionLength: b.descriptionLength,
      startsAt: b.startsAt,
      nextDeadline: d?.dueAt ?? null,
      deadlineTimeKnown: d?.timeKnown ?? false,
      distance,
      locationNote: b.locationNote,
    };
    const quality = qualityScore(scored);
    return {
      id: b.id,
      title: b.title,
      organizer: b.organizer,
      format,
      city: b.city,
      categoryName: b.categoryName ?? aiCategory?.name ?? null,
      categorySlug: scored.categorySlug,
      prizePoolAmount,
      prizePoolCurrency: prizeFromAi ? (f.prizePoolCurrency ?? null) : b.prizePoolCurrency,
      prizeStatus: prizeFromAi ? "known" : b.prizeStatus,
      isFree,
      eligibility,
      teamMin,
      teamMax,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      discoveredAt: b.discoveredAt,
      verified: b.verified,
      officialUrl: b.officialUrl,
      sourceName: ref?.name ?? "Source",
      sourceUrl: ref?.url ?? "#",
      nextDeadline: d ? { label: d.label ?? defaultLabel(d.type), type: d.type, dueAt: d.dueAt, timeKnown: d.timeKnown } : null,
      topics: topicSlugs.map((t) => topicName.get(t) ?? t),
      topicSlugs,
      summary: a?.summary ?? null,
      aiFilled,
      quality,
      match: matchScore(scored, wanted, quality),
      point: b.point ? { lat: b.point.y, lon: b.point.x } : null,
      distance,
      locationNote: b.locationNote,
      reach: withinReach(scored, wanted.hasLocations ?? false),
      tracking: tracking.get(b.id) ?? null,
      open: openIds ? openIds.has(b.id) : true,
    };
  });
  return { cards, wanted };
}

export type CardWithSlugs = EventCard & { topicSlugs: string[] };

/**
 * PostGIS distance from each placed event to each saved place; keeps, per event, a place whose radius covers it
 * (the nearest such), or else the nearest place.
 */
async function nearestPlaces(db: Database, ids: number[], places: SavedPlace[]) {
  const best = new Map<number, { km: number; from: string; radiusKm: number }>();
  if (!places.length || !ids.length) return best;
  const rows = await Promise.all(
    places.map((p) =>
      db
        .select({
          id: s.event.id,
          km: sql<number>`ST_Distance(ST_SetSRID(${s.event.point}, 4326)::geography, ST_SetSRID(ST_MakePoint(${p.lon}, ${p.lat}), 4326)::geography) / 1000`,
        })
        .from(s.event)
        .where(and(inArray(s.event.id, ids), sql`${s.event.point} is not null`))
        .then((r) => r.map((x) => ({ ...x, km: Number(x.km), from: p.label, radiusKm: p.radiusKm }))),
    ),
  );
  for (const r of rows.flat()) {
    const cur = best.get(r.id);
    const inside = r.km <= r.radiusKm;
    const curInside = cur ? cur.km <= cur.radiusKm : false;
    if (!cur || (inside && !curInside) || (inside === curInside && r.km < cur.km)) best.set(r.id, { km: r.km, from: r.from, radiusKm: r.radiusKm });
  }
  return best;
}

const byDeadlineThenNewest = (a: EventCard, b: EventCard) =>
  (a.nextDeadline?.dueAt.getTime() ?? Infinity) - (b.nextDeadline?.dueAt.getTime() ?? Infinity) ||
  b.discoveredAt.getTime() - a.discoveredAt.getTime();

/** Shares at least one chosen topic and is one of the chosen kinds; choosing none means "all". */
export function fitsInterests(c: CardWithSlugs, wanted: MatchPrefs) {
  return (
    (!wanted.topicSlugs.length || c.topicSlugs.some((t) => wanted.topicSlugs.includes(t))) &&
    (!wanted.categorySlugs.length || (c.categorySlug !== null && wanted.categorySlugs.includes(c.categorySlug)))
  );
}

/** Reachable by place, and not skipped or withdrawn by the person. */
export function isReachableMatch(c: EventCard) {
  return c.reach !== "no" && !(c.tracking && DISMISSED.includes(c.tracking.status));
}

export async function getDashboardEvents(db: Database, prefs: DashboardPrefs, now = new Date()) {
  const in72h = now.getTime() + 72 * 3_600_000;
  const [{ cards, wanted }, lastRun] = await Promise.all([
    loadEventCards(db, now, prefs),
    db
      .select({ finishedAt: s.discoveryRun.finishedAt })
      .from(s.discoveryRun)
      .where(inArray(s.discoveryRun.status, ["succeeded", "partial"]))
      .orderBy(desc(s.discoveryRun.finishedAt))
      .limit(1),
  ]);

  // A match shares at least one chosen topic, is one of the chosen kinds (choosing none means "all"), and is
  // reachable: online or hybrid, or in person within a saved radius. In-person events we couldn't place stay in,
  // with a caution, rather than being hidden on a guess.
  const byInterest = cards.filter((c) => fitsInterests(c, wanted));
  const matching = byInterest.filter(isReachableMatch);
  const ranked = [...matching].sort((a, b) => b.match.score - a.match.score || byDeadlineThenNewest(a, b));
  const strip = ({ topicSlugs: _t, ...c }: CardWithSlugs): EventCard => c;

  return {
    matchCount: matching.length,
    /** Matches by interest that are in person and out of reach (outside every radius, or no place saved). */
    outOfReachCount: byInterest.length - matching.length,
    /** All reachable matches, for the map. */
    mapMatches: matching.filter((c) => c.point && c.format !== "online").map(strip),
    closingCount: matching.filter((c) => c.nextDeadline && c.nextDeadline.dueAt.getTime() <= in72h).length,
    matches: ranked.slice(0, 4).map(strip),
    recent: cards.slice(0, 6).map(strip),
    lastSyncedAt: lastRun[0]?.finishedAt ?? null,
  };
}
