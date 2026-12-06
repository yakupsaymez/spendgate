import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { approvalTokens, ledgerEntries, reservations } from "../src/db/schema";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

/** Uploads and submits a fresh invoice into its own month; returns document id and raw token. */
async function reserved(netMinor: number, period: string) {
  await s.setEnvelope(1_000_000, period);
  const invoice = netInvoice(netMinor, `${period}-15`);
  const doc = await s.uploadOk(output(invoice));
  return { id: doc.id, invoice, token: await s.submitOk(doc.id) };
}

const ledgerOf = (documentId: string) =>
  h.conn.db.select().from(ledgerEntries).where(eq(ledgerEntries.documentId, documentId));
const reservationOf = async (documentId: string) =>
  (await h.conn.db.select().from(reservations).where(eq(reservations.documentId, documentId)))[0];

describe("APPROVE / REJECT via single-use link (rows 12–13)", () => {
  it("AC4.4 APPROVE posts +net, releases the reservation and consumes the token; second click → 410", async () => {
    const { id, token } = await reserved(250_000, "2027-01");

    const view = await s.approval().$get({ param: { token } });
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ netMinor: 250_000, manuallyCorrected: false });

    const res = await s.approval().approve.$post({ param: { token } });
    expect(res.status).toBe(200);
    expect((await s.detail(id)).status).toBe("POSTED");

    const ledger = await ledgerOf(id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ kind: "POSTING", amountMinor: 250_000, actorId: null });
    const reservation = await reservationOf(id);
    expect(reservation?.releaseReason).toBe("APPROVED");
    expect(reservation?.releasedAt).not.toBeNull();
    const [tok] = await h.conn.db
      .select()
      .from(approvalTokens)
      .where(eq(approvalTokens.reservationId, reservation?.id as string));
    expect(tok?.consumedAt).not.toBeNull();
    expect(await s.availableIn("2027-01")).toBe(750_000);

    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(410);
    expect((await s.approval().reject.$post({ param: { token } })).status).toBe(410);
    expect((await s.approval().$get({ param: { token } })).status).toBe(410);
    expect(await ledgerOf(id)).toHaveLength(1);
    expect((await s.detail(id)).audit.map((a) => a.event)).toEqual([
      "EXTRACTED",
      "SUBMITTED",
      "APPROVED",
    ]);
  });

  it("AC4.5 REJECT restores available and frees the duplicate key", async () => {
    const { id, invoice, token } = await reserved(400_000, "2027-02");
    expect(await s.availableIn("2027-02")).toBe(600_000);

    expect((await s.approval().reject.$post({ param: { token } })).status).toBe(200);
    expect((await s.detail(id)).status).toBe("REJECTED");
    expect(await s.availableIn("2027-02")).toBe(1_000_000);
    expect((await reservationOf(id))?.releaseReason).toBe("REJECTED");
    expect(await ledgerOf(id)).toHaveLength(0);

    const again = await s.uploadOk(output({ ...invoice }));
    expect(again.status).toBe("EXTRACTED");
  });

  it("concurrent APPROVE and REJECT on one token → exactly one decision", async () => {
    const { id, token } = await reserved(100_000, "2027-03");
    const results = await Promise.all([
      s.approval().approve.$post({ param: { token } }),
      s.approval().reject.$post({ param: { token } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 410]);
    const status = (await s.detail(id)).status;
    expect(["POSTED", "REJECTED"]).toContain(status);
    expect(await ledgerOf(id)).toHaveLength(status === "POSTED" ? 1 : 0);
  });

  it("unknown token → 404; malformed token → 400", async () => {
    const unknown = "A".repeat(43);
    expect((await s.approval().$get({ param: { token: unknown } })).status).toBe(404);
    expect((await s.approval().approve.$post({ param: { token: unknown } })).status).toBe(404);
    expect((await s.approval().approve.$post({ param: { token: "short" } })).status).toBe(400);
  });

  it("AC5.2 expired token → 410 and the click expires the reservation in the same transaction", async () => {
    const { id, token } = await reserved(50_000, "2027-04");
    const reservation = await reservationOf(id);
    await h.conn.db
      .update(approvalTokens)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(approvalTokens.reservationId, reservation?.id as string));

    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(410);
    expect((await s.detail(id)).status).toBe("EXPIRED");
    expect((await reservationOf(id))?.releaseReason).toBe("EXPIRED");
    expect(await ledgerOf(id)).toHaveLength(0);
    expect(await s.availableIn("2027-04")).toBe(1_000_000);
  });
});

// Drizzle wraps the driver error; the trigger raises restrict_violation (23001).
const appendOnlyError = {
  cause: { code: "23001", message: expect.stringMatching(/ledger_entries is append-only/) },
};

describe("append-only ledger (L1)", () => {
  it("AC4.6 UPDATE and DELETE on ledger_entries are rejected by the database", async () => {
    const { id, token } = await reserved(10_000, "2027-05");
    await s.approval().approve.$post({ param: { token } });
    expect(await ledgerOf(id)).toHaveLength(1);

    await expect(
      h.conn.db.execute(sql`UPDATE ledger_entries SET amount_minor = 0 WHERE document_id = ${id}`),
    ).rejects.toMatchObject(appendOnlyError);
    await expect(
      h.conn.db.execute(sql`DELETE FROM ledger_entries WHERE document_id = ${id}`),
    ).rejects.toMatchObject(appendOnlyError);
    expect((await ledgerOf(id))[0]?.amountMinor).toBe(10_000);
  });
});
