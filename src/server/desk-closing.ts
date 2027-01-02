import { and, desc, eq, gte, inArray, notInArray, or, type SQL, sql } from "drizzle-orm";
import { APPROVER_ROLES, type ApproverRole } from "../contracts/budget";
import { CLOSED_STATUSES, DESK_LIMIT } from "../contracts/desk";
import type { DocumentStatus } from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documents, ledgerEntries, reservations } from "../db/schema";

const DECISIONS = ["APPROVED", "REJECTED"] as const;

type Closing = {
  closedAt: Date | null;
  decidedAt: Date | null;
  decidedByRole: ApproverRole | null;
  reversalReason: string | null;
};

/**
 * ADR-0024 §4, ADR-0026 §2: the current Europe/Istanbul month, or the current week (from Monday)
 * when that began earlier. PostgreSQL does the calendar, so no offset is written down here.
 */
function windowStart(now: Date): SQL {
  const start = (unit: "month" | "week") =>
    sql`date_trunc(${sql.raw(`'${unit}'`)}, ${now.toISOString()}::timestamptz, 'Europe/Istanbul')`;
  return sql`least(${start("month")}, ${start("week")})`;
}

/**
 * AC26.3: which documents the desk lists: all open work (anything not known to be closed), every
 * document that closed inside the window, and the newest `DESK_LIMIT` closed ones. The last part
 * keeps the list a superset of the one before Slice 26.
 */
export function onDesk(db: Db, now: Date): SQL | undefined {
  const start = windowStart(now);
  const decided = db
    .select({ id: reservations.documentId })
    .from(reservations)
    .where(
      and(inArray(reservations.releaseReason, DECISIONS), gte(reservations.releasedAt, start)),
    );
  const reversed = db
    .select({ id: ledgerEntries.documentId })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.kind, "REVERSAL"), gte(ledgerEntries.createdAt, start)));
  const discarded = db
    .select({ id: auditEvents.documentId })
    .from(auditEvents)
    .where(and(eq(auditEvents.event, "DISCARDED"), gte(auditEvents.createdAt, start)));
  const newest = db
    .select({ id: documents.id })
    .from(documents)
    .where(inArray(documents.status, CLOSED_STATUSES))
    .orderBy(desc(documents.createdAt), desc(documents.id))
    .limit(DESK_LIMIT);
  return or(
    notInArray(documents.status, CLOSED_STATUSES),
    inArray(documents.id, decided),
    inArray(documents.id, reversed),
    inArray(documents.id, discarded),
    inArray(documents.id, newest),
  );
}

const isClosed = (status: DocumentStatus) =>
  (CLOSED_STATUSES as readonly DocumentStatus[]).includes(status);

/** ADR-0008 §7: the deciding link's role; decisions from before Slice 18 carry none. */
export function roleOf(after: unknown) {
  const role = (after as { role?: unknown } | null)?.role;
  return APPROVER_ROLES.find((r) => r === role) ?? null;
}

/** AC26.1: the closing of every closed document in `docs`; open documents are not in the map. */
export async function closings(
  db: Db,
  docs: readonly { id: string; status: DocumentStatus }[],
): Promise<Map<string, Closing>> {
  const closed = docs.filter((d) => isClosed(d.status));
  if (closed.length === 0) return new Map();
  const ids = closed.map((d) => d.id);
  const [decisions, reversals, events] = await Promise.all([
    db
      .select({ documentId: reservations.documentId, at: reservations.releasedAt })
      .from(reservations)
      .where(
        and(inArray(reservations.documentId, ids), inArray(reservations.releaseReason, DECISIONS)),
      ),
    db
      .select({
        documentId: ledgerEntries.documentId,
        at: ledgerEntries.createdAt,
        reason: ledgerEntries.reason,
      })
      .from(ledgerEntries)
      .where(and(inArray(ledgerEntries.documentId, ids), eq(ledgerEntries.kind, "REVERSAL"))),
    db
      .select({
        documentId: auditEvents.documentId,
        event: auditEvents.event,
        after: auditEvents.after,
        at: auditEvents.createdAt,
      })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.documentId, ids),
          inArray(auditEvents.event, [...DECISIONS, "DISCARDED"]),
        ),
      ),
  ]);
  const decidedAt = new Map(decisions.map((r) => [r.documentId, r.at]));
  const reversal = new Map(reversals.map((r) => [r.documentId, r]));
  const discardedAt = new Map<string, Date>();
  const role = new Map<string, ApproverRole | null>();
  for (const e of events) {
    if (e.event === "DISCARDED") discardedAt.set(e.documentId, e.at);
    else role.set(e.documentId, roleOf(e.after));
  }
  return new Map(
    closed.map(({ id, status }) => {
      const decision = decidedAt.get(id) ?? null;
      let closedAt = decision;
      if (status === "REVERSED") closedAt = reversal.get(id)?.at ?? null;
      if (status === "DISCARDED") closedAt = discardedAt.get(id) ?? null;
      const closing = {
        closedAt,
        decidedAt: decision,
        decidedByRole: role.get(id) ?? null,
        reversalReason: reversal.get(id)?.reason ?? null,
      };
      return [id, closing];
    }),
  );
}
