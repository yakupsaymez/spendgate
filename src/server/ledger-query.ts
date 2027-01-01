import { and, count, desc, eq, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { LedgerFilter } from "../contracts/budget";
import { ledgerEntrySchema } from "../contracts/budget-read";
import type { Db } from "../db/client";
import {
  auditEvents,
  budgetEnvelopes,
  departments,
  documents,
  ledgerEntries,
  users,
} from "../db/schema";
import { toSafeMinor } from "../domain/budget";
import { actorLabel, csvInstant, kindLabel, taxIdLabel, toCsv } from "../domain/ledger-csv";
import { maskTaxIdOrNull } from "../domain/tax-id";
import { roleOf } from "./desk-closing";

/** AC10.5: the filter runs on the envelope (period, department), so a later REVERSAL stays in its month. */
function whereOf(f: LedgerFilter): SQL | undefined {
  return and(
    f.period ? eq(budgetEnvelopes.period, f.period) : undefined,
    f.departmentId ? eq(budgetEnvelopes.departmentId, f.departmentId) : undefined,
    f.kind ? eq(ledgerEntries.kind, f.kind) : undefined,
  );
}

const reversals = alias(ledgerEntries, "reversals");

const columns = {
  id: ledgerEntries.id,
  createdAt: ledgerEntries.createdAt,
  period: budgetEnvelopes.period,
  departmentName: departments.name,
  kind: ledgerEntries.kind,
  documentId: ledgerEntries.documentId,
  invoiceNo: documents.invoiceNo,
  invoiceDate: documents.invoiceDate,
  supplierName: documents.supplierName,
  supplierTaxId: documents.supplierTaxId,
  amountMinor: ledgerEntries.amountMinor,
  // A window over the whole filter: PostgreSQL computes it before LIMIT/OFFSET cut the page.
  runningMinor: sql<string>`(sum(${ledgerEntries.amountMinor}) over (order by ${ledgerEntries.createdAt}, ${ledgerEntries.id}))::bigint`,
  reason: ledgerEntries.reason,
  actorRole: users.role,
  approval: auditEvents.after,
  reversalId: reversals.id,
};

/** Newest first. A document is approved once and an entry reversed once (L3): no row repeats. */
function entries(db: Pick<Db, "select">, f: LedgerFilter) {
  return db
    .select(columns)
    .from(ledgerEntries)
    .innerJoin(budgetEnvelopes, eq(budgetEnvelopes.id, ledgerEntries.envelopeId))
    .innerJoin(departments, eq(departments.id, budgetEnvelopes.departmentId))
    .innerJoin(documents, eq(documents.id, ledgerEntries.documentId))
    .leftJoin(users, eq(users.id, ledgerEntries.actorId))
    .leftJoin(
      auditEvents,
      and(
        eq(ledgerEntries.kind, "POSTING"),
        eq(auditEvents.documentId, ledgerEntries.documentId),
        eq(auditEvents.event, "APPROVED"),
      ),
    )
    .leftJoin(reversals, eq(reversals.reversesEntryId, ledgerEntries.id))
    .where(whereOf(f))
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .$dynamic();
}

/**
 * Read-only, FINANCE: one page plus the count and the exact kuruş total of the whole filter. One
 * snapshot, so an entry written meanwhile cannot make the total and the rows disagree.
 */
export async function listLedgerPage(db: Db, q: LedgerFilter & { page: number; pageSize: number }) {
  const { totals, rows } = await db.transaction(
    async (tx) => {
      const [totals] = await tx
        .select({
          total: count(),
          totalMinor: sql<string>`coalesce(sum(${ledgerEntries.amountMinor}), 0)::bigint`,
        })
        .from(ledgerEntries)
        .innerJoin(budgetEnvelopes, eq(budgetEnvelopes.id, ledgerEntries.envelopeId))
        .where(whereOf(q));
      const rows = await entries(tx, q)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize);
      return { totals, rows };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  return {
    page: q.page,
    pageSize: q.pageSize,
    total: totals?.total ?? 0,
    totalMinor: toSafeMinor(totals?.totalMinor),
    rows: rows.map(({ approval, reversalId, ...r }) =>
      ledgerEntrySchema.parse({
        ...r,
        supplierTaxId: maskTaxIdOrNull(r.supplierTaxId),
        runningMinor: q.kind ? null : toSafeMinor(r.runningMinor),
        reason: r.reason ?? "",
        approverRole: roleOf(approval),
        reversed: reversalId !== null,
      }),
    ),
  };
}

const HEADER = [
  "İşlendi",
  "Dönem",
  "Departman",
  "Tür",
  "Fatura no",
  "Tedarikçi",
  "VKN/TCKN",
  "Tutar (TL)",
  "Gerekçe",
  "Yapan",
];

/** AC10.5, AC34.5: every row of the filter (not one page), in Turkish, amounts in lira. */
export async function ledgerCsv(db: Db, f: LedgerFilter): Promise<string> {
  const rows = await entries(db, f);
  return toCsv(
    HEADER,
    rows.map((r) => [
      { text: csvInstant(r.createdAt) },
      { text: r.period },
      { text: r.departmentName },
      { text: kindLabel(r.kind) },
      { text: r.invoiceNo ?? "" },
      { text: r.supplierName ?? "" },
      // AC20.1 (owner decision): the CSV leaves the system, so it carries the masked TCKN too.
      { text: taxIdLabel(maskTaxIdOrNull(r.supplierTaxId)) },
      { lira: r.amountMinor },
      { text: r.reason ?? "" },
      { text: actorLabel(r.kind, roleOf(r.approval)) },
    ]),
  );
}
