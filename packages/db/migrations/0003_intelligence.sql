CREATE TABLE "event_enrichment" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"input_hash" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"status" text NOT NULL,
	"summary" text,
	"category_slug" text,
	"topic_slugs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"facts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rejected" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"attempts" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_enrichment" ADD CONSTRAINT "event_enrichment_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_enrichment_event_unique" ON "event_enrichment" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_enrichment_status_idx" ON "event_enrichment" USING btree ("status");