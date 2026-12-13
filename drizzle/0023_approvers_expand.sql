ALTER TYPE "public"."audit_event" ADD VALUE 'APPROVAL_RESENT';--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "backup_approver_email" text;--> statement-breakpoint
ALTER TABLE "approval_tokens" ADD COLUMN "approver_role" text DEFAULT 'PRIMARY';--> statement-breakpoint
ALTER TABLE "approval_tokens" ADD COLUMN "approver_email" text;