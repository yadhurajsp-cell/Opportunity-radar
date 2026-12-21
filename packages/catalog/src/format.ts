// Display helpers for event facts. Missing facts are always said plainly, never guessed.

const DAY = 86_400_000;

/** "Dec 27, 2026, 11:59 PM" in the viewer's time zone, or just "Dec 27, 2026" when the source gave no time. */
export function formatDeadline(date: Date, timeKnown: boolean, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", timeZone };
  if (timeKnown) Object.assign(opts, { hour: "numeric", minute: "2-digit" });
  return new Intl.DateTimeFormat("en-US", opts).format(date);
}

/** "Closes today", "3d left", "Closed". Counted in whole days in the viewer's time zone. */
export function countdown(date: Date, now: Date, timeZone: string): { text: string; urgent: boolean; past: boolean } {
  if (date.getTime() < now.getTime()) return { text: "Closed", urgent: false, past: true };
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const days = Math.round((Date.parse(dayKey(date)) - Date.parse(dayKey(now))) / DAY);
  if (days <= 0) return { text: "Closes today", urgent: true, past: false };
  return { text: `${days}d left`, urgent: days <= 3, past: false };
}

export function formatMoney(amount: string | number | null, currency: string | null): string | null {
  if (amount == null) return null;
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: currency ?? "USD",
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency ?? ""} ${n.toLocaleString("en-US")}`.trim();
  }
}

export function formatLabel(format: string | null): string {
  return format === "offline" ? "In person" : format === "online" ? "Online" : format === "hybrid" ? "Hybrid" : "Format not stated";
}
