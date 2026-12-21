// Places in-person and hybrid events on the map using the local city list (no outside service).
// An event is looked up again only when its city, state or country changes.
import { and, eq, gt, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { choosePlace, locationQuery, type PlaceCandidate, type PlaceMatch } from "@radar/core";

export interface GeocodeResult {
  checked: number;
  placed: number;
  notFound: number;
  unchanged: number;
}

export async function geocodeEvents(db: Database, opts: { now?: Date; log?: (m: string) => void } = {}): Promise<GeocodeResult> {
  const now = opts.now ?? new Date();
  const result: GeocodeResult = { checked: 0, placed: 0, notFound: 0, unchanged: 0 };
  const events = await db
    .select({ id: s.event.id, title: s.event.title, city: s.event.city, state: s.event.state, country: s.event.country, locationKey: s.event.locationKey })
    .from(s.event)
    .where(
      and(
        isNotNull(s.event.city),
        or(isNull(s.event.format), ne(s.event.format, "online")),
        or(isNull(s.event.endsAt), gt(s.event.endsAt, now)),
      ),
    );

  const memo = new Map<string, PlaceMatch | null>();
  for (const e of events) {
    result.checked++;
    const q = locationQuery(e);
    const key = q?.key ?? `unplaceable|${e.city}`;
    if (key === e.locationKey) {
      result.unchanged++;
      continue;
    }
    let match: PlaceMatch | null = null;
    for (const [i, attempt] of (q?.attempts ?? []).entries()) {
      const memoKey = `${attempt.keys.join(",")}|${q!.country}|${q!.stateHints.join(",")}`;
      if (!memo.has(memoKey)) {
        const rows = await db
          .select({ id: s.place.id, name: s.place.name, country: s.place.country, adminCode: s.place.adminCode, population: s.place.population, point: s.place.point })
          .from(s.place)
          .where(and(inArray(s.place.nameKey, attempt.keys), q!.countries ? inArray(s.place.country, q!.countries) : undefined));
        const candidates: PlaceCandidate[] = rows.map((r) => ({ ...r, lat: r.point.y, lon: r.point.x }));
        memo.set(memoKey, choosePlace(candidates, q!.country, q!.stateHints));
      }
      const m = memo.get(memoKey);
      if (m) {
        // Placed by a later part of the address: say so, the pin is the city, not the venue.
        match = i === 0 ? m : { ...m, note: [`Placed at ${m.place.name}; the listing names "${e.city}"`, m.note].filter(Boolean).join(". ") };
        break;
      }
    }
    if (match) {
      await db
        .update(s.event)
        .set({ point: { x: match.place.lon, y: match.place.lat }, placeId: match.place.id, locationKey: key, locationNote: match.note })
        .where(eq(s.event.id, e.id));
      result.placed++;
    } else {
      const note = q ? `Couldn't find "${e.city}" in the city list` : `"${e.city}" isn't a single city`; // shown as "location not confirmed"
      await db.update(s.event).set({ point: null, placeId: null, locationKey: key, locationNote: note }).where(eq(s.event.id, e.id));
      result.notFound++;
      opts.log?.(`  not placed: ${e.title} (${note})`);
    }
  }
  return result;
}

export const describeGeocode = (r: GeocodeResult) =>
  `Map: ${r.placed} placed, ${r.notFound} not found, ${r.unchanged} unchanged (of ${r.checked} in-person or hybrid events)`;
