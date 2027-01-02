import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import {
  type AdminEvent,
  type AdminEventRow,
  type adminEventPageSchema,
  adminEventRowSchema,
  type DepartmentSnapshot,
  type UserSnapshot,
} from "../contracts/admin";
import type { Role } from "../contracts/auth";
import type { Db } from "../db/client";
import { adminEvents, departments, users } from "../db/schema";
import type { Tx } from "./document-store";

const iso = (d: Date | null) => (d === null ? null : d.toISOString());

/** ADR-0012 §5: the user snapshot names its fields one by one, so no hash can slip in. */
export const userSnapshot = (u: {
  email: string;
  role: Role;
  disabledAt: Date | null;
}): UserSnapshot => ({ email: u.email, role: u.role, disabledAt: iso(u.disabledAt) });

export const departmentSnapshot = (d: {
  name: string;
  approverEmail: string;
  backupApproverEmail: string | null;
  archivedAt: Date | null;
}): DepartmentSnapshot => ({
  name: d.name,
  approverEmail: d.approverEmail,
  backupApproverEmail: d.backupApproverEmail,
  archivedAt: iso(d.archivedAt),
});

type Recorded =
  | { subjectKind: "USER"; before: UserSnapshot | null; after: UserSnapshot | null }
  | {
      subjectKind: "DEPARTMENT";
      before: DepartmentSnapshot | null;
      after: DepartmentSnapshot | null;
    };

/**
 * ADR-0012 §6: written inside the caller's transaction, so a failed insert rolls the action back.
 * `actorId` null is SYSTEM, which the database allows only for USER_CREATED (§1, §2).
 */
export async function recordAdminEvent(
  tx: Tx,
  e: Recorded & { actorId: string | null; subjectId: string; event: AdminEvent },
): Promise<void> {
  await tx.insert(adminEvents).values({
    actorId: e.actorId,
    subjectKind: e.subjectKind,
    subjectId: e.subjectId,
    event: e.event,
    before: e.before,
    after: e.after,
  });
}

type EventQuery = z.infer<typeof adminEventPageSchema>;

/**
 * AC19.6: newest first, offset pages; every row passes the contract before it leaves (§9). The count
 * and the page are read in one snapshot, so that they cannot disagree (#97).
 */
export async function listAdminEvents(db: Db, q: EventQuery) {
  return db.transaction((tx) => readAdminEvents(tx, q), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

async function readAdminEvents(tx: Tx, q: EventQuery) {
  const conditions: SQL[] = [];
  if (q.event) conditions.push(eq(adminEvents.event, q.event));
  if (q.subjectKind) conditions.push(eq(adminEvents.subjectKind, q.subjectKind));
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const actor = alias(users, "actor");
  const subjectUser = alias(users, "subject_user");
  const [total] = await tx.select({ n: count() }).from(adminEvents).where(where);
  const raw = await tx
    .select({
      id: adminEvents.id,
      createdAt: adminEvents.createdAt,
      actorEmail: actor.email,
      event: adminEvents.event,
      subjectKind: adminEvents.subjectKind,
      subjectId: adminEvents.subjectId,
      userLabel: subjectUser.email,
      departmentLabel: departments.name,
      before: adminEvents.before,
      after: adminEvents.after,
    })
    .from(adminEvents)
    .leftJoin(actor, eq(actor.id, adminEvents.actorId))
    .leftJoin(
      subjectUser,
      and(eq(adminEvents.subjectKind, "USER"), eq(subjectUser.id, adminEvents.subjectId)),
    )
    .leftJoin(
      departments,
      and(eq(adminEvents.subjectKind, "DEPARTMENT"), eq(departments.id, adminEvents.subjectId)),
    )
    .where(where)
    .orderBy(desc(adminEvents.createdAt), desc(adminEvents.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  const rows: AdminEventRow[] = raw.map((r) =>
    adminEventRowSchema.parse({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actorEmail: r.actorEmail,
      event: r.event,
      subjectKind: r.subjectKind,
      subjectId: r.subjectId,
      subjectLabel: r.subjectKind === "USER" ? r.userLabel : r.departmentLabel,
      before: r.before,
      after: r.after,
    }),
  );
  return { page: q.page, pageSize: q.pageSize, total: total?.n ?? 0, rows };
}
