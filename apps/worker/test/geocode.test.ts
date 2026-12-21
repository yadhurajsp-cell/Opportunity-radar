import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { seedPlaces } from "@radar/db/places-seed";
import { resetTestDatabase } from "@radar/db/testing";
import { geocodeEvents } from "../src/geocode";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await seedPlaces(db, { countries: ["IN", "BR"] }); // the real city list, two countries to keep it quick
});
afterAll(async () => {
  await conn.client.end();
});

const add = async (title: string, v: Partial<typeof s.event.$inferInsert>) =>
  (await db.insert(s.event).values({ title, ...v }).returning({ id: s.event.id }))[0]!.id;
const get = async (id: number) => (await db.select().from(s.event).where(eq(s.event.id, id)))[0]!;

describe("placing events with the local city list", () => {
  it("places in-person events, skips online ones, and explains what it couldn't place", async () => {
    const pune = await add("Pune Hack", { format: "offline", city: "Pune", state: "Maharashtra", country: "India" });
    const blr = await add("Old-name City Hack", { format: "hybrid", city: "Bangalore", state: "Karnataka", country: "India" });
    const online = await add("Online Hack", { format: "online", city: "Pune", country: "India" });
    const nowhere = await add("Mystery Hack", { format: "offline", city: "Atlantis Campus", country: "India" });
    const rio = await add("Venue Conf", { format: "offline", city: "Riocentro", state: "Rio de Janeiro", country: "Brazil" });

    const r = await geocodeEvents(db);
    expect(r).toMatchObject({ checked: 4, placed: 3, notFound: 1 });

    const p = await get(pune);
    expect(p.point!.y).toBeCloseTo(18.52, 1);
    expect(p.point!.x).toBeCloseTo(73.86, 1);
    expect(p.locationNote).toBeNull();
    expect((await get(blr)).point!.y).toBeCloseTo(12.97, 1); // Bangalore → Bengaluru
    expect((await get(online)).point).toBeNull();
    expect(await get(nowhere)).toMatchObject({ point: null, locationNote: 'Couldn\'t find "Atlantis Campus" in the city list' });
    expect((await get(rio)).locationNote).toBe('Placed at Rio de Janeiro; the listing names "Riocentro"');
  });

  it("looks again only when the location changes", async () => {
    expect(await geocodeEvents(db)).toMatchObject({ placed: 0, notFound: 0, unchanged: 4 });
    const [e] = await db.select().from(s.event).where(eq(s.event.title, "Pune Hack"));
    await db.update(s.event).set({ city: "Mumbai" }).where(eq(s.event.id, e!.id));
    expect(await geocodeEvents(db)).toMatchObject({ placed: 1, unchanged: 3 });
    expect((await get(e!.id)).point!.y).toBeCloseTo(19.07, 1);
  });

  it("loads the city list only once", async () => {
    expect(await seedPlaces(db, { countries: ["IN", "BR"] })).toMatchObject({ loaded: 0 });
  });
});
