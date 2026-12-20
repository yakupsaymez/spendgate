// AC15.1–AC15.10 end to end (ADR-0010 §2–§11): e-Fatura XML through POST /documents.
// The LLM adapter is never called on this path; every outcome is read back from the database.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditEvents, documentLines, documents } from "../src/db/schema";
import { freshEttn, withKeys } from "./fixtures/einvoice/keys";
import {
  byteFixtures,
  EINVOICE_FIXTURES,
  VARIANTS,
  variantXml,
} from "./fixtures/einvoice/synthetic";
import { setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const fixture = (path: string) => readFileSync(join(EINVOICE_FIXTURES, path));
const variant = (name: string) =>
  variantXml(VARIANTS.find((v) => v.name === name) as (typeof VARIANTS)[number]);
const asFile = (bytes: Uint8Array | string, name: string) =>
  // The client's type and the extension are never read: a .pdf name with text/plain still is XML.
  new File([typeof bytes === "string" ? bytes : Uint8Array.from(bytes)], name, {
    type: "text/plain",
  });

let n = 0;
async function send(bytes: Uint8Array | string) {
  n += 1;
  const before = s.extractCalls();
  const res = await s.uploadFile(asFile(bytes, `e-fatura-${n}.pdf`));
  expect(s.extractCalls()).toBe(before); // AC15.1: LLM call count 0
  return res;
}
async function created(bytes: Uint8Array | string) {
  const res = await send(bytes);
  expect(res.status).toBe(201);
  const body = (await res.json()) as { id: string };
  const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, body.id));
  const audit = await h.conn.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.documentId, body.id));
  if (!doc) throw new Error("no row");
  return { doc, audit, body: body as Record<string, unknown> };
}
const countRows = async () => (await h.conn.db.select({ id: documents.id }).from(documents)).length;

describe("AC15.1 / AC15.2 — XML becomes EXTRACTED without the LLM", () => {
  it("temel-satis: source EINVOICE_XML, amounts from decimal text, e-Fatura header columns", async () => {
    const { doc, audit, body } = await created(fixture("temel-satis.xml"));
    expect(doc).toMatchObject({
      status: "EXTRACTED",
      quarantineReason: null,
      source: "EINVOICE_XML",
      fileMime: "application/xml",
      einvoiceProfile: "TEMELFATURA",
      einvoiceType: "SATIS",
      supplierName: "AAA Anonim Şirketi",
      supplierTaxId: "1288331521",
      invoiceNo: "SGF2026000000101",
      netMinor: 163650,
      vatMinor: 31365,
      grossMinor: 195015,
      payableMinor: 195015,
    });
    const lines = await h.conn.db
      .select()
      .from(documentLines)
      .where(eq(documentLines.documentId, doc.id));
    expect(lines.map((l) => [l.quantityMilli, l.unitPriceMinor, l.vatRate])).toEqual([
      [10000, 15000, 20],
      [3000, 4550, 10],
    ]);
    expect(audit.map((a) => a.event)).toEqual(["EXTRACTED"]);
    expect(body).toMatchObject({ source: "EINVOICE_XML", einvoiceType: "SATIS" });
  });

  it("AC15.2 tevkifat: AC10.1 arithmetic, budget basis stays the header net", async () => {
    const { doc } = await created(fixture("tevkifat.xml"));
    expect(doc).toMatchObject({
      status: "EXTRACTED",
      einvoiceType: "TEVKIFAT",
      netMinor: 100000,
      withheldVatMinor: 18000,
      payableMinor: 102000,
    });
  });

  it("AC15.7 a zero charge is ignored and its count audited", async () => {
    // Slice 16 E4: its own ETTN, or temel-satis (live since AC15.1 above) holds it.
    const xml = withKeys(variant("ek-bedel-sifir"), {
      invoiceNo: "SGF2026000000901",
      ettn: freshEttn(),
    });
    const { doc, audit } = await created(xml);
    expect(doc.status).toBe("EXTRACTED");
    expect(audit[0]?.after).toMatchObject({ status: "EXTRACTED", zeroCharges: 1 });
  });

  it("P2-4 lines without a 0015 TaxTotal: VAT from the single rate, line numbers audited", async () => {
    const { doc, audit } = await created(variant("belge-iskonto-satir-vergisiz"));
    expect(doc).toMatchObject({ status: "EXTRACTED", netMinor: 41083, vatMinor: 8217 });
    expect(audit[0]?.after).toMatchObject({ status: "EXTRACTED", lineTaxMissing: [1, 2, 3] });
    const lines = await h.conn.db
      .select({ read: documentLines.vatMinorRead })
      .from(documentLines)
      .where(eq(documentLines.documentId, doc.id))
      .orderBy(documentLines.position);
    // The computed VAT is written as the line's read VAT (P2-4).
    expect(lines.map((l) => l.read)).toEqual([6000, 667, 1750]);
  });
});

describe("UNSUPPORTED_CONTENT with every cause and its raw value (AC15.3–AC15.7, AC15.10)", () => {
  it("AC15.3 IADE: raw type code audited, header columns kept", async () => {
    // ADR-0016 §1: the test PKI starts on 2026-01-01; a 2009 IssueDate would make the harness's
    // signature UNTRUSTED (CERT_TIME), and SIGNATURE_INVALID outranks UNSUPPORTED_CONTENT.
    const iade = fixture("gib/IadeFaturasiOrnegi.xml").toString("utf8");
    const redated = iade.replace("<cbc:IssueDate>2009-01-09<", "<cbc:IssueDate>2026-11-20<");
    const { doc, audit } = await created(redated);
    expect(doc).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "UNSUPPORTED_CONTENT",
      source: "EINVOICE_XML",
      einvoiceType: "IADE",
    });
    const after = audit[0]?.after as { causes: { cause: string; value: string }[] };
    expect(after.causes).toContainEqual({ cause: "TYPE", value: "IADE" });
  });

  it("AC15.6 hassasiyet-tutar: a 3-decimal money amount → PRECISION_UNSUPPORTED, never rounded", async () => {
    const { doc, audit } = await created(variant("hassasiyet-tutar"));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" });
    expect(doc.netMinor).toBeNull();
    expect(audit[0]?.after).toMatchObject({
      causes: [{ cause: "PRECISION_UNSUPPORTED", value: "136.505" }],
    });
  });

  it.each(["150", "100.5", "18"])(
    "#70 VAT Percent %s → VAT_RATE with the raw text, never PARSE_FAILED (AC15.5, §8)",
    async (percent) => {
      const text = fixture("temel-satis.xml").toString("utf8");
      expect(text.split("<cbc:Percent>20</cbc:Percent>")).toHaveLength(3);
      const xml = text.replaceAll(
        "<cbc:Percent>20</cbc:Percent>",
        `<cbc:Percent>${percent}</cbc:Percent>`,
      );
      const { doc, audit } = await created(xml);
      expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" });
      const after = audit[0]?.after as { causes: { cause: string; value: string }[] };
      // Header and line carry the same rate; orderCauses keeps one entry per (cause, value).
      expect(after.causes).toEqual([{ cause: "VAT_RATE", value: percent }]);
    },
  );

  it.each([
    ["hassasiyet-fiyat", "PRECISION_UNSUPPORTED"],
    ["ek-bedel-pozitif", "CHARGE"],
    ["alici-uyusmaz", "RECIPIENT_MISMATCH"],
    ["earsiv", "PROFILE"],
    ["stopaj", "TAX_TYPE"],
  ])("%s → %s", async (name, cause) => {
    const { doc, audit } = await created(variant(name));
    expect(doc.quarantineReason).toBe("UNSUPPORTED_CONTENT");
    const after = audit[0]?.after as { causes: { cause: string }[] };
    expect(after.causes.map((c) => c.cause)).toEqual([cause]);
  });
});

describe("PARSE_FAILED: 201 with a quarantined row, never a 500 (ADR-0010 §5, §11)", () => {
  it("profil-tip-eksik: profile and type columns stay NULL", async () => {
    const { doc, audit } = await created(variant("profil-tip-eksik"));
    expect(doc).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "PARSE_FAILED",
      source: "EINVOICE_XML",
      einvoiceProfile: null,
      einvoiceType: null,
      netMinor: null,
    });
    expect(audit[0]?.after).toMatchObject({ cause: "XML_MISSING_FIELD", field: "ProfileID" });
  });

  it("P2-2 ISTISNA-2: a missing TaxTypeCode → XML_MISSING_FIELD", async () => {
    const { doc, audit } = await created(fixture("gib/ISTISNA-2.xml"));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
    expect(audit[0]?.after).toMatchObject({ cause: "XML_MISSING_FIELD", field: "TaxTypeCode" });
  });

  it("E1 uzun-tip: the audit holds only the first 64 characters and the length", async () => {
    const { audit } = await created(variant("uzun-tip"));
    expect(audit[0]?.after).toEqual({
      status: "QUARANTINED",
      quarantineReason: "PARSE_FAILED",
      cause: "XML_TEXT_BOUND",
      field: "InvoiceTypeCode",
      head: "A".repeat(64),
      length: 10_240,
      // ADR-0016 §4: the verdict is written on PARSE_FAILED too (the harness signed it).
      signature: { status: "VALID", trust: "TEST", causes: [] },
    });
    expect(JSON.stringify(audit).length).toBeLessThan(2000);
  });
});

describe("AC15.8 / AC15.9 — 413/415 with no row, no stored file and no LLM call", () => {
  const bytes = byteFixtures();
  it.each([
    ["reject/doctype.xml", 415],
    ["reject/xxe-file.xml", 415],
    ["reject/xxe-network.xml", 415],
    ["reject/billion-laughs.xml", 415],
    ["reject/yanlis-ad-alani.xml", 415],
    ["reject/ad-alanisiz.xml", 415],
    ["reject/iso-8859-9.xml", 415],
    ["reject/gib/1_TEMEL_FATURA_ZARF.xml", 415],
    ["reject/gib/KabulUygulamaYanitiOrnegi.xml", 415],
    ["reject/gib/Irsaliye-Ornek1.xml", 415],
  ])("%s → %i", async (path, status) => {
    const rows = await countRows();
    const res = await send(fixture(path));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: "UNSUPPORTED_FILE_TYPE" });
    expect(await countRows()).toBe(rows);
  });

  it.each([
    ["utf-16le-bom", 415, "UNSUPPORTED_FILE_TYPE"],
    ["invalid-utf8", 415, "UNSUPPORTED_FILE_TYPE"],
    ["zip", 415, "UNSUPPORTED_FILE_TYPE"],
    ["depth-33", 415, "UNSUPPORTED_FILE_TYPE"],
    ["size-5mib-plus-1", 413, "FILE_TOO_LARGE"],
  ] as const)("%s → %i", async (name, status, error) => {
    const rows = await countRows();
    const res = await send(bytes[name] as Uint8Array);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(await countRows()).toBe(rows);
  });
});

describe("duplicates on the XML path (AC9.3, D2)", () => {
  it("the same XML file again while live → 409 DUPLICATE_FILE before any write", async () => {
    const xml = fixture("temel-kdv-sifir.xml");
    const first = await created(xml);
    expect(first.doc.status).toBe("EXTRACTED");
    const res = await send(xml);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "DUPLICATE_FILE", documentId: first.doc.id });
  });

  it("a second file with the same supplier and invoice no → DUPLICATE_CONFLICT", async () => {
    // Slice 16 E4: its own ETTN, or temel-satis (live since AC15.1 above) holds it.
    const xml = withKeys(variant("hassasiyet-sinirda"), {
      invoiceNo: "SGF2026000000902",
      ettn: freshEttn(),
    });
    const first = await created(xml);
    expect(first.doc.status).toBe("EXTRACTED");
    const second = await created(`${xml}\n`);
    expect(second.doc.quarantineReason).toBe("DUPLICATE_CONFLICT");
    const quarantined = await h.conn.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, second.doc.id), eq(documents.source, "EINVOICE_XML")));
    expect(quarantined).toHaveLength(1);
  });
});
