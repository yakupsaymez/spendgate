import { describe, expect, it } from "vitest";
import type { DocumentFields } from "../src/contracts/documents";
import { discountedInvoice, withholdingInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const { uploadOk, correct, detail, setEnvelope, availableIn, submit } = setupDocumentsSuite();

describe("Slice 10 — withholding and document discount (AC10.1, AC10.2)", () => {
  it("AC10.1 a 5/10 withholding invoice is EXTRACTED and SUBMIT blocks the header net", async () => {
    const period = "2031-01";
    expect((await setEnvelope(500_000, period)).status).toBe(200);
    const doc = await uploadOk(output(withholdingInvoice({ invoiceDate: "2031-01-10" })));
    expect(doc.status).toBe("EXTRACTED");
    expect(doc.fields).toMatchObject({
      netMinor: 100_000,
      grossMinor: 120_000,
      withheldVatMinor: 10_000,
      payableMinor: 110_000,
      documentDiscountMinor: 0,
    });
    expect(doc.fields?.lines[0]?.withholdingTenths).toBe(5);
    expect((await submit(doc.id)).status).toBe(200);
    // M4/M5: the budget moves by the header net, not by gross or payable.
    expect(await availableIn(period)).toBe(400_000);
  });

  it("AC10.1 payable 1 kuruş off is QUARANTINED (ARITHMETIC_MISMATCH)", async () => {
    const doc = await uploadOk(output(withholdingInvoice({ payableMinor: 110_001 })));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
  });

  it("AC10.2 multi-rate invoice with a document discount is EXTRACTED", async () => {
    const doc = await uploadOk(output(discountedInvoice()));
    expect(doc.status).toBe("EXTRACTED");
    expect(doc.fields?.documentDiscountMinor).toBe(3_600);
    expect(doc.fields?.netMinor).toBe(356_400);
  });

  it("AC10.2 allocated VAT beyond tolerance is ARITHMETIC_MISMATCH and the correction round-trips", async () => {
    const doc = await uploadOk(output(discountedInvoice(4)));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    const fields = doc.fields as DocumentFields;
    expect(fields.documentDiscountMinor).toBe(3_600);
    const fixed = { ...fields, vatMinor: 64_449, grossMinor: 420_849, payableMinor: 420_849 };
    expect((await correct(doc.id, fixed)).status).toBe(200);
    const after = await detail(doc.id);
    expect(after).toMatchObject({ status: "EXTRACTED", manuallyCorrected: true });
    expect(after.fields).toMatchObject({ documentDiscountMinor: 3_600, payableMinor: 420_849 });
    const audited = after.audit
      .filter((a) => a.event === "FIELD_CORRECTED")
      .map((a) => (a.after as { field: string }).field)
      .sort();
    expect(audited).toEqual(["grossMinor", "payableMinor", "vatMinor"]);
  });

  it("AC10.1 a withholding correction keeps the line ratio and the withheld amount", async () => {
    const doc = await uploadOk(output(withholdingInvoice({ withheldVatMinor: 10_002 })));
    expect(doc.quarantineReason).toBe("ARITHMETIC_MISMATCH");
    const fields = doc.fields as DocumentFields;
    expect(fields.lines[0]?.withholdingTenths).toBe(5);
    const res = await correct(doc.id, {
      ...fields,
      withheldVatMinor: 10_000,
      payableMinor: 110_000,
    });
    expect(res.status).toBe(200);
    expect((await detail(doc.id)).status).toBe("EXTRACTED");
  });
});
