ALTER TYPE "public"."audit_event" ADD VALUE 'FILE_PURGE_MARKED';--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "file_purged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_purge_allowed" CHECK ("documents"."file_purged_at" IS NULL OR ("documents"."file_storage_key" IS NOT NULL AND ("documents"."status" = 'DISCARDED'
        OR ("documents"."status" = 'QUARANTINED' AND "documents"."quarantine_reason" = 'PARSE_FAILED'))));