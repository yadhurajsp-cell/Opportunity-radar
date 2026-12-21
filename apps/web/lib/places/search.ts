// Search the local world city list (GeoNames, loaded by `pnpm db:seed`). Nothing is sent to an outside service.
import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { countryName, placeKey, placeKeys } from "@radar/core";

export interface PlaceOption {
  id: number;
  label: string;
  detail: string;
}

const people = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M people` : n >= 1_000 ? `${Math.round(n / 1_000)}k people` : "small town";

export function placeLabel(p: { name: string; country: string }) {
  // Indian cities are the common case, so they go without a country; others say where they are.
  return p.country === "IN" ? p.name : `${p.name}, ${countryName(p.country)}`;
}

/** Up to `limit` cities whose name starts with the query (or is a known other name for it). India first, then by size. */
export async function searchPlaces(db: Database, query: string, limit = 8): Promise<PlaceOption[]> {
  const key = placeKey(query);
  if (key.length < 2) return [];
  const exact = placeKeys(query);
  const rows = await db
    .select({ id: s.place.id, name: s.place.name, country: s.place.country, population: s.place.population })
    .from(s.place)
    .where(or(like(s.place.nameKey, `${key.replace(/[%_]/g, "")}%`), inArray(s.place.nameKey, exact)))
    .orderBy(
      desc(sql`${s.place.nameKey} in ${exact}`),
      desc(sql`${s.place.country} = 'IN'`),
      desc(s.place.population),
    )
    .limit(limit);
  return rows.map((r) => ({ id: r.id, label: placeLabel(r), detail: `${countryName(r.country)} · ${people(r.population)}` }));
}

export async function getPlace(db: Database, id: number) {
  const [row] = await db
    .select({ id: s.place.id, name: s.place.name, country: s.place.country, point: s.place.point })
    .from(s.place)
    .where(and(eq(s.place.id, id)));
  return row ? { id: row.id, label: placeLabel(row), lat: row.point.y, lon: row.point.x } : null;
}
