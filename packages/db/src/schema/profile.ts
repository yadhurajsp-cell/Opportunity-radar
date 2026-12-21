// Private, per-user data. Every table here carries user_id and is only ever
// queried for the signed-in user.
import {
  boolean,
  check,
  geometry,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  time,
  timestamp,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { category, topic } from "./taxonomy";

export const educationLevel = pgEnum("education_level", [
  "high_school",
  "undergraduate",
  "postgraduate",
  "phd",
  "graduated",
  "other",
]);

export const eventFormat = pgEnum("event_format", ["online", "offline", "hybrid"]);

export const profile = pgTable("profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  educationLevel: educationLevel("education_level"),
  institution: text("institution"),
  fieldOfStudy: text("field_of_study"),
  graduationYear: integer("graduation_year"),
  onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userTopic = pgTable(
  "user_topic",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    topicId: integer("topic_id")
      .notNull()
      .references(() => topic.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.topicId] })],
);

export const userCategory = pgTable(
  "user_category",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => category.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.categoryId] })],
);

export const userFormat = pgTable(
  "user_format",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    format: eventFormat("format").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.format] })],
);

// A user can have several search centres, each with its own radius.
export const userLocation = pgTable(
  "user_location",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    // WGS84 longitude/latitude point.
    point: geometry("point", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    radiusKm: integer("radius_km").notNull().default(250),
    source: text("source").notNull().default("manual"), // manual | browser
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("user_location_user_idx").on(t.userId),
    index("user_location_point_gist").using("gist", t.point),
    check("user_location_radius_range", sql`${t.radiusKm} BETWEEN 1 AND 5000`),
  ],
);

export const notificationPref = pgTable("notification_pref", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  emailDigest: boolean("email_digest").notNull().default(true),
  digestTime: time("digest_time").notNull().default("09:00"),
  inApp: boolean("in_app").notNull().default(true),
  deadlineReminderDays: integer("deadline_reminder_days").notNull().default(3),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
