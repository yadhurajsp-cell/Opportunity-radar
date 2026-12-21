-- Milestone 10: duplicate review by a person, with an audit trail.
-- A merge only sets event.merged_into_id; nothing is deleted, so it can be undone.
ALTER TABLE "event" ADD COLUMN IF NOT EXISTS "merged_into_id" integer;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_merged_into_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."event"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "event_merged_into_idx" ON "event" USING btree ("merged_into_id");--> statement-breakpoint
ALTER TABLE "duplicate_candidate" ADD COLUMN IF NOT EXISTS "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "duplicate_candidate" ADD COLUMN IF NOT EXISTS "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "duplicate_candidate" ADD COLUMN IF NOT EXISTS "kept_event_id" integer;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "duplicate_candidate_status_idx" ON "duplicate_candidate" USING btree ("status","score");
