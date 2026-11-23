CREATE TABLE "beneficiaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"kind" text NOT NULL,
	"service_id" text NOT NULL,
	"meter_type" text,
	"recipient_enc" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"recipient_last4" text NOT NULL,
	"label" text NOT NULL,
	"holder_masked" text,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "beneficiaries_wallet_recipient_uidx" ON "beneficiaries" USING btree ("wallet","kind","recipient_hash");--> statement-breakpoint
CREATE INDEX "beneficiaries_wallet_idx" ON "beneficiaries" USING btree ("wallet","last_used_at");