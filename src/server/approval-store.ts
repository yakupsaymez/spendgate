import { and, eq, isNull } from "drizzle-orm";
import { listedTaxIdSchema } from "../contracts/desk";
import type { Db } from "../db/client";
import {
  approvalTokens,
  auditEvents,
  budgetEnvelopes,
  departments,
  documents,
  ledgerEntries,
  reservations,
} from "../db/schema";
import { decideApproval } from "../domain/budget";
import { maskTaxIdOrNull } from "../domain/tax-id";
import { loadApprovalLines, loadCorrections } from "./approval-view";
import { fileOf } from "./document-read";
import { hashToken } from "./session";
import { approverSignatureOf } from "./signature-view";
import { expireByToken, expireLocked, lockTokenRows } from "./sla-store";

/** Unlocked token lookup: finds the rows to lock; never used for a decision on its own. */
export async function findToken(db: Db, rawToken: string) {
  const [row] = await db
    .select({
      tokenId: approvalTokens.id,
      approverRole: approvalTokens.approverRole,
      consumedAt: approvalTokens.consumedAt,
      expiresAt: approvalTokens.expiresAt,
      reservationId: reservations.id,
      submittedAt: reservations.submittedAt,
      releasedAt: reservations.releasedAt,
      envelopeId: reservations.envelopeId,
      documentId: reservations.documentId,
    })
    .from(approvalTokens)
    .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
    .where(eq(approvalTokens.tokenHash, hashToken(rawToken)));
  return row;
}

/**
 * Q2 view for the approver; a token that can no longer decide reveals nothing (410). Opening a
 * link past its deadline expires the reservation (A3), committed before the 410.
 */
export async function readApproval(db: Db, rawToken: string, now: Date) {
  const t = await findToken(db, rawToken);
  if (!t) return "NOT_FOUND" as const;
  const [doc] = await db
    .select({
      d: documents,
      departmentName: departments.name,
      departmentArchivedAt: departments.archivedAt,
      period: budgetEnvelopes.period,
      gatePassedAt: auditEvents.createdAt,
    })
    .from(documents)
    .innerJoin(departments, eq(departments.id, documents.departmentId))
    .innerJoin(budgetEnvelopes, eq(budgetEnvelopes.id, t.envelopeId))
    // A document passes the gate once: fields are frozen from then on, so there is one such event.
    .leftJoin(
      auditEvents,
      and(eq(auditEvents.documentId, documents.id), eq(auditEvents.event, "EXTRACTED")),
    )
    .where(eq(documents.id, t.documentId));
  if (!doc) return "NOT_FOUND" as const;
  const state = { ...t, reservationActive: t.releasedAt === null, documentStatus: doc.d.status };
  const verdict = decideApproval(state, now);
  if (verdict === "EXPIRED") await expireByToken(db, t, now);
  if (verdict !== "OK") return "GONE" as const;
  const lines = await loadApprovalLines(db, t.documentId);
  const corrections = await loadCorrections(db, t.documentId);
  const { d } = doc;
  return {
    // Slice 9: the approver reads the file at /documents/:id/file?approval=<token> (AC9.5).
    documentId: d.id,
    file: fileOf(d),
    fileName: d.fileName,
    departmentName: doc.departmentName,
    departmentArchived: doc.departmentArchivedAt !== null,
    // AC20.1: the approver header and the e-Fatura text preview are drawn from this field.
    supplierTaxId: listedTaxIdSchema.parse({ supplierTaxId: maskTaxIdOrNull(d.supplierTaxId) })
      .supplierTaxId,
    invoiceNo: d.invoiceNo,
    invoiceDate: d.invoiceDate,
    netMinor: d.netMinor,
    vatMinor: d.vatMinor,
    grossMinor: d.grossMinor,
    documentDiscountMinor: d.documentDiscountMinor,
    withheldVatMinor: d.withheldVatMinor,
    payableMinor: d.payableMinor,
    manuallyCorrected: d.manuallyCorrected,
    // AC16.5: the approver sees the source and, for an e-Fatura, its scenario and type; AC16.3
    // draws the e-Fatura preview from these stored fields only (E6).
    source: d.source,
    einvoiceProfile: d.einvoiceProfile,
    einvoiceType: d.einvoiceType,
    supplierName: d.supplierName,
    ettn: d.ettn,
    // ADR-0016 §8: only a VALID document reaches the approver; no certificate serial here.
    signature: approverSignatureOf(d),
    // AC26.4 / ADR-0026 §4: whom this link was sent to, the budget month and the times so far. The
    // decision's time is in the decision's own answer: a decided link opens nothing (410).
    approverRole: t.approverRole,
    period: doc.period,
    submittedAt: t.submittedAt,
    gatePassedAt: doc.gatePassedAt,
    expiresAt: t.expiresAt,
    lines,
    corrections,
  };
}

type Decision = "APPROVE" | "REJECT";

/**
 * State table rows 12–13. Lock order: envelope → document → token; the guard is re-read under
 * the locks. A token past its deadline expires the reservation in this transaction (A3, row 14)
 * and the transaction commits before the 410.
 */
export async function decideToken(db: Db, rawToken: string, decision: Decision, now: Date) {
  const peek = await findToken(db, rawToken);
  if (!peek) return "NOT_FOUND" as const;
  return db.transaction(async (tx) => {
    const rows = await lockTokenRows(tx, peek);
    if (!rows) return "NOT_FOUND" as const;
    const { doc, tok, res } = rows;
    const verdict = decideApproval(rows.state, now);
    if (verdict === "EXPIRED") await expireLocked(tx, doc.id, res.id, now);
    if (verdict !== "OK") return "GONE" as const;

    const approved = decision === "APPROVE";
    const status = approved ? "POSTED" : "REJECTED";
    // ADR-0008 §7: the first decision uses up every token of the reservation, so the other
    // approver's link answers 410 (AC18.5). All of them are already locked.
    await tx
      .update(approvalTokens)
      .set({ consumedAt: now })
      .where(and(eq(approvalTokens.reservationId, res.id), isNull(approvalTokens.consumedAt)));
    await tx
      .update(reservations)
      .set({ releasedAt: now, releaseReason: approved ? "APPROVED" : "REJECTED" })
      .where(eq(reservations.id, res.id));
    if (approved) {
      // L2: POSTING is +net into the reservation's envelope; the approver has no user row.
      await tx.insert(ledgerEntries).values({
        envelopeId: res.envelopeId,
        documentId: doc.id,
        amountMinor: res.amountMinor,
        kind: "POSTING",
      });
    }
    // REJECTED leaves the live statuses, so the partial unique index frees the key (D2).
    await tx.update(documents).set({ status }).where(eq(documents.id, doc.id));
    await tx.insert(auditEvents).values({
      documentId: doc.id,
      actorId: null,
      event: approved ? "APPROVED" : "REJECTED",
      before: { status: doc.status },
      // ADR-0008 §7: the address the deciding link was sent to, and that link's role.
      after: { status, approver: tok.approverEmail, role: tok.approverRole },
    });
    // AC26.4: `now` is what `released_at` holds; the answer never reads the clock again.
    return { status, decidedAt: now } as const;
  });
}
