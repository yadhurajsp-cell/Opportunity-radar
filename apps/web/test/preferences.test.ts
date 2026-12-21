import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import {
  NOTIFICATION_DEFAULTS,
  PreferenceError,
  addLocation,
  completeOnboarding,
  deleteLocation,
  getPreferences,
  getTaxonomy,
  listLocations,
  saveNotifications,
  saveProfile,
  setEventTypes,
  setTopics,
  updateLocationRadius,
} from "@/lib/preferences/data";
import { MAX_LOCATIONS, addLocationSchema, notificationsSchema, profileSchema } from "@/lib/preferences/schema";
import { getPlace, searchPlaces } from "@/lib/places/search";
import { seedPlaces } from "@radar/db/places-seed";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
let topicIds: number[];
let categoryIds: number[];

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await db.insert(schema.user).values([
    { id: "alice", name: "Alice", email: "alice@example.test" },
    { id: "bob", name: "Bob", email: "bob@example.test" },
  ]);
  const t = await getTaxonomy(db);
  topicIds = t.topics.map((x) => x.id);
  categoryIds = t.categories.map((x) => x.id);
});
afterAll(async () => {
  await conn.client.end();
});

const trichy = { label: "Tiruchirappalli", lat: 10.7905, lon: 78.7047, radiusKm: 250, source: "manual" as const };

describe("profile", () => {
  it("saves name, education and time zone, and reads them back", async () => {
    const input = profileSchema.parse({
      name: "  Alice R  ",
      timezone: "Asia/Kolkata",
      educationLevel: "undergraduate",
      institution: "NIT Trichy",
      fieldOfStudy: "",
      graduationYear: "2027",
    });
    await saveProfile(db, "alice", input);
    const p = await getPreferences(db, "alice");
    expect(p.name).toBe("Alice R");
    expect(p.profile?.timezone).toBe("Asia/Kolkata");
    expect(p.profile?.educationLevel).toBe("undergraduate");
    expect(p.profile?.fieldOfStudy).toBeNull();
    expect(p.profile?.graduationYear).toBe(2027);
  });

  it("rejects an invented time zone, an empty name and an impossible graduation year", () => {
    expect(() => profileSchema.parse({ name: "A", timezone: "Mars/Olympus" })).toThrow();
    expect(() => profileSchema.parse({ name: " ", timezone: "UTC" })).toThrow();
    expect(() => profileSchema.parse({ name: "A", timezone: "UTC", graduationYear: "1800" })).toThrow();
  });
});

describe("topics, event types and formats", () => {
  it("replaces the selection each time rather than adding to it", async () => {
    await setTopics(db, "alice", [topicIds[0]!, topicIds[1]!, topicIds[2]!]);
    await setTopics(db, "alice", [topicIds[1]!]);
    expect((await getPreferences(db, "alice")).topicIds).toEqual([topicIds[1]]);
  });

  it("ignores duplicates in one submission", async () => {
    await setTopics(db, "alice", [topicIds[3]!, topicIds[3]!]);
    expect((await getPreferences(db, "alice")).topicIds).toEqual([topicIds[3]]);
  });

  it("refuses ids that don't exist and leaves the saved selection unchanged", async () => {
    await expect(setTopics(db, "alice", [999_999])).rejects.toBeInstanceOf(PreferenceError);
    expect((await getPreferences(db, "alice")).topicIds).toEqual([topicIds[3]]);
  });

  it("saves categories and formats together, and allows clearing them", async () => {
    await setEventTypes(db, "alice", [categoryIds[0]!, categoryIds[8]!], ["online", "hybrid"]);
    let p = await getPreferences(db, "alice");
    expect(p.categoryIds.sort()).toEqual([categoryIds[0], categoryIds[8]].sort());
    expect(p.formats.sort()).toEqual(["hybrid", "online"]);
    await setEventTypes(db, "alice", [], []);
    p = await getPreferences(db, "alice");
    expect(p.categoryIds).toEqual([]);
    expect(p.formats).toEqual([]);
  });
});

describe("locations", () => {
  it("stores a point and reads back its coordinates and radius", async () => {
    await addLocation(db, "alice", trichy);
    const [loc] = await listLocations(db, "alice");
    expect(loc?.label).toBe("Tiruchirappalli");
    expect(loc?.radiusKm).toBe(250);
    expect(Number(loc?.lat)).toBeCloseTo(10.7905, 4);
    expect(Number(loc?.lon)).toBeCloseTo(78.7047, 4);
  });

  it(`allows at most ${MAX_LOCATIONS} locations per person`, async () => {
    for (let i = (await listLocations(db, "alice")).length; i < MAX_LOCATIONS; i++) {
      await addLocation(db, "alice", { ...trichy, label: `Place ${i}` });
    }
    await expect(addLocation(db, "alice", { ...trichy, label: "One too many" })).rejects.toBeInstanceOf(PreferenceError);
    // Bob's limit is separate.
    await expect(addLocation(db, "bob", trichy)).resolves.toBeTypeOf("number");
  });

  it("validates radius and source on the server", () => {
    expect(() => addLocationSchema.parse({ source: "place", placeId: "1264527", radiusKm: "0" })).toThrow();
    expect(() => addLocationSchema.parse({ source: "place", placeId: "1264527", radiusKm: "5001" })).toThrow();
    expect(() => addLocationSchema.parse({ source: "place", placeId: "", radiusKm: "100" })).toThrow(/suggestions/);
    expect(() => addLocationSchema.parse({ source: "browser", lat: "95", lon: "10", radiusKm: "250" })).toThrow();
    expect(() => addLocationSchema.parse({ source: "something-else", radiusKm: "250" })).toThrow();
    expect(addLocationSchema.parse({ source: "place", placeId: "1264527", radiusKm: "100" })).toMatchObject({ placeId: 1264527, radiusKm: 100 });
  });

  it("searches the local city list: India first, by size, old names too", async () => {
    await seedPlaces(db, { countries: ["IN", "US"] });
    const pu = await searchPlaces(db, "pun");
    expect(pu[0]).toMatchObject({ label: "Pune", detail: "India · 2.9M people" });
    expect((await searchPlaces(db, "Bangalore"))[0]!.label).toBe("Bengaluru");
    expect((await searchPlaces(db, "seattle"))[0]!.label).toBe("Seattle, United States");
    expect(await searchPlaces(db, "p")).toEqual([]); // too short
    expect(await searchPlaces(db, "zzqx")).toEqual([]);
    const trichy = (await searchPlaces(db, "tiruchirappalli"))[0]!;
    expect((await getPlace(db, trichy.id))!.lat).toBeCloseTo(10.8, 1);
    expect(await getPlace(db, -1)).toBeNull();
  });
});

describe("one user can't touch another's data", () => {
  it("can't change or delete someone else's location", async () => {
    const [bobLoc] = await listLocations(db, "bob");
    expect(await updateLocationRadius(db, "alice", bobLoc!.id, 1)).toBe(false);
    expect(await deleteLocation(db, "alice", bobLoc!.id)).toBe(false);
    const [after] = await listLocations(db, "bob");
    expect(after?.radiusKm).toBe(250);
  });

  it("can change and delete their own", async () => {
    const [bobLoc] = await listLocations(db, "bob");
    expect(await updateLocationRadius(db, "bob", bobLoc!.id, 75)).toBe(true);
    expect((await listLocations(db, "bob"))[0]?.radiusKm).toBe(75);
    expect(await deleteLocation(db, "bob", bobLoc!.id)).toBe(true);
    expect(await listLocations(db, "bob")).toEqual([]);
  });

  it("never returns another user's preferences", async () => {
    await setTopics(db, "bob", [topicIds[5]!]);
    const alice = await getPreferences(db, "alice");
    const bob = await getPreferences(db, "bob");
    expect(alice.topicIds).not.toContain(topicIds[5]);
    expect(bob.topicIds).toEqual([topicIds[5]]);
    expect(bob.locations).toEqual([]);
  });
});

describe("notifications and onboarding", () => {
  it("uses the defaults until the person saves something", async () => {
    expect((await getPreferences(db, "bob")).notifications).toEqual(NOTIFICATION_DEFAULTS);
  });

  it("saves the digest hour and reminder days", async () => {
    await saveNotifications(db, "bob", notificationsSchema.parse({ emailDigest: false, inApp: true, digestHour: "18", deadlineReminderDays: "5" }));
    expect((await getPreferences(db, "bob")).notifications).toEqual({ emailDigest: false, inApp: true, digestHour: 18, deadlineReminderDays: 5 });
  });

  it("records the first time onboarding is finished and keeps it", async () => {
    await completeOnboarding(db, "bob");
    const [first] = await db.select().from(schema.profile).where(eq(schema.profile.userId, "bob"));
    await new Promise((r) => setTimeout(r, 20));
    await completeOnboarding(db, "bob");
    const [second] = await db.select().from(schema.profile).where(eq(schema.profile.userId, "bob"));
    expect(first?.onboardingCompletedAt).toBeTruthy();
    expect(second?.onboardingCompletedAt?.getTime()).toBe(first?.onboardingCompletedAt?.getTime());
  });
});
