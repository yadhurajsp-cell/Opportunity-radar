CREATE TABLE "place" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"country" text NOT NULL,
	"admin_code" text,
	"feature_code" text,
	"population" integer DEFAULT 0 NOT NULL,
	"point" geometry(point) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "place_id" integer;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "location_key" text;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "location_note" text;--> statement-breakpoint
CREATE INDEX "place_name_key_idx" ON "place" USING btree ("name_key" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "place_country_name_idx" ON "place" USING btree ("country","name_key");