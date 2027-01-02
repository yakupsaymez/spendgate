import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatMinor,
  formatMinorPlain,
  formatQuantityMilli,
  formatVatRate,
  parseMoney,
  parseQuantityMilli,
} from "../src/client/format/money";

describe("formatMinor (integer kuruş → text, no float)", () => {
  it.each([
    [0, "0,00 ₺", "₺0.00"],
    [1, "0,01 ₺", "₺0.01"],
    [99, "0,99 ₺", "₺0.99"],
    [100, "1,00 ₺", "₺1.00"],
    [350_000, "3.500,00 ₺", "₺3,500.00"],
    [100_000_050, "1.000.000,50 ₺", "₺1,000,000.50"],
    [Number.MAX_SAFE_INTEGER, "90.071.992.547.409,91 ₺", "₺90,071,992,547,409.91"],
  ])("%i", (minor, tr, en) => {
    expect(formatMinor(minor, "tr")).toBe(tr);
    expect(formatMinor(minor, "en")).toBe(en);
  });

  it("marks a REVERSAL amount with a true minus sign", () => {
    expect(formatMinor(-350_000, "tr")).toBe("−3.500,00 ₺");
    expect(formatMinor(-1, "en")).toBe("−₺0.01");
  });

  it("renders null as a dash and rejects non-integers", () => {
    expect(formatMinor(null, "tr")).toBe("—");
    expect(() => formatMinor(1.5, "tr")).toThrow();
    expect(() => formatMinor(Number.MAX_SAFE_INTEGER + 2, "en")).toThrow();
  });

  it("formats editable values without a currency", () => {
    expect(formatMinorPlain(5_002, "tr")).toBe("50,02");
    expect(formatMinorPlain(1_234_500, "en")).toBe("12,345.00");
  });
});

describe("formatAmount (an amount in the document's own currency)", () => {
  it("writes lira, and an unread currency, as before", () => {
    expect(formatAmount(125_000, "TRY", "tr")).toBe("1.250,00 ₺");
    expect(formatAmount(125_000, null, "en")).toBe("₺1,250.00");
    expect(formatAmount(null, "TRY", "tr")).toBe("—");
  });

  it("writes a foreign currency by its code, never with ₺", () => {
    expect(formatAmount(125_000, "USD", "tr")).toBe("1.250,00 USD");
    expect(formatAmount(125_000, "USD", "en")).toBe("1,250.00 USD");
    expect(formatAmount(-1, "EUR", "en")).toBe("−0.01 EUR");
    expect(formatAmount(null, "USD", "tr")).toBe("—");
  });
});

describe("parseMoney (locale text → integer kuruş)", () => {
  it.each([
    ["10.000,00", "tr", 1_000_000],
    ["10000", "tr", 1_000_000],
    ["1,5", "tr", 150],
    ["0,01", "tr", 1],
    [" 3.500 ", "tr", 350_000],
    ["10,000.00", "en", 1_000_000],
    ["1.5", "en", 150],
    ["1,000.5", "en", 100_050],
  ] as const)("%s (%s) → %i", (input, lang, minor) => {
    expect(parseMoney(input, lang)).toBe(minor);
  });

  it('locks the "1.000" trap: 1.000 TL in TR, rejected as ambiguous in EN', () => {
    expect(parseMoney("1.000", "tr")).toBe(100_000);
    expect(parseMoney("1.000", "en")).toBeNull();
  });

  it.each([
    ["", "tr"],
    ["abc", "tr"],
    ["1.2.3", "tr"],
    ["1,000.5", "tr"],
    ["1.00,5", "tr"],
    ["10,123", "tr"],
    ["-5", "tr"],
    ["1e3", "en"],
    ["1,00", "en"],
    ["99999999999999999999", "tr"],
  ] as const)("rejects %j (%s)", (input, lang) => {
    expect(parseMoney(input, lang)).toBeNull();
  });
});

describe("quantity (milli) and VAT rate", () => {
  it("formats and parses quantities with up to three decimals", () => {
    expect(formatQuantityMilli(1_500, "tr")).toBe("1,5");
    expect(formatQuantityMilli(2_000, "en")).toBe("2");
    expect(formatQuantityMilli(1_234_567, "en")).toBe("1,234.567");
    expect(parseQuantityMilli("1,5", "tr")).toBe(1_500);
    expect(parseQuantityMilli("0.001", "en")).toBe(1);
    expect(parseQuantityMilli("0", "tr")).toBeNull();
    expect(parseQuantityMilli("1,2345", "tr")).toBeNull();
  });

  it("writes the percent sign the local way", () => {
    expect(formatVatRate(20, "tr")).toBe("%20");
    expect(formatVatRate(20, "en")).toBe("20%");
  });
});
