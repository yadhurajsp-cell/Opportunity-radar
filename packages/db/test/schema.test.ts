import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb } from "../src/client";
import { seedDatabase, CATEGORIES, TOPICS } from "../src/seed-data";
import * as s from "../src/schema";
import { resetTestDatabase } from "./helpers";

let conn: ReturnType<typeof createDb>;

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
});
afterAll(async () => {
  await conn.client.end();
});

async function makeUser(id: string) {
  await conn.db.insert(s.user).values({ id, name: id, email: `${id}@example.test` });
}

describe("migrations", () => {
  it("installs PostGIS and pg_trgm", async () => {
    const rows = await conn.db.execute<{ extname: string }>(
      sql`select extname from pg_extension where extname in ('postgis','pg_trgm') order by extname`,
    );
    expect(rows.map((r) => r.extname)).toEqual(["pg_trgm", "postgis"]);
  });
});

describe("seed", () => {
  it("inserts the default categories and topics and is safe to run twice", async () => {
    await seedDatabase(conn.db);
    await seedDatabase(conn.db);
    const cats = await conn.db.select().from(s.category);
    const tops = await conn.db.select().from(s.topic);
    expect(cats).toHaveLength(CATEGORIES.length);
    expect(tops).toHaveLength(TOPICS.length);
  });

  it("enables only sources whose terms allow access; blocked ones stay disabled", async () => {
    const sources = await conn.db.select().from(s.source);
    const bySlug = Object.fromEntries(sources.map((x) => [x.slug, x]));
    expect(Object.keys(bySlug).sort()).toEqual([
      "aicrowd",
      "ccf-deadlines",
      "devfolio",
      "devpost",
      "drivendata",
      "eventbrite",
      "hack2skill",
      "hackerearth",
      "kaggle",
      "luma",
      "meetup",
      "mlh",
      "unstop",
    ]);
    expect(bySlug.unstop?.enabled).toBe(true);
    expect(bySlug["ccf-deadlines"]).toMatchObject({ enabled: true, accessStatus: "active" });
    expect(bySlug.kaggle).toMatchObject({ enabled: true, accessStatus: "active" });
    expect(bySlug.devpost).toMatchObject({ enabled: false, accessStatus: "blocked" });
    expect(bySlug.devfolio).toMatchObject({ enabled: false, accessStatus: "blocked" });
  });
});

describe("user data constraints", () => {
  it("defaults new users to the 'user' role", async () => {
    await makeUser("u-role");
    const [row] = await conn.db.select().from(s.user).where(sql`${s.user.id} = 'u-role'`);
    expect(row?.role).toBe("user");
  });

  it("rejects the same topic twice for one user", async () => {
    await makeUser("u-topic");
    const [t] = await conn.db.select().from(s.topic).limit(1);
    await conn.db.insert(s.userTopic).values({ userId: "u-topic", topicId: t!.id });
    await expect(conn.db.insert(s.userTopic).values({ userId: "u-topic", topicId: t!.id })).rejects.toThrow();
  });

  it("rejects a search radius outside 1–5000 km", async () => {
    await makeUser("u-radius");
    await expect(
      conn.db.insert(s.userLocation).values({ userId: "u-radius", label: "Bad", point: { x: 78.7, y: 10.8 }, radiusKm: 0 }),
    ).rejects.toThrow();
  });

  it("deletes a user's private rows when the user is deleted", async () => {
    await makeUser("u-del");
    await conn.db.insert(s.profile).values({ userId: "u-del" });
    await conn.db.insert(s.userLocation).values({ userId: "u-del", label: "Home", point: { x: 78.7, y: 10.8 } });
    await conn.db.delete(s.user).where(sql`${s.user.id} = 'u-del'`);
    const left = await conn.db.execute<{ n: number }>(
      sql`select (select count(*) from profile where user_id='u-del') + (select count(*) from user_location where user_id='u-del') as n`,
    );
    expect(Number(left[0]!.n)).toBe(0);
  });
});

describe("geography", () => {
  it("measures Tiruchirappalli to Bengaluru at about 270 km for radius checks", async () => {
    await makeUser("u-geo");
    // Tiruchirappalli centre, default 250 km radius.
    await conn.db.insert(s.userLocation).values({ userId: "u-geo", label: "Trichy", point: { x: 78.7047, y: 10.7905 } });
    const [row] = await conn.db.execute<{ km: number; within250: boolean; within300: boolean }>(sql`
      select
        ST_Distance(point::geography, ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)::geography) / 1000 as km,
        ST_DWithin(point::geography, ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)::geography, 250000) as within250,
        ST_DWithin(point::geography, ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)::geography, 300000) as within300
      from user_location where user_id = 'u-geo'`);
    expect(Number(row!.km)).toBeGreaterThan(260);
    expect(Number(row!.km)).toBeLessThan(285);
    expect(row!.within250).toBe(false);
    expect(row!.within300).toBe(true);
  });
});
