CREATE TYPE "public"."ledger_kind" AS ENUM('POSTING', 'REVERSAL');--> statement-breakpoint
CREATE TYPE "public"."outbox_kind" AS ENUM('APPROVAL_LINK');--> statement-breakpoint
CREATE TYPE "public"."release_reason" AS ENUM('APPROVED', 'REJECTED', 'EXPIRED');--> statement-breakpoint
ALTER TYPE "public"."audit_event" ADD VALUE 'SUBMITTED';--> statement-breakpoint
ALTER TYPE "public"."audit_event" ADD VALUE 'APPROVED';--> statement-breakpoint
ALTER TYPE "public"."audit_event" ADD VALUE 'REJECTED';--> statement-breakpoint
CREATE TABLE "approval_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"reservation_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "approval_tokens_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "approval_tokens_reservation_id_unique" UNIQUE("reservation_id")
);
--> statement-breakpoint
CREATE TABLE "budget_envelopes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"period" text NOT NULL,
	"limit_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_envelopes_period_format" CHECK ("budget_envelopes"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "budget_envelopes_limit_nonnegative" CHECK ("budget_envelopes"."limit_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"envelope_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"kind" "ledger_kind" NOT NULL,
	"reverses_entry_id" uuid,
	"actor_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_sign_matches_kind" CHECK (("ledger_entries"."kind" = 'POSTING' AND "ledger_entries"."amount_minor" >= 0 AND "ledger_entries"."reverses_entry_id" IS NULL)
        OR ("ledger_entries"."kind" = 'REVERSAL' AND "ledger_entries"."amount_minor" <= 0 AND "ledger_entries"."reverses_entry_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "outbox_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "outbox_kind" NOT NULL,
	"document_id" uuid NOT NULL,
	"recipient" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"envelope_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"release_reason" "release_reason",
	CONSTRAINT "reservations_amount_nonnegative" CHECK ("reservations"."amount_minor" >= 0),
	CONSTRAINT "reservations_release_consistent" CHECK (("reservations"."released_at" IS NULL) = ("reservations"."release_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "approval_tokens" ADD CONSTRAINT "approval_tokens_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_envelopes" ADD CONSTRAINT "budget_envelopes_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_envelope_id_budget_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."budget_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reverses_entry_id_ledger_entries_id_fk" FOREIGN KEY ("reverses_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD CONSTRAINT "outbox_messages_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_envelope_id_budget_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."budget_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_envelopes_department_period_idx" ON "budget_envelopes" USING btree ("department_id","period");--> statement-breakpoint
CREATE INDEX "ledger_entries_envelope_idx" ON "ledger_entries" USING btree ("envelope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_active_document_idx" ON "reservations" USING btree ("document_id") WHERE "reservations"."released_at" IS NULL;--> statement-breakpoint
CREATE INDEX "reservations_envelope_idx" ON "reservations" USING btree ("envelope_id");--> statement-breakpoint
CREATE TRIGGER "ledger_entries_append_only" BEFORE UPDATE OR DELETE ON "ledger_entries" FOR EACH ROW EXECUTE FUNCTION "public"."reject_append_only_mutation"();
