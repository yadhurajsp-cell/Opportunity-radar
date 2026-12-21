// Plain-language names and values for changes and AI-read facts.
import { formatDeadline, formatMoney } from "./format";

export const FIELD_NAMES: Record<string, string> = {
  format: "Format",
  is_free: "Fee",
  team_min: "Smallest team",
  team_max: "Largest team",
  eligibility: "Eligibility",
  prize_pool: "Prize",
  title: "Title",
  startsAt: "Start",
  endsAt: "End",
  prizePoolAmount: "Prize amount",
  prizePoolCurrency: "Prize currency",
  isFree: "Fee",
  registrationFeeAmount: "Registration fee",
  city: "City",
  venue: "Venue",
  teamMin: "Smallest team",
  teamMax: "Largest team",
  officialUrl: "Official site",
  registrationUrl: "Registration link",
  description: "Description",
};

export function fieldName(field: string) {
  if (field.startsWith("deadline:")) {
    const [, rest] = field.split(":");
    const [type, label] = (rest ?? "").split("|");
    return label || `${(type ?? "").replace(/_/g, " ")} deadline`;
  }
  return FIELD_NAMES[field] ?? field;
}

export function showValue(v: unknown, tz: string): string {
  if (v === null || v === undefined || v === "") return "not stated";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDeadline(new Date(v), true, tz);
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("dueAt" in o) return showValue(o.dueAt, tz);
    if ("amount" in o) return formatMoney(o.amount as number, (o.currency as string) ?? null) ?? String(o.amount);
    return JSON.stringify(v);
  }
  const t = String(v);
  return t.length > 80 ? `${t.slice(0, 77)}…` : t;
}
