import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type EnvelopeLedger, envelopeLedgerSchema } from "../contracts/desk";
import type { Db } from "../db/client";
import { budgetEnvelopes, documents, ledgerEntries, users } from "../db/schema";
import { canReverse } from "../domain/budget";
import { maskTaxIdOrNull } from "../domain/tax-id";

const reversal = alias(ledgerEntries, "reversal");

/**
 * FINANCE view of each envelope's ledger (L1–L4): postings with their documents and the reversals
 * written against them. Read-only; actors are reported by role, never by e-mail.
 */
export async function listEnvelopeLedgers(db: Db): Promise<EnvelopeLedger[]> {
  const postings = await db
    .select({
      envelopeId: ledgerEntries.envelopeId,
      documentId: ledgerEntries.documentId,
      netMinor: ledgerEntries.amountMinor,
      postedAt: ledgerEntries.createdAt,
      reversalId: reversal.id,
      invoiceNo: documents.invoiceNo,
      invoiceDate: documents.invoiceDate,
      supplierTaxId: documents.supplierTaxId,
      status: documents.status,
    })
    .from(ledgerEntries)
    .innerJoin(documents, eq(documents.id, ledgerEntries.documentId))
    .leftJoin(reversal, eq(reversal.reversesEntryId, ledgerEntries.id))
    .where(eq(ledgerEntries.kind, "POSTING"))
    .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.id));

  const reversals = await db
    .select({
      envelopeId: ledgerEntries.envelopeId,
      documentId: ledgerEntries.documentId,
      invoiceNo: documents.invoiceNo,
      amountMinor: ledgerEntries.amountMinor,
      reason: ledgerEntries.reason,
      actorRole: users.role,
      createdAt: ledgerEntries.createdAt,
    })
    .from(ledgerEntries)
    .innerJoin(documents, eq(documents.id, ledgerEntries.documentId))
    .leftJoin(users, eq(users.id, ledgerEntries.actorId))
    .where(eq(ledgerEntries.kind, "REVERSAL"))
    .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.id));

  const envelopes = await db
    .select({ id: budgetEnvelopes.id })
    .from(budgetEnvelopes)
    .orderBy(asc(budgetEnvelopes.period));

  return envelopes
    .map(({ id }) => ({
      envelopeId: id,
      postings: postings
        .filter((p) => p.envelopeId === id)
        .map(({ envelopeId: _, reversalId, supplierTaxId, ...p }) => ({
          ...p,
          // AC20.1: a FINANCE list too; the full TCKN stays in the document detail.
          supplierTaxId: maskTaxIdOrNull(supplierTaxId),
          reversible: reversalId === null && canReverse(p),
        })),
      reversals: reversals
        .filter((r) => r.envelopeId === id)
        .map(({ envelopeId: _, reason, ...r }) => ({ ...r, reason: reason ?? "" })),
    }))
    .filter((e) => e.postings.length > 0 || e.reversals.length > 0)
    .map((e) => envelopeLedgerSchema.parse(e));
}
