// ADR-0010 §6, §8, §9, §11 (AC15.3–AC15.6, AC15.10, E1, E4): the e-Fatura allow-lists, pure.
// E4: every InvoiceTypeCode and ProfileID of the GİB codelist is a table row, read from the
// vendored schematron codelist itself, so a code GİB adds can never pass silently.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  boundCode,
  boundSupplierName,
  orderCauses,
  profileCause,
  recipientCause,
  resolveWithholding,
  typeCause,
  UNSUPPORTED_CAUSES,
  vatRateOf,
  WITHHOLDING_CODE_PERCENTS,
  withholdingTenthsOf,
} from "../src/domain/einvoice-gate";

const codelist = readFileSync("tests/oracle/gib/UBL-TR_Codelist.xml", "utf8");
const listOf = (name: string): string[] => {
  const match = new RegExp(`name="${name}"\\s+value="',([^']*),'"`).exec(codelist);
  if (!match?.[1]) throw new Error(`codelist ${name} not found`);
  return match[1].split(",");
};

describe("E4 InvoiceTypeCode table (UBL-TR_Codelist.xml:10, AC15.3)", () => {
  const types = listOf("InvoiceTypeCodeList");
  it("reads all 20 codes from the codelist", () => expect(types).toHaveLength(20));
  it.each(types)("%s", (type) => {
    const allowed = type === "SATIS" || type === "TEVKIFAT";
    expect(typeCause(type)).toEqual(allowed ? null : { cause: "TYPE", value: type });
  });
  it.each(["YENITIP", "satis", "SATIS ", "", "A".repeat(64)])("unknown %j is TYPE", (type) => {
    expect(typeCause(type)).toEqual({ cause: "TYPE", value: type });
  });
});

describe("E4 ProfileID table (UBL-TR_Codelist.xml:5-6, AC15.4)", () => {
  const profiles = [...listOf("ProfileIDType"), ...listOf("ProfileIDTypeEarchive")];
  it("reads 11 + 1 profiles, EARSIVFATURA included", () => {
    expect(profiles).toHaveLength(12);
    expect(profiles).toContain("EARSIVFATURA");
  });
  it.each(profiles)("%s", (profile) => {
    const allowed = profile === "TEMELFATURA" || profile === "TICARIFATURA";
    expect(profileCause(profile)).toEqual(allowed ? null : { cause: "PROFILE", value: profile });
  });
  it("an unknown profile is PROFILE", () => {
    expect(profileCause("STDKODFATURA")).toEqual({ cause: "PROFILE", value: "STDKODFATURA" });
  });
});

describe("withholding allow-list (UBL-TR_Codelist.xml:17, ADR-0010 §8)", () => {
  it("is a copy of the codelist's WithholdingTaxTypeWithPercent", () => {
    expect([...WITHHOLDING_CODE_PERCENTS].sort()).toEqual(
      listOf("WithholdingTaxTypeWithPercent").sort(),
    );
  });
  it.each([
    ["606", "90", 9],
    ["606", "90.00", 9],
    ["613", "70", 7],
    ["601", "40", 4],
    ["801", "100", 10],
    ["624", "20", 2],
    ["650", "50", 5],
  ])("%s at %s%% → %i tenths", (code, percent, tenths) => {
    expect(withholdingTenthsOf(code, percent)).toBe(tenths);
  });
  it.each([
    ["699", "90"], // not a code
    ["606", "50"], // code exists, pair does not
    ["650", "40"], // pair absent
    ["0015", "20"],
    ["606", "9O"],
    ["606", "90.5"],
  ])("%s at %s%% is TAX_TYPE (null)", (code, percent) => {
    expect(withholdingTenthsOf(code, percent)).toBeNull();
  });
  it("a listed pair outside SUPPORTED_WITHHOLDING_TENTHS is refused (null)", () => {
    // 650 at 20%: listed by GİB (65020) and 2/10 is supported; 650 at 30% (65030) is also 3/10.
    expect(withholdingTenthsOf("650", "20")).toBe(2);
    expect(withholdingTenthsOf("627", "40")).toBe(4);
  });
});

describe("withholding resolution per line (ADR-0010 §8)", () => {
  it("uses the line's own code when present", () => {
    expect(resolveWithholding(["606"], "606")).toEqual({ ok: true, code: "606" });
    expect(resolveWithholding([], "613")).toEqual({ ok: true, code: "613" });
  });
  it("falls back to the single header code, or none", () => {
    expect(resolveWithholding(["606"], null)).toEqual({ ok: true, code: "606" });
    expect(resolveWithholding([], null)).toEqual({ ok: true, code: null });
  });
  it("several header codes without a line code are WITHHOLDING_AMBIGUOUS", () => {
    expect(resolveWithholding(["606", "613"], null)).toEqual({
      ok: false,
      cause: { cause: "WITHHOLDING_AMBIGUOUS", value: "606,613" },
    });
  });
  it("a line code that is not a header code is WITHHOLDING_INCONSISTENT", () => {
    expect(resolveWithholding(["606"], "613")).toEqual({
      ok: false,
      cause: { cause: "WITHHOLDING_INCONSISTENT", value: "613" },
    });
  });
});

describe("VAT rate (ADR-0010 §8, AC15.5)", () => {
  it.each([
    ["20", 20],
    ["20.00", 20],
    ["10", 10],
    ["1", 1],
    ["0", 0],
  ])("%s → %i", (text, rate) => expect(vatRateOf(text)).toEqual({ ok: true, rate }));
  it.each(["18", "8", "18.0", "20.5"])("%j is VAT_RATE", (text) => {
    expect(vatRateOf(text)).toEqual({ ok: false, cause: { cause: "VAT_RATE", value: text } });
  });
  it.each(["", "abc", "-20"])("unreadable %j is FORMAT (→ PARSE_FAILED, ADR-0010 §5)", (text) => {
    expect(vatRateOf(text)).toEqual({ ok: false, error: "FORMAT" });
  });
});

describe("recipient (ADR-0010 §6, AC15.10)", () => {
  it("exactly one candidate equal to COMPANY_TAX_ID passes", () => {
    expect(recipientCause(["1234567890"], "1234567890")).toBeNull();
  });
  it.each([
    [["9205121120"], "9205121120"],
    [[], ""],
    [["1234567890", "12345678901"], "1234567890,12345678901"],
  ])("%j is RECIPIENT_MISMATCH", (candidates, value) => {
    expect(recipientCause(candidates, "1234567890")).toEqual({
      cause: "RECIPIENT_MISMATCH",
      value,
    });
  });
  it("an unset COMPANY_TAX_ID is RECIPIENT_UNCONFIGURED, never a pass", () => {
    expect(recipientCause(["1234567890"], undefined)).toEqual({
      cause: "RECIPIENT_UNCONFIGURED",
      value: "1234567890",
    });
  });
});

describe("untrusted text bounds (ADR-0010 §11, E1)", () => {
  it("a code is trimmed, at most 64 characters of [A-Z0-9_]", () => {
    expect(boundCode(" SATIS\n")).toEqual({ ok: true, value: "SATIS" });
    expect(boundCode("A".repeat(64))).toEqual({ ok: true, value: "A".repeat(64) });
    expect(boundCode("ILAC_TIBBICIHAZ")).toEqual({ ok: true, value: "ILAC_TIBBICIHAZ" });
  });
  it.each([
    ["A".repeat(65), 65],
    ["A".repeat(10_240), 10_240],
    ["SATİS", 5],
    ["satis", 5],
    ["", 0],
    ["SA TIS", 6],
  ])("%j is refused with its first 64 characters and length", (raw, length) => {
    expect(boundCode(raw)).toEqual({ ok: false, head: raw.trim().slice(0, 64), length });
  });
  it("a supplier name is at most 256 Unicode code points", () => {
    expect(boundSupplierName("Ş".repeat(256))).toEqual({ ok: true, value: "Ş".repeat(256) });
    expect(boundSupplierName("😀".repeat(256))).toEqual({ ok: true, value: "😀".repeat(256) });
    expect(boundSupplierName("Ş".repeat(257))).toEqual({
      ok: false,
      head: "Ş".repeat(64),
      length: 257,
    });
  });
});

describe("cause values are bounded too (ADR-0010 §11, E1)", () => {
  it("a raw value over 64 characters keeps its first 64 and its length", () => {
    const id = "9".repeat(10_000);
    expect(orderCauses([{ cause: "RECIPIENT_MISMATCH", value: id }])).toEqual([
      { cause: "RECIPIENT_MISMATCH", value: "9".repeat(64), length: 10_000 },
    ]);
    expect(orderCauses([{ cause: "TYPE", value: "A".repeat(64) }])).toEqual([
      { cause: "TYPE", value: "A".repeat(64) },
    ]);
  });
});

describe("cause order (ADR-0010 §11)", () => {
  it("is the fixed list", () => {
    expect(UNSUPPORTED_CAUSES).toEqual([
      "TYPE",
      "PROFILE",
      "CURRENCY",
      "TAX_TYPE",
      "VAT_RATE",
      "WITHHOLDING_AMBIGUOUS",
      "WITHHOLDING_INCONSISTENT",
      "CHARGE",
      "PRECISION_UNSUPPORTED",
      "LINE_TAX_AMBIGUOUS",
      "RECIPIENT_MISMATCH",
      "RECIPIENT_UNCONFIGURED",
    ]);
  });
  it("sorts by that list, keeps every distinct value once, in first-seen order", () => {
    expect(
      orderCauses([
        { cause: "RECIPIENT_MISMATCH", value: "9205121120" },
        { cause: "VAT_RATE", value: "18" },
        { cause: "TYPE", value: "IADE" },
        { cause: "VAT_RATE", value: "8" },
        { cause: "VAT_RATE", value: "18" },
      ]),
    ).toEqual([
      { cause: "TYPE", value: "IADE" },
      { cause: "VAT_RATE", value: "18" },
      { cause: "VAT_RATE", value: "8" },
      { cause: "RECIPIENT_MISMATCH", value: "9205121120" },
    ]);
  });
});
