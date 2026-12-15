import { and, asc, eq, isNull } from "drizzle-orm";
import type { Role } from "../contracts/auth";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema";
import { recordAdminEvent, userSnapshot } from "./admin-events";
import type { Tx } from "./document-store";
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
const EMAIL_UNIQUE = ["users_email_unique"];

type AdminUserRow = {
  id: string;
  email: string;
  role: Role;
  disabledAt: Date | null;
  createdAt: Date;
};
type Fail<E extends string> = { ok: false; error: E };

const lockUser = async (tx: Tx, id: string) =>
  (
    await tx
      .select({ email: users.email, role: users.role, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, id))
      .for("update")
  )[0];

export const listUsers = (db: Db) =>
  db.select(userColumns).from(users).orderBy(asc(users.role), asc(users.email));

/**
 * ADR-0012 §6: the account and its USER_CREATED event commit together. A unique violation aborts
 * the PostgreSQL transaction, so it is caught outside `db.transaction` (no event row is left).
 */
export async function createUser(
  db: Db,
  actorId: string,
  input: { email: string; role: Role; password: string },
) {
  const passwordHash = await hashPassword(input.password);
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email: input.email, role: input.role, passwordHash })
        .returning(userColumns);
      if (!user) throw new Error("user insert returned no row");
      await recordAdminEvent(tx, {
        actorId,
        subjectKind: "USER",
        subjectId: user.id,
        event: "USER_CREATED",
        before: null,
        after: userSnapshot(user),
      });
      return { ok: true as const, user };
    });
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
    // ADR-0012 §5: a password event carries no snapshot at all.
    await recordAdminEvent(tx, {
      actorId,
      subjectKind: "USER",
      subjectId: targetId,
      event: "USER_PASSWORD_RESET",
      before: null,
      after: null,
    });
    return { ok: true, endedOwnSession: targetId === actorId };
  });
}

type DisableError = "NOT_FOUND" | "USER_DISABLED" | "LAST_FINANCE_ADMIN";

/**
 * AC8.2/AC8.3: disable. Every active FINANCE row is locked first, in id order (no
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
    await recordAdminEvent(tx, {
      actorId,
      subjectKind: "USER",
      subjectId: targetId,
      event: "USER_DISABLED",
      before: userSnapshot(target),
      after: userSnapshot(user),
    });
    return { ok: true, user, endedOwnSession: targetId === actorId };
  });
}

/**
 * AC19.4 / ADR-0012 §7: a disabled account comes back only with a new password. The row lock
 * conflicts with `startSession`'s FOR SHARE re-read, so a login verified against the old hash
 * cannot open a session after this commits; any session row left over is deleted.
 */
export async function enableUser(
  db: Db,
  targetId: string,
  actorId: string,
  password: string,
): Promise<{ ok: true; user: AdminUserRow } | Fail<"NOT_FOUND" | "USER_ACTIVE">> {
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const target = await lockUser(tx, targetId);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.disabledAt === null) return { ok: false, error: "USER_ACTIVE" };
    const [user] = await tx
      .update(users)
      .set({ disabledAt: null, passwordHash })
      .where(eq(users.id, targetId))
      .returning(userColumns);
    if (!user) throw new Error("user update returned no row");
    await tx.delete(sessions).where(eq(sessions.userId, targetId));
    await recordAdminEvent(tx, {
      actorId,
      subjectKind: "USER",
      subjectId: targetId,
      event: "USER_ENABLED",
      before: userSnapshot(target),
      after: userSnapshot(user),
    });
    return { ok: true, user };
  });
}
