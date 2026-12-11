// AC15.11 (ADR-0010 §13): an e-Fatura's fields come from the XML; manual field correction is
// closed. Only the department moves, and only under Q1 (ARITHMETIC_MISMATCH, DUPLICATE_CONFLICT);
// PARSE_FAILED and UNSUPPORTED_CONTENT leave by DISCARD alone.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DocumentFields } from "../src/contracts/documents";
import { lockedFields } from "../src/domain/document";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";
import { type DocBody, setupDocumentsSuite } from "./harness";

describe("lockedFields (pure)", () => {
  const changes = (...fields: string[]) => fields.map((field) => ({ field, before: 1, after: 2 }));
  it("the LLM path locks nothing", () => {
    expect(lockedFields("LLM", changes("netMinor", "lines.0.vatMinor"))).toEqual([]);
  });
  it("an XML document may change only its department", () => {
    expect(lockedFields("EINVOICE_XML", changes("departmentId"))).toEqual([]);
    const locked = lockedFields("EINVOICE_XML", changes("departmentId", "netMinor", "invoiceNo"));
    expect(locked).toEqual(["netMinor", "invoiceNo"]);
  });
});

const s = setupDocumentsSuite();
const { h } = s;

const temel = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
let n = 0;
async function uploadXml(xml: string): Promise<DocBody> {
  n += 1;
  const res = await s.uploadFile(new File([xml], `correct-${n}.xml`));
  expect(res.status).toBe(201);
  return (await res.json()) as unknown as DocBody;
}
/** A temel-satis copy with its own invoice number, so files and keys stay distinct. */
const temelNo = (no: string) => temel.replace("SGF2026000000101", no);

describe("AC15.11 CORRECT on an e-Fatura (route)", () => {
  it("DUPLICATE_CONFLICT: a field change → 409 FIELDS_LOCKED, nothing written", async () => {
    await uploadXml(temelNo("SGF2026000000701"));
    const dup = await uploadXml(`${temelNo("SGF2026000000701")}\n`);
    expect(dup.quarantineReason).toBe("DUPLICATE_CONFLICT");
    const fields = dup.fields as DocumentFields;
    const res = await s.correct(dup.id, { ...fields, invoiceNo: "SGF2026000000799" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "FIELDS_LOCKED" });
    const after = await s.detail(dup.id);
    expect(after.audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
  });

  it("DUPLICATE_CONFLICT: moving the department alone is allowed (Q1) and re-runs the gate", async () => {
    await uploadXml(temelNo("SGF2026000000702"));
    const dup = await uploadXml(`${temelNo("SGF2026000000702")}\n`);
    const fields = dup.fields as DocumentFields;
    const res = await s.correct(dup.id, { ...fields, departmentId: h.otherDepartmentId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown as DocBody;
    expect(body.quarantineReason).toBe("DUPLICATE_CONFLICT");
    expect(body.manuallyCorrected).toBe(false);
    expect(body.audit.filter((a) => a.event === "FIELD_CORRECTED")).toEqual([
      expect.objectContaining({ after: { field: "departmentId", value: h.otherDepartmentId } }),
    ]);
  });

  it("ARITHMETIC_MISMATCH: an amount fix → 409 FIELDS_LOCKED", async () => {
    const xml = temelNo("SGF2026000000703").replace(
      '<cbc:TaxInclusiveAmount currencyID="TRY">1950.15<',
      '<cbc:TaxInclusiveAmount currencyID="TRY">1950.16<',
    );
    const doc = await uploadXml(xml);
    expect(doc.quarantineReason).toBe("ARITHMETIC_MISMATCH");
    const fields = doc.fields as DocumentFields;
    const res = await s.correct(doc.id, { ...fields, grossMinor: 195015 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "FIELDS_LOCKED" });
  });

  it.each([
    ["UNSUPPORTED_CONTENT", "alici-uyusmaz"],
    ["PARSE_FAILED", "profil-tip-eksik"],
  ])("%s: CORRECT → 409, DISCARD is the only exit", async (reason, name) => {
    const xml = variantXml(VARIANTS.find((v) => v.name === name) as (typeof VARIANTS)[number]);
    const doc = await uploadXml(xml.replace("SGF2026000000101", `SGF20260000007${n}9`));
    expect(doc.quarantineReason).toBe(reason);
    const fields: DocumentFields = (doc.fields as DocumentFields | null) ?? {
      departmentId: h.otherDepartmentId,
      supplierTaxId: "1288331521",
      invoiceNo: "X1",
      invoiceDate: "2026-11-20",
      documentDiscountMinor: 0,
      netMinor: 0,
      vatMinor: 0,
      grossMinor: 0,
      withheldVatMinor: 0,
      payableMinor: 0,
      lines: [
        {
          description: "x",
          quantityMilli: 1000,
          unitPriceMinor: 0,
          discountMinor: 0,
          netMinor: 0,
          vatMinor: 0,
          vatRate: 20,
          withholdingTenths: 0,
        },
      ],
    };
    const res = await s.correct(doc.id, { ...fields, departmentId: h.otherDepartmentId });
    expect(res.status).toBe(409);
    expect((await s.discard(doc.id)).status).toBe(200);
  });
});
