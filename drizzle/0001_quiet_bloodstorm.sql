CREATE TABLE "chain_cursors" (
	"key" text PRIMARY KEY NOT NULL,
	"block_number" bigint NOT NULL,
	"block_hash" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chain_events" (
	"tx_hash" text NOT NULL,
	"log_index" integer NOT NULL,
	"block_number" bigint NOT NULL,
	"block_hash" text NOT NULL,
	"address" text NOT NULL,
	"event_name" text NOT NULL,
	"args" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_events_tx_hash_log_index_pk" PRIMARY KEY("tx_hash","log_index")
);
--> statement-breakpoint
CREATE TABLE "chain_txs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lane" text NOT NULL,
	"purpose" text NOT NULL,
	"ref_id" text NOT NULL,
	"signer" text NOT NULL,
	"nonce" integer NOT NULL,
	"raw_tx" text NOT NULL,
	"tx_hash" text NOT NULL,
	"status" text DEFAULT 'signed' NOT NULL,
	"block_number" bigint,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"request_id" text NOT NULL,
	"dispatched_at" timestamp with time zone,
	"last_code" text,
	"inner_status" text,
	"outcome" text,
	"provider_transaction_id" text,
	"secret_enc" text,
	"units" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_requery_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kill_switches" (
	"key" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"reason" text,
	"automatic" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_order_id" text NOT NULL,
	"receipt_slug" text NOT NULL,
	"escrow_address" text NOT NULL,
	"payer" text NOT NULL,
	"surface" text NOT NULL,
	"status" text DEFAULT 'quoted' NOT NULL,
	"country" text NOT NULL,
	"service_id" text NOT NULL,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"provider_service_id" text NOT NULL,
	"variation_code" text,
	"variation_name" text,
	"subscription_type" text,
	"meter_type" text,
	"quantity" integer,
	"recipient_enc" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"recipient_last4" text NOT NULL,
	"holder_masked" text,
	"contact_phone_enc" text,
	"amount_local" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"amount_qusdc" bigint NOT NULL,
	"fee_local" numeric(14, 2) DEFAULT '0' NOT NULL,
	"discount_local" numeric(14, 2) DEFAULT '0' NOT NULL,
	"rate_snapshot_id" bigint,
	"terms" jsonb NOT NULL,
	"quote_expires_at" timestamp with time zone NOT NULL,
	"quote_signature" text NOT NULL,
	"asset" text,
	"pay_tx_hash" text,
	"qie_spent_wei" numeric(38, 0),
	"paid_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"settled_tx_hash" text,
	"settled_at" timestamp with time zone,
	"failure_reason" text,
	"batch_id" uuid,
	"agent_id" text,
	"drop_id" text,
	"pay_link_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_float" (
	"provider" text PRIMARY KEY NOT NULL,
	"balance_local" numeric(16, 2) NOT NULL,
	"currency" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"currency" text NOT NULL,
	"local_per_usd" numeric(18, 6) NOT NULL,
	"margin_bps" integer NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"address" text PRIMARY KEY NOT NULL,
	"qie_name" text,
	"is_paid_id" boolean DEFAULT false NOT NULL,
	"verified_until" timestamp with time zone,
	"identity_checked_at" timestamp with time zone,
	"referrer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"body_sha256" text NOT NULL,
	"request_id" text,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_events_unprocessed_idx" ON "chain_events" USING btree ("processed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_txs_purpose_ref_uidx" ON "chain_txs" USING btree ("purpose","ref_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_txs_signer_nonce_uidx" ON "chain_txs" USING btree ("signer","nonce");--> statement-breakpoint
CREATE UNIQUE INDEX "deliveries_request_id_uidx" ON "deliveries" USING btree ("provider","request_id");--> statement-breakpoint
CREATE INDEX "deliveries_order_idx" ON "deliveries" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_chain_order_id_uidx" ON "orders" USING btree ("escrow_address","chain_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_receipt_slug_uidx" ON "orders" USING btree ("receipt_slug");--> statement-breakpoint
CREATE INDEX "orders_payer_created_idx" ON "orders" USING btree ("payer","created_at");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX "orders_recipient_hash_idx" ON "orders" USING btree ("recipient_hash","created_at");--> statement-breakpoint
CREATE INDEX "rate_snapshots_currency_created_idx" ON "rate_snapshots" USING btree ("currency","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_body_uidx" ON "webhook_events" USING btree ("provider","body_sha256");