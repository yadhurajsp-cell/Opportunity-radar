// A person's matching preferences and notification settings, read for the worker (the web app has its own,
// richer settings loader). Same shape the card loader expects.
import { eq, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import type { DashboardPrefs } from "./cards";

export interface NotifySettings {
  emailDigest: boolean;
  inApp: boolean;
  /** Local hour (0–23) for the daily digest. */
  digestHour: number;
  deadlineReminderDays: number;
}

export const NOTIFY_DEFAULTS: NotifySettings = { emailDigest: true, inApp: true, digestHour: 9, deadlineReminderDays: 3 };

export interface UserForNotify {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  timezone: string;
  prefs: DashboardPrefs & { userId: string };
  notify: NotifySettings;
}

export async function loadUserForNotify(db: Database, userId: string): Promise<UserForNotify | null> {
  const [[u], [profile], topics, categories, formats, locations, [n]] = await Promise.all([
    db.select({ id: s.user.id, name: s.user.name, email: s.user.email, createdAt: s.user.createdAt, emailVerified: s.user.emailVerified }).from(s.user).where(eq(s.user.id, userId)),
    db.select().from(s.profile).where(eq(s.profile.userId, userId)),
    db.select({ id: s.userTopic.topicId }).from(s.userTopic).where(eq(s.userTopic.userId, userId)),
    db.select({ id: s.userCategory.categoryId }).from(s.userCategory).where(eq(s.userCategory.userId, userId)),
    db.select({ format: s.userFormat.format }).from(s.userFormat).where(eq(s.userFormat.userId, userId)),
    db
      .select({
        label: s.userLocation.label,
        lat: sql<number>`ST_Y(${s.userLocation.point})`,
        lon: sql<number>`ST_X(${s.userLocation.point})`,
        radiusKm: s.userLocation.radiusKm,
      })
      .from(s.userLocation)
      .where(eq(s.userLocation.userId, userId)),
    db.select().from(s.notificationPref).where(eq(s.notificationPref.userId, userId)),
  ]);
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    createdAt: u.createdAt,
    timezone: profile?.timezone ?? "Asia/Kolkata",
    prefs: {
      userId: u.id,
      topicIds: topics.map((t) => t.id),
      categoryIds: categories.map((c) => c.id),
      formats: formats.map((f) => f.format),
      educationLevel: profile?.educationLevel ?? null,
      locations: locations.map((l) => ({ ...l, lat: Number(l.lat), lon: Number(l.lon) })),
    },
    notify: n
      ? { emailDigest: n.emailDigest, inApp: n.inApp, digestHour: Number(n.digestTime.slice(0, 2)), deadlineReminderDays: n.deadlineReminderDays }
      : NOTIFY_DEFAULTS,
  };
}
