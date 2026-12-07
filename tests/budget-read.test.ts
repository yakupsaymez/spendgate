import { describe, expect, it } from "vitest";
import { envelopeLedgerSchema } from "../src/contracts/desk";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const ledger = (cookie = h.financeCookie) =>
  h.client.budget.ledger.$get({}, { headers: { cookie } });

async function posted(netMinor: number, period: string) {
  const doc = await s.uploadOk(output(netInvoice(netMinor, `${period}-12`)));
  const token = await s.submitOk(doc.id);
  expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
  return doc.id;
}

describe("GET /budget/ledger (FINANCE ledger read model)", () => {
  it("lists postings and reversals per envelope with roles only, never e-mail", async () => {
    await s.setEnvelope(1_000_000, "2026-05");
    const kept = await posted(120_000, "2026-05");
    const reversed = await posted(35_000, "2026-05");
    expect((await s.reverse(reversed, "Wrong month")).status).toBe(200);

    const res = await ledger();
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("@");
    const envelopes = envelopeLedgerSchema.array().parse(JSON.parse(text));
    expect(envelopes).toHaveLength(1);
    const [env] = envelopes;

    const keptRow = env?.postings.find((p) => p.documentId === kept);
    expect(keptRow).toMatchObject({
      netMinor: 120_000,
      invoiceDate: "2026-05-12",
      supplierTaxId: "1234567890",
      status: "POSTED",
      reversible: true,
    });
    expect(keptRow?.invoiceNo).toMatch(/^FIX/);
    expect(env?.postings.find((p) => p.documentId === reversed)).toMatchObject({
      status: "REVERSED",
      reversible: false,
    });
    expect(env?.reversals).toEqual([
      expect.objectContaining({
        documentId: reversed,
        amountMinor: -35_000,
        reason: "Wrong month",
        actorRole: "FINANCE",
      }),
    ]);
  });

  it("is FINANCE-only", async () => {
    expect((await ledger(h.operatorCookie)).status).toBe(403);
  });
});
