ALTER TABLE "documents" ADD CONSTRAINT "documents_passed_einvoice_ettn_present" CHECK ("documents"."source" <> 'EINVOICE_XML'
        OR "documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED', 'REJECTED', 'REVERSED')
        OR "documents"."ettn" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_xml_not_manually_corrected" CHECK ("documents"."source" <> 'EINVOICE_XML' OR "documents"."manually_corrected" = false);