CREATE TABLE "pay_links" (
	"id" text PRIMARY KEY NOT NULL,
	"service_id" text NOT NULL,
	"kind" text NOT NULL,
	"recipient_enc" text NOT NULL,
	"recipient_last4" text NOT NULL,
	"contact_phone_enc" text NOT NULL,
	"holder_masked" text,
	"plan_code" text,
	"plan_name" text,
	"meter_type" text,
	"subscription_type" text,
	"quantity" integer,
	"amount_local" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	"requester" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"order_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"remind_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_links" (
	"wallet" text PRIMARY KEY NOT NULL,
	"chat_id" text NOT NULL,
	"username" text,
	"first_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_messages" (
	"order_id" uuid NOT NULL,
	"chat_id" text NOT NULL,
	"message_id" integer NOT NULL,
	"shown" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_messages_order_id_chat_id_pk" PRIMARY KEY("order_id","chat_id")
);
--> statement-breakpoint
CREATE INDEX "pay_links_requester_idx" ON "pay_links" USING btree ("requester","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reminders_order_kind_uidx" ON "reminders" USING btree ("order_id","kind");--> statement-breakpoint
CREATE INDEX "reminders_due_idx" ON "reminders" USING btree ("remind_at");--> statement-breakpoint
CREATE INDEX "telegram_links_chat_idx" ON "telegram_links" USING btree ("chat_id");--> statement-breakpoint
CREATE INDEX "orders_pay_link_idx" ON "orders" USING btree ("pay_link_id");