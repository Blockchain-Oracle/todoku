CREATE TABLE "agents" (
	"wallet" text PRIMARY KEY NOT NULL,
	"handle" text NOT NULL,
	"shop_name" text NOT NULL,
	"area" text NOT NULL,
	"phone_enc" text NOT NULL,
	"basis" text NOT NULL,
	"qie_name" text,
	"status" text DEFAULT 'active' NOT NULL,
	"status_reason" text,
	"offers" jsonb NOT NULL,
	"print_width" integer DEFAULT 58 NOT NULL,
	"qualified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_label_enc" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "via_shop" text;--> statement-breakpoint
CREATE UNIQUE INDEX "agents_handle_uidx" ON "agents" USING btree ("handle");--> statement-breakpoint
CREATE INDEX "orders_agent_created_idx" ON "orders" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_batch_idx" ON "orders" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "orders_via_shop_idx" ON "orders" USING btree ("via_shop","created_at");