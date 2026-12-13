ALTER TABLE "approval_tokens" DROP CONSTRAINT "approval_tokens_reservation_id_unique";--> statement-breakpoint
ALTER TABLE "approval_tokens" ALTER COLUMN "approver_role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_tokens" ALTER COLUMN "approver_email" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "approval_tokens_usable_role_idx" ON "approval_tokens" USING btree ("reservation_id","approver_role") WHERE "approval_tokens"."consumed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_backup_differs" CHECK ("departments"."backup_approver_email" IS NULL OR lower("departments"."backup_approver_email" COLLATE "C") <> lower("departments"."approver_email" COLLATE "C"));--> statement-breakpoint
ALTER TABLE "approval_tokens" ADD CONSTRAINT "approval_tokens_role_known" CHECK ("approval_tokens"."approver_role" IN ('PRIMARY', 'BACKUP'));