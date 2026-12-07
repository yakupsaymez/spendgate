import { and, eq, isNull, lte } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  approvalTokens,
  auditEvents,
  budgetEnvelopes,
  documents,
  ledgerEntries,
  reservations,
} from "../db/schema";
import { canExpire, canReverse } from "../domain/budget";
import type { Tx } from "./document-store";

/** R6: the background worker never waits on a row someone else holds; it retries next tick. */
type LockMode = { skipLocked: true } | Record<never, never>;

export const lockDocument = async (tx: Tx, id: string, mode: LockMode = {}) =>
  (await tx.select().from(documents).where(eq(documents.id, id)).for("update", mode))[0];

const lockEnvelopeById = (tx: Tx, envelopeId: string, mode: LockMode = {}) =>
  tx
    .select({ id: budgetEnvelopes.id })
    .from(budgetEnvelopes)
    .where(eq(budgetEnvelopes.id, envelopeId))
    .for("update", mode);

/** Unlocked pointers to the rows of one approval token; never a decision on their own. */
export type TokenPeek = {
  tokenId: string;
  reservationId: string;
  envelopeId: string;
  documentId: string;
};

/**
 * E3 lock order shared by APPROVE/REJECT/EXPIRE: envelope → document → token. Returns the rows
 * and the guard state re-read under the locks.
 */
export async function lockTokenRows(tx: Tx, peek: TokenPeek, mode: LockMode = {}) {
  // With skipLocked, a row held elsewhere comes back missing and the caller skips this peek.
  const [env] = await lockEnvelopeById(tx, peek.envelopeId, mode);
  const doc = await lockDocument(tx, peek.documentId, mode);
  const [tok] = await tx
    .select()
    .from(approvalTokens)
    .where(eq(approvalTokens.id, peek.tokenId))
    .for("update", mode);
  const [res] = await tx.select().from(reservations).where(eq(reservations.id, peek.reservationId));
  if (!env || !doc || !tok || !res) return null;
  const state = {
    consumedAt: tok.consumedAt,
    expiresAt: tok.expiresAt,
    reservationActive: res.releasedAt === null,
    documentStatus: doc.status,
  };
  return { doc, tok, res, state };
}

/**
 * State table row 14. Caller holds the locks and has checked `canExpire`. Releasing the
 * reservation refunds `available` (E2) and invalidates the token; the key stays held (D2).
 */
export async function expireLocked(tx: Tx, documentId: string, reservationId: string, now: Date) {
  await tx
    .update(reservations)
    .set({ releasedAt: now, releaseReason: "EXPIRED" })
    .where(eq(reservations.id, reservationId));
  await tx.update(documents).set({ status: "EXPIRED" }).where(eq(documents.id, documentId));
  await tx.insert(auditEvents).values({
    documentId,
    actorId: null,
    event: "EXPIRED",
    before: { status: "RESERVED" },
    after: { status: "EXPIRED", at: now.toISOString() },
  });
}

/** A3 lazy expiry (e.g. the approver opens a stale link); idempotent via the locked re-check. */
export function expireByToken(
  db: Db,
  peek: TokenPeek,
  now: Date,
  mode: LockMode = {},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await lockTokenRows(tx, peek, mode);
    if (!rows || !canExpire(rows.state, now)) return false;
    await expireLocked(tx, rows.doc.id, rows.res.id, now);
    return true;
  });
}

/**
 * A4 sweep: one transaction per candidate, so one slow row never blocks the rest. The worker
 * passes `skipLocked` (AC11.1, R6): a locked candidate is left for the next tick.
 */
export async function expireDueReservations(
  db: Db,
  now: Date,
  mode: LockMode = {},
): Promise<string[]> {
  const candidates = await db
    .select({
      tokenId: approvalTokens.id,
      reservationId: reservations.id,
      envelopeId: reservations.envelopeId,
      documentId: reservations.documentId,
    })
    .from(approvalTokens)
    .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
    .where(
      and(
        isNull(reservations.releasedAt),
        isNull(approvalTokens.consumedAt),
        lte(approvalTokens.expiresAt, now),
      ),
    );
  const expired: string[] = [];
  for (const peek of candidates) {
    if (await expireByToken(db, peek, now, mode)) expired.push(peek.documentId);
  }
  return expired;
}

type ReverseOutcome = "OK" | "NOT_FOUND" | "INVALID_TRANSITION";

/**
 * State table row 17 (L2–L4). The REVERSAL goes into the POSTING's envelope, i.e. the original
 * month. Lock order: envelope → document; the status re-check under lock makes a second
 * reversal a 409, and the unique `reverses_entry_id` index is the database backstop (L3).
 */
export async function reverseDocument(
  db: Db,
  id: string,
  actorId: string,
  reason: string,
): Promise<ReverseOutcome> {
  const [peek] = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, id));
  if (!peek) return "NOT_FOUND";
  const [posting] = await db
    .select()
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.documentId, id), eq(ledgerEntries.kind, "POSTING")));
  if (!posting) return "INVALID_TRANSITION";
  return db.transaction(async (tx): Promise<ReverseOutcome> => {
    await lockEnvelopeById(tx, posting.envelopeId);
    const doc = await lockDocument(tx, id);
    if (!doc || !canReverse(doc)) return "INVALID_TRANSITION";
    await tx.insert(ledgerEntries).values({
      envelopeId: posting.envelopeId,
      documentId: id,
      amountMinor: -posting.amountMinor,
      kind: "REVERSAL",
      reversesEntryId: posting.id,
      actorId,
      reason,
    });
    // REVERSED leaves the live statuses, so the partial unique index frees the key (D2).
    await tx.update(documents).set({ status: "REVERSED" }).where(eq(documents.id, id));
    await tx.insert(auditEvents).values({
      documentId: id,
      actorId,
      event: "REVERSED",
      before: { status: doc.status },
      after: { status: "REVERSED", amountMinor: -posting.amountMinor, reason },
    });
    return "OK";
  });
}
