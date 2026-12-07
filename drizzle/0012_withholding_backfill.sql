-- ADR-0003 backfill for AC10.1/AC10.2. Idempotent: only NULL rows are touched.
-- Every document read before Slice 10 had no document discount and no withholding, so its payable
-- amount is its gross. Unparsed documents (gross NULL) stay NULL like their other amounts.
UPDATE "documents" SET "document_discount_minor" = 0 WHERE "document_discount_minor" IS NULL AND "gross_minor" IS NOT NULL;--> statement-breakpoint
UPDATE "documents" SET "withheld_vat_minor" = 0 WHERE "withheld_vat_minor" IS NULL AND "gross_minor" IS NOT NULL;--> statement-breakpoint
UPDATE "documents" SET "payable_minor" = "gross_minor" WHERE "payable_minor" IS NULL AND "gross_minor" IS NOT NULL;--> statement-breakpoint
-- The 0011 fast default already filled legacy lines, so this matches 0 rows.
UPDATE "document_lines" SET "withholding_tenths" = 0 WHERE "withholding_tenths" IS NULL;
