// ADR-0016 §4, §7, §9 (AC23.1–AC23.4, AC23.9) through POST /documents: the signature verdict is
// written on every XML row (PARSE_FAILED included), decides SIGNATURE_INVALID by priority and is
// audited under `after.signature`. The harness signs uploads with the repository test root.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditEvents, documents } from "../src/db/schema";
import { freshEttn, withKeys } from "./fixtures/einvoice/keys";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const TEMEL = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
let seq = 0;
/** temel-satis with its own invoice number and ETTN, so no two rows share a duplicate key. */
const fresh = (xml = TEMEL) => {
  seq += 1;
  const invoiceNo = `SGF2026002300${String(seq).padStart(3, "0")}`;
  return withKeys(xml, { invoiceNo, ettn: freshEttn() });
};

type SignArg = Parameters<typeof s.uploadFile>[3];
async function upload(xml: string, sign?: SignArg) {
  const res = await s.uploadFile(new File([xml], `imza-${seq}.xml`), undefined, undefined, sign);
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, id));
  const audit = await h.conn.db.select().from(auditEvents).where(eq(auditEvents.documentId, id));
  if (!doc) throw new Error("no row");
  const after = audit[audit.length - 1]?.after as Record<string, unknown>;
  return { doc, after };
}

describe("AC23.1 — a valid signature to the test root", () => {
  it("is EXTRACTED with VALID, TEST trust, the signer and an audited verdict", async () => {
    const { doc, after } = await upload(fresh());
    expect(doc).toMatchObject({
      status: "EXTRACTED",
      quarantineReason: null,
      signatureStatus: "VALID",
      signatureTrust: "TEST",
      signerName: "SpendGate Test Tedarikçi A.Ş.",
      signerId: "9000000001",
      signerCertSerial: "2FBF13756EB36099",
    });
    expect(after.signature).toEqual({ status: "VALID", trust: "TEST", causes: [] });
  });
});

describe("AC23.2 — a changed byte after signing", () => {
  it("is QUARANTINED (SIGNATURE_INVALID) with INVALID DIGEST_MISMATCH and no trust", async () => {
    const { doc, after } = await upload(fresh(), { tamper: ["1950.15", "1950.16"] });
    expect(doc).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "SIGNATURE_INVALID",
      signatureStatus: "INVALID",
      signatureTrust: null,
      signerName: null,
    });
    expect(after.signature).toEqual({ status: "INVALID", causes: ["DIGEST_MISMATCH"] });
  });
});

describe("AC23.3 — no signature", () => {
  it("is QUARANTINED (SIGNATURE_INVALID) with MISSING and no signer", async () => {
    const { doc, after } = await upload(fresh(), false);
    expect(doc).toMatchObject({
      quarantineReason: "SIGNATURE_INVALID",
      signatureStatus: "MISSING",
      signerName: null,
      signerId: null,
      signerCertSerial: null,
      signatureTrust: null,
    });
    expect(after.signature).toEqual({ status: "MISSING", causes: [] });
  });
});

describe("AC23.4 — a chain outside the store", () => {
  it("is UNTRUSTED NO_PATH and keeps the signer without trust", async () => {
    const { doc, after } = await upload(fresh(), { cert: "leaf-rogue.pem" });
    expect(doc).toMatchObject({
      quarantineReason: "SIGNATURE_INVALID",
      signatureStatus: "UNTRUSTED",
      signerName: "Rogue Signer",
      signatureTrust: null,
    });
    expect(after.signature).toEqual({ status: "UNTRUSTED", causes: ["NO_PATH"] });
  });
});

describe("ADR-0016 §1 — SigningTime against IssueDate (2026-11-20)", () => {
  it("eight days later is INVALID SIGNING_TIME_RANGE; the signer stays", async () => {
    const { doc, after } = await upload(fresh(), { signingTime: "2026-11-28T10:00:00+03:00" });
    expect(doc).toMatchObject({
      quarantineReason: "SIGNATURE_INVALID",
      signatureStatus: "INVALID",
      signerId: "9000000001",
      signatureTrust: null,
    });
    expect(after.signature).toEqual({ status: "INVALID", causes: ["SIGNING_TIME_RANGE"] });
  });

  it("an offset-less time is VALID and audited as SIGNING_TIME_NO_OFFSET", async () => {
    const { doc, after } = await upload(fresh(), { signingTime: "2026-11-20T10:00:00" });
    expect(doc.signatureStatus).toBe("VALID");
    expect(after.signature).toMatchObject({ causes: ["SIGNING_TIME_NO_OFFSET"] });
  });
});

describe("ADR-0016 §4 — priority and where the verdict is written", () => {
  it("PARSE_FAILED outranks SIGNATURE_INVALID; the status is still written", async () => {
    const broken = fresh().replace("<cbc:DocumentCurrencyCode>TRY</cbc:DocumentCurrencyCode>", "");
    const { doc, after } = await upload(broken, false);
    expect(doc).toMatchObject({ quarantineReason: "PARSE_FAILED", signatureStatus: "MISSING" });
    expect(after.signature).toEqual({ status: "MISSING", causes: [] });
  });

  it("a valid signature on an unmappable document is PARSE_FAILED with VALID kept", async () => {
    const broken = fresh().replace("<cbc:DocumentCurrencyCode>TRY</cbc:DocumentCurrencyCode>", "");
    const { doc } = await upload(broken);
    expect(doc).toMatchObject({
      quarantineReason: "PARSE_FAILED",
      signatureStatus: "VALID",
      signatureTrust: "TEST",
    });
  });

  it("SIGNATURE_INVALID outranks UNSUPPORTED_CONTENT", async () => {
    const iade = fresh().replace(
      "<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>",
      "<cbc:InvoiceTypeCode>IADE</cbc:InvoiceTypeCode>",
    );
    const { doc, after } = await upload(iade, false);
    expect(doc.quarantineReason).toBe("SIGNATURE_INVALID");
    expect(after.causes).toEqual([{ cause: "TYPE", value: "IADE" }]);
  });

  it("a valid signature leaves UNSUPPORTED_CONTENT as it was", async () => {
    const iade = fresh().replace(
      "<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>",
      "<cbc:InvoiceTypeCode>IADE</cbc:InvoiceTypeCode>",
    );
    const { doc } = await upload(iade);
    expect(doc).toMatchObject({
      quarantineReason: "UNSUPPORTED_CONTENT",
      signatureStatus: "VALID",
    });
  });

  it("SIGNATURE_INVALID outranks DUPLICATE_CONFLICT and holds no key", async () => {
    const xml = fresh();
    const holder = await upload(xml);
    expect(holder.doc.status).toBe("EXTRACTED");
    const copy = await upload(`${xml}\n`, false);
    expect(copy.doc.quarantineReason).toBe("SIGNATURE_INVALID");
    expect(copy.after.duplicateKey).toBeUndefined();
  });
});

// Review finding (DUR #3, fix 2): a document that maps but fails the extraction contract reached
// PARSE_FAILED without `after.signature`, so a tampered one showed the STRUCTURE note and no code.
describe("ADR-0016 §4 — after.signature on the contract PARSE_FAILED path (SG4)", () => {
  /** Maps (map.ts only trims the date) but fails `invoiceDate: z.iso.date()`. */
  const impossibleDate = () =>
    fresh().replace("<cbc:IssueDate>2026-11-20<", "<cbc:IssueDate>2026-02-30<");
  // The signer derives SigningTime from IssueDate; an impossible one would be INVALID by itself.
  const signingTime = "2026-11-20T10:20:00+03:00";

  it("a signed document is PARSE_FAILED with its verdict written and audited", async () => {
    const { doc, after } = await upload(impossibleDate(), { signingTime });
    expect(doc).toMatchObject({
      quarantineReason: "PARSE_FAILED",
      signatureStatus: "VALID",
      signatureTrust: "TEST",
    });
    expect(after.signature).toEqual({ status: "VALID", trust: "TEST", causes: [] });
  });

  it("a tampered one keeps DIGEST_MISMATCH and the TAMPERED note on the detail", async () => {
    const tamper: [string, string] = ["1950.15", "1950.16"];
    const { doc, after } = await upload(impossibleDate(), { signingTime, tamper });
    expect(doc).toMatchObject({ quarantineReason: "PARSE_FAILED", signatureStatus: "INVALID" });
    expect(after.signature).toEqual({ status: "INVALID", causes: ["DIGEST_MISMATCH"] });
    const detail = (await s.detail(doc.id)) as unknown as { signature: unknown };
    expect(detail.signature).toMatchObject({ noteGroup: "TAMPERED", causes: ["DIGEST_MISMATCH"] });
  });
});

describe("AC23.9 — the LLM path is NOT_CHECKED", () => {
  it("a PDF row carries no signature", async () => {
    const pdf = new File(["%PDF-1.4 imza yok"], `imza-pdf-${seq}.pdf`, { type: "application/pdf" });
    const script = output({
      supplierTaxId: "1234567890",
      invoiceNo: `SGF2026002399${seq}`,
      invoiceDate: "2026-11-20",
      currency: "TRY",
      documentDiscountMinor: 0,
      netMinor: 10_000,
      vatMinor: 2_000,
      grossMinor: 12_000,
      withheldVatMinor: 0,
      payableMinor: 12_000,
      lines: [],
    });
    const res = await s.uploadFile(pdf, script);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, id));
    expect(doc).toMatchObject({ source: "LLM", signatureStatus: "NOT_CHECKED", signerName: null });
  });
});
