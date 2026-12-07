-- ADR-0003 backfill / ADR-0005: rows written before Slice 11 carry no token reference, so their
-- link can never be checked as live. They are closed unsent and their raw token is removed (R4).
-- Idempotent: a second run writes the same values.
UPDATE "outbox_messages" SET "attempt_count" = 0 WHERE "attempt_count" IS NULL;--> statement-breakpoint
UPDATE "outbox_messages"
SET "last_error" = 'LEGACY_PRE_V2',
    "next_attempt_at" = NULL,
    "body" = regexp_replace("body", '/approve/[A-Za-z0-9_-]+', '/approve/[redacted]', 'g')
WHERE "approval_token_id" IS NULL;
