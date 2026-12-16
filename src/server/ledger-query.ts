import { and, asc, count, eq, type SQL, sql } from "drizzle-orm";
import type { LedgerFilter } from "../contracts/budget";
import { listedTaxIdSchema } from "../contracts/desk";
import type { Db } from "../db/client";
import { budgetEnvelopes, departments, documents, ledgerEntries, users } from "../db/schema";
import { toSafeMinor } from "../domain/budget";
import { toCsv } from "../domain/ledger-csv";
import { maskTaxIdOrNull } from "../domain/tax-id";

/** AC10.5: the filter runs on the envelope (period, department), so a later REVERSAL stays in its month. */
function whereOf(f: LedgerFilter): SQL | undefined {
  return and(
    f.period ? eq(budgetEnvelopes.period, f.period) : undefined,
    f.departmentId ? eq(budgetEnvelopes.departmentId, f.departmentId) : undefined,
    f.kind ? eq(ledgerEntries.kind, f.kind) : undefined,
  );
}

const columns = {
  id: ledgerEntries.id,
  createdAt: ledgerEntries.createdAt,
  period: budgetEnvelopes.period,
  departmentName: departments.name,
  kind: ledgerEntries.kind,
  invoiceNo: documents.invoiceNo,
  supplierTaxId: documents.supplierTaxId,
  amountMinor: ledgerEntries.amountMinor,
  reason: ledgerEntries.reason,
  actorRole: users.role,
};

function entries(db: Db, f: LedgerFilter) {
  return db
    .select(columns)
    .from(ledgerEntries)
    .innerJoin(budgetEnvelopes, eq(budgetEnvelopes.id, ledgerEntries.envelopeId))
    .innerJoin(departments, eq(departments.id, budgetEnvelopes.departmentId))
    .innerJoin(documents, eq(documents.id, ledgerEntries.documentId))
    .leftJoin(users, eq(users.id, ledgerEntries.actorId))
    .where(whereOf(f))
    .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.id))
    .$dynamic();
}

/** Read-only, FINANCE: one page plus the count and the exact kuruş total of the whole filter. */
export async function listLedgerPage(db: Db, q: LedgerFilter & { page: number; pageSize: number }) {
  const [totals] = await db
    .select({
      total: count(),
      totalMinor: sql<string>`coalesce(sum(${ledgerEntries.amountMinor}), 0)::bigint`,
    })
    .from(ledgerEntries)
    .innerJoin(budgetEnvelopes, eq(budgetEnvelopes.id, ledgerEntries.envelopeId))
    .where(whereOf(q));
  const rows = await entries(db, q)
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  return {
    page: q.page,
    pageSize: q.pageSize,
    total: totals?.total ?? 0,
    totalMinor: toSafeMinor(totals?.totalMinor),
    rows: rows.map((r) => {
      // AC20.1: the ledger page is a list; the row is checked against the masked-id contract.
      const supplierTaxId = maskTaxIdOrNull(r.supplierTaxId);
      listedTaxIdSchema.parse({ supplierTaxId });
      return { ...r, supplierTaxId, reason: r.reason ?? "" };
    }),
  };
}

const HEADER = [
  "created_at",
  "period",
  "department",
  "kind",
  "invoice_no",
  "supplier_tax_id",
  "amount_minor",
  "reason",
  "actor_role",
];

/** AC10.5: every row of the filter (not one page); amounts in integer kuruş. */
export async function ledgerCsv(db: Db, f: LedgerFilter): Promise<string> {
  const rows = await entries(db, f);
  return toCsv(
    HEADER,
    rows.map((r) => [
      { text: r.createdAt.toISOString() },
      { text: r.period },
      { text: r.departmentName },
      { text: r.kind },
      { text: r.invoiceNo ?? "" },
      // AC20.1 (owner decision): the CSV leaves the system, so it carries the masked TCKN too.
      { text: maskTaxIdOrNull(r.supplierTaxId) ?? "" },
      { int: r.amountMinor },
      { text: r.reason ?? "" },
      { text: r.actorRole ?? "" },
    ]),
  );
}
