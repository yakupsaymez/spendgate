CREATE TYPE "public"."audit_event" AS ENUM('EXTRACTED', 'QUARANTINED', 'FIELD_CORRECTED', 'DISCARDED');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('UPLOADED', 'EXTRACTED', 'QUARANTINED', 'RESERVED', 'POSTED', 'REJECTED', 'EXPIRED', 'REVERSED', 'DISCARDED');--> statement-breakpoint
CREATE TYPE "public"."quarantine_reason" AS ENUM('PARSE_FAILED', 'UNSUPPORTED_CONTENT', 'ARITHMETIC_MISMATCH', 'DUPLICATE_CONFLICT');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"document_id" uuid NOT NULL,
	"actor_id" uuid,
	"event" "audit_event" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"quantity_milli" bigint NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"discount_minor" bigint NOT NULL,
	"vat_rate" integer NOT NULL,
	"net_minor_read" bigint NOT NULL,
	"vat_minor_read" bigint NOT NULL,
	"net_minor" bigint NOT NULL,
	"vat_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" "document_status" DEFAULT 'UPLOADED' NOT NULL,
	"quarantine_reason" "quarantine_reason",
	"department_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"file_name" text NOT NULL,
	"supplier_tax_id" text,
	"invoice_no" text,
	"invoice_date" date,
	"currency" text,
	"net_minor" bigint,
	"vat_minor" bigint,
	"gross_minor" bigint,
	"manually_corrected" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_extracted_fields_present" CHECK ("documents"."status" NOT IN ('EXTRACTED', 'RESERVED', 'EXPIRED', 'POSTED') OR (
        "documents"."supplier_tax_id" IS NOT NULL AND "documents"."invoice_no" IS NOT NULL AND "documents"."invoice_date" IS NOT NULL
        AND "documents"."currency" IS NOT NULL AND "documents"."net_minor" IS NOT NULL AND "documents"."vat_minor" IS NOT NULL
        AND "documents"."gross_minor" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_document_idx" ON "audit_events" USING btree ("document_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_lines_document_position_idx" ON "document_lines" USING btree ("document_id","position");--> statement-breakpoint
CREATE INDEX "documents_created_at_idx" ON "documents" USING btree ("created_at");--> statement-breakpoint
CREATE FUNCTION "public"."reject_append_only_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_events_append_only" BEFORE UPDATE OR DELETE ON "audit_events" FOR EACH ROW EXECUTE FUNCTION "public"."reject_append_only_mutation"();
