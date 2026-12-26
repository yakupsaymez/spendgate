import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { CURRENCY } from "../contracts/budget";
import { type DeskRow, deskRowSchema } from "../contracts/desk";
import { LIVE_STATUSES } from "../contracts/documents";
import type { Db } from "../db/client";
import { approvalTokens, departments, documentLines, documents, reservations } from "../db/schema";
import { periodOf, precheck, precheckApplies } from "../domain/budget";
import { arithmeticChecks } from "../domain/document";
import { maskTaxIdOrNull } from "../domain/tax-id";
import { listEnvelopes } from "./budget-store";
import { closings, onDesk } from "./desk-closing";
import { deliveryFailures, resendTargets } from "./desk-delivery";
import { registeredDocuments } from "./desk-registered";
import { amountsOf, lineFieldsOf } from "./document-read";

type DocRow = typeof documents.$inferSelect;
type LineRow = typeof documentLines.$inferSelect;

const withDepartment = (db: Db) =>
  db
    .select({
      d: documents,
      departmentName: departments.name,
      departmentArchivedAt: departments.archivedAt,
    })
    .from(documents)
    .innerJoin(departments, eq(departments.id, documents.departmentId));

const deskDocuments = (db: Db, now: Date) =>
  withDepartment(db).where(onDesk(db, now)).orderBy(desc(documents.createdAt), desc(documents.id));

async function linesByDocument(db: Db, ids: string[]) {
  const map = new Map<string, LineRow[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select()
    .from(documentLines)
    .where(inArray(documentLines.documentId, ids))
    .orderBy(asc(documentLines.documentId), asc(documentLines.position));
  for (const l of rows) map.set(l.documentId, [...(map.get(l.documentId) ?? []), l]);
  return map;
}

/** A1: the deadline of the document's one active reservation (partial unique index). */
async function deadlines(db: Db, ids: string[]) {
  if (ids.length === 0) return new Map<string, Date>();
  const rows = await db
    .select({ documentId: reservations.documentId, expiresAt: approvalTokens.expiresAt })
    .from(reservations)
    .innerJoin(approvalTokens, eq(approvalTokens.reservationId, reservations.id))
    .where(and(inArray(reservations.documentId, ids), isNull(reservations.releasedAt)));
  return new Map(rows.map((r) => [r.documentId, r.expiresAt]));
}

const keyOf = (taxId: string, normalized: string) => `${taxId}\u0000${normalized}`;

/** D2: the live holder of each DUPLICATE_CONFLICT document's key, straight from the database. */
async function duplicateHolders(db: Db, docs: DocRow[]) {
  const wanted = docs.filter(
    (d) =>
      d.quarantineReason === "DUPLICATE_CONFLICT" &&
      d.supplierTaxId !== null &&
      d.invoiceNoNormalized !== null,
  );
  const map = new Map<string, { id: string; invoiceDate: string | null }>();
  if (wanted.length === 0) return map;
  const holders = await db
    .select({
      id: documents.id,
      invoiceDate: documents.invoiceDate,
      supplierTaxId: documents.supplierTaxId,
      key: sql<string>`${documents.invoiceNoNormalized} COLLATE "C"`,
    })
    .from(documents)
    .where(
      and(
        inArray(documents.status, LIVE_STATUSES),
        inArray(documents.supplierTaxId, [...new Set(wanted.map((d) => d.supplierTaxId ?? ""))]),
        inArray(sql`${documents.invoiceNoNormalized} COLLATE "C"`, [
          ...new Set(wanted.map((d) => d.invoiceNoNormalized ?? "")),
        ]),
      ),
    );
  const byKey = new Map(holders.map((h) => [keyOf(h.supplierTaxId ?? "", h.key), h]));
  for (const d of wanted) {
    const h = byKey.get(keyOf(d.supplierTaxId ?? "", d.invoiceNoNormalized ?? ""));
    if (h && h.id !== d.id) map.set(d.id, { id: h.id, invoiceDate: h.invoiceDate });
  }
  return map;
}

/** M3 via the domain's own report, from the stored read and computed values (one source, §8d). */
function gateOf(d: DocRow, lines: LineRow[]) {
  if (d.netMinor === null || d.vatMinor === null || d.grossMinor === null || lines.length === 0) {
    return { failingCheck: null, failingCount: 0, checkCount: 0 };
  }
  const checks = arithmeticChecks(
    {
      currency: CURRENCY,
      ...amountsOf(d, d.grossMinor),
      netMinor: d.netMinor,
      vatMinor: d.vatMinor,
      grossMinor: d.grossMinor,
      lines: lines.map(lineFieldsOf),
    },
    lines.map((l) => ({ netMinor: l.netMinor, vatMinor: l.vatMinor })),
  );
  const failing = checks.filter((c) => !c.ok);
  const first = failing[0];
  return {
    failingCheck: first
      ? {
          kind: first.kind,
          line: first.line,
          read: first.read,
          computed: first.computed,
          difference: first.difference,
          tolerance: first.tolerance,
        }
      : null,
    failingCount: failing.length,
    checkCount: checks.length,
  };
}

/**
 * The operator desk, newest first, with everything the list row says. Open work is never cut
 * (ADR-0024 §4), so a RESERVED document with an undelivered approval email is always here
 * however old it is (AC18.1). `now` picks the month and week of closed documents (`onDesk`).
 */
export async function listDesk(db: Db, now: Date): Promise<DeskRow[]> {
  const rows = await deskDocuments(db, now);
  const docs = rows.map((r) => r.d);
  const ids = docs.map((d) => d.id);
  const reserved = docs.filter((d) => d.status === "RESERVED").map((d) => d.id);
  const [failed, lines, due, holders, registered, envelopes, targets, closed] = await Promise.all([
    deliveryFailures(db),
    linesByDocument(db, ids),
    deadlines(db, ids),
    duplicateHolders(db, docs),
    registeredDocuments(db, docs),
    listEnvelopes(db),
    resendTargets(db, reserved),
    closings(db, docs),
  ]);
  const balances = new Map(envelopes.map((e) => [`${e.departmentId}|${e.period}`, e]));

  return rows.map(({ d, departmentName, departmentArchivedAt }) => {
    const period = d.invoiceDate === null ? null : periodOf(d.invoiceDate);
    const balance = period === null ? null : (balances.get(`${d.departmentId}|${period}`) ?? null);
    return deskRowSchema.parse({
      id: d.id,
      fileName: d.fileName,
      status: d.status,
      quarantineReason: d.quarantineReason,
      manuallyCorrected: d.manuallyCorrected,
      createdAt: d.createdAt,
      source: d.source,
      invoiceNo: d.invoiceNo,
      supplierTaxId: maskTaxIdOrNull(d.supplierTaxId),
      supplierName: d.supplierName,
      einvoiceProfile: d.einvoiceProfile,
      invoiceDate: d.invoiceDate,
      period,
      currency: d.currency,
      departmentId: d.departmentId,
      departmentName,
      departmentArchived: departmentArchivedAt !== null,
      netMinor: d.netMinor,
      grossMinor: d.grossMinor,
      expiresAt: due.get(d.id) ?? null,
      closing: closed.get(d.id) ?? null,
      ...gateOf(d, lines.get(d.id) ?? []),
      duplicateOf: holders.get(d.id) ?? null,
      registeredDocument: registered.get(d.id) ?? null,
      precheck:
        precheckApplies(d.status) && d.netMinor !== null
          ? precheck(balance, d.netMinor, balance?.closedAt != null)
          : null,
      deliveryFailures: failed.get(d.id) ?? [],
      resendTargets: targets.get(d.id) ?? [],
    });
  });
}
