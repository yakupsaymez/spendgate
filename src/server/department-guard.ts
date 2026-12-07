import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { departments } from "../db/schema";

type Querier = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DepartmentVerdict = "OK" | "UNKNOWN_DEPARTMENT" | "DEPARTMENT_ARCHIVED";

/**
 * AC8.4: may new money flow into this department? The row is read FOR SHARE; inside a transaction
 * that lock conflicts with the archive UPDATE, so an archive and a write into the department are
 * serialized. Canonical lock order everywhere: departments → budget_envelopes → documents.
 */
export async function lockDepartment(q: Querier, id: string): Promise<DepartmentVerdict> {
  // Outside a transaction the share lock only lives for this statement: a plain pre-check.
  const [row] = await q
    .select({ archivedAt: departments.archivedAt })
    .from(departments)
    .where(eq(departments.id, id))
    .for("share");
  if (!row) return "UNKNOWN_DEPARTMENT";
  return row.archivedAt === null ? "OK" : "DEPARTMENT_ARCHIVED";
}
