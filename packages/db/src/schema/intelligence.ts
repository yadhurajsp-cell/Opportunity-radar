// What AI read from each listing (Milestone 4). Kept apart from the event's own columns so source data stays
// exactly as the source gave it: pages show the source's value first and fall back to an AI-read fact.
import { index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { event } from "./events";

export interface EnrichmentFacts {
  format?: "online" | "offline" | "hybrid";
  isFree?: boolean;
  teamMin?: number;
  teamMax?: number;
  eligibility?: string[];
  prizePoolAmount?: number;
  prizePoolCurrency?: string;
}

/** One row per event: the latest reading. Re-read only when the listing's text changes. */
export const eventEnrichment = pgTable(
  "event_enrichment",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    // Hash of exactly what the model was shown plus the prompt version; a change means "read again".
    inputHash: text("input_hash").notNull(),
    provider: text("provider").notNull(), // ollama | anthropic
    model: text("model").notNull(),
    // succeeded | failed
    status: text("status").notNull(),
    summary: text("summary"),
    categorySlug: text("category_slug"),
    topicSlugs: jsonb("topic_slugs").$type<string[]>().notNull().default([]),
    facts: jsonb("facts").$type<EnrichmentFacts>().notNull().default({}),
    // Each accepted fact with the quote from the listing that supports it.
    evidence: jsonb("evidence").$type<{ field: string; value: unknown; quote: string }[]>().notNull().default([]),
    // What the model said that failed the checks, and why. For review, never shown as fact.
    rejected: jsonb("rejected").$type<{ what: string; reason: string }[]>().notNull().default([]),
    error: text("error"),
    attempts: integer("attempts").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("event_enrichment_event_unique").on(t.eventId), index("event_enrichment_status_idx").on(t.status)],
);
