CREATE TYPE "public"."signature_status" AS ENUM('NOT_CHECKED', 'VALID', 'INVALID', 'UNTRUSTED', 'MISSING');--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "signature_status" "signature_status" DEFAULT 'NOT_CHECKED' NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "signer_name" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "signer_id" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "signer_cert_serial" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "signature_trust" text;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_signature_xml_only" CHECK ("documents"."source" = 'EINVOICE_XML' OR "documents"."signature_status" = 'NOT_CHECKED');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_signature_reason_status" CHECK ("documents"."quarantine_reason"::text IS DISTINCT FROM 'SIGNATURE_INVALID'
        OR "documents"."signature_status" IN ('INVALID', 'UNTRUSTED', 'MISSING'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_signer_only_when_signed" CHECK ("documents"."signature_status" NOT IN ('NOT_CHECKED', 'MISSING')
        OR num_nonnulls("documents"."signer_name", "documents"."signer_id", "documents"."signer_cert_serial", "documents"."signature_trust") = 0);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_signature_trust_valid_only" CHECK (("documents"."signature_status" = 'VALID') = ("documents"."signature_trust" IS NOT NULL)
        AND ("documents"."signature_trust" IS NULL OR "documents"."signature_trust" IN ('PRODUCTION', 'TEST')));