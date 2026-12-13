import { and, eq, isNull } from "drizzle-orm";
import type { ApproverRole } from "../contracts/budget";
import type { Db } from "../db/client";
import { approvalTokens, auditEvents, departments, documents, reservations } from "../db/schema";
import { decideResend, type ResendVerdict } from "../domain/approval-resend";
import { type IssuedLink, issueApprovalLink } from "./approval-link";
import { expireLocked, lockDocument, lockEnvelopeById, lockReservationTokens } from "./sla-store";

type ResendOutcome =
  | { ok: true; link: IssuedLink }
  | { ok: false; error: "NOT_FOUND" | Exclude<ResendVerdict, "OK"> };

/**
 * ADR-0011 §2–§6 (AC18.2): replace one recipient's approval link. Lock order is SUBMIT's:
 * department (share) → envelope → document → every token of the reservation. The department is
 * read under its share lock but an archived one is not refused: its reservation can still be
 * decided, so its link can still be renewed (ADR-0011 §3). The deadline never moves.
 */
export async function resendApprovalLink(
  db: Db,
  documentId: string,
  role: ApproverRole,
  actorId: string,
  now: Date,
): Promise<ResendOutcome> {
  // Unlocked peek: only finds the rows to lock, never decides anything.
  const [doc] = await db
    .select({ departmentId: documents.departmentId })
    .from(documents)
    .where(eq(documents.id, documentId));
  if (!doc) return { ok: false, error: "NOT_FOUND" };
  const [res] = await db
    .select()
    .from(reservations)
    .where(and(eq(reservations.documentId, documentId), isNull(reservations.releasedAt)));
  if (!res) return { ok: false, error: "NOT_RESERVED" };
  return db.transaction(async (tx): Promise<ResendOutcome> => {
    // The department never changes on a reserved document (EXTRACTED fields are frozen, Q1).
    const [dept] = await tx
      .select({
        approverEmail: departments.approverEmail,
        backupApproverEmail: departments.backupApproverEmail,
      })
      .from(departments)
      .where(eq(departments.id, doc.departmentId))
      .for("share");
    await lockEnvelopeById(tx, res.envelopeId);
    const locked = await lockDocument(tx, documentId);
    const tokens = await lockReservationTokens(tx, res.id);
    const [current] = await tx.select().from(reservations).where(eq(reservations.id, res.id));
    if (!dept || !locked || !current || tokens.length === 0)
      return { ok: false, error: "NOT_FOUND" };

    const mine = tokens.filter((t) => t.approverRole === role);
    const usable = mine.find((t) => t.consumedAt === null);
    const expiresAt = tokens[0]?.expiresAt as Date;
    const verdict = decideResend(
      {
        documentStatus: locked.status,
        reservationActive: current.releasedAt === null,
        expiresAt,
        hasUsableToken: usable !== undefined,
        issuedForRole: mine.length,
        recipient: role === "PRIMARY" ? dept.approverEmail : dept.backupApproverEmail,
      },
      now,
    );
    // A3 (ADR-0011 §2): a stale reservation expires here, committed before the 409.
    if (verdict === "EXPIRED") await expireLocked(tx, documentId, res.id, now);
    if (verdict !== "OK" || !usable)
      return { ok: false, error: verdict as Exclude<ResendVerdict, "OK"> };

    const recipient = (
      role === "PRIMARY" ? dept.approverEmail : dept.backupApproverEmail
    ) as string;
    // ADR-0011 §7: the old link becomes unusable; only the audit row tells it from a decision.
    await tx
      .update(approvalTokens)
      .set({ consumedAt: now })
      .where(eq(approvalTokens.id, usable.id));
    const link = await issueApprovalLink(tx, {
      reservationId: res.id,
      documentId,
      invoiceNo: locked.invoiceNo,
      expiresAt,
      role,
      recipient,
    });
    // ADR-0011 §5: who, which role, to which address, when; never the token or the link.
    await tx.insert(auditEvents).values({
      documentId,
      actorId,
      event: "APPROVAL_RESENT",
      before: { status: locked.status, role, recipient: usable.approverEmail },
      after: { status: locked.status, role, recipient, at: now.toISOString() },
    });
    return { ok: true, link };
  });
}
