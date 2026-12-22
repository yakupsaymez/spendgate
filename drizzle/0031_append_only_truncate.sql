-- AC23C.1 (#99): the 0001/0003/0026 triggers are row-level and never fire on TRUNCATE. These
-- statement-level triggers reuse the same function; they also fire when TRUNCATE ... CASCADE on a
-- parent table reaches these tables, and on empty tables. The names must not start with
-- "<table>_append_only": the backup looks for that text in the dump's table of contents
-- (src/db/backup-snapshot.ts), and a longer name would hide a missing row-level trigger.
CREATE TRIGGER "ledger_entries_no_truncate" BEFORE TRUNCATE ON "ledger_entries" FOR EACH STATEMENT EXECUTE FUNCTION "public"."reject_append_only_mutation"();--> statement-breakpoint
CREATE TRIGGER "audit_events_no_truncate" BEFORE TRUNCATE ON "audit_events" FOR EACH STATEMENT EXECUTE FUNCTION "public"."reject_append_only_mutation"();--> statement-breakpoint
CREATE TRIGGER "admin_events_no_truncate" BEFORE TRUNCATE ON "admin_events" FOR EACH STATEMENT EXECUTE FUNCTION "public"."reject_append_only_mutation"();
