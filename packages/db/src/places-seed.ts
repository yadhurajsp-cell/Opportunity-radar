// Loads the world city list into the `place` table. Run by `pnpm db:seed`; skipped when already loaded.
// Source: all-the-cities (MIT), built from GeoNames cities with population ≥ 1,000 (CC BY 4.0, geonames.org).
import { sql } from "drizzle-orm";
import { placeKey } from "@radar/core";
import type { Database } from "./client";
import { place } from "./schema/places";

interface RawCity {
  cityId: number;
  name: string;
  country: string;
  featureCode: string;
  adminCode: string;
  population: number;
  loc: { coordinates: [number, number] };
}

const BATCH = 2000;

export async function seedPlaces(db: Database, opts: { countries?: string[]; log?: (m: string) => void } = {}) {
  // Loaded only here, so the web app never bundles the 6 MB data file.
  const pkg = "all-the-cities"; // a variable, so bundlers don't try to include it
  const { default: all } = (await import(pkg)) as { default: RawCity[] };
  const cities = opts.countries ? all.filter((c) => opts.countries!.includes(c.country)) : all;

  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(place)) as [{ n: number }];
  if (n === cities.length) return { loaded: 0, total: n };

  opts.log?.(`Loading ${cities.length.toLocaleString("en")} cities (one time)…`);
  await db.execute(sql`truncate ${place}`);
  for (let i = 0; i < cities.length; i += BATCH) {
    const rows = cities.slice(i, i + BATCH).map((c) => ({
      id: c.cityId,
      name: c.name,
      nameKey: placeKey(c.name),
      country: c.country,
      adminCode: c.adminCode || null,
      featureCode: c.featureCode || null,
      population: c.population || 0,
      point: { x: c.loc.coordinates[0], y: c.loc.coordinates[1] },
    }));
    await db.insert(place).values(rows).onConflictDoNothing();
  }
  const [{ total }] = (await db.select({ total: sql<number>`count(*)::int` }).from(place)) as [{ total: number }];
  return { loaded: total, total };
}
