import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { auditEvents, ledgerEntries, reservations } from "../src/db/schema";
import { approvers, BACKUP_EMAIL, PRIMARY_EMAIL } from "./approvers";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);
const ROUNDS = 20;
/** A1: 72 hours. */
const APPROVAL_TTL_MS = 72 * 3_600_000;

beforeAll(() => a.setBackup(BACKUP_EMAIL));
afterAll(() => a.setBackup(null));
afterEach(() => s.setNow(null));

const ledgerOf = (documentId: string) =>
  h.conn.db.select().from(ledgerEntries).where(eq(ledgerEntries.documentId, documentId));
const decisionAudit = async (documentId: string) =>
  (await h.conn.db.select().from(auditEvents).where(eq(auditEvents.documentId, documentId))).find(
    (e) => e.event === "APPROVED" || e.event === "REJECTED",
  );

describe("Slice 26 — who a document was sent to (AC26.4, AC26.5, ADR-0026 §4)", () => {
  const submittedAfter = async (documentId: string) =>
    (await s.detail(documentId)).audit.filter((e) => e.event === "SUBMITTED").map((e) => e.after);

  it("AC26.4 each link's view names the role that link was sent to", async () => {
    const r = await a.reserved(2080);
    for (const role of ["PRIMARY", "BACKUP"] as const) {
      const res = await a.approval().$get({ param: { token: r.tokens[role] as string } });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ approverRole: role });
    }
  });

  it("AC26.5 SUBMITTED carries the recipients' roles, never an address", async () => {
    const both = await a.reserved(2080);
    await a.setBackup(null);
    let single: typeof both;
    try {
      single = await a.reserved(2080);
    } finally {
      await a.setBackup(BACKUP_EMAIL);
    }
    const facts = { status: "RESERVED", amountMinor: 100_000 };
    expect(await submittedAfter(both.id)).toEqual([
      { ...facts, period: both.period, recipients: ["PRIMARY", "BACKUP"] },
    ]);
    expect(await submittedAfter(single.id)).toEqual([
      { ...facts, period: single.period, recipients: ["PRIMARY"] },
    ]);
  });

  it("K26.4 a SUBMITTED event from before Slice 26 is answered as it was written", async () => {
    const doc = await s.uploadOk(output(netInvoice(100_000, "2080-01-15")));
    const old = { status: "RESERVED", period: "2080-01", amountMinor: 100_000 };
    await h.conn.db
      .insert(auditEvents)
      .values({ documentId: doc.id, actorId: h.operatorId, event: "SUBMITTED", after: old });
    expect(await submittedAfter(doc.id)).toEqual([old]);
  });
});

describe("Slice 18 — backup approver: one reservation, two links (ADR-0008 §7)", () => {
  it("AC18.4 SUBMIT with a backup → one reservation, two tokens, two outbox rows, two links", async () => {
    const { id, body } = await a.reserved(2040);
    const rows = await h.conn.db.select().from(reservations).where(eq(reservations.documentId, id));
    expect(rows).toHaveLength(1);

    const tokens = await a.tokensOf(id);
    expect(tokens.map((t) => [t.approverRole, t.approverEmail]).sort()).toEqual([
      ["BACKUP", BACKUP_EMAIL],
      ["PRIMARY", PRIMARY_EMAIL],
    ]);
    expect(new Set(tokens.map((t) => t.expiresAt.getTime())).size).toBe(1);

    const outbox = await a.outboxOf(id);
    expect(outbox.map((o) => o.recipient).sort()).toEqual([BACKUP_EMAIL, PRIMARY_EMAIL].sort());
    expect(new Set(outbox.map((o) => o.approvalTokenId))).toEqual(new Set(tokens.map((t) => t.id)));

    // Shown once, with the recipient's address; `approvalLink` keeps its v2 meaning (primary).
    expect(body.links.map((l) => [l.role, l.recipient])).toEqual([
      ["PRIMARY", PRIMARY_EMAIL],
      ["BACKUP", BACKUP_EMAIL],
    ]);
    expect(body.approvalLink).toBe(body.links[0]?.approvalLink);
  });

  for (const via of ["original", "resent"] as const) {
    it(`AC18.5 the backup approves (${via} link) → primary link 410, both tokens used, audit names the backup`, async () => {
      const r = await a.reserved(2041);
      const backup = via === "resent" ? (await a.resendOk(r.id, "BACKUP")).token : r.tokens.BACKUP;
      const primary = r.tokens.PRIMARY as string;

      expect(
        (await a.approval().approve.$post({ param: { token: backup as string } })).status,
      ).toBe(200);
      expect((await a.approval().approve.$post({ param: { token: primary } })).status).toBe(410);
      expect((await a.approval().reject.$post({ param: { token: primary } })).status).toBe(410);
      expect((await a.approval().$get({ param: { token: primary } })).status).toBe(410);

      expect((await a.tokensOf(r.id)).every((t) => t.consumedAt !== null)).toBe(true);
      expect(await ledgerOf(r.id)).toHaveLength(1);
      expect((await decisionAudit(r.id))?.after).toMatchObject({
        status: "POSTED",
        approver: BACKUP_EMAIL,
        role: "BACKUP",
      });
    });

    it(`AC18.5 the primary rejects (${via} link) → backup link 410, audit names the primary`, async () => {
      const r = await a.reserved(2042);
      const primary =
        via === "resent" ? (await a.resendOk(r.id, "PRIMARY")).token : r.tokens.PRIMARY;
      expect(
        (await a.approval().reject.$post({ param: { token: primary as string } })).status,
      ).toBe(200);
      expect(
        (await a.approval().approve.$post({ param: { token: r.tokens.BACKUP as string } })).status,
      ).toBe(410);
      expect((await decisionAudit(r.id))?.after).toMatchObject({
        status: "REJECTED",
        approver: PRIMARY_EMAIL,
        role: "PRIMARY",
      });
      expect(await ledgerOf(r.id)).toHaveLength(0);
    });
  }

  it("AC18.6 the pool runs two statements on two different connections at once", async () => {
    const pids = await Promise.all(
      [0, 1].map(async () => {
        const rows = await h.conn.db.execute<{ pid: number }>(
          sql`SELECT pg_backend_pid() AS pid, pg_sleep(0.05)`,
        );
        return rows[0]?.pid;
      }),
    );
    expect(new Set(pids).size).toBe(2);
  });

  for (const via of ["original", "resent"] as const) {
    it(`AC18.6 primary APPROVE ∥ backup REJECT (${via} links), ${ROUNDS} rounds → exactly one wins, ledger ≤ 1`, async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const r = await a.reserved(2050 + (via === "resent" ? 10 : 0));
        let primary = r.tokens.PRIMARY as string;
        let backup = r.tokens.BACKUP as string;
        if (via === "resent") {
          primary = (await a.resendOk(r.id, "PRIMARY")).token;
          backup = (await a.resendOk(r.id, "BACKUP")).token;
        }
        const results = await Promise.all([
          a.approval().approve.$post({ param: { token: primary } }),
          a.approval().reject.$post({ param: { token: backup } }),
        ]);
        expect(results.map((x) => x.status).sort()).toEqual([200, 410]);
        const status = (await s.detail(r.id)).status;
        expect(["POSTED", "REJECTED"]).toContain(status);
        expect(await ledgerOf(r.id)).toHaveLength(status === "POSTED" ? 1 : 0);
        expect((await a.tokensOf(r.id)).every((t) => t.consumedAt !== null)).toBe(true);
      }
    });
  }

  for (const via of ["original", "resent"] as const) {
    it(`AC18.9 expired reservation: the backup's ${via} link → 410, EXPIRED in the same transaction, primary 410`, async () => {
      const submittedAt = new Date(Date.now() - APPROVAL_TTL_MS - 60_000);
      s.setNow(new Date(submittedAt.getTime() - 1));
      const r = await a.reserved(2070 + (via === "resent" ? 1 : 0));
      let backup = r.tokens.BACKUP as string;
      if (via === "resent") backup = (await a.resendOk(r.id, "BACKUP")).token;
      s.setNow(null);

      expect((await a.approval().approve.$post({ param: { token: backup } })).status).toBe(410);
      expect((await s.detail(r.id)).status).toBe("EXPIRED");
      const [res] = await h.conn.db
        .select()
        .from(reservations)
        .where(eq(reservations.documentId, r.id));
      expect(res?.releaseReason).toBe("EXPIRED");
      for (const token of [r.tokens.PRIMARY as string, backup]) {
        expect((await a.approval().approve.$post({ param: { token } })).status).toBe(410);
        expect((await a.approval().$get({ param: { token } })).status).toBe(410);
      }
      expect(await ledgerOf(r.id)).toHaveLength(0);
    });
  }
});
