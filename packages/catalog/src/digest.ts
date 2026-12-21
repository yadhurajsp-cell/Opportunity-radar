// The daily email digest. Sent at the person's chosen hour in their own time zone (9 AM by default), at most once
// per local day. If the worker was off at that hour, it goes out at the next run that day. Skipped (and recorded as
// "empty") when there's nothing to say: no new notifications and no tracked deadline in the next week.
import { and, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { formatDeadline } from "./format";
import { loadUserForNotify, type UserForNotify } from "./prefs";
import { ACTIVE } from "./statuses";

export interface DigestMailer {
  send(mail: { to: string; subject: string; text: string; html?: string }): Promise<void>;
}

const DAY = 86_400_000;

/** The person's local calendar date and hour. */
export function localParts(now: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

const escape = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface DigestContent {
  notes: { type: string; title: string; body: string | null; eventId: number | null }[];
  deadlines: { title: string; label: string; when: string; eventId: number }[];
}

export async function buildDigest(db: Database, u: UserForNotify, now: Date): Promise<DigestContent> {
  const notes = await db
    .select({ type: s.notification.type, title: s.notification.title, body: s.notification.body, eventId: s.notification.eventId })
    .from(s.notification)
    .where(and(eq(s.notification.userId, u.id), isNull(s.notification.readAt), gt(s.notification.createdAt, new Date(now.getTime() - DAY))))
    .orderBy(s.notification.type, s.notification.createdAt)
    .limit(15);
  const tracked = await db
    .select({ eventId: s.userEventTracking.eventId })
    .from(s.userEventTracking)
    .where(and(eq(s.userEventTracking.userId, u.id), inArray(s.userEventTracking.status, ACTIVE)));
  const deadlines = tracked.length
    ? await db
        .select({ eventId: s.eventDeadline.eventId, title: s.event.title, label: s.eventDeadline.label, type: s.eventDeadline.type, dueAt: s.eventDeadline.dueAt, timeKnown: s.eventDeadline.timeKnown })
        .from(s.eventDeadline)
        .innerJoin(s.event, eq(s.event.id, s.eventDeadline.eventId))
        .where(and(inArray(s.eventDeadline.eventId, tracked.map((t) => t.eventId)), gt(s.eventDeadline.dueAt, now), lte(s.eventDeadline.dueAt, new Date(now.getTime() + 7 * DAY))))
        .orderBy(s.eventDeadline.dueAt)
        .limit(10)
    : [];
  return {
    notes,
    deadlines: deadlines.map((d) => ({
      eventId: d.eventId,
      title: d.title,
      label: d.label ?? `${d.type.replace(/_/g, " ")} deadline`,
      when: formatDeadline(d.dueAt, d.timeKnown, u.timezone),
    })),
  };
}

const SECTION: Record<string, string> = { new_match: "New matches", deadline: "Deadline reminders", change: "Changes to events you track" };

export function renderDigest(c: DigestContent, u: UserForNotify, appUrl: string) {
  const base = appUrl.replace(/\/+$/, "");
  const link = (id: number | null) => (id ? `${base}/events/${id}` : `${base}/notifications`);
  const first = u.name.split(" ")[0] || "there";
  const groups = Object.entries(SECTION)
    .map(([type, heading]) => ({ heading, items: c.notes.filter((n) => n.type === type) }))
    .filter((g) => g.items.length);

  const text = [
    `Hi ${first},`,
    "",
    ...groups.flatMap((g) => [g.heading.toUpperCase(), ...g.items.map((n) => `- ${n.title}${n.body ? ` (${n.body})` : ""}\n  ${link(n.eventId)}`), ""]),
    ...(c.deadlines.length ? ["COMING UP THIS WEEK", ...c.deadlines.map((d) => `- ${d.when}: ${d.label}, ${d.title}\n  ${link(d.eventId)}`), ""] : []),
    `All notifications: ${base}/notifications`,
    `Change or turn off this email: ${base}/settings#notifications`,
  ].join("\n");

  const li = (title: string, sub: string | null, href: string) =>
    `<li style="margin:0 0 10px"><a href="${escape(href)}" style="color:#a12f00;font-weight:600">${escape(title)}</a>${sub ? `<br><span style="color:#5a4139">${escape(sub)}</span>` : ""}</li>`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#fff8f6;color:#261814;padding:16px">
<div style="max-width:560px;margin:auto;background:#fff;border:2px solid #261814;border-radius:10px;padding:20px">
<h1 style="font-size:20px;margin:0 0 12px">Your AI Opportunity Radar</h1>
<p>Hi ${escape(first)},</p>
${groups.map((g) => `<h2 style="font-size:15px;margin:18px 0 8px">${escape(g.heading)}</h2><ul style="padding-left:18px">${g.items.map((n) => li(n.title, n.body, link(n.eventId))).join("")}</ul>`).join("")}
${c.deadlines.length ? `<h2 style="font-size:15px;margin:18px 0 8px">Coming up this week</h2><ul style="padding-left:18px">${c.deadlines.map((d) => li(`${d.label}: ${d.title}`, d.when, link(d.eventId))).join("")}</ul>` : ""}
<p style="margin-top:20px;font-size:13px;color:#5a4139"><a href="${escape(base)}/notifications" style="color:#a12f00">All notifications</a> · <a href="${escape(base)}/settings#notifications" style="color:#a12f00">Change or turn off this email</a></p>
</div></body></html>`;

  const parts = [
    groups.find((g) => g.heading === SECTION.new_match) ? `${groups.find((g) => g.heading === SECTION.new_match)!.items.length} new` : null,
    c.deadlines.length ? `${c.deadlines.length} deadline${c.deadlines.length === 1 ? "" : "s"} this week` : null,
  ].filter(Boolean);
  const subject = `Your radar${parts.length ? `: ${parts.join(", ")}` : ""}`;
  return { subject, text, html };
}

export type DigestOutcome = "not_due" | "already_done" | "empty" | "sent" | "failed";

export async function sendDigestIfDue(db: Database, u: UserForNotify, mailer: DigestMailer, appUrl: string, now = new Date()): Promise<DigestOutcome> {
  if (!u.notify.emailDigest) return "not_due";
  const local = localParts(now, u.timezone);
  if (local.hour < u.notify.digestHour) return "not_due";
  const key = `digest:${local.date}`;
  // Claim today's digest first, so two workers can never both send it.
  const [claim] = await db
    .insert(s.emailLog)
    .values({ userId: u.id, dedupeKey: key, status: "sending" })
    .onConflictDoNothing({ target: [s.emailLog.userId, s.emailLog.dedupeKey] })
    .returning({ id: s.emailLog.id });
  if (!claim) return "already_done";

  const content = await buildDigest(db, u, now);
  if (!content.notes.length && !content.deadlines.length) {
    await db.update(s.emailLog).set({ status: "empty" }).where(eq(s.emailLog.id, claim.id));
    return "empty";
  }
  try {
    await mailer.send({ to: u.email, ...renderDigest(content, u, appUrl) });
    await db.update(s.emailLog).set({ status: "sent" }).where(eq(s.emailLog.id, claim.id));
    return "sent";
  } catch (e) {
    // Release the claim so the next run (15 minutes later) tries again.
    await db.delete(s.emailLog).where(eq(s.emailLog.id, claim.id));
    throw new Error(`Digest email to user ${u.id} failed: ${(e as Error).message}`);
  }
}

export async function digestAll(db: Database, mailer: DigestMailer, appUrl: string, now = new Date(), log: (m: string) => void = () => {}) {
  const users = await db.select({ id: s.user.id }).from(s.user);
  const tally: Record<DigestOutcome, number> = { not_due: 0, already_done: 0, empty: 0, sent: 0, failed: 0 };
  for (const { id } of users) {
    const u = await loadUserForNotify(db, id);
    if (!u) continue;
    try {
      tally[await sendDigestIfDue(db, u, mailer, appUrl, now)]++;
    } catch (e) {
      tally.failed++;
      log(`  ${(e as Error).message}`);
    }
  }
  return tally;
}

/** For tests and the admin view later: how many digests each status has today. */
export async function digestLog(db: Database, userId: string) {
  return db.select().from(s.emailLog).where(and(eq(s.emailLog.userId, userId), sql`${s.emailLog.dedupeKey} like 'digest:%'`));
}
