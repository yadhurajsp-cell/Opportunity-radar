CREATE TABLE "discovery_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"fetched" integer DEFAULT 0 NOT NULL,
	"created" integer DEFAULT 0 NOT NULL,
	"updated" integer DEFAULT 0 NOT NULL,
	"unchanged" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"error_message" text
);
--> statement-breakpoint
CREATE TABLE "duplicate_candidate" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"other_event_id" integer NOT NULL,
	"score" numeric(4, 3) NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_change" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"source_id" integer,
	"field" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raw_document" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" integer NOT NULL,
	"external_id" text NOT NULL,
	"content_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "is_free" boolean;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "team_min" integer;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "team_max" integer;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "eligibility" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "source" ADD COLUMN "last_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "source" ADD COLUMN "last_success_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "source" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "source" ADD COLUMN "consecutive_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "source" ADD COLUMN "last_item_count" integer;--> statement-breakpoint
ALTER TABLE "discovery_run" ADD CONSTRAINT "discovery_run_source_id_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_candidate" ADD CONSTRAINT "duplicate_candidate_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_candidate" ADD CONSTRAINT "duplicate_candidate_other_event_id_event_id_fk" FOREIGN KEY ("other_event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_change" ADD CONSTRAINT "event_change_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_change" ADD CONSTRAINT "event_change_source_id_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_document" ADD CONSTRAINT "raw_document_source_id_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_document" ADD CONSTRAINT "raw_document_run_id_discovery_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."discovery_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discovery_run_source_idx" ON "discovery_run" USING btree ("source_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "duplicate_candidate_pair" ON "duplicate_candidate" USING btree ("event_id","other_event_id");--> statement-breakpoint
CREATE INDEX "event_change_event_idx" ON "event_change" USING btree ("event_id","detected_at");--> statement-breakpoint
CREATE UNIQUE INDEX "raw_document_unique" ON "raw_document" USING btree ("source_id","external_id","content_hash");--> statement-breakpoint
CREATE INDEX "event_dedupe_key_trgm" ON "event" USING gin ("dedupe_key" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "event_discovered_at_idx" ON "event" USING btree ("discovered_at");