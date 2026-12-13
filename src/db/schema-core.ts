import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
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

export const minor = (name: string) => bigint(name, { mode: "number" });
