// In-app notifications and the email log (Milestone 8). Private per user.
// Each row has a dedupe key, unique per user, so the same news is never sent twice however often the job runs.
import { index, integer, pgEnum, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { event } from "./events";

export const notificationType = pgEnum("notification_type", ["new_match", "deadline", "change"]);

export const notification = pgTable(
  "notification",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    eventId: integer("event_id").references(() => event.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body"),
    // e.g. "deadline:42:registration:Registration closes:2027-01-05T18:29:00.000Z", "change:913", "match:42"
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("notification_user_dedupe_unique").on(t.userId, t.dedupeKey),
    index("notification_user_created_idx").on(t.userId, t.createdAt),
  ],
);

/** Emails sent (or deliberately skipped), so each digest goes out at most once per local day. */
export const emailLog = pgTable(
  "email_log",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // "digest:2026-12-17" (the person's local date)
    dedupeKey: text("dedupe_key").notNull(),
    // sending | sent | empty (nothing to say, not sent) | failed
    status: text("status").notNull(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("email_log_user_dedupe_unique").on(t.userId, t.dedupeKey)],
);
