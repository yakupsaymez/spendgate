import { asc, eq } from "drizzle-orm";
import type { AdminEvent } from "../contracts/admin";
import type { Db } from "../db/client";
import { departments } from "../db/schema";
import { departmentSnapshot, recordAdminEvent } from "./admin-events";
import type { Tx } from "./document-store";
import { isUniqueViolation } from "./duplicate-key";

const departmentColumns = {
  id: departments.id,
  name: departments.name,
  approverEmail: departments.approverEmail,
  backupApproverEmail: departments.backupApproverEmail,
  archivedAt: departments.archivedAt,
};
const DEPARTMENT_UNIQUE = ["departments_name_unique", "departments_name_ci_idx"];

type DepartmentInput = { name: string; approverEmail: string; backupApproverEmail: string | null };
type DepartmentRow = DepartmentInput & { id: string; archivedAt: Date | null };

export const listDepartments = (db: Db) =>
  db.select(departmentColumns).from(departments).orderBy(asc(departments.name));

// A unique violation aborts the PostgreSQL transaction, so callers catch it outside
// `db.transaction`; the rolled-back transaction leaves no event row (ADR-0012 §6).
const duplicateName = (err: unknown) => {
  if (isUniqueViolation(err, DEPARTMENT_UNIQUE))
    return { ok: false as const, error: "DEPARTMENT_ALREADY_EXISTS" as const };
  throw err;
};

const record = (
  tx: Tx,
  actorId: string,
  event: AdminEvent,
  before: DepartmentRow | null,
  after: DepartmentRow,
) =>
  recordAdminEvent(tx, {
    actorId,
    subjectKind: "DEPARTMENT",
    subjectId: after.id,
    event,
    before: before && departmentSnapshot(before),
    after: departmentSnapshot(after),
  });

export async function createDepartment(db: Db, actorId: string, input: DepartmentInput) {
  try {
    return await db.transaction(async (tx) => {
      const [department] = await tx.insert(departments).values(input).returning(departmentColumns);
      if (!department) throw new Error("department insert returned no row");
      await record(tx, actorId, "DEPARTMENT_CREATED", null, department);
      return { ok: true as const, department };
    });
  } catch (err) {
    return duplicateName(err);
  }
}

const lockDepartmentRow = async (tx: Tx, id: string) =>
  (
    await tx.select(departmentColumns).from(departments).where(eq(departments.id, id)).for("update")
  )[0];

/** ADR-0024 §3: exact comparison; nothing is normalized here. */
const sameValues = (row: DepartmentInput, expected: DepartmentInput) =>
  row.name === expected.name &&
  row.approverEmail === expected.approverEmail &&
  row.backupApproverEmail === expected.backupApproverEmail;

/**
 * Name and approvers of an active department; an archived one is frozen (AC8.4). A PUT whose
 * `expected` no longer matches the locked row is refused (AC37.1). Every accepted PUT is recorded
 * as DEPARTMENT_UPDATED, also one that changes nothing, and also one whose body leaves out
 * `backupApproverEmail` and so clears the backup (#94, ADR-0012 §3–§4).
 */
export async function updateDepartment(
  db: Db,
  id: string,
  actorId: string,
  { expected, ...input }: DepartmentInput & { expected: DepartmentInput },
) {
  try {
    return await db.transaction(async (tx) => {
      const row = await lockDepartmentRow(tx, id);
      if (!row) return { ok: false as const, error: "NOT_FOUND" as const };
      if (row.archivedAt !== null)
        return { ok: false as const, error: "DEPARTMENT_ARCHIVED" as const };
      if (!sameValues(row, expected))
        return { ok: false as const, error: "DEPARTMENT_CHANGED" as const };
      const [department] = await tx
        .update(departments)
        .set(input)
        .where(eq(departments.id, id))
        .returning(departmentColumns);
      if (!department) throw new Error("department update returned no row");
      await record(tx, actorId, "DEPARTMENT_UPDATED", row, department);
      return { ok: true as const, department };
    });
  } catch (err) {
    return duplicateName(err);
  }
}

/**
 * Archive (AC8.4) and restore (AC19.5) flip only `archived_at`; history rows are never touched.
 * The UPDATE lock waits for writers holding the department FOR SHARE.
 */
function setArchived(db: Db, id: string, actorId: string, archive: boolean) {
  return db.transaction(async (tx) => {
    const row = await lockDepartmentRow(tx, id);
    if (!row) return { ok: false as const, error: "NOT_FOUND" as const };
    if (archive && row.archivedAt !== null)
      return { ok: false as const, error: "DEPARTMENT_ARCHIVED" as const };
    if (!archive && row.archivedAt === null)
      return { ok: false as const, error: "DEPARTMENT_ACTIVE" as const };
    const [department] = await tx
      .update(departments)
      .set({ archivedAt: archive ? new Date() : null })
      .where(eq(departments.id, id))
      .returning(departmentColumns);
    if (!department) throw new Error("department update returned no row");
    await record(
      tx,
      actorId,
      archive ? "DEPARTMENT_ARCHIVED" : "DEPARTMENT_UNARCHIVED",
      row,
      department,
    );
    return { ok: true as const, department };
  });
}

export const archiveDepartment = (db: Db, id: string, actorId: string) =>
  setArchived(db, id, actorId, true);

export const unarchiveDepartment = (db: Db, id: string, actorId: string) =>
  setArchived(db, id, actorId, false);
