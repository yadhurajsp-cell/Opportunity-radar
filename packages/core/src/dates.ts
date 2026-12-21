/**
 * Parses a source date-time such as "2026-12-27T23:59:00+05:30".
 * A value of exactly midnight ("…T00:00:00") almost always means "the source gave only a date",
 * so its time is marked unknown rather than shown as 12:00 AM.
 */
export function parseSourceDate(value: string | null | undefined): { date: Date; timeKnown: boolean } | null {
  if (!value) return null;
  const trimmed = value.trim();
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const midnight = /T00:00(:00(\.0+)?)?([+-]\d{2}:?\d{2}|Z)?$/.test(trimmed);
  return { date, timeKnown: !(dateOnly || midnight) };
}

/** Offset of an IANA time zone from UTC at a given moment, in minutes (e.g. +330 for India). */
export function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

const NAMED_ZONES: Record<string, string> = {
  PT: "America/Los_Angeles",
  PST: "America/Los_Angeles",
  PDT: "America/Los_Angeles",
  ET: "America/New_York",
  EST: "America/New_York",
  EDT: "America/New_York",
  CET: "Europe/Paris",
  CEST: "Europe/Paris",
  IST: "Asia/Kolkata",
};

/**
 * Turns a deadline written as local time ("2026-05-07 11:59:59") in a named zone into an exact instant.
 * Zones: "AoE" (Anywhere on Earth = UTC-12), "UTC", "UTC+8", "UTC-7", "GMT+5:30", "PT" and a few other
 * abbreviations, or any IANA name. Returns null for "TBD", unknown zones or unreadable values.
 */
export function parseLocalDateTime(value: string | null | undefined, zone: string | null | undefined): { date: Date; timeKnown: boolean } | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const timeKnown = h !== undefined;
  const wall = Date.UTC(+y!, +mo! - 1, +d!, timeKnown ? +h! : 0, timeKnown ? +mi! : 0, s ? +s : 0);

  const z = (zone ?? "UTC").trim();
  let offset: number | null = null;
  const fixed = /^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(z);
  if (/^aoe$/i.test(z)) offset = -12 * 60;
  else if (/^(utc|gmt|z)$/i.test(z)) offset = 0;
  else if (fixed) offset = (fixed[1] === "-" ? -1 : 1) * (+fixed[2]! * 60 + (fixed[3] ? +fixed[3] : 0));
  else {
    const iana = NAMED_ZONES[z.toUpperCase()] ?? z;
    try {
      // The offset can depend on the date (daylight saving), so take it at that moment.
      const guess = zoneOffsetMinutes(new Date(wall), iana);
      offset = zoneOffsetMinutes(new Date(wall - guess * 60_000), iana);
    } catch {
      return null;
    }
  }
  return { date: new Date(wall - offset * 60_000), timeKnown };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthIndex = (name: string) => MONTHS.findIndex((m) => m.startsWith(name.toLowerCase().slice(0, 3)));

/**
 * Reads simple date ranges such as "December 8-10, 2026", "May 30 - June 3, 2027" or "July 12, 2027".
 * Anything more complicated (several cities with different dates …) returns null rather than a guess.
 * Days are returned at 12:00 UTC, so they show as the same calendar day in every time zone from UTC-11 to UTC+11.
 */
export function parseDateRange(text: string | null | undefined): { start: Date; end: Date } | null {
  if (!text) return null;
  const t = text.trim().replace(/\s+/g, " ");
  const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12));
  let m = /^([A-Za-z]+)\.? (\d{1,2})(?: ?[-–] ?(\d{1,2}))?, (\d{4})$/.exec(t);
  if (m) {
    const mo = monthIndex(m[1]!);
    if (mo < 0) return null;
    const y = +m[4]!;
    return { start: day(y, mo, +m[2]!), end: day(y, mo, +(m[3] ?? m[2]!)) };
  }
  m = /^([A-Za-z]+)\.? (\d{1,2}) ?[-–] ?([A-Za-z]+)\.? (\d{1,2}), (\d{4})$/.exec(t);
  if (m) {
    const m1 = monthIndex(m[1]!);
    const m2 = monthIndex(m[3]!);
    if (m1 < 0 || m2 < 0) return null;
    const y = +m[5]!;
    // "December 30 - January 2, 2027": the start is in the previous year.
    return { start: day(m2 < m1 ? y - 1 : y, m1, +m[2]!), end: day(y, m2, +m[4]!) };
  }
  return null;
}
