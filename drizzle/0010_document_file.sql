ALTER TABLE "documents" ADD COLUMN "file_sha256" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "file_mime" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "file_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "file_storage_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_file_sha256_live_idx" ON "documents" USING btree ("file_sha256") WHERE "documents"."file_sha256" IS NOT NULL AND "documents"."status" IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_all_or_none" CHECK (num_nonnulls("documents"."file_sha256", "documents"."file_mime", "documents"."file_size_bytes", "documents"."file_storage_key") IN (0, 4));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_sha256_hex" CHECK ("documents"."file_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_mime_known" CHECK ("documents"."file_mime" IN ('application/pdf', 'image/png', 'image/jpeg'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_size_range" CHECK ("documents"."file_size_bytes" BETWEEN 1 AND 10485760);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_key_derived" CHECK ("documents"."file_storage_key" = substr("documents"."file_sha256", 1, 2) || '/' || "documents"."file_sha256");