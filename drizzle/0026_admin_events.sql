CREATE TYPE "public"."admin_event" AS ENUM('USER_CREATED', 'USER_PASSWORD_RESET', 'USER_DISABLED', 'USER_ENABLED', 'DEPARTMENT_CREATED', 'DEPARTMENT_UPDATED', 'DEPARTMENT_ARCHIVED', 'DEPARTMENT_UNARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."admin_subject_kind" AS ENUM('USER', 'DEPARTMENT');--> statement-breakpoint
CREATE TABLE "admin_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_id" uuid,
	"subject_kind" "admin_subject_kind" NOT NULL,
	"subject_id" uuid NOT NULL,
	"event" "admin_event" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_events_actor_required" CHECK ("admin_events"."actor_id" IS NOT NULL OR "admin_events"."event" = 'USER_CREATED')
);
--> statement-breakpoint
ALTER TABLE "admin_events" ADD CONSTRAINT "admin_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_events_created_idx" ON "admin_events" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "admin_events_subject_idx" ON "admin_events" USING btree ("subject_id","id");--> statement-breakpoint
CREATE TRIGGER "admin_events_append_only" BEFORE UPDATE OR DELETE ON "admin_events" FOR EACH ROW EXECUTE FUNCTION "public"."reject_append_only_mutation"();