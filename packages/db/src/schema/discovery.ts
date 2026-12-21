// Records of the discovery process itself: what was fetched, what changed, what looks duplicated.
import { index, integer, jsonb, numeric, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { event, source } from "./events";

/** One run of one source adapter. */
export const discoveryRun = pgTable(
  "discovery_run",
  {
    id: serial("id").primaryKey(),
    sourceId: integer("source_id")
      .notNull()
      .references(() => source.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    // running | succeeded | partial | failed
    status: text("status").notNull().default("running"),
    fetched: integer("fetched").notNull().default(0),
    created: integer("created").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    unchanged: integer("unchanged").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    errorMessage: text("error_message"),
  },
  (t) => [index("discovery_run_source_idx").on(t.sourceId, t.startedAt)],
);

/** The listing exactly as the source returned it, kept for audits and re-processing. A new row only when it changes. */
export const rawDocument = pgTable(
  "raw_document",
  {
    id: serial("id").primaryKey(),
    sourceId: integer("source_id")
      .notNull()
      .references(() => source.id),
    externalId: text("external_id").notNull(),
    contentHash: text("content_hash").notNull(),
    payload: jsonb("payload").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
    runId: integer("run_id").references(() => discoveryRun.id),
  },
  (t) => [uniqueIndex("raw_document_unique").on(t.sourceId, t.externalId, t.contentHash)],
);

/** A field of an event that changed between two runs: deadline moved, prize added, venue changed … */
export const eventChange = pgTable(
  "event_change",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    sourceId: integer("source_id").references(() => source.id),
    field: text("field").notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("event_change_event_idx").on(t.eventId, t.detectedAt)],
);

/** Two events that may be the same opportunity listed twice. Reviewed by an admin (Milestone 10). */
export const duplicateCandidate = pgTable(
  "duplicate_candidate",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    otherEventId: integer("other_event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    score: numeric("score", { precision: 4, scale: 3 }).notNull(),
    reason: text("reason").notNull(),
    // pending | merged | rejected
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Who decided, and when. Never set by the system: a person reviews every pair.
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    // Which of the two was kept, when the decision was "merged".
    keptEventId: integer("kept_event_id"),
  },
  (t) => [uniqueIndex("duplicate_candidate_pair").on(t.eventId, t.otherEventId), index("duplicate_candidate_status_idx").on(t.status, t.score)],
);
