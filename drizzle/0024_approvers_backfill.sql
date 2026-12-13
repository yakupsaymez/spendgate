-- ADR-0003 backfill / ADR-0011 §8: every token written before Slice 18 belongs to the
-- department's only approver. Its address is the recipient of the latest outbox row bound to the
-- token; an empty recipient (budget-store wrote `?? ""`) counts as missing, and then the
-- department's address at migration time is used. That fallback is an approximation: the address
-- may have changed since the link was sent. Idempotent: only NULL columns are written.
UPDATE "approval_tokens" SET "approver_role" = 'PRIMARY' WHERE "approver_role" IS NULL;--> statement-breakpoint
UPDATE "approval_tokens" AS t
SET "approver_email" = COALESCE(
  (
    SELECT NULLIF(btrim(o."recipient"), '')
    FROM "outbox_messages" AS o
    WHERE o."approval_token_id" = t."id"
    ORDER BY o."created_at" DESC, o."id" DESC
    LIMIT 1
  ),
  (
    SELECT d."approver_email"
    FROM "reservations" AS r
    JOIN "documents" AS doc ON doc."id" = r."document_id"
    JOIN "departments" AS d ON d."id" = doc."department_id"
    WHERE r."id" = t."reservation_id"
  )
)
WHERE t."approver_email" IS NULL;
