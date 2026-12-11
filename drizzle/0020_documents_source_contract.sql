ALTER TABLE "documents" ALTER COLUMN "source" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "source" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_source_known" CHECK ("documents"."source" IN ('LLM', 'EINVOICE_XML'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_xml_source_has_xml_file" CHECK ("documents"."source" <> 'EINVOICE_XML' OR "documents"."file_mime" = 'application/xml');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_xml_file_has_xml_source" CHECK ("documents"."file_mime" IS DISTINCT FROM 'application/xml' OR "documents"."source" = 'EINVOICE_XML');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_passed_einvoice_header_present" CHECK ("documents"."source" <> 'EINVOICE_XML'
        OR "documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR ("documents"."einvoice_profile" IS NOT NULL AND "documents"."einvoice_type" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_einvoice_codes_bounded" CHECK ("documents"."einvoice_profile" ~ '^[A-Z0-9_]{1,64}$' AND "documents"."einvoice_type" ~ '^[A-Z0-9_]{1,64}$');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_supplier_name_bounded" CHECK (char_length("documents"."supplier_name") <= 256);