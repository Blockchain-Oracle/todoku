ALTER TABLE "transfers" ADD COLUMN "deliver" text DEFAULT 'qie' NOT NULL;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "recipient" text;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "finish_tx" text;