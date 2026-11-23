CREATE TABLE "reward_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"amount_wei" numeric(78, 0) NOT NULL,
	"status" text DEFAULT 'sending' NOT NULL,
	"tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"kind" text NOT NULL,
	"order_id" uuid NOT NULL,
	"amount_local" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"amount_wei" numeric(78, 0) NOT NULL,
	"multiplier" numeric(4, 2),
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"payout_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "referred_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "ref_code" text;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rewards_order_kind_wallet_uidx" ON "rewards" USING btree ("order_id","kind","wallet");--> statement-breakpoint
CREATE INDEX "rewards_wallet_idx" ON "rewards" USING btree ("wallet","created_at");--> statement-breakpoint
CREATE INDEX "rewards_pending_idx" ON "rewards" USING btree ("status","wallet");--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_ref_code_unique" UNIQUE("ref_code");