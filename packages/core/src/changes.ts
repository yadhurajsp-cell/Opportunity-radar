/** Fields whose changes matter to a participant and are recorded in the change history. */
export const TRACKED_FIELDS = [
  "title",
  "format",
  "venue",
  "city",
  "startsAt",
  "endsAt",
  "prizePoolAmount",
  "prizeStatus",
  "isFree",
  "teamMin",
  "teamMax",
  "registrationOpen",
] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

function comparable(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v)) return Number(v); // numeric columns come back as strings
  if (v === undefined) return null;
  return v;
}

/** Lists tracked fields whose value differs. A value going from unknown to known counts as a change too. */
export function diffFields(before: Record<string, unknown>, after: Record<string, unknown>, fields: readonly string[] = TRACKED_FIELDS): FieldChange[] {
  const out: FieldChange[] = [];
  for (const f of fields) {
    const a = comparable(before[f]);
    const b = comparable(after[f]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: f, oldValue: a, newValue: b });
  }
  return out;
}

/**
 * Compares deadline lists by type and label (a conference can have two rounds of the same type).
 * Returns one change per deadline that was added, removed or moved.
 */
export function diffDeadlines(
  before: { type: string; label?: string | null; dueAt: Date }[],
  after: { type: string; label?: string | null; dueAt: Date }[],
): FieldChange[] {
  const key = (d: { type: string; label?: string | null }) => (d.label ? `${d.type}|${d.label}` : d.type);
  const a = new Map(before.map((d) => [key(d), d.dueAt.toISOString()]));
  const b = new Map(after.map((d) => [key(d), d.dueAt.toISOString()]));
  const out: FieldChange[] = [];
  for (const [type, when] of b) {
    if (a.get(type) !== when) out.push({ field: `deadline:${type}`, oldValue: a.get(type) ?? null, newValue: when });
  }
  for (const [type, when] of a) if (!b.has(type)) out.push({ field: `deadline:${type}`, oldValue: when, newValue: null });
  return out;
}
