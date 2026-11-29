CREATE TABLE "chain_txs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chain_txs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"chain_id" integer NOT NULL,
	"signer" text NOT NULL,
	"nonce" integer NOT NULL,
	"purpose" text NOT NULL,
	"ref" text NOT NULL,
	"raw_tx" text NOT NULL,
	"hash" text NOT NULL,
	"status" text DEFAULT 'signed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drips" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "drips_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"transfer_id" text NOT NULL,
	"chain_id" integer NOT NULL,
	"to_address" text NOT NULL,
	"amount_wei" text NOT NULL,
	"reason" text NOT NULL,
	"ip" text,
	"tx_hash" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transfers" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"direction" text DEFAULT 'in' NOT NULL,
	"user_address" text NOT NULL,
	"from_chain_id" integer NOT NULL,
	"from_token" text NOT NULL,
	"from_symbol" text NOT NULL,
	"from_decimals" integer NOT NULL,
	"from_amount" text NOT NULL,
	"from_usd" text,
	"router" text NOT NULL,
	"lane" text NOT NULL,
	"request_id" text,
	"quoted_qie" text NOT NULL,
	"min_qie" text NOT NULL,
	"state" text DEFAULT 'started' NOT NULL,
	"source_tx" text,
	"fill_tx" text,
	"wqie_arrived" text,
	"burn_tx" text,
	"burned_at" timestamp with time zone,
	"burn_amount" text,
	"release_tx" text,
	"released_qie" text,
	"refund_tx" text,
	"nudged_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "chain_txs_nonce_uq" ON "chain_txs" USING btree ("chain_id","signer","nonce");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_txs_ref_uq" ON "chain_txs" USING btree ("chain_id","purpose","ref");--> statement-breakpoint
CREATE INDEX "chain_txs_status_idx" ON "chain_txs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "drips_to_chain_idx" ON "drips" USING btree ("to_address","chain_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "drips_transfer_chain_uq" ON "drips" USING btree ("transfer_id","chain_id") WHERE "drips"."status" <> 'refused';--> statement-breakpoint
CREATE INDEX "transfers_user_idx" ON "transfers" USING btree ("user_address");--> statement-breakpoint
CREATE INDEX "transfers_state_idx" ON "transfers" USING btree ("state");--> statement-breakpoint
CREATE INDEX "transfers_created_idx" ON "transfers" USING btree ("created_at");