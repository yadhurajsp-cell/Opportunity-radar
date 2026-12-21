import "server-only";
import { and, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { schema as s } from "@radar/db";

export type AdminOverview = Awaited<ReturnType<typeof loadOverview>>;

const n = (v: unknown) => Number(v ?? 0);

/** Everything the admin overview shows, in one round of queries. Counts only; no personal data. */
export async function loadOverview(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const [events, users, duplicates, runs, enrichment, mail, notifications, geocoding] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        merged: sql<number>`count(*) filter (where ${s.event.mergedIntoId} is not null)::int`,
        verified: sql<number>`count(*) filter (where ${s.event.verified})::int`,
        withPoint: sql<number>`count(*) filter (where ${s.event.point} is not null)::int`,
        newToday: sql<number>`count(*) filter (where ${s.event.discoveredAt} >= ${dayAgo.toISOString()}::timestamptz)::int`,
      })
      .from(s.event),
    db
      .select({
        total: sql<number>`count(*)::int`,
        admins: sql<number>`count(*) filter (where ${s.user.role} = 'admin')::int`,
        newThisWeek: sql<number>`count(*) filter (where ${s.user.createdAt} >= ${weekAgo.toISOString()}::timestamptz)::int`,
      })
      .from(s.user),
    db
      .select({ status: s.duplicateCandidate.status, n: sql<number>`count(*)::int` })
      .from(s.duplicateCandidate)
      .groupBy(s.duplicateCandidate.status),
    db
      .select({
        id: s.discoveryRun.id,
        sourceName: s.source.name,
        sourceSlug: s.source.slug,
        startedAt: s.discoveryRun.startedAt,
        finishedAt: s.discoveryRun.finishedAt,
        status: s.discoveryRun.status,
        fetched: s.discoveryRun.fetched,
        created: s.discoveryRun.created,
        updated: s.discoveryRun.updated,
        skipped: s.discoveryRun.skipped,
        failed: s.discoveryRun.failed,
        errorMessage: s.discoveryRun.errorMessage,
      })
      .from(s.discoveryRun)
      .innerJoin(s.source, eq(s.source.id, s.discoveryRun.sourceId))
      .orderBy(desc(s.discoveryRun.startedAt))
      .limit(15),
    db
      .select({ status: s.eventEnrichment.status, n: sql<number>`count(*)::int` })
      .from(s.eventEnrichment)
      .groupBy(s.eventEnrichment.status),
    db
      .select({
        sent: sql<number>`count(*) filter (where ${s.emailLog.status} = 'sent')::int`,
        failed: sql<number>`count(*) filter (where ${s.emailLog.status} <> 'sent')::int`,
        lastAt: sql<Date | null>`max(${s.emailLog.createdAt})`,
      })
      .from(s.emailLog)
      .where(gte(s.emailLog.createdAt, weekAgo)),
    db
      .select({ total: sql<number>`count(*)::int`, unread: sql<number>`count(*) filter (where ${s.notification.readAt} is null)::int` })
      .from(s.notification)
      .where(gte(s.notification.createdAt, weekAgo)),
    db
      .select({ waiting: sql<number>`count(*)::int` })
      .from(s.event)
      .where(and(isNull(s.event.point), isNotNull(s.event.city), isNull(s.event.mergedIntoId))),
  ]);

  const byStatus = (rows: { status: string; n: number }[]) => Object.fromEntries(rows.map((r) => [r.status, n(r.n)]));

  return {
    now,
    events: {
      total: n(events[0]?.total),
      merged: n(events[0]?.merged),
      live: n(events[0]?.total) - n(events[0]?.merged),
      verified: n(events[0]?.verified),
      withPoint: n(events[0]?.withPoint),
      newToday: n(events[0]?.newToday),
    },
    users: { total: n(users[0]?.total), admins: n(users[0]?.admins), newThisWeek: n(users[0]?.newThisWeek) },
    duplicates: byStatus(duplicates),
    runs,
    enrichment: byStatus(enrichment),
    mail: { sent: n(mail[0]?.sent), failed: n(mail[0]?.failed), lastAt: mail[0]?.lastAt ?? null },
    notifications: { total: n(notifications[0]?.total), unread: n(notifications[0]?.unread) },
    geocodingWaiting: n(geocoding[0]?.waiting),
  };
}

/**
 * AI-read facts that failed our checks. They are never shown as fact anywhere in the app;
 * this is the only place they can be read, so a person can see what the model got wrong.
 */
export async function loadRejectedEnrichments(limit = 25) {
  return db
    .select({
      eventId: s.eventEnrichment.eventId,
      title: s.event.title,
      model: s.eventEnrichment.model,
      status: s.eventEnrichment.status,
      error: s.eventEnrichment.error,
      updatedAt: s.eventEnrichment.updatedAt,
    })
    .from(s.eventEnrichment)
    .innerJoin(s.event, eq(s.event.id, s.eventEnrichment.eventId))
    .where(sql`${s.eventEnrichment.status} <> 'succeeded'`)
    .orderBy(desc(s.eventEnrichment.updatedAt))
    .limit(limit);
}
