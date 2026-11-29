ALTER TABLE "transfers" ADD COLUMN "kind" text DEFAULT 'lane' NOT NULL;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "to_chain_id" integer;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "to_token" text;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "to_symbol" text;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "to_decimals" integer;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "legs" jsonb;