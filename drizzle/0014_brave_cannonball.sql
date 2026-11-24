ALTER TABLE "telegram_messages" ADD COLUMN "audience" text DEFAULT 'payer' NOT NULL;--> statement-breakpoint
ALTER TABLE "telegram_messages" DROP CONSTRAINT "telegram_messages_order_id_chat_id_pk";--> statement-breakpoint
ALTER TABLE "telegram_messages" ADD CONSTRAINT "telegram_messages_order_id_chat_id_audience_pk" PRIMARY KEY("order_id","chat_id","audience");--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;
