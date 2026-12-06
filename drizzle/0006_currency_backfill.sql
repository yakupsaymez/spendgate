-- ADR-0003 backfill: M1 says every stored amount is TRY. Idempotent: only NULL rows are touched.
UPDATE "budget_envelopes" SET "currency" = 'TRY' WHERE "currency" IS NULL;--> statement-breakpoint
UPDATE "reservations" SET "currency" = 'TRY' WHERE "currency" IS NULL;--> statement-breakpoint
-- ledger_entries is append-only: the 0005 fast default already filled legacy rows, so this matches 0 rows.
-- Any explicit NULL makes the append-only trigger abort the migration instead of mutating the ledger.
UPDATE "ledger_entries" SET "currency" = 'TRY' WHERE "currency" IS NULL;
