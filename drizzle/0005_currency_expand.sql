ALTER TABLE "budget_envelopes" ADD COLUMN "currency" text DEFAULT 'TRY';--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "currency" text DEFAULT 'TRY';--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "currency" text DEFAULT 'TRY';