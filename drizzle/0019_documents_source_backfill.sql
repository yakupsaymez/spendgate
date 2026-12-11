-- ADR-0003 backfill for ADR-0010 §12. Idempotent: only NULL rows are touched.
-- Every document before Slice 15 was read by the LLM path. The 0018 fast default already filled
-- legacy rows, so this matches 0 rows unless a writer stored an explicit NULL in between.
UPDATE "documents" SET "source" = 'LLM' WHERE "source" IS NULL;
