ALTER TABLE "document_lines" ALTER COLUMN "withholding_tenths" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_withholding_tenths_range" CHECK ("document_lines"."withholding_tenths" BETWEEN 0 AND 10);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_passed_payable_consistent" CHECK ("documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED') OR (
        "documents"."document_discount_minor" IS NOT NULL AND "documents"."withheld_vat_minor" IS NOT NULL
        AND "documents"."payable_minor" = "documents"."gross_minor" - "documents"."withheld_vat_minor"));