// Deadlines of the person's actively tracked events, as a month grid, an agenda and an .ics calendar file.
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { ACTIVE } from "@radar/catalog";

export interface CalendarItem {
  eventId: number;
  title: string;
  label: string;
  dueAt: Date;
  timeKnown: boolean;
  kind: "deadline" | "starts";
}

/** Tracked events' deadlines and start dates from `from` onwards (past ones included if `from` is in the past). */
export async function trackedCalendar(db: Database, userId: string, from: Date): Promise<CalendarItem[]> {
  const tracked = await db
    .select({ eventId: s.userEventTracking.eventId, title: s.event.title, startsAt: s.event.startsAt })
    .from(s.userEventTracking)
    .innerJoin(s.event, eq(s.event.id, s.userEventTracking.eventId))
    .where(and(eq(s.userEventTracking.userId, userId), inArray(s.userEventTracking.status, ACTIVE)));
  if (!tracked.length) return [];
  const title = new Map(tracked.map((t) => [t.eventId, t.title]));
  const deadlines = await db
    .select()
    .from(s.eventDeadline)
    .where(and(inArray(s.eventDeadline.eventId, tracked.map((t) => t.eventId)), gt(s.eventDeadline.dueAt, from)))
    .orderBy(asc(s.eventDeadline.dueAt));
  const items: CalendarItem[] = deadlines.map((d) => ({
    eventId: d.eventId,
    title: title.get(d.eventId)!,
    label: d.label ?? `${d.type.replace(/_/g, " ")} deadline`,
    dueAt: d.dueAt,
    timeKnown: d.timeKnown,
    kind: "deadline",
  }));
  for (const t of tracked)
    if (t.startsAt && t.startsAt > from) items.push({ eventId: t.eventId, title: t.title, label: "Event starts", dueAt: t.startsAt, timeKnown: false, kind: "starts" });
  return items.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

/** "2026-12-17" for a moment, in a time zone. */
export function dayKey(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Weeks (Monday first) covering a month: each cell is "YYYY-MM-DD", and whether it's in the month. */
export function monthGrid(year: number, month: number) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // Monday = 0
  const start = new Date(first.getTime() - offset * 86_400_000);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = Math.ceil((offset + days) / 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = new Date(start.getTime() + (w * 7 + d) * 86_400_000);
      return { key: day.toISOString().slice(0, 10), inMonth: day.getUTCMonth() === month - 1, date: day.getUTCDate() };
    }),
  );
}

/** "2027-01" → { year, month }, else the current month in the time zone. */
export function parseMonth(v: string | undefined, now: Date, timeZone: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(v ?? "");
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return { year: Number(m[1]), month: Number(m[2]) };
  const [y, mo] = dayKey(now, timeZone).split("-");
  return { year: Number(y), month: Number(mo) };
}

export const monthParam = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;
export const shiftMonth = (year: number, month: number, by: number) => {
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
};

// ---- iCalendar (.ics), RFC 5545 ----

const icsText = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsUtc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsDate = (d: Date, tz: string) => dayKey(d, tz).replace(/-/g, "");

/** Lines longer than 75 octets are folded, as the format requires. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function toIcs(items: CalendarItem[], opts: { appUrl: string; timeZone: string; now: Date }) {
  const base = opts.appUrl.replace(/\/+$/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Opportunity Radar//Deadlines//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:AI Opportunity Radar deadlines"];
  for (const it of items) {
    const uid = `${it.kind}-${it.eventId}-${icsUtc(it.dueAt)}-${Buffer.from(it.label).toString("hex").slice(0, 24)}@ai-opportunity-radar`;
    lines.push("BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${icsUtc(opts.now)}`);
    if (it.timeKnown) {
      lines.push(`DTSTART:${icsUtc(it.dueAt)}`, `DTEND:${icsUtc(new Date(it.dueAt.getTime() + 30 * 60_000))}`);
    } else {
      // No time given by the source: an all-day entry on the person's local date.
      const d = icsDate(it.dueAt, opts.timeZone);
      const next = icsDate(new Date(it.dueAt.getTime() + 86_400_000), opts.timeZone);
      lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`);
    }
    lines.push(`SUMMARY:${icsText(`${it.label}: ${it.title}`)}`, `URL:${base}/events/${it.eventId}`, `DESCRIPTION:${icsText(`${base}/events/${it.eventId}`)}`);
    if (it.kind === "deadline" && it.timeKnown) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(it.label)}`, "TRIGGER:-P1D", "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
