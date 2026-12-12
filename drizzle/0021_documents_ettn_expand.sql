ALTER TABLE "documents" ADD COLUMN "ettn" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_ettn_live_idx" ON "documents" USING btree ("ettn") WHERE "documents"."status" IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_ettn_xml_only" CHECK ("documents"."source" = 'EINVOICE_XML' OR "documents"."ettn" IS NULL);