// All reads and writes of a user's private preferences.
// Every function takes the user id from the server session, never from a form,
// and every query is filtered by it, so one user can't read or change another's data.
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema } from "@radar/db";
import { MAX_LOCATIONS, type NotificationsInput, type ProfileInput } from "./schema";

const s = schema;

/** A problem the person can fix; its message is safe to show them. */
export class PreferenceError extends Error {}

export async function getTaxonomy(db: Database) {
  const [topics, categories] = await Promise.all([
    db.select().from(s.topic).orderBy(asc(s.topic.sortOrder)),
    db.select().from(s.category).orderBy(asc(s.category.sortOrder)),
  ]);
  return { topics, categories };
}

export const NOTIFICATION_DEFAULTS = { emailDigest: true, inApp: true, digestHour: 9, deadlineReminderDays: 3 };

export async function getPreferences(db: Database, userId: string) {
  const [userRow, profile, topics, categories, formats, locations, notif] = await Promise.all([
    db.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, userId)),
    db.select().from(s.profile).where(eq(s.profile.userId, userId)),
    db.select({ id: s.userTopic.topicId }).from(s.userTopic).where(eq(s.userTopic.userId, userId)),
    db.select({ id: s.userCategory.categoryId }).from(s.userCategory).where(eq(s.userCategory.userId, userId)),
    db.select({ format: s.userFormat.format }).from(s.userFormat).where(eq(s.userFormat.userId, userId)),
    listLocations(db, userId),
    db.select().from(s.notificationPref).where(eq(s.notificationPref.userId, userId)),
  ]);
  const n = notif[0];
  return {
    name: userRow[0]?.name ?? "",
    profile: profile[0] ?? null,
    topicIds: topics.map((t) => t.id),
    categoryIds: categories.map((c) => c.id),
    formats: formats.map((f) => f.format),
    locations,
    notifications: n
      ? {
          emailDigest: n.emailDigest,
          inApp: n.inApp,
          digestHour: Number(n.digestTime.slice(0, 2)),
          deadlineReminderDays: n.deadlineReminderDays,
        }
      : NOTIFICATION_DEFAULTS,
  };
}

export async function saveProfile(db: Database, userId: string, input: ProfileInput) {
  await db.transaction(async (tx) => {
    await tx.update(s.user).set({ name: input.name, updatedAt: new Date() }).where(eq(s.user.id, userId));
    const values = {
      timezone: input.timezone,
      educationLevel: input.educationLevel as (typeof s.educationLevel.enumValues)[number] | null,
      institution: input.institution,
      fieldOfStudy: input.fieldOfStudy,
      graduationYear: input.graduationYear,
      updatedAt: new Date(),
    };
    await tx
      .insert(s.profile)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: s.profile.userId, set: values });
  });
}

async function assertIdsExist(db: Database, table: typeof s.topic | typeof s.category, ids: number[]) {
  if (ids.length === 0) return;
  const unique = [...new Set(ids)];
  const [row] = await db.select({ n: count() }).from(table).where(inArray(table.id, unique));
  if (Number(row?.n) !== unique.length) throw new PreferenceError("Some selected options no longer exist. Reload and try again.");
}

/** Replaces the user's topic selection with exactly these ids. */
export async function setTopics(db: Database, userId: string, topicIds: number[]) {
  await assertIdsExist(db, s.topic, topicIds);
  await db.transaction(async (tx) => {
    await tx.delete(s.userTopic).where(eq(s.userTopic.userId, userId));
    if (topicIds.length) {
      await tx.insert(s.userTopic).values([...new Set(topicIds)].map((topicId) => ({ userId, topicId })));
    }
  });
}

export async function setEventTypes(
  db: Database,
  userId: string,
  categoryIds: number[],
  formats: ("online" | "offline" | "hybrid")[],
) {
  await assertIdsExist(db, s.category, categoryIds);
  await db.transaction(async (tx) => {
    await tx.delete(s.userCategory).where(eq(s.userCategory.userId, userId));
    if (categoryIds.length) {
      await tx.insert(s.userCategory).values([...new Set(categoryIds)].map((categoryId) => ({ userId, categoryId })));
    }
    await tx.delete(s.userFormat).where(eq(s.userFormat.userId, userId));
    if (formats.length) {
      await tx.insert(s.userFormat).values([...new Set(formats)].map((format) => ({ userId, format })));
    }
  });
}

export async function listLocations(db: Database, userId: string) {
  return db
    .select({
      id: s.userLocation.id,
      label: s.userLocation.label,
      radiusKm: s.userLocation.radiusKm,
      source: s.userLocation.source,
      lat: sql<number>`ST_Y(${s.userLocation.point})`,
      lon: sql<number>`ST_X(${s.userLocation.point})`,
    })
    .from(s.userLocation)
    .where(eq(s.userLocation.userId, userId))
    .orderBy(asc(s.userLocation.createdAt), asc(s.userLocation.id));
}

export async function addLocation(
  db: Database,
  userId: string,
  loc: { label: string; lat: number; lon: number; radiusKm: number; source: "manual" | "browser" },
) {
  const [row] = await db.select({ n: count() }).from(s.userLocation).where(eq(s.userLocation.userId, userId));
  if (Number(row?.n) >= MAX_LOCATIONS) {
    throw new PreferenceError(`You can save up to ${MAX_LOCATIONS} locations. Remove one first.`);
  }
  const [created] = await db
    .insert(s.userLocation)
    .values({ userId, label: loc.label, point: { x: loc.lon, y: loc.lat }, radiusKm: loc.radiusKm, source: loc.source })
    .returning({ id: s.userLocation.id });
  return created!.id;
}

/** Returns false if no location with that id belongs to this user. */
export async function updateLocationRadius(db: Database, userId: string, locationId: number, radiusKm: number) {
  const updated = await db
    .update(s.userLocation)
    .set({ radiusKm })
    .where(and(eq(s.userLocation.id, locationId), eq(s.userLocation.userId, userId)))
    .returning({ id: s.userLocation.id });
  return updated.length > 0;
}

/** Returns false if no location with that id belongs to this user. */
export async function deleteLocation(db: Database, userId: string, locationId: number) {
  const deleted = await db
    .delete(s.userLocation)
    .where(and(eq(s.userLocation.id, locationId), eq(s.userLocation.userId, userId)))
    .returning({ id: s.userLocation.id });
  return deleted.length > 0;
}

export async function saveNotifications(db: Database, userId: string, input: NotificationsInput) {
  const values = {
    emailDigest: input.emailDigest,
    inApp: input.inApp,
    digestTime: `${String(input.digestHour).padStart(2, "0")}:00`,
    deadlineReminderDays: input.deadlineReminderDays,
    updatedAt: new Date(),
  };
  await db
    .insert(s.notificationPref)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: s.notificationPref.userId, set: values });
}

export async function completeOnboarding(db: Database, userId: string) {
  const now = new Date();
  await db
    .insert(s.profile)
    .values({ userId, onboardingCompletedAt: now })
    .onConflictDoUpdate({
      target: s.profile.userId,
      // Keep the first completion time if onboarding is finished again.
      set: { onboardingCompletedAt: sql`coalesce(${s.profile.onboardingCompletedAt}, ${now.toISOString()}::timestamptz)` },
    });
}
