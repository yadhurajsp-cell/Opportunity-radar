// World cities (population ≥ 1,000) from GeoNames, via the all-the-cities package. Data: CC BY 4.0, geonames.org.
// Loaded once by `pnpm db:seed`. Used to place events on the map and to search for saved locations,
// without sending anything to an outside geocoding service.
import { geometry, index, integer, pgTable, text } from "drizzle-orm/pg-core";

export const place = pgTable(
  "place",
  {
    id: integer("id").primaryKey(), // GeoNames id
    name: text("name").notNull(),
    // Lower-case, accent-free name used for lookups (see placeKey in @radar/core).
    nameKey: text("name_key").notNull(),
    country: text("country").notNull(), // ISO 3166-1 alpha-2
    adminCode: text("admin_code"),
    featureCode: text("feature_code"),
    population: integer("population").notNull().default(0),
    point: geometry("point", { type: "point", mode: "xy", srid: 4326 }).notNull(),
  },
  (t) => [
    index("place_name_key_idx").on(t.nameKey.op("text_pattern_ops")),
    index("place_country_name_idx").on(t.country, t.nameKey),
  ],
);
