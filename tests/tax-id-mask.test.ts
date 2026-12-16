import { describe, expect, it } from "vitest";
import { deskRowSchema, envelopeLedgerSchema, listedTaxIdSchema } from "../src/contracts/desk";
import { maskTaxId, maskTaxIdOrNull } from "../src/domain/tax-id";
import { twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

// AC20.1 / ADR-0013 §2: an 11-digit TCKN is masked in every list and on the approver screen; the
// full value is only in the staff document detail. A 10-digit VKN is never masked.
const TCKN = "10000000146";
const MASKED = "100******46";
const CORRECTED_TCKN = "20000000428";
const CORRECTED_MASKED = "200******28";

describe("maskTaxId (AC20.1)", () => {
  it("keeps 3 + 2 digits of a TCKN and leaves a VKN or null as is", () => {
    expect(maskTaxId(TCKN)).toBe(MASKED);
    expect(maskTaxId("1234567890")).toBe("1234567890");
    expect(maskTaxIdOrNull(null)).toBeNull();
  });

  it("every list and approver response contract refuses a full TCKN", () => {
    const posting = envelopeLedgerSchema.shape.postings.element.shape.supplierTaxId;
    const contracts = {
      desk: deskRowSchema.shape.supplierTaxId,
      envelopes: posting,
      ledgerAndApprover: listedTaxIdSchema.shape.supplierTaxId,
    };
    for (const [name, schema] of Object.entries(contracts)) {
      expect(schema.safeParse(TCKN).success, name).toBe(false);
      expect(schema.safeParse(MASKED).success, name).toBe(true);
      expect(schema.safeParse("1234567890").success, name).toBe(true);
    }
  });
});

const s = setupDocumentsSuite();
const { h } = s;
const fin = () => ({ headers: { cookie: h.financeCookie } });
const deskRows = async () =>
  (await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } })).json();

/** A TCKN invoice whose VAT and tax id were corrected (approver history), reserved then posted. */
async function postedTcknDocument() {
  const quarantined = await s.uploadOk(output(twoLineInvoice(5_002)));
  const fields = quarantined.fields;
  if (!fields) throw new Error("quarantined document has no fields");
  const lines = fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l));
  // Two tax-id corrections land in the approver history: the first keeps the VAT misread (still
  // quarantined), the second fixes it and passes the gate.
  const first = { ...fields, supplierTaxId: TCKN };
  expect((await s.correct(quarantined.id, first)).status).toBe(200);
  const second = { ...first, supplierTaxId: CORRECTED_TCKN, lines };
  expect((await s.correct(quarantined.id, second)).status).toBe(200);
  await s.setEnvelope(10_000_000, "2026-11");
  const token = await s.submitOk(quarantined.id);
  return { id: quarantined.id, token };
}

describe("TCKN masking across responses (AC20.1)", () => {
  it("desk, approver view and its history are masked; the detail is full; ledger, page and CSV are masked", async () => {
    const { id, token } = await postedTcknDocument();

    const desk = await deskRows();
    expect(desk.find((r) => r.id === id)?.supplierTaxId).toBe(CORRECTED_MASKED);

    const res = await s.approval().$get({ param: { token } });
    expect(res.status).toBe(200);
    const text = await res.text();
    const view = JSON.parse(text) as {
      supplierTaxId: string;
      corrections: { field: string; before: unknown; after: unknown }[];
    };
    // The approver header and the e-Fatura text preview both draw from this one field.
    expect(view.supplierTaxId).toBe(CORRECTED_MASKED);
    const taxIdHistory = view.corrections.filter((c) => c.field === "supplierTaxId");
    expect(taxIdHistory.map((c) => [c.before, c.after])).toEqual([
      ["1234567890", MASKED],
      [MASKED, CORRECTED_MASKED],
    ]);
    expect(text).not.toContain(TCKN);
    expect(text).not.toContain(CORRECTED_TCKN);

    expect((await s.detail(id)).fields?.supplierTaxId).toBe(CORRECTED_TCKN);

    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    const ledgers = await (await h.client.budget.ledger.$get(undefined, fin())).json();
    const posting = ledgers.flatMap((e) => e.postings).find((p) => p.documentId === id);
    expect(posting?.supplierTaxId).toBe(CORRECTED_MASKED);

    const page = await (await h.client.budget.entries.$get({ query: {} }, fin())).json();
    if (!("rows" in page)) throw new Error("expected a ledger page");
    expect(page.rows.map((r) => r.supplierTaxId)).toContain(CORRECTED_MASKED);
    expect(JSON.stringify(page)).not.toContain(CORRECTED_TCKN);

    const csv = await (await h.client.budget["entries.csv"].$get({ query: {} }, fin())).text();
    expect(csv).toContain(CORRECTED_MASKED);
    expect(csv).not.toContain(CORRECTED_TCKN);
  });

  it("a VKN stays unmasked in the desk list", async () => {
    const doc = await s.uploadOk(output(twoLineInvoice(5_000)));
    const desk = await deskRows();
    expect(desk.find((r) => r.id === doc.id)?.supplierTaxId).toBe("1234567890");
  });

  it("the document detail needs a staff session: no cookie or only an approval token is 401", async () => {
    const { id, token } = await postedTcknDocument();
    const bare = await h.client.documents[":id"].$get({ param: { id } });
    expect(bare.status).toBe(401);
    const res = await h.app.request(`/documents/${id}?approval=${token}`);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain(CORRECTED_TCKN);
  });
});
