import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { departments } from "../db/schema";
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
