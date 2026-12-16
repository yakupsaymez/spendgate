import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { CURRENCY } from "../contracts/budget";
import { DESK_LIMIT, type DeskRow, deskRowSchema } from "../contracts/desk";
import { LIVE_STATUSES } from "../contracts/documents";
import type { Db } from "../db/client";
import { approvalTokens, departments, documentLines, documents, reservations } from "../db/schema";
import { periodOf, precheck, precheckApplies } from "../domain/budget";
import { arithmeticChecks } from "../domain/document";
import { maskTaxIdOrNull } from "../domain/tax-id";
import { listEnvelopes } from "./budget-store";
import { deliveryFailures, resendTargets } from "./desk-delivery";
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

const recentDocuments = (db: Db) =>
  withDepartment(db).orderBy(desc(documents.createdAt), desc(documents.id)).limit(DESK_LIMIT);

const documentsById = (db: Db, ids: string[]) =>
  withDepartment(db).where(inArray(documents.id, ids));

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
 * The operator desk: newest documents with everything the list row says, plus every RESERVED
 * document with an undelivered approval email however old it is (AC18.1).
 */
export async function listDesk(db: Db): Promise<DeskRow[]> {
  const failures = await deliveryFailures(db);
  const recent = await recentDocuments(db);
  const missing = [...failures.keys()].filter((id) => !recent.some((r) => r.d.id === id));
  const older = missing.length === 0 ? [] : await documentsById(db, missing);
  const docs = [...recent, ...older].sort(
    (a, b) => b.d.createdAt.getTime() - a.d.createdAt.getTime() || (a.d.id < b.d.id ? 1 : -1),
  );
  const ids = docs.map((r) => r.d.id);
  const reserved = docs.filter((r) => r.d.status === "RESERVED").map((r) => r.d.id);
  const [lines, due, holders, envelopes, targets] = await Promise.all([
    linesByDocument(db, ids),
    deadlines(db, ids),
    duplicateHolders(
      db,
      docs.map((r) => r.d),
    ),
    listEnvelopes(db),
    resendTargets(db, reserved),
  ]);
  const balances = new Map(envelopes.map((e) => [`${e.departmentId}|${e.period}`, e]));

  return docs.map(({ d, departmentName, departmentArchivedAt }) => {
    const period = d.invoiceDate === null ? null : periodOf(d.invoiceDate);
    const balance = period === null ? null : (balances.get(`${d.departmentId}|${period}`) ?? null);
    return deskRowSchema.parse({
      id: d.id,
      fileName: d.fileName,
      status: d.status,
      quarantineReason: d.quarantineReason,
      manuallyCorrected: d.manuallyCorrected,
      createdAt: d.createdAt,
      invoiceNo: d.invoiceNo,
      supplierTaxId: maskTaxIdOrNull(d.supplierTaxId),
      invoiceDate: d.invoiceDate,
      period,
      departmentId: d.departmentId,
      departmentName,
      departmentArchived: departmentArchivedAt !== null,
      netMinor: d.netMinor,
      grossMinor: d.grossMinor,
      expiresAt: due.get(d.id) ?? null,
      ...gateOf(d, lines.get(d.id) ?? []),
      duplicateOf: holders.get(d.id) ?? null,
      precheck:
        precheckApplies(d.status) && d.netMinor !== null
          ? precheck(balance, d.netMinor, balance?.closedAt != null)
          : null,
      deliveryFailures: failures.get(d.id) ?? [],
      resendTargets: targets.get(d.id) ?? [],
    });
  });
}
