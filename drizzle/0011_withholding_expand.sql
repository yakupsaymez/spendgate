ALTER TABLE "document_lines" ADD COLUMN "withholding_tenths" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "document_discount_minor" bigint;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "withheld_vat_minor" bigint;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "payable_minor" bigint;