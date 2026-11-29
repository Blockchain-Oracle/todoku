CREATE TABLE "pay_inboxes" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"address" text NOT NULL,
	"factory" text NOT NULL,
	"order_key" text NOT NULL,
	"refund_to" text NOT NULL,
	"status" text DEFAULT 'awaiting' NOT NULL,
	"received_wei" text DEFAULT '0' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"pay_tx_hash" text,
	"sweep_tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "owner" text;--> statement-breakpoint
CREATE UNIQUE INDEX "pay_inboxes_address_uidx" ON "pay_inboxes" USING btree ("address");--> statement-breakpoint
CREATE INDEX "pay_inboxes_status_idx" ON "pay_inboxes" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "orders_owner_idx" ON "orders" USING btree ("owner","created_at");