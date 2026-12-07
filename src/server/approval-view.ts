import { and, asc, desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { auditEvents, departments, documentLines, outboxMessages, users } from "../db/schema";
import type { Tx } from "./document-store";

/** "{field, value}" payload that `correctDocument` writes on every FIELD_CORRECTED row. */
const fieldValue = (payload: unknown): { field: string | null; value: unknown } => {
  const p = (payload ?? {}) as { field?: unknown; value?: unknown };
  return { field: typeof p.field === "string" ? p.field : null, value: p.value ?? null };
};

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
  return rows.map((r) => {
    const before = fieldValue(r.before);
    return {
      id: r.id,
      field: before.field ?? fieldValue(r.after).field ?? "",
      before: before.value,
      after: fieldValue(r.after).value,
      actorRole: r.actorRole,
      at: r.at,
    };
  });
}

/**
 * Who decided: the recipient of the document's latest approval link, not the department's current
 * approver (the address may have changed since, AC8.4). Rows written without an outbox message
 * (direct fixtures) fall back to the department's approver.
 */
export async function approverOf(tx: Tx, documentId: string, departmentId: string) {
  const [sent] = await tx
    .select({ recipient: outboxMessages.recipient })
    .from(outboxMessages)
    .where(and(eq(outboxMessages.documentId, documentId), eq(outboxMessages.kind, "APPROVAL_LINK")))
    .orderBy(desc(outboxMessages.createdAt), desc(outboxMessages.id))
    .limit(1);
  if (sent) return sent.recipient;
  const [dept] = await tx
    .select({ approverEmail: departments.approverEmail })
    .from(departments)
    .where(eq(departments.id, departmentId));
  return dept?.approverEmail ?? null;
}
