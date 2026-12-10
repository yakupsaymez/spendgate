ALTER TABLE "documents" DROP CONSTRAINT "documents_file_mime_known";--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "source" text DEFAULT 'LLM';--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "supplier_name" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "einvoice_profile" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "einvoice_type" text;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_mime_known" CHECK ("documents"."file_mime" IN ('application/pdf', 'image/png', 'image/jpeg', 'application/xml'));