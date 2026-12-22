import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { ADMIN_EVENTS, ADMIN_SUBJECT_KINDS } from "../contracts/admin";
import { ROLES } from "../contracts/auth";

/** Identity tables (users, sessions, departments); re-exported by `schema.ts`. */
export const userRole = pgEnum("user_role", ROLES);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // ADR-0004 §4: users are never deleted; NULL = active. Disabling drops every session.
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
});

export const sessions = pgTable("sessions", {
  // SHA-256 hex of the random session token; the raw token only lives in the cookie.
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    approverEmail: text("approver_email").notNull(),
    // ADR-0008 §7: optional second approver; the first decision of either one wins.
    backupApproverEmail: text("backup_approver_email"),
    // NULL = active. Archived: no new upload, submission or envelope; history stays readable.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  // Case-insensitive name key; COLLATE "C" folds ASCII only, whatever the database locale (#9).
  (t) => [
    uniqueIndex("departments_name_ci_idx").on(sql`lower(${t.name} COLLATE "C")`),
    // AC18.8: the backup is a second person, never the approver again (case-insensitive).
    check(
      "departments_backup_differs",
      sql`${t.backupApproverEmail} IS NULL OR lower(${t.backupApproverEmail} COLLATE "C") <> lower(${t.approverEmail} COLLATE "C")`,
    ),
  ],
);

export const adminEvent = pgEnum("admin_event", ADMIN_EVENTS);
export const adminSubjectKind = pgEnum("admin_subject_kind", ADMIN_SUBJECT_KINDS);

/**
 * ADR-0012 §1: append-only trail of user and department administration (the triggers
 * `admin_events_append_only` and `admin_events_no_truncate` reject UPDATE/DELETE and TRUNCATE).
 * `before`/`after` hold only the snapshot shapes of `src/contracts/admin.ts`, never password
 * material (§5).
 */
export const adminEvents = pgTable(
  "admin_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    // NULL = SYSTEM: only the production seed's first FINANCE account (§2).
    actorId: uuid("actor_id").references(() => users.id),
    subjectKind: adminSubjectKind("subject_kind").notNull(),
    // No foreign key: the subject is a user or a department.
    subjectId: uuid("subject_id").notNull(),
    event: adminEvent("event").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_events_created_idx").on(t.createdAt, t.id),
    index("admin_events_subject_idx").on(t.subjectId, t.id),
    check(
      "admin_events_actor_required",
      sql`${t.actorId} IS NOT NULL OR ${t.event} = 'USER_CREATED'`,
    ),
  ],
);

export const minor = (name: string) => bigint(name, { mode: "number" });
