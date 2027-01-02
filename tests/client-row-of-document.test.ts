/**
 * Slice 29 (ADR-0026 §2): a document the Desk answer does not carry is read by id and shown full
 * screen. The row the document view needs is built from that response and the departments.
 */
import { describe, expect, it } from "vitest";
import type { DocumentDetail } from "../src/client/api";
import { rowOfDocument } from "../src/client/screens/desk/row-of-document";
import { deskRowSchema } from "../src/contracts/desk";

const DEPARTMENT = "00000000-0000-4000-8000-000000000001";
const departments = [
  { id: DEPARTMENT, name: "Operasyon", archivedAt: null },
  { id: "00000000-0000-4000-8000-000000000002", name: "Eski Ekip", archivedAt: "2026-10-01" },
];

const fields = {
  departmentId: DEPARTMENT,
  supplierTaxId: "1234567890",
  invoiceNo: "FTR-1",
  invoiceDate: "2026-11-24",
  netMinor: 10_000,
  vatMinor: 2_000,
  grossMinor: 12_000,
  documentDiscountMinor: 0,
  withheldVatMinor: 0,
  payableMinor: 12_000,
  lines: [],
};

const detail = (overrides: Partial<DocumentDetail> = {}): DocumentDetail =>
  ({
    id: "00000000-0000-4000-8000-000000000009",
    fileName: "eski.pdf",
    status: "POSTED",
    quarantineReason: null,
    currency: "TRY",
    manuallyCorrected: false,
    createdAt: "2026-11-24T09:00:00.000Z",
    source: "LLM",
    supplierName: null,
    einvoiceProfile: null,
    einvoiceType: null,
    ettn: null,
    signature: null,
    file: null,
    fields,
    computedLines: [],
    audit: [],
    ...overrides,
  }) as DocumentDetail;

describe("rowOfDocument", () => {
  it("takes the amounts, the department and the period from the stored fields", () => {
    const row = rowOfDocument(detail(), departments);
    expect(row).toMatchObject({
      id: "00000000-0000-4000-8000-000000000009",
      status: "POSTED",
      invoiceNo: "FTR-1",
      supplierTaxId: "1234567890",
      invoiceDate: "2026-11-24",
      period: "2026-11",
      departmentName: "Operasyon",
      departmentArchived: false,
      netMinor: 10_000,
      grossMinor: 12_000,
    });
    // What the response does not carry stays empty, never guessed.
    expect(row).toMatchObject({
      closing: null,
      precheck: null,
      registeredDocument: null,
      expiresAt: null,
      resendTargets: [],
      deliveryFailures: [],
    });
    expect(deskRowSchema.safeParse(row).success).toBe(true);
  });

  it('leaves the department unknown ("—") and the amounts empty without stored fields', () => {
    const row = rowOfDocument(detail({ fields: null, status: "DISCARDED" }), departments);
    expect(row).toMatchObject({
      departmentName: "—",
      departmentArchived: false,
      invoiceNo: null,
      supplierTaxId: null,
      invoiceDate: null,
      period: null,
      netMinor: null,
      grossMinor: null,
    });
  });

  it("marks an archived department", () => {
    const row = rowOfDocument(
      detail({ fields: { ...fields, departmentId: "00000000-0000-4000-8000-000000000002" } }),
      departments,
    );
    expect(row).toMatchObject({ departmentName: "Eski Ekip", departmentArchived: true });
  });

  it("masks an 11-digit tax id", () => {
    const row = rowOfDocument(
      detail({ fields: { ...fields, supplierTaxId: "12345678901" } }),
      departments,
    );
    expect(row.supplierTaxId).toBe("123******01");
  });
});
