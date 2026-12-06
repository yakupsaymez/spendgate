ALTER TABLE "documents" ADD COLUMN "invoice_no_normalized" text;--> statement-breakpoint
-- Backfill pre-existing rows with the same rule as normalizeInvoiceNo (strip whitespace/hyphens, upper-case).
UPDATE "documents" SET "invoice_no_normalized" = upper(regexp_replace("invoice_no", '[[:space:]-]+', '', 'g')) WHERE "invoice_no" IS NOT NULL;--> statement-breakpoint
-- Live rows whose invoice number has no key characters now fail the schema: quarantine as PARSE_FAILED.
WITH "invalid" AS (
	UPDATE "documents" AS "d" SET "status" = 'QUARANTINED', "quarantine_reason" = 'PARSE_FAILED'
	FROM (SELECT "id", "status" FROM "documents"
		WHERE "status" IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') AND coalesce("invoice_no_normalized", '') = '') AS "o"
	WHERE "d"."id" = "o"."id"
	RETURNING "d"."id", "o"."status"
)
INSERT INTO "audit_events" ("document_id", "actor_id", "event", "before", "after")
SELECT "id", NULL, 'QUARANTINED',
	jsonb_build_object('status', "status", 'quarantineReason', NULL),
	jsonb_build_object('status', 'QUARANTINED', 'quarantineReason', 'PARSE_FAILED', 'cause', 'MIGRATION_0002')
FROM "invalid";--> statement-breakpoint
-- Pre-existing live duplicates (Slice 1 data): the oldest keeps the key, the rest are quarantined with an audit row.
WITH "ranked" AS (
	SELECT "id", "status", row_number() OVER (PARTITION BY "supplier_tax_id", "invoice_no_normalized" ORDER BY "created_at", "id") AS "rn"
	FROM "documents" WHERE "status" IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED')
), "demoted" AS (
	UPDATE "documents" AS "d" SET "status" = 'QUARANTINED', "quarantine_reason" = 'DUPLICATE_CONFLICT'
	FROM "ranked" AS "r" WHERE "d"."id" = "r"."id" AND "r"."rn" > 1
	RETURNING "d"."id", "r"."status"
)
INSERT INTO "audit_events" ("document_id", "actor_id", "event", "before", "after")
SELECT "id", NULL, 'QUARANTINED',
	jsonb_build_object('status', "status", 'quarantineReason', NULL),
	jsonb_build_object('status', 'QUARANTINED', 'quarantineReason', 'DUPLICATE_CONFLICT', 'cause', 'MIGRATION_0002')
FROM "demoted";--> statement-breakpoint
CREATE UNIQUE INDEX "documents_duplicate_key_idx" ON "documents" USING btree ("supplier_tax_id","invoice_no_normalized") WHERE "documents"."status" IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_live_key_valid" CHECK ("documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        "documents"."invoice_no_normalized" IS NOT NULL AND "documents"."invoice_no_normalized" <> ''
        AND "documents"."supplier_tax_id" ~ '^[0-9]{10,11}$'));