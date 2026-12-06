ALTER TABLE "budget_envelopes" ALTER COLUMN "currency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_entries" ALTER COLUMN "currency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ALTER COLUMN "currency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_envelopes" ADD CONSTRAINT "budget_envelopes_currency_try" CHECK ("budget_envelopes"."currency" = 'TRY');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_passed_currency_try" CHECK ("documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR "documents"."currency" = 'TRY');--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_currency_try" CHECK ("ledger_entries"."currency" = 'TRY');--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_currency_try" CHECK ("reservations"."currency" = 'TRY');