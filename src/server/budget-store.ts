import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  approvalTokens,
  auditEvents,
  budgetEnvelopes,
  departments,
  documents,
  ledgerEntries,
  outboxMessages,
  reservations,
} from "../db/schema";
import {
  approvalExpiresAt,
  availableOf,
  canSubmit,
  checkLimitChange,
  checkReserve,
  decideApproval,
  periodOf,
  toSafeMinor,
} from "../domain/budget";
import { departmentExists, type Tx } from "./document-store";
import { hashToken } from "./session";

type Envelope = typeof budgetEnvelopes.$inferSelect;

/** E3/ADR-0002 §4: every balance-affecting transaction takes this row lock first. */
async function lockEnvelope(tx: Tx, departmentId: string, period: string) {
  const [row] = await tx
    .select()
    .from(budgetEnvelopes)
    .where(and(eq(budgetEnvelopes.departmentId, departmentId), eq(budgetEnvelopes.period, period)))
    .for("update");
  return row;
}

const reservedSum = sql<string>`coalesce(sum(${reservations.amountMinor}), 0)::bigint`;
const ledgerSum = sql<string>`coalesce(sum(${ledgerEntries.amountMinor}), 0)::bigint`;

/** E2 inputs; must be read while holding the envelope lock. */
async function balanceOf(tx: Tx, env: Envelope) {
  const [r] = await tx
    .select({ sum: reservedSum })
    .from(reservations)
    .where(and(eq(reservations.envelopeId, env.id), isNull(reservations.releasedAt)));
  const [l] = await tx
    .select({ sum: ledgerSum })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.envelopeId, env.id));
  return {
    limitMinor: env.limitMinor,
    reservedMinor: toSafeMinor(r?.sum),
    ledgerMinor: toSafeMinor(l?.sum),
  };
}

/** Read-only overview; `available` is informational, decisions recompute it under lock. */
export async function listEnvelopes(db: Db) {
  const rows = await db
    .select({
      id: budgetEnvelopes.id,
      departmentId: budgetEnvelopes.departmentId,
      departmentName: departments.name,
      period: budgetEnvelopes.period,
      limitMinor: budgetEnvelopes.limitMinor,
      reserved: sql<string>`(SELECT coalesce(sum(r.amount_minor), 0)::bigint FROM reservations r
        WHERE r.envelope_id = ${budgetEnvelopes.id} AND r.released_at IS NULL)`,
      ledger: sql<string>`(SELECT coalesce(sum(l.amount_minor), 0)::bigint FROM ledger_entries l
        WHERE l.envelope_id = ${budgetEnvelopes.id})`,
    })
    .from(budgetEnvelopes)
    .innerJoin(departments, eq(departments.id, budgetEnvelopes.departmentId))
    .orderBy(desc(budgetEnvelopes.period), asc(departments.name));
  return rows.map(({ reserved, ledger, ...env }) => {
    const balance = {
      limitMinor: env.limitMinor,
      reservedMinor: toSafeMinor(reserved),
      ledgerMinor: toSafeMinor(ledger),
    };
    return { ...env, ...balance, availableMinor: availableOf(balance) };
  });
}

type LimitInput = { departmentId: string; period: string; limitMinor: number };

/** E5: creates the envelope or changes its limit, never below what is committed. */
export function setLimit(db: Db, input: LimitInput) {
  return db.transaction(async (tx) => {
    if (!(await departmentExists(tx, input.departmentId))) return "UNKNOWN_DEPARTMENT" as const;
    await tx
      .insert(budgetEnvelopes)
      .values(input)
      .onConflictDoNothing({ target: [budgetEnvelopes.departmentId, budgetEnvelopes.period] });
    const env = await lockEnvelope(tx, input.departmentId, input.period);
    if (!env) throw new Error("envelope vanished after upsert");
    const verdict = checkLimitChange(await balanceOf(tx, env), input.limitMinor);
    if (verdict) return verdict;
    await tx
      .update(budgetEnvelopes)
      .set({ limitMinor: input.limitMinor })
      .where(eq(budgetEnvelopes.id, env.id));
    return "OK" as const;
  });
}

type SubmitError =
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "ENVELOPE_NOT_FOUND"
  | "INSUFFICIENT_BUDGET";
type SubmitOutcome = { ok: true; approvalLink: string } | { ok: false; error: SubmitError };

const lockDocument = async (tx: Tx, id: string) =>
  (await tx.select().from(documents).where(eq(documents.id, id)).for("update"))[0];

/**
 * State table rows 9–10. Lock order: envelope → document. The unlocked peek only finds the
 * envelope; EXTRACTED fields are frozen, so re-checking the status under lock is sufficient.
 */
export async function submitDocument(
  db: Db,
  id: string,
  actorId: string,
  now: Date,
): Promise<SubmitOutcome> {
  const [peek] = await db.select().from(documents).where(eq(documents.id, id));
  if (!peek) return { ok: false, error: "NOT_FOUND" };
  if (!canSubmit(peek) || peek.invoiceDate === null) {
    return { ok: false, error: "INVALID_TRANSITION" };
  }
  const period = periodOf(peek.invoiceDate);
  return db.transaction(async (tx): Promise<SubmitOutcome> => {
    const env = await lockEnvelope(tx, peek.departmentId, period);
    if (!env) return { ok: false, error: "ENVELOPE_NOT_FOUND" };
    const doc = await lockDocument(tx, id);
    if (!doc || !canSubmit(doc) || doc.netMinor === null) {
      return { ok: false, error: "INVALID_TRANSITION" };
    }
    // M4/M5: the validated header net is the only amount that touches the budget.
    const verdict = checkReserve(await balanceOf(tx, env), doc.netMinor);
    if (verdict) return { ok: false, error: verdict };

    const [reservation] = await tx
      .insert(reservations)
      .values({ documentId: id, envelopeId: env.id, amountMinor: doc.netMinor, submittedAt: now })
      .returning({ id: reservations.id });
    if (!reservation) throw new Error("reservation insert returned no row");
    // A1: 32 random bytes; only the SHA-256 hash is stored.
    const token = randomBytes(32).toString("base64url");
    await tx.insert(approvalTokens).values({
      tokenHash: hashToken(token),
      reservationId: reservation.id,
      expiresAt: new Date(approvalExpiresAt(now)),
    });
    const [dept] = await tx
      .select({ approverEmail: departments.approverEmail })
      .from(departments)
      .where(eq(departments.id, doc.departmentId));
    const approvalLink = `/approve/${token}`;
    // A2: recorded in the outbox (never sent) and returned to the operator exactly once.
    await tx.insert(outboxMessages).values({
      kind: "APPROVAL_LINK",
      documentId: id,
      recipient: dept?.approverEmail ?? "",
      body: `Onay bekleyen fatura ${doc.invoiceNo}: ${approvalLink}`,
    });
    await tx.update(documents).set({ status: "RESERVED" }).where(eq(documents.id, id));
    await tx.insert(auditEvents).values({
      documentId: id,
      actorId,
      event: "SUBMITTED",
      before: { status: doc.status },
      after: { status: "RESERVED", period, amountMinor: doc.netMinor },
    });
    return { ok: true, approvalLink };
  });
}

/** Unlocked token lookup: finds the rows to lock; never used for a decision on its own. */
async function findToken(db: Db, rawToken: string) {
  const [row] = await db
    .select({
      tokenId: approvalTokens.id,
      consumedAt: approvalTokens.consumedAt,
      expiresAt: approvalTokens.expiresAt,
      reservationId: reservations.id,
      releasedAt: reservations.releasedAt,
      envelopeId: reservations.envelopeId,
      documentId: reservations.documentId,
    })
    .from(approvalTokens)
    .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
    .where(eq(approvalTokens.tokenHash, hashToken(rawToken)));
  return row;
}

/** Q2 view for the approver; a token that can no longer decide reveals nothing (410). */
export async function readApproval(db: Db, rawToken: string, now: Date) {
  const t = await findToken(db, rawToken);
  if (!t) return "NOT_FOUND" as const;
  const [doc] = await db
    .select({ d: documents, departmentName: departments.name })
    .from(documents)
    .innerJoin(departments, eq(departments.id, documents.departmentId))
    .where(eq(documents.id, t.documentId));
  if (!doc) return "NOT_FOUND" as const;
  const state = { ...t, reservationActive: t.releasedAt === null, documentStatus: doc.d.status };
  if (decideApproval(state, now) !== "OK") return "GONE" as const;
  const corrections = await db
    .select({
      id: auditEvents.id,
      before: auditEvents.before,
      after: auditEvents.after,
      at: auditEvents.createdAt,
    })
    .from(auditEvents)
    .where(and(eq(auditEvents.documentId, t.documentId), eq(auditEvents.event, "FIELD_CORRECTED")))
    .orderBy(asc(auditEvents.id));
  const { d } = doc;
  return {
    fileName: d.fileName,
    departmentName: doc.departmentName,
    supplierTaxId: d.supplierTaxId,
    invoiceNo: d.invoiceNo,
    invoiceDate: d.invoiceDate,
    netMinor: d.netMinor,
    vatMinor: d.vatMinor,
    grossMinor: d.grossMinor,
    manuallyCorrected: d.manuallyCorrected,
    expiresAt: t.expiresAt,
    corrections,
  };
}

type Decision = "APPROVE" | "REJECT";

/**
 * State table rows 12–13. Lock order: envelope → document → token; the guard is re-read under
 * the locks. An expired token returns GONE without changing state (EXPIRE lands in Slice 5).
 */
export async function decideToken(db: Db, rawToken: string, decision: Decision, now: Date) {
  const peek = await findToken(db, rawToken);
  if (!peek) return "NOT_FOUND" as const;
  return db.transaction(async (tx) => {
    await tx
      .select({ id: budgetEnvelopes.id })
      .from(budgetEnvelopes)
      .where(eq(budgetEnvelopes.id, peek.envelopeId))
      .for("update");
    const doc = await lockDocument(tx, peek.documentId);
    const [tok] = await tx
      .select()
      .from(approvalTokens)
      .where(eq(approvalTokens.id, peek.tokenId))
      .for("update");
    const [res] = await tx
      .select()
      .from(reservations)
      .where(eq(reservations.id, peek.reservationId));
    if (!doc || !tok || !res) return "NOT_FOUND" as const;
    const state = {
      consumedAt: tok.consumedAt,
      expiresAt: tok.expiresAt,
      reservationActive: res.releasedAt === null,
      documentStatus: doc.status,
    };
    if (decideApproval(state, now) !== "OK") return "GONE" as const;

    const approved = decision === "APPROVE";
    const status = approved ? "POSTED" : "REJECTED";
    await tx.update(approvalTokens).set({ consumedAt: now }).where(eq(approvalTokens.id, tok.id));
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
    const [dept] = await tx
      .select({ approverEmail: departments.approverEmail })
      .from(departments)
      .where(eq(departments.id, doc.departmentId));
    await tx.insert(auditEvents).values({
      documentId: doc.id,
      actorId: null,
      event: approved ? "APPROVED" : "REJECTED",
      before: { status: doc.status },
      after: { status, approver: dept?.approverEmail ?? null },
    });
    return "OK" as const;
  });
}
