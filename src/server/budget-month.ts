import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { budgetMonthSchema } from "../contracts/budget-read";
import type { Db } from "../db/client";
import { approvalTokens, departments, documents, reservations } from "../db/schema";
import { canSubmit, submitBlock } from "../domain/budget";
import { maskTaxIdOrNull } from "../domain/tax-id";
import { listEnvelopes } from "./budget-store";
import type { Tx } from "./document-store";

const listed = {
  documentId: documents.id,
  departmentId: documents.departmentId,
  fileName: documents.fileName,
  invoiceNo: documents.invoiceNo,
  supplierName: documents.supplierName,
  supplierTaxId: documents.supplierTaxId,
  invoiceDate: documents.invoiceDate,
};

const inMonth = (period: string) => sql`to_char(${documents.invoiceDate}, 'YYYY-MM') = ${period}`;

/** The month's held reservations; both approvers' links share one deadline (ADR-0008 §7). */
async function heldIn(tx: Tx, envelopeIds: string[]) {
  if (envelopeIds.length === 0) return [];
  return tx
    .selectDistinct({
      ...listed,
      envelopeId: reservations.envelopeId,
      amountMinor: reservations.amountMinor,
      submittedAt: reservations.submittedAt,
      expiresAt: approvalTokens.expiresAt,
    })
    .from(reservations)
    .innerJoin(documents, eq(documents.id, reservations.documentId))
    .innerJoin(approvalTokens, eq(approvalTokens.reservationId, reservations.id))
    .where(and(inArray(reservations.envelopeId, envelopeIds), isNull(reservations.releasedAt)))
    .orderBy(asc(reservations.submittedAt), asc(documents.id));
}

/** The month's documents whose status would allow SUBMIT, newest first. */
async function submittableIn(tx: Tx, period: string) {
  const rows = await tx
    .select({ ...listed, status: documents.status, amountMinor: documents.netMinor })
    .from(documents)
    .where(and(inArray(documents.status, ["EXTRACTED", "EXPIRED"]), inMonth(period)))
    .orderBy(desc(documents.createdAt), desc(documents.id));
  return rows.filter((d) => canSubmit(d) && d.amountMinor !== null);
}

const masked = <T extends { supplierTaxId: string | null }>(row: T) => ({
  ...row,
  supplierTaxId: maskTaxIdOrNull(row.supplierTaxId),
});

/**
 * FINANCE, read-only: one month per department (AC34.1, AC34.4). One snapshot, so the waiting
 * documents add up to the envelope's `reservedMinor` whatever is written meanwhile.
 */
export async function readBudgetMonth(db: Db, period: string) {
  const { all, envelopes, held, submittable } = await db.transaction(
    async (tx) => {
      const all = await tx.select().from(departments).orderBy(asc(departments.name));
      const envelopes = (await listEnvelopes(tx)).filter((e) => e.period === period);
      const held = await heldIn(
        tx,
        envelopes.map((e) => e.id),
      );
      const submittable = await submittableIn(tx, period);
      return { all, envelopes, held, submittable };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  return budgetMonthSchema.parse({
    period,
    departments: all.flatMap((department) => {
      const envelope = envelopes.find((e) => e.departmentId === department.id) ?? null;
      const departmentArchived = department.archivedAt !== null;
      if (departmentArchived && envelope === null) return [];
      return {
        departmentId: department.id,
        departmentName: department.name,
        departmentArchived,
        envelope,
        pending: held.filter((r) => r.envelopeId === envelope?.id).map(masked),
        unsubmittable: submittable
          .filter((d) => d.departmentId === department.id)
          .flatMap((d) => {
            const amountMinor = d.amountMinor as number;
            const block = submitBlock({ departmentArchived, envelope, amountMinor });
            return block === null ? [] : { ...masked(d), ...block };
          }),
      };
    }),
  });
}
