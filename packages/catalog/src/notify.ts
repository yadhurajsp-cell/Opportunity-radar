// Creates in-app notifications. Safe to run as often as you like: each piece of news has a dedupe key (unique per
// person), so it is stored once. Three kinds:
//   new_match – a strong match discovered recently (after the person signed up), at most a few per run
//   deadline  – a deadline of an event the person is actively tracking falls within their reminder window
//   change    – the source changed something important about an event the person is actively tracking
import { and, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { fitsInterests, isReachableMatch, loadEventCards, type CardWithSlugs } from "./cards";
import { fieldName, showValue } from "./change-text";
import { formatDeadline } from "./format";
import { loadUserForNotify, type UserForNotify } from "./prefs";
import { ACTIVE } from "./statuses";

/** A match this strong (out of 100) earns a notification. Weaker ones wait for Home and the digest. */
export const STRONG_MATCH = 70;
/** New-match notifications per person per run, so a big discovery run doesn't flood anyone. */
export const MAX_MATCH_NOTES = 5;
/** Only events discovered in this window count as "new" (and never before the person signed up). */
const NEW_WINDOW_MS = 3 * 86_400_000;
const DAY = 86_400_000;

/** Source changes worth telling someone about. Description rewrites and similar noise are left out. */
const ALERT_FIELDS = new Set([
  "title",
  "startsAt",
  "endsAt",
  "prizePoolAmount",
  "prizePoolCurrency",
  "isFree",
  "registrationFeeAmount",
  "format",
  "city",
  "venue",
  "officialUrl",
  "registrationUrl",
]);
const isAlertField = (f: string) => ALERT_FIELDS.has(f) || f.startsWith("deadline:");

type NewNote = { type: "new_match" | "deadline" | "change"; eventId: number; title: string; body: string; dedupeKey: string };

async function insertNotes(db: Database, userId: string, notes: NewNote[], now: Date) {
  if (!notes.length) return 0;
  const rows = await db
    .insert(s.notification)
    .values(notes.map((n) => ({ ...n, userId, createdAt: now })))
    .onConflictDoNothing({ target: [s.notification.userId, s.notification.dedupeKey] })
    .returning({ id: s.notification.id });
  return rows.length;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function newMatchNotes(cards: CardWithSlugs[], u: UserForNotify, wanted: Parameters<typeof fitsInterests>[1], now: Date): NewNote[] {
  const since = Math.max(u.createdAt.getTime(), now.getTime() - NEW_WINDOW_MS);
  return cards
    .filter((c) => c.discoveredAt.getTime() > since && !c.tracking && fitsInterests(c, wanted) && isReachableMatch(c) && c.match.score >= STRONG_MATCH)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, MAX_MATCH_NOTES)
    .map((c) => ({
      type: "new_match" as const,
      eventId: c.id,
      title: `New match: ${c.title}`,
      body: [`${c.match.score}% match`, c.match.reasons[0], c.nextDeadline ? `${c.nextDeadline.label}: ${formatDeadline(c.nextDeadline.dueAt, c.nextDeadline.timeKnown, u.timezone)}` : null]
        .filter(Boolean)
        .join(" · "),
      dedupeKey: `match:${c.id}`,
    }));
}

export interface NotifyResult {
  newMatches: number;
  deadlines: number;
  changes: number;
}

export async function notifyUser(db: Database, u: UserForNotify, now = new Date()): Promise<NotifyResult> {
  // New matches: the same cards and rules as Home.
  const { cards, wanted } = await loadEventCards(db, now, u.prefs);
  const newMatches = await insertNotes(db, u.id, newMatchNotes(cards, u, wanted, now), now);

  // Everything below is about events the person is actively tracking.
  const tracked = await db
    .select({ eventId: s.userEventTracking.eventId, since: s.userEventTracking.createdAt, title: s.event.title })
    .from(s.userEventTracking)
    .innerJoin(s.event, eq(s.event.id, s.userEventTracking.eventId))
    .where(and(eq(s.userEventTracking.userId, u.id), inArray(s.userEventTracking.status, ACTIVE)));
  if (!tracked.length) return { newMatches, deadlines: 0, changes: 0 };
  const ids = tracked.map((t) => t.eventId);
  const titleOf = new Map(tracked.map((t) => [t.eventId, t.title]));
  const sinceOf = new Map(tracked.map((t) => [t.eventId, t.since]));

  // Deadline reminders: each deadline once, when it enters the window. A moved deadline gets a new reminder.
  const windowEnd = new Date(now.getTime() + u.notify.deadlineReminderDays * DAY);
  const due = await db
    .select()
    .from(s.eventDeadline)
    .where(and(inArray(s.eventDeadline.eventId, ids), gt(s.eventDeadline.dueAt, now), lte(s.eventDeadline.dueAt, windowEnd)));
  const deadlineNotes: NewNote[] = due.map((d) => {
    const days = Math.max(0, Math.round((d.dueAt.getTime() - now.getTime()) / DAY));
    const label = d.label ?? `${d.type.replace(/_/g, " ")} deadline`;
    return {
      type: "deadline",
      eventId: d.eventId,
      title: `${label} ${days === 0 ? "today" : `in ${plural(days, "day")}`}: ${titleOf.get(d.eventId)}`,
      body: `${formatDeadline(d.dueAt, d.timeKnown, u.timezone)}${d.timeKnown ? "" : " (time not stated)"}`,
      dedupeKey: `deadline:${d.eventId}:${d.type}:${d.label ?? ""}:${d.dueAt.toISOString()}`,
    };
  });
  const deadlines = await insertNotes(db, u.id, deadlineNotes, now);

  // Change alerts: changes found after the person started tracking, in the last week.
  const changes = await db
    .select()
    .from(s.eventChange)
    .where(and(inArray(s.eventChange.eventId, ids), gt(s.eventChange.detectedAt, new Date(now.getTime() - 7 * DAY))))
    .orderBy(desc(s.eventChange.detectedAt));
  const changeNotes: NewNote[] = changes
    .filter((c) => isAlertField(c.field) && c.detectedAt > sinceOf.get(c.eventId)!)
    .map((c) => ({
      type: "change",
      eventId: c.eventId,
      title: `${titleOf.get(c.eventId)}: ${fieldName(c.field)} changed`,
      body: `${showValue(c.oldValue, u.timezone)} → ${showValue(c.newValue, u.timezone)}`,
      dedupeKey: `change:${c.id}`,
    }));
  const changed = await insertNotes(db, u.id, changeNotes, now);

  return { newMatches, deadlines, changes: changed };
}

/** Runs for every user. Returns totals. */
export async function notifyAll(db: Database, now = new Date(), log: (m: string) => void = () => {}): Promise<NotifyResult & { users: number }> {
  const users = await db.select({ id: s.user.id }).from(s.user);
  const total = { users: 0, newMatches: 0, deadlines: 0, changes: 0 };
  for (const { id } of users) {
    const u = await loadUserForNotify(db, id);
    if (!u) continue;
    try {
      const r = await notifyUser(db, u, now);
      total.users++;
      total.newMatches += r.newMatches;
      total.deadlines += r.deadlines;
      total.changes += r.changes;
    } catch (e) {
      log(`  notifications failed for one user: ${(e as Error).message}`);
    }
  }
  return total;
}

// ---- Reading and marking (web app) ----

export async function listNotifications(db: Database, userId: string, opts: { type?: "new_match" | "deadline" | "change"; limit?: number } = {}) {
  return db
    .select({
      id: s.notification.id,
      type: s.notification.type,
      eventId: s.notification.eventId,
      title: s.notification.title,
      body: s.notification.body,
      createdAt: s.notification.createdAt,
      readAt: s.notification.readAt,
    })
    .from(s.notification)
    .where(and(eq(s.notification.userId, userId), opts.type ? eq(s.notification.type, opts.type) : undefined))
    .orderBy(desc(s.notification.createdAt), desc(s.notification.id))
    .limit(opts.limit ?? 100);
}

export async function unreadCount(db: Database, userId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.notification)
    .where(and(eq(s.notification.userId, userId), sql`${s.notification.readAt} is null`));
  return Number(r?.n ?? 0);
}

/** Marks one (or, with no id, all) of the person's notifications read. Other people's rows are never touched. */
export async function markRead(db: Database, userId: string, id?: number) {
  await db
    .update(s.notification)
    .set({ readAt: new Date() })
    .where(and(eq(s.notification.userId, userId), id ? eq(s.notification.id, id) : undefined, sql`${s.notification.readAt} is null`));
}
