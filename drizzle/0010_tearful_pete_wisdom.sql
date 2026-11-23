CREATE TABLE "drop_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drop_id" text NOT NULL,
	"claimer" text NOT NULL,
	"phone_hash" text NOT NULL,
	"qie_name" text,
	"order_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"signature" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drops" (
	"id" text PRIMARY KEY NOT NULL,
	"pot_id" text NOT NULL,
	"escrow_address" text NOT NULL,
	"funder" text NOT NULL,
	"title" text NOT NULL,
	"message" text,
	"kind" text NOT NULL,
	"network" text,
	"plan_code" text,
	"plan_name" text,
	"per_claim_local" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'NGN' NOT NULL,
	"per_claim_qusdc" bigint NOT NULL,
	"claims" integer NOT NULL,
	"rule" text NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'funding' NOT NULL,
	"funded_qusdc" bigint DEFAULT 0 NOT NULL,
	"fund_tx_hash" text,
	"funded_at" timestamp with time zone,
	"returned_qusdc" bigint,
	"return_tx_hash" text,
	"terms" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "claimer" text;--> statement-breakpoint
ALTER TABLE "drop_claims" ADD CONSTRAINT "drop_claims_drop_id_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."drops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "drop_claims_wallet_uidx" ON "drop_claims" USING btree ("drop_id","claimer") WHERE "drop_claims"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "drop_claims_phone_uidx" ON "drop_claims" USING btree ("drop_id","phone_hash") WHERE "drop_claims"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "drop_claims_name_uidx" ON "drop_claims" USING btree ("drop_id","qie_name") WHERE "drop_claims"."status" = 'open' and "drop_claims"."qie_name" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "drop_claims_order_uidx" ON "drop_claims" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "drop_claims_drop_idx" ON "drop_claims" USING btree ("drop_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "drops_pot_uidx" ON "drops" USING btree ("escrow_address","pot_id");--> statement-breakpoint
CREATE INDEX "drops_funder_idx" ON "drops" USING btree ("funder","created_at");--> statement-breakpoint
CREATE INDEX "drops_status_idx" ON "drops" USING btree ("status","ends_at");--> statement-breakpoint
CREATE INDEX "orders_drop_idx" ON "orders" USING btree ("drop_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_claimer_idx" ON "orders" USING btree ("claimer","created_at");