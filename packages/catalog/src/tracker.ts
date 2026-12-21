// The person's tracked opportunities as cards, plus what the Home dashboard shows about them.
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { loadEventCards, type DashboardPrefs, type EventCard } from "./cards";
import { ACTIVE, listTracked, recentActivity, trackedCounts } from "./tracking";

export async function getTrackedCards(db: Database, prefs: DashboardPrefs & { userId: string }, now: Date): Promise<EventCard[]> {
  const tracked = await listTracked(db, prefs.userId);
  if (!tracked.length) return [];
  const { cards } = await loadEventCards(db, now, prefs, { ids: tracked.map((t) => t.eventId), includeClosed: true });
  return cards.map(({ topicSlugs: _t, ...c }) => c);
}

export async function getTrackerSummary(db: Database, prefs: DashboardPrefs & { userId: string }, now: Date) {
  const [counts, cards, activity] = await Promise.all([trackedCounts(db, prefs.userId), getTrackedCards(db, prefs, now), recentActivity(db, prefs.userId, 6)]);
  const active = cards.filter((c) => c.tracking && ACTIVE.includes(c.tracking.status));
  const upcoming = active
    .filter((c) => c.nextDeadline)
    .sort((a, b) => a.nextDeadline!.dueAt.getTime() - b.nextDeadline!.dueAt.getTime())
    .slice(0, 5);
  // Source changes to events the person is actively tracking, in the last 30 days.
  const ids = active.map((c) => c.id);
  const changes = ids.length
    ? await db
        .select({ eventId: s.eventChange.eventId, title: s.event.title, field: s.eventChange.field, oldValue: s.eventChange.oldValue, newValue: s.eventChange.newValue, detectedAt: s.eventChange.detectedAt })
        .from(s.eventChange)
        .innerJoin(s.event, eq(s.event.id, s.eventChange.eventId))
        .where(and(inArray(s.eventChange.eventId, ids), gt(s.eventChange.detectedAt, new Date(now.getTime() - 30 * 86_400_000))))
        .orderBy(desc(s.eventChange.detectedAt))
        .limit(5)
    : [];
  return { counts, upcoming, activity, changes };
}
