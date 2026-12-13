import { eq } from "drizzle-orm";
import { expect } from "vitest";
import type { ApproverRole } from "../src/contracts/budget";
import { approvalTokens, departments, outboxMessages, reservations } from "../src/db/schema";
import { netInvoice } from "./fixtures";
import { output, type setupDocumentsSuite } from "./harness";

type Suite = ReturnType<typeof setupDocumentsSuite>;
type Link = { role: ApproverRole; recipient: string; approvalLink: string };

export const PRIMARY_EMAIL = "approver@spendgate.local";
export const BACKUP_EMAIL = "backup-approver@test.local";
const tokenOf = (link: string) => link.split("/").pop() as string;

/** Slice 18 helpers on top of the documents harness: backup approver, links, resend. */
export function approvers(s: Suite) {
  const { h } = s;
  let month = 0;

  const setBackup = (email: string | null, departmentId = h.departmentId) =>
    h.conn.db
      .update(departments)
      .set({ backupApproverEmail: email })
      .where(eq(departments.id, departmentId));

  /** Uploads and submits a fresh invoice into its own month of `year`; returns tokens by role. */
  async function reserved(year: number, netMinor = 100_000) {
    month += 1;
    const period = `${year + Math.floor((month - 1) / 12)}-${String(((month - 1) % 12) + 1).padStart(2, "0")}`;
    await s.setEnvelope(10_000_000, period);
    const doc = await s.uploadOk(output(netInvoice(netMinor, `${period}-15`)));
    const res = await s.submit(doc.id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { approvalLink: string; links: Link[] };
    const tokens: Partial<Record<ApproverRole, string>> = {};
    for (const l of body.links) tokens[l.role] = tokenOf(l.approvalLink);
    return { id: doc.id, period, body, tokens };
  }

  // AC18.2 counts resends per IP too (RESEND_RULE); each call gets its own address, like approval().
  const resend = (id: string, role: ApproverRole, cookie = h.operatorCookie) =>
    h.client.documents[":id"].resend.$post(
      { param: { id }, json: { role } },
      { headers: { cookie, ...from().headers } },
    );

  /** Resends and returns the new raw token. */
  async function resendOk(id: string, role: ApproverRole) {
    const res = await resend(id, role);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { link: Link };
    return { token: tokenOf(body.link.approvalLink), link: body.link };
  }

  const tokensOf = async (documentId: string) =>
    (
      await h.conn.db
        .select({ t: approvalTokens })
        .from(approvalTokens)
        .innerJoin(reservations, eq(reservations.id, approvalTokens.reservationId))
        .where(eq(reservations.documentId, documentId))
    ).map((r) => r.t);

  const outboxOf = (documentId: string) =>
    h.conn.db.select().from(outboxMessages).where(eq(outboxMessages.documentId, documentId));

  // H2 counts /approvals/* per IP (60/min); these suites click far more often than a person, so
  // every call comes from its own address. Same shape as `s.approval()`.
  let ip = 0;
  const from = () => {
    ip += 1;
    return { headers: { "x-forwarded-for": `10.18.${Math.floor(ip / 250)}.${ip % 250}` } };
  };
  type Param = { param: { token: string } };
  const approval = () => ({
    $get: (p: Param) => s.approval().$get(p, from()),
    approve: { $post: (p: Param) => s.approval().approve.$post(p, from()) },
    reject: { $post: (p: Param) => s.approval().reject.$post(p, from()) },
  });

  return { setBackup, reserved, resend, resendOk, tokensOf, outboxOf, tokenOf, approval };
}
