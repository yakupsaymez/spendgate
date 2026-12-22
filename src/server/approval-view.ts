import { and, asc, eq, inArray } from "drizzle-orm";
import { listedTaxIdSchema } from "../contracts/desk";
import type { Db } from "../db/client";
import { auditEvents, departments, documentLines, users } from "../db/schema";
import { maskTaxId } from "../domain/tax-id";

/** "{field, value}" payload that `correctDocument` writes on every FIELD_CORRECTED row. */
const fieldValue = (payload: unknown): { field: string | null; value: unknown } => {
  const p = (payload ?? {}) as { field?: unknown; value?: unknown };
  return { field: typeof p.field === "string" ? p.field : null, value: p.value ?? null };
};

/** AC20.1: a corrected tax id reaches the link holder masked, like every other approver field. */
function approverValue(field: string, value: unknown): unknown {
  if (field !== "supplierTaxId" || typeof value !== "string") return value;
  return listedTaxIdSchema.parse({ supplierTaxId: maskTaxId(value) }).supplierTaxId;
}

/** AC23D.1: today's names of the audited department ids, so the link holder never sees an id. */
async function departmentNames(db: Db, values: readonly unknown[]) {
  const ids = [...new Set(values.filter((v) => typeof v === "string"))];
  const rows =
    ids.length === 0
      ? []
      : await db
          .select({
            id: departments.id,
            name: departments.name,
            archivedAt: departments.archivedAt,
          })
          .from(departments)
          .where(inArray(departments.id, ids));
  const byId = new Map<unknown, { name: string; archived: boolean }>(
    rows.map((d) => [d.id, { name: d.name, archived: d.archivedAt !== null }]),
  );
  return (id: unknown) => byId.get(id) ?? null;
}

/**
 * Q2 read-model for the account-less APPROVER. Lines carry the domain-computed net/VAT (M4), not
 * the extractor's reading. Corrections expose the actor's role only: a staff email must never reach
 * the holder of a link.
 */
export async function loadApprovalLines(db: Db, documentId: string) {
  return db
    .select({
      description: documentLines.description,
      quantityMilli: documentLines.quantityMilli,
      unitPriceMinor: documentLines.unitPriceMinor,
      discountMinor: documentLines.discountMinor,
      vatRate: documentLines.vatRate,
      withholdingTenths: documentLines.withholdingTenths,
      netMinor: documentLines.netMinor,
      vatMinor: documentLines.vatMinor,
    })
    .from(documentLines)
    .where(eq(documentLines.documentId, documentId))
    .orderBy(asc(documentLines.position));
}

/** Q1: field-level history (old/new value, actor role, time) of one document's corrections. */
export async function loadCorrections(db: Db, documentId: string) {
  const rows = await db
    .select({
      id: auditEvents.id,
      before: auditEvents.before,
      after: auditEvents.after,
      actorRole: users.role,
      at: auditEvents.createdAt,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(and(eq(auditEvents.documentId, documentId), eq(auditEvents.event, "FIELD_CORRECTED")))
    .orderBy(asc(auditEvents.id));
  const changes = rows.map((r) => {
    const before = fieldValue(r.before);
    const after = fieldValue(r.after);
    const field = before.field ?? after.field ?? "";
    return { row: r, field, before: before.value, after: after.value };
  });
  const departmentOf = await departmentNames(
    db,
    changes.filter((c) => c.field === "departmentId").flatMap((c) => [c.before, c.after]),
  );
  return changes.map(({ row, field, before, after }) => {
    const moved = field === "departmentId";
    return {
      id: row.id,
      field,
      before: moved ? null : approverValue(field, before),
      after: moved ? null : approverValue(field, after),
      department: moved ? { before: departmentOf(before), after: departmentOf(after) } : null,
      actorRole: row.actorRole,
      at: row.at,
    };
  });
}
