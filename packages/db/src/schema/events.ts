// Shared opportunity data, discovered once for all users.
// Facts that may be missing are nullable and paired with a status column,
// so "undisclosed" or "unknown" is stored explicitly instead of guessed.
import {
  boolean,
  geometry,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { category, topic } from "./taxonomy";
import { eventFormat } from "./profile";

export const factStatus = pgEnum("fact_status", ["known", "undisclosed", "unknown", "conflicting"]);
export const eventStatus = pgEnum("event_status", ["upcoming", "ongoing", "ended", "cancelled", "unknown"]);
export const deadlineType = pgEnum("deadline_type", [
  "registration_open",
  "registration",
  "abstract",
  "idea",
  "prototype",
  "final_submission",
  "presentation",
  "event_start",
  "event_end",
  "other",
]);
export const trackingStatus = pgEnum("tracking_status", [
  "discovered",
  "interested",
  "saved",
  "registered",
  "participating",
  "completed",
  "skipped",
  "withdrawn",
]);

export const source = pgTable("source", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  // planned | assessing | permitted | blocked | active | disabled
  accessStatus: text("access_status").notNull().default("planned"),
  accessNotes: text("access_notes"),
  enabled: boolean("enabled").notNull().default(false),
  // Health, updated after every discovery run.
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastError: text("last_error"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  lastItemCount: integer("last_item_count"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const event = pgTable(
  "event",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    summary: text("summary"),
    categoryId: integer("category_id").references(() => category.id),
    organizer: text("organizer"),
    organizerUrl: text("organizer_url"),
    officialUrl: text("official_url"),
    registrationUrl: text("registration_url"),
    format: eventFormat("format"),
    formatStatus: factStatus("format_status").notNull().default("unknown"),
    venue: text("venue"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    address: text("address"),
    point: geometry("point", { type: "point", mode: "xy", srid: 4326 }),
    // How the point was found (Milestone 5): the place used, the city/state/country it was looked up from
    // (a change means "look up again"), and a note when the match is a best guess.
    placeId: integer("place_id"),
    locationKey: text("location_key"),
    locationNote: text("location_note"),
    timezone: text("timezone"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    prizePoolAmount: numeric("prize_pool_amount", { precision: 14, scale: 2 }),
    prizePoolCurrency: text("prize_pool_currency"),
    prizeStatus: factStatus("prize_status").notNull().default("unknown"),
    registrationFeeAmount: numeric("registration_fee_amount", { precision: 12, scale: 2 }),
    feeStatus: factStatus("fee_status").notNull().default("unknown"),
    // true = free, false = paid (amount may still be unknown), null = not stated.
    isFree: boolean("is_free"),
    teamMin: integer("team_min"),
    teamMax: integer("team_max"),
    // Who may take part, as the source states it (e.g. "Undergraduate", "Engineering Students").
    eligibility: jsonb("eligibility").$type<string[]>().notNull().default([]),
    // Lower-cased, punctuation-free title used to spot the same event listed twice.
    dedupeKey: text("dedupe_key"),
    // Set when an admin confirms this listing is the same opportunity as another: the id it was folded into.
    // The row is kept exactly as it was, just hidden from every list, so a merge can be undone.
    mergedIntoId: integer("merged_into_id"),
    status: eventStatus("status").notNull().default("unknown"),
    verified: boolean("verified").notNull().default(false),
    confidence: numeric("confidence", { precision: 3, scale: 2 }),
    missingFields: jsonb("missing_fields").$type<string[]>().notNull().default([]),
    discoveredAt: timestamp("discovered_at", { withTimezone: true }).notNull().defaultNow(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("event_point_gist").using("gist", t.point),
    index("event_starts_at_idx").on(t.startsAt),
    index("event_status_idx").on(t.status),
    index("event_title_trgm").using("gin", t.title.op("gin_trgm_ops")),
    index("event_dedupe_key_trgm").using("gin", t.dedupeKey.op("gin_trgm_ops")),
    index("event_discovered_at_idx").on(t.discoveredAt),
    index("event_merged_into_idx").on(t.mergedIntoId),
  ],
);

// One event can be listed on several sources; every listing is kept.
export const eventSourceRef = pgTable(
  "event_source_ref",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    sourceId: integer("source_id")
      .notNull()
      .references(() => source.id),
    externalId: text("external_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("event_source_ref_unique").on(t.sourceId, t.externalId), index("event_source_ref_event_idx").on(t.eventId)],
);

export const eventDeadline = pgTable(
  "event_deadline",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    type: deadlineType("type").notNull(),
    label: text("label"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    // false when the source gave a date but no time: the time is never assumed.
    timeKnown: boolean("time_known").notNull().default(false),
  },
  (t) => [index("event_deadline_due_idx").on(t.dueAt), index("event_deadline_event_idx").on(t.eventId)],
);

export const eventTopic = pgTable(
  "event_topic",
  {
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    topicId: integer("topic_id")
      .notNull()
      .references(() => topic.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.topicId] })],
);

// Private: a user's own saved/tracked opportunities.
export const userEventTracking = pgTable(
  "user_event_tracking",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    status: trackingStatus("status").notNull().default("saved"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index("user_event_tracking_status_idx").on(t.userId, t.status)],
);

// Private: each change of a user's tracking status (Milestone 7). Feeds "recent activity" and, later, reminders.
// fromStatus null = started tracking; toStatus null = stopped tracking.
export const userEventTrackingChange = pgTable(
  "user_event_tracking_change",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    fromStatus: trackingStatus("from_status"),
    toStatus: trackingStatus("to_status"),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("user_event_tracking_change_user_idx").on(t.userId, t.changedAt)],
);
