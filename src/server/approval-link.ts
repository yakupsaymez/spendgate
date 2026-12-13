import { randomBytes } from "node:crypto";
import type { ApproverRole } from "../contracts/budget";
import { approvalTokens, outboxMessages } from "../db/schema";
import type { Tx } from "./document-store";
import { hashToken } from "./session";

export type IssuedLink = { role: ApproverRole; recipient: string; approvalLink: string };

/**
 * One approval link for one recipient: a token and its outbox message, inside the caller's
 * transaction and locks. A1: 32 random bytes; only the SHA-256 hash is stored. A2 + ADR-0011:
 * the raw link is returned once, to the response that issued it, and emailed by the worker,
 * which sends only while the token is usable and then removes the link from the row.
 */
export async function issueApprovalLink(
  tx: Tx,
  o: {
    reservationId: string;
    documentId: string;
    invoiceNo: string | null;
    expiresAt: Date;
    role: ApproverRole;
    recipient: string;
  },
): Promise<IssuedLink> {
  const token = randomBytes(32).toString("base64url");
  const [row] = await tx
    .insert(approvalTokens)
    .values({
      tokenHash: hashToken(token),
      reservationId: o.reservationId,
      expiresAt: o.expiresAt,
      approverRole: o.role,
      approverEmail: o.recipient,
    })
    .returning({ id: approvalTokens.id });
  if (!row) throw new Error("approval token insert returned no row");
  const approvalLink = `/approve/${token}`;
  await tx.insert(outboxMessages).values({
    kind: "APPROVAL_LINK",
    documentId: o.documentId,
    approvalTokenId: row.id,
    recipient: o.recipient,
    body: `Onay bekleyen fatura ${o.invoiceNo}: ${approvalLink}`,
  });
  return { role: o.role, recipient: o.recipient, approvalLink };
}
