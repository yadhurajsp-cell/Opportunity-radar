CREATE TABLE "user_event_tracking_change" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"event_id" integer NOT NULL,
	"from_status" "tracking_status",
	"to_status" "tracking_status",
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_event_tracking_change" ADD CONSTRAINT "user_event_tracking_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_event_tracking_change" ADD CONSTRAINT "user_event_tracking_change_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_event_tracking_change_user_idx" ON "user_event_tracking_change" USING btree ("user_id","changed_at");