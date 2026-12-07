ALTER TABLE "budget_envelopes" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "budget_envelopes" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "budget_envelopes" ADD CONSTRAINT "budget_envelopes_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_envelopes" ADD CONSTRAINT "budget_envelopes_closed_paired" CHECK (("budget_envelopes"."closed_at" IS NULL) = ("budget_envelopes"."closed_by" IS NULL));