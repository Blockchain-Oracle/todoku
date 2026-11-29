CREATE TABLE "trials" (
	"owner" text PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"phone_hash" text,
	"ip" text,
	"device_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trials_created_idx" ON "trials" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "trials_ip_idx" ON "trials" USING btree ("ip","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "trials_phone_uidx" ON "trials" USING btree ("phone_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "trials_device_uidx" ON "trials" USING btree ("device_id");