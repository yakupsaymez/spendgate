import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { approvalTokens, auditEvents, documents, reservations } from "../src/db/schema";
import { twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

/** Uploads a VAT-misread invoice, corrects line 2 VAT, submits it and returns id + raw token. */
async function correctedAndReserved() {
  const quarantined = await s.uploadOk(output(twoLineInvoice(5_002)));
  expect(quarantined.quarantineReason).toBe("ARITHMETIC_MISMATCH");
  const fields = quarantined.fields;
  if (!fields) throw new Error("quarantined document has no fields");
  const lines = fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l));
  expect((await s.correct(quarantined.id, { ...fields, lines })).status).toBe(200);
  await s.setEnvelope(10_000_000, "2026-11");
  return { id: quarantined.id, token: await s.submitOk(quarantined.id) };
}

const auditCount = async (documentId: string) =>
  (
    await h.conn.db
      .select({ n: count() })
      .from(auditEvents)
      .where(eq(auditEvents.documentId, documentId))
  )[0]?.n;

describe("APPROVER view (Q1, Q2)", () => {
  it("returns the validated lines and field corrections with actor role and time, never an email", async () => {
    const { token } = await correctedAndReserved();
    const res = await s.approval().$get({ param: { token } });
    expect(res.status).toBe(200);
    const view = await res.json();
    if (!("lines" in view)) throw new Error("expected the approval view body");

    expect(view.manuallyCorrected).toBe(true);
    expect(view.lines).toEqual([
      {
        description: "Item",
        quantityMilli: 2_000,
        unitPriceMinor: 150_000,
        discountMinor: 0,
        vatRate: 20,
        withholdingTenths: 0,
        netMinor: 300_000,
        vatMinor: 60_000,
      },
      {
        description: "Item",
        quantityMilli: 1_500,
        unitPriceMinor: 33_333,
        discountMinor: 0,
        vatRate: 10,
        withholdingTenths: 0,
        netMinor: 50_000,
        vatMinor: 5_000,
      },
    ]);
    expect(view.corrections).toHaveLength(1);
    const [c] = view.corrections;
    expect(c).toMatchObject({
      field: "lines.1.vatMinor",
      before: 5_002,
      after: 5_000,
      actorRole: "OPERATOR",
    });
    expect(Number.isNaN(Date.parse(String(c?.at)))).toBe(false);

    // Internal staff identity never reaches the account-less link holder.
    const raw = JSON.stringify(view);
    expect(raw).not.toContain("@");
    expect(raw).not.toMatch(/email|actorId/i);
  });

  it("GET before the deadline has no side effects: token unconsumed, still RESERVED, no audit row", async () => {
    const { id, token } = await correctedAndReserved();
    const before = await auditCount(id);

    for (let i = 0; i < 3; i += 1) {
      expect((await s.approval().$get({ param: { token } })).status).toBe(200);
    }

    expect((await s.detail(id)).status).toBe("RESERVED");
    expect(await auditCount(id)).toBe(before);
    const [res] = await h.conn.db
      .select()
      .from(reservations)
      .where(eq(reservations.documentId, id));
    expect(res?.releasedAt).toBeNull();
    const [tok] = await h.conn.db
      .select()
      .from(approvalTokens)
      .where(eq(approvalTokens.reservationId, res?.id as string));
    expect(tok?.consumedAt).toBeNull();
  });

  it("R7 GET and HEAD leave the token, document and reservation rows byte-for-byte unchanged", async () => {
    const { id, token } = await correctedAndReserved();
    const snapshot = async () => {
      const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, id));
      const [res] = await h.conn.db
        .select()
        .from(reservations)
        .where(eq(reservations.documentId, id));
      const [tok] = await h.conn.db
        .select()
        .from(approvalTokens)
        .where(eq(approvalTokens.reservationId, res?.id as string));
      return { doc, res, tok, audit: await auditCount(id) };
    };
    const before = await snapshot();

    expect((await s.approval().$get({ param: { token } })).status).toBe(200);
    const head = await h.app.request(`/approvals/${token}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");

    expect(await snapshot()).toEqual(before);
  });
});
