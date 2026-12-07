ALTER TABLE "outbox_messages" ADD COLUMN "approval_token_id" uuid;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD COLUMN "attempt_count" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD COLUMN "next_attempt_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD CONSTRAINT "outbox_messages_approval_token_id_approval_tokens_id_fk" FOREIGN KEY ("approval_token_id") REFERENCES "public"."approval_tokens"("id") ON DELETE no action ON UPDATE no action;