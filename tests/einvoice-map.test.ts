// ADR-0010 §5–§11 (AC15.1–AC15.7, AC15.10, E1): XML bytes → extraction, causes or PARSE_FAILED.
// No database: the outcome of every fixture in tests/fixtures/einvoice/SOURCE.md, before routing.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractionSchema } from "../src/contracts/documents";
import { validateExtraction } from "../src/domain/document";
import { type EinvoiceOutcome, extractEinvoice } from "../src/server/einvoice/extract";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";

const COMPANY = "1234567890";
const encoder = new TextEncoder();
const file = (path: string) => new Uint8Array(readFileSync(join(EINVOICE_FIXTURES, path)));
const variant = (name: string) => {
  const found = VARIANTS.find((v) => v.name === name);
  if (!found) throw new Error(`no variant ${name}`);
  return encoder.encode(variantXml(found));
};
const run = (bytes: Uint8Array, company: string | undefined = COMPANY) =>
  extractEinvoice(bytes, company);

function mapped(outcome: EinvoiceOutcome) {
  if (outcome.kind !== "MAPPED") throw new Error(`expected MAPPED, got ${JSON.stringify(outcome)}`);
  return outcome;
}
const causesOf = (outcome: EinvoiceOutcome) => mapped(outcome).causes;
/** What persistExtraction would decide: schema → domain gate, after the XML causes. */
function verdict(outcome: EinvoiceOutcome): string {
  if (outcome.kind !== "MAPPED") return outcome.kind;
  if (outcome.causes.length > 0) return "UNSUPPORTED_CONTENT";
  const parsed = extractionSchema.safeParse(outcome.extraction);
  if (!parsed.success) return "SCHEMA_INVALID";
  return validateExtraction(parsed.data).reason ?? "EXTRACTED";
}

describe("derived fixtures → EXTRACTED (AC15.1, AC15.2, AC15.7)", () => {
  it("temel-satis: decimal text → kuruş and milli, no LLM shape lost", () => {
    const out = mapped(run(file("temel-satis.xml")));
    expect(out.causes).toEqual([]);
    expect(out.einvoice).toEqual({
      profile: "TEMELFATURA",
      type: "SATIS",
      supplierName: "AAA Anonim Şirketi",
      ettn: "3b1f6e2a-9c4d-4e7b-8a15-2d6c0f9e7a41", // AC16.1: canonical lower case
    });
    expect(out.extraction).toMatchObject({
      supplierTaxId: "1288331521",
      invoiceNo: "SGF2026000000101",
      invoiceDate: "2026-11-20",
      currency: "TRY",
      documentDiscountMinor: 0,
      netMinor: 163650,
      vatMinor: 31365,
      grossMinor: 195015,
      withheldVatMinor: 0,
      payableMinor: 195015,
    });
    expect(out.extraction?.lines).toEqual([
      expect.objectContaining({
        quantityMilli: 10000,
        unitPriceMinor: 15000,
        discountMinor: 0,
        netMinor: 150000,
        vatMinor: 30000,
        vatRate: 20,
        withholdingTenths: 0,
      }),
      expect.objectContaining({
        quantityMilli: 3000,
        unitPriceMinor: 4550,
        netMinor: 13650,
        vatMinor: 1365,
        vatRate: 10,
      }),
    ]);
    expect(verdict(out)).toBe("EXTRACTED");
  });

  it("tevkifat: header withholding 606/90% → 9 tenths; VAT from 0015 subtotals, not TaxTotal (AC15.2)", () => {
    const out = mapped(run(file("tevkifat.xml")));
    expect(out.extraction).toMatchObject({
      netMinor: 100000,
      vatMinor: 20000,
      grossMinor: 120000,
      withheldVatMinor: 18000,
      payableMinor: 102000,
    });
    expect(out.extraction?.lines[0]).toMatchObject({ withholdingTenths: 9, vatRate: 20 });
    expect(verdict(out)).toBe("EXTRACTED");
  });

  it("ticari-satis-iskonto: line allowance → discountMinor; AllowanceTotalAmount is not read", () => {
    const out = mapped(run(file("ticari-satis-iskonto.xml")));
    expect(out.einvoice.profile).toBe("TICARIFATURA");
    expect(out.extraction?.lines[0]?.discountMinor).toBe(15000);
    expect(out.extraction?.documentDiscountMinor).toBe(0);
    expect(verdict(out)).toBe("EXTRACTED");
  });

  it("belge-iskonto: document allowance → documentDiscountMinor (C1)", () => {
    const out = mapped(run(file("belge-iskonto.xml")));
    expect(out.extraction).toMatchObject({
      documentDiscountMinor: 1000,
      netMinor: 41083,
      vatMinor: 8217,
      grossMinor: 49300,
    });
    expect(verdict(out)).toBe("EXTRACTED");
  });

  it.each(["temel-kdv-sifir.xml", "xml-stylesheet.xml"])("%s → EXTRACTED", (name) => {
    expect(verdict(run(file(name)))).toBe("EXTRACTED");
  });

  it.each(["hassasiyet-sinirda", "tedarikci-adi-256", "ek-bedel-sifir"])("variant %s", (name) => {
    expect(verdict(run(variant(name)))).toBe("EXTRACTED");
  });

  it.each([
    // tevkifat line 1: 1000.00 × 20 / 100 = 200.00
    ["tevkifat-satir-vergisiz", [1], [20000]],
    // belge-iskonto: 300.00 → 60.00, 33.33 → 6.666 → 6.67 (half-up), 87.50 → 17.50
    ["belge-iskonto-satir-vergisiz", [1, 2, 3], [6000, 667, 1750]],
  ])("P2-4 %s: line VAT from the single rate (M2), lines audited", (name, missing, vats) => {
    const out = mapped(run(variant(name)));
    expect(out.causes).toEqual([]);
    expect(out.lineTaxMissing).toEqual(missing);
    expect(out.extraction?.lines.map((l) => l.vatMinor)).toEqual(vats);
    expect(verdict(out)).toBe("EXTRACTED");
  });

  it("P2-4 lines with their own 0015 TaxTotal report no missing tax", () => {
    expect(mapped(run(file("tevkifat.xml"))).lineTaxMissing).toEqual([]);
  });

  it("a zero charge is ignored and counted for the audit (AC15.7)", () => {
    expect(mapped(run(variant("ek-bedel-sifir"))).zeroCharges).toBe(1);
    expect(mapped(run(file("temel-satis.xml"))).zeroCharges).toBe(0);
  });
});

describe("UNSUPPORTED_CONTENT causes, fixed order, raw value (ADR-0010 §11)", () => {
  it.each([
    ["earsiv", [{ cause: "PROFILE", value: "EARSIVFATURA" }]],
    ["bilinmeyen-tip", [{ cause: "TYPE", value: "YENITIP" }]],
    ["tip-64", [{ cause: "TYPE", value: "A".repeat(64) }]],
    ["stopaj", [{ cause: "TAX_TYPE", value: "0003" }]],
    ["para-birimi-uyusmaz", [{ cause: "CURRENCY", value: "USD" }]],
    // P2-4: a line without tax in a two-rate document has no single rate to use
    ["satir-vergi-belirsiz", [{ cause: "LINE_TAX_AMBIGUOUS", value: "2" }]],
    ["tevkifat-kod-disi", [{ cause: "TAX_TYPE", value: "699" }]],
    ["tevkifat-belirsiz", [{ cause: "WITHHOLDING_AMBIGUOUS", value: "606,613" }]],
    ["tevkifat-tutarsiz", [{ cause: "WITHHOLDING_INCONSISTENT", value: "613" }]],
    ["ek-bedel-pozitif", [{ cause: "CHARGE", value: "50.00" }]],
    ["ek-bedel-satir", [{ cause: "CHARGE", value: "25.00" }]],
    ["hassasiyet-fiyat", [{ cause: "PRECISION_UNSUPPORTED", value: "45.5012" }]],
    ["hassasiyet-miktar", [{ cause: "PRECISION_UNSUPPORTED", value: "3.0005" }]],
    ["hassasiyet-tutar", [{ cause: "PRECISION_UNSUPPORTED", value: "136.505" }]],
    ["alici-uyusmaz", [{ cause: "RECIPIENT_MISMATCH", value: "9205121120" }]],
    ["alici-cift", [{ cause: "RECIPIENT_MISMATCH", value: "1234567890,12345678901" }]],
    ["alici-kimliksiz", [{ cause: "RECIPIENT_MISMATCH", value: "" }]],
  ])("%s", (name, causes) => {
    const out = run(variant(name));
    expect(causesOf(out)).toEqual(causes);
    expect(verdict(out)).toBe("UNSUPPORTED_CONTENT");
  });

  it("excess precision is never rounded: the extraction is withheld (ADR-0010 §9)", () => {
    expect(mapped(run(variant("hassasiyet-fiyat"))).extraction).toBeNull();
    expect(mapped(run(variant("hassasiyet-tutar"))).extraction).toBeNull();
  });

  it("an unset COMPANY_TAX_ID is RECIPIENT_UNCONFIGURED", () => {
    expect(causesOf(extractEinvoice(file("temel-satis.xml"), undefined))).toEqual([
      { cause: "RECIPIENT_UNCONFIGURED", value: COMPANY },
    ]);
  });

  it.each([
    ["gib/IadeFaturasiOrnegi.xml", { cause: "TYPE", value: "IADE" }],
    ["gib/OZELMATRAH.xml", { cause: "TYPE", value: "OZELMATRAH" }],
    ["gib/OTV.xml", { cause: "TAX_TYPE", value: "0071" }],
    ["gib/IHRACAT.xml", { cause: "PROFILE", value: "IHRACAT" }],
    ["gib/SARJ.xml", { cause: "PROFILE", value: "ENERJI" }],
    ["gib/SARJ.xml", { cause: "TYPE", value: "SARJ" }],
    ["gib/HKS-Ornek1.xml", { cause: "PROFILE", value: "HKS" }],
    ["gib/HASTANE.xml", { cause: "VAT_RATE", value: "8.0" }], // raw text, as written
    ["gib/1_TEMEL_FATURA.xml", { cause: "CURRENCY", value: "TRL" }],
    ["gib/YTB_Satis_Efatura.xml", { cause: "PROFILE", value: "YATIRIMTESVIK" }],
    ["gib/TicariFaturaOrnegi.xml", { cause: "RECIPIENT_MISMATCH", value: "9205121120" }],
    ["gib/TicariFaturaOrnegi.xml", { cause: "VAT_RATE", value: "18" }],
  ])("GİB %s carries %j", (name, cause) => {
    const out = run(file(name));
    expect(causesOf(out)).toContainEqual(cause);
    expect(verdict(out)).toBe("UNSUPPORTED_CONTENT");
  });

  it("collects every cause without stopping at the first, in the fixed order", () => {
    const kinds = causesOf(run(file("gib/TicariFaturaOrnegi.xml"))).map((c) => c.cause);
    expect(kinds.indexOf("VAT_RATE")).toBeLessThan(kinds.indexOf("RECIPIENT_MISMATCH"));
  });
});

const bound = (field: string, head: string, length: number) =>
  ({ cause: "XML_TEXT_BOUND", field, head, length }) as const;

describe("PARSE_FAILED wins over every UNSUPPORTED cause (ADR-0010 §5, §6, §11)", () => {
  it.each([
    ["tedarikci-cift", { cause: "XML_SUPPLIER_ID", field: "AccountingSupplierParty" }],
    ["profil-tip-eksik", { cause: "XML_MISSING_FIELD", field: "ProfileID" }],
    ["uzun-tip", bound("InvoiceTypeCode", "A".repeat(64), 10_240)],
    ["tip-karakter", bound("InvoiceTypeCode", "SATİS", 5)],
    ["uzun-profil", bound("ProfileID", "T".repeat(64), 65)],
    ["uzun-para-birimi", bound("DocumentCurrencyCode", "T".repeat(64), 65)],
    ["uzun-vergi-kodu", bound("TaxTypeCode", "0".repeat(64), 65)],
    ["uzun-tevkifat-kodu", bound("TaxTypeCode", "6".repeat(64), 65)],
    ["uzun-tedarikci-adi", bound("PartyName", "Ş".repeat(64), 257)],
    // P2-2: an empty TaxTypeCode is a missing required field, as ProfileID is (ADR-0010 §5)
    ["vergi-kodu-bos", { cause: "XML_MISSING_FIELD", field: "TaxTypeCode" }],
    ["tevkifat-kodu-bos", { cause: "XML_MISSING_FIELD", field: "TaxTypeCode" }],
  ])("%s", (name, failure) => {
    expect(run(variant(name))).toEqual({ kind: "PARSE_FAILED", failure });
  });

  it("P2-2 ISTISNA-2: a TaxScheme without TaxTypeCode → XML_MISSING_FIELD", () => {
    expect(run(file("gib/ISTISNA-2.xml"))).toEqual({
      kind: "PARSE_FAILED",
      failure: { cause: "XML_MISSING_FIELD", field: "TaxTypeCode" },
    });
  });

  it("ISTISNA-1: a 9-digit supplier VKN fails the shared taxId rule (B5)", () => {
    expect(run(file("gib/ISTISNA-1.xml"))).toEqual({
      kind: "PARSE_FAILED",
      failure: { cause: "XML_SUPPLIER_ID", field: "AccountingSupplierParty" },
    });
  });

  const temel = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
  const edit = (from: string, to: string) => {
    expect(temel.split(from)).toHaveLength(2);
    return encoder.encode(temel.replace(from, to));
  };
  it.each([
    ["-1500.00", "XML_NUMBER"],
    ["1.500,00", "XML_NUMBER"],
    ["1e3", "XML_NUMBER"],
    ["", "XML_NUMBER"],
  ])("TaxExclusiveAmount %j → %s", (value, cause) => {
    const bytes = edit(
      '<cbc:TaxExclusiveAmount currencyID="TRY">1636.50<',
      `<cbc:TaxExclusiveAmount currencyID="TRY">${value}<`,
    );
    expect(run(bytes)).toEqual({
      kind: "PARSE_FAILED",
      failure: { cause, field: "TaxExclusiveAmount" },
    });
  });

  it("a ChargeIndicator other than true/false → PARSE_FAILED (ADR-0010 §10)", () => {
    const text = new TextDecoder().decode(variant("ek-bedel-pozitif"));
    const bytes = encoder.encode(
      text.replace("<cbc:ChargeIndicator>true<", "<cbc:ChargeIndicator>1<"),
    );
    expect(run(bytes)).toEqual({
      kind: "PARSE_FAILED",
      failure: { cause: "XML_CHARGE_INDICATOR", field: "ChargeIndicator" },
    });
  });

  it("a missing LegalMonetaryTotal amount → XML_MISSING_FIELD, never a 500", () => {
    const bytes = edit('\t\t<cbc:PayableAmount currencyID="TRY">1950.15</cbc:PayableAmount>\n', "");
    expect(run(bytes)).toEqual({
      kind: "PARSE_FAILED",
      failure: { cause: "XML_MISSING_FIELD", field: "PayableAmount" },
    });
  });
});

describe("413 / 415 before mapping (AC15.8, AC15.9)", () => {
  it.each([
    "reject/doctype.xml",
    "reject/xxe-file.xml",
    "reject/billion-laughs.xml",
    "reject/yanlis-ad-alani.xml",
    "reject/gib/1_TEMEL_FATURA_ZARF.xml",
  ])("%s → REJECTED 415", (name) => {
    expect(run(file(name))).toMatchObject({ kind: "REJECTED", status: 415 });
  });
});
