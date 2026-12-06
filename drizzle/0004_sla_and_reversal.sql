ALTER TYPE "public"."audit_event" ADD VALUE 'EXPIRED';--> statement-breakpoint
ALTER TYPE "public"."audit_event" ADD VALUE 'REVERSED';--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_reverses_entry_idx" ON "ledger_entries" USING btree ("reverses_entry_id");