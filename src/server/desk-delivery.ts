import { and, eq, inArray, isNull } from "drizzle-orm";
import { APPROVER_ROLES } from "../contracts/budget";
import type { DeliveryFailure, ResendTarget } from "../contracts/desk";
import type { Db } from "../db/client";
import { approvalTokens, departments, documents, outboxMessages, reservations } from "../db/schema";
import { deliveryErrorClass, isDeadLetter } from "../domain/outbox";

/**
 * AC18.1 / ADR-0011 §1: undelivered approval emails of RESERVED documents, per document. Only a
 * still-usable link counts: once the token is used up (decided, replaced, expired reservation)
 * its failed email no longer matters. RESERVED documents are open work and never cut from the
 * desk (ADR-0024 §4), so an old document submitted late is never hidden.
 */
export async function deliveryFailures(db: Db): Promise<Map<string, DeliveryFailure[]>> {
  const rows = await db
    .select({
      documentId: reservations.documentId,
      role: approvalTokens.approverRole,
      recipient: approvalTokens.approverEmail,
      sentAt: outboxMessages.sentAt,
      nextAttemptAt: outboxMessages.nextAttemptAt,
      lastError: outboxMessages.lastError,
    })
    .from(outboxMessages)
    .innerJoin(approvalTokens, eq(approvalTokens.id, outboxMessages.approvalTokenId))
    .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
    .innerJoin(documents, eq(documents.id, reservations.documentId))
    .where(
      and(
        eq(documents.status, "RESERVED"),
        isNull(reservations.releasedAt),
        isNull(approvalTokens.consumedAt),
        isNull(outboxMessages.sentAt),
        isNull(outboxMessages.nextAttemptAt),
      ),
    );
  const map = new Map<string, DeliveryFailure[]>();
  for (const r of rows) {
    if (!isDeadLetter(r)) continue;
    const failure = {
      role: r.role,
      recipient: r.recipient,
      errorClass: deliveryErrorClass(r.lastError),
    };
    const list = [...(map.get(r.documentId) ?? []), failure];
    // PRIMARY before BACKUP, whatever order the rows came in.
    list.sort((a, b) => (a.role === b.role ? 0 : a.role === "PRIMARY" ? -1 : 1));
    map.set(r.documentId, list);
  }
  return map;
}

/**
 * ADR-0011 §3 for the resend dialog: per RESERVED document in `ids`, each role that either holds a
 * usable link or has an address in the department. The recipient is the department's current
 * address (where a new link would go); without one, the address the live link went to.
 */
export async function resendTargets(db: Db, ids: string[]): Promise<Map<string, ResendTarget[]>> {
  const map = new Map<string, ResendTarget[]>();
  if (ids.length === 0) return map;
  const docs = await db
    .select({
      id: documents.id,
      approverEmail: departments.approverEmail,
      backupApproverEmail: departments.backupApproverEmail,
    })
    .from(documents)
    .innerJoin(departments, eq(departments.id, documents.departmentId))
    .where(and(inArray(documents.id, ids), eq(documents.status, "RESERVED")));
  if (docs.length === 0) return map;
  // Every link of the active reservation: a resend uses up the old one, so used ones are the count.
  const issued = await db
    .select({
      documentId: reservations.documentId,
      role: approvalTokens.approverRole,
      sentTo: approvalTokens.approverEmail,
      consumedAt: approvalTokens.consumedAt,
    })
    .from(approvalTokens)
    .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
    .where(
      and(
        inArray(
          reservations.documentId,
          docs.map((d) => d.id),
        ),
        isNull(reservations.releasedAt),
      ),
    );
  for (const d of docs) {
    const targets: ResendTarget[] = [];
    for (const role of APPROVER_ROLES) {
      const current = role === "PRIMARY" ? d.approverEmail : d.backupApproverEmail;
      const mine = issued.filter((l) => l.documentId === d.id && l.role === role);
      const token = mine.find((l) => l.consumedAt === null);
      if (!token && current === null) continue;
      targets.push({
        role,
        recipient: current ?? token?.sentTo ?? "",
        usable: token !== undefined && current !== null,
        // ADR-0011 §6: the original link counts as one issue, not as a resend.
        resendCount: Math.max(mine.length - 1, 0),
        hasLink: token !== undefined,
      });
    }
    map.set(d.id, targets);
  }
  return map;
}
