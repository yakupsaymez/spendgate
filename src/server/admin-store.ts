import { and, asc, eq, isNull } from "drizzle-orm";
import type { Role } from "../contracts/auth";
import type { Db } from "../db/client";
import { departments, sessions, users } from "../db/schema";
import { isUniqueViolation } from "./duplicate-key";
import { hashPassword } from "./password";

/** The only user columns that ever leave the server: no password material (AC8.1). */
const userColumns = {
  id: users.id,
  email: users.email,
  role: users.role,
  disabledAt: users.disabledAt,
  createdAt: users.createdAt,
};
const departmentColumns = {
  id: departments.id,
  name: departments.name,
  approverEmail: departments.approverEmail,
  backupApproverEmail: departments.backupApproverEmail,
  archivedAt: departments.archivedAt,
};
const EMAIL_UNIQUE = ["users_email_unique"];
const DEPARTMENT_UNIQUE = ["departments_name_unique", "departments_name_ci_idx"];

type AdminUserRow = {
  id: string;
  email: string;
  role: Role;
  disabledAt: Date | null;
  createdAt: Date;
};
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Fail<E extends string> = { ok: false; error: E };

const lockUser = async (tx: Tx, id: string) =>
  (
    await tx
      .select({ role: users.role, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, id))
      .for("update")
  )[0];

export const listUsers = (db: Db) =>
  db.select(userColumns).from(users).orderBy(asc(users.role), asc(users.email));

export async function createUser(db: Db, input: { email: string; role: Role; password: string }) {
  const passwordHash = await hashPassword(input.password);
  try {
    const [user] = await db
      .insert(users)
      .values({ email: input.email, role: input.role, passwordHash })
      .returning(userColumns);
    if (!user) throw new Error("user insert returned no row");
    return { ok: true as const, user };
  } catch (err) {
    if (isUniqueViolation(err, EMAIL_UNIQUE))
      return { ok: false as const, error: "EMAIL_ALREADY_EXISTS" as const };
    throw err;
  }
}

/** AC8.5: the new hash and the end of every session of the account commit together. */
export async function resetPassword(
  db: Db,
  targetId: string,
  actorId: string,
  password: string,
): Promise<{ ok: true; endedOwnSession: boolean } | Fail<"NOT_FOUND" | "USER_DISABLED">> {
  // scrypt runs before the transaction, so no lock is held while it works.
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const target = await lockUser(tx, targetId);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.disabledAt !== null) return { ok: false, error: "USER_DISABLED" };
    await tx.update(users).set({ passwordHash }).where(eq(users.id, targetId));
    await tx.delete(sessions).where(eq(sessions.userId, targetId));
    return { ok: true, endedOwnSession: targetId === actorId };
  });
}

type DisableError = "NOT_FOUND" | "USER_DISABLED" | "LAST_FINANCE_ADMIN";

/**
 * AC8.2/AC8.3: one-way disable. Every active FINANCE row is locked first, in id order (no
 * deadlock); a concurrent disable waits, and on wake-up PostgreSQL re-checks `disabled_at IS
 * NULL`, so the row the winner disabled drops out of the loser's set. Roles never change, so this
 * is the only path that lowers the number of active FINANCE accounts.
 */
export function disableUser(
  db: Db,
  targetId: string,
  actorId: string,
): Promise<{ ok: true; user: AdminUserRow; endedOwnSession: boolean } | Fail<DisableError>> {
  return db.transaction(async (tx) => {
    const finance = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "FINANCE"), isNull(users.disabledAt)))
      .orderBy(asc(users.id))
      .for("update");
    const target = await lockUser(tx, targetId);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.disabledAt !== null) return { ok: false, error: "USER_DISABLED" };
    const others = finance.filter((f) => f.id !== targetId).length;
    if (target.role === "FINANCE" && others === 0)
      return { ok: false, error: "LAST_FINANCE_ADMIN" };
    const [user] = await tx
      .update(users)
      .set({ disabledAt: new Date() })
      .where(eq(users.id, targetId))
      .returning(userColumns);
    if (!user) throw new Error("user update returned no row");
    await tx.delete(sessions).where(eq(sessions.userId, targetId));
    return { ok: true, user, endedOwnSession: targetId === actorId };
  });
}

type DepartmentInput = { name: string; approverEmail: string; backupApproverEmail: string | null };

export const listDepartments = (db: Db) =>
  db.select(departmentColumns).from(departments).orderBy(asc(departments.name));

const duplicateName = (err: unknown) => {
  if (isUniqueViolation(err, DEPARTMENT_UNIQUE))
    return { ok: false as const, error: "DEPARTMENT_ALREADY_EXISTS" as const };
  throw err;
};

export async function createDepartment(db: Db, input: DepartmentInput) {
  try {
    const [department] = await db.insert(departments).values(input).returning(departmentColumns);
    if (!department) throw new Error("department insert returned no row");
    return { ok: true as const, department };
  } catch (err) {
    return duplicateName(err);
  }
}

const lockDepartmentRow = async (tx: Tx, id: string) =>
  (
    await tx
      .select({ archivedAt: departments.archivedAt })
      .from(departments)
      .where(eq(departments.id, id))
      .for("update")
  )[0];

/** Name and approver of an active department; an archived one is frozen (AC8.4). */
export async function updateDepartment(db: Db, id: string, input: DepartmentInput) {
  try {
    return await db.transaction(async (tx) => {
      const row = await lockDepartmentRow(tx, id);
      if (!row) return { ok: false as const, error: "NOT_FOUND" as const };
      if (row.archivedAt !== null)
        return { ok: false as const, error: "DEPARTMENT_ARCHIVED" as const };
      const [department] = await tx
        .update(departments)
        .set(input)
        .where(eq(departments.id, id))
        .returning(departmentColumns);
      if (!department) throw new Error("department update returned no row");
      return { ok: true as const, department };
    });
  } catch (err) {
    return duplicateName(err);
  }
}

/** One-way archive; the UPDATE lock waits for writers holding the department FOR SHARE. */
export function archiveDepartment(db: Db, id: string) {
  return db.transaction(async (tx) => {
    const row = await lockDepartmentRow(tx, id);
    if (!row) return { ok: false as const, error: "NOT_FOUND" as const };
    if (row.archivedAt !== null)
      return { ok: false as const, error: "DEPARTMENT_ARCHIVED" as const };
    const [department] = await tx
      .update(departments)
      .set({ archivedAt: new Date() })
      .where(eq(departments.id, id))
      .returning(departmentColumns);
    if (!department) throw new Error("department update returned no row");
    return { ok: true as const, department };
  });
}
