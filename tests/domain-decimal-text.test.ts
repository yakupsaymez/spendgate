// ADR-0010 §7, §9 (AC15.1, AC15.6): XML decimal text → scaled integer, without float, never rounded.
import { describe, expect, it } from "vitest";
import { parseDecimalText } from "../src/domain/decimal-text";

describe("parseDecimalText (pure)", () => {
  it.each([
    ["1500.00", 2, 150000],
    ["45.5", 2, 4550],
    ["3", 3, 3000],
    ["0", 2, 0],
    ["0.01", 2, 1],
    ["007.10", 2, 710],
    [" \t\n1950.15\r\n ", 2, 195015],
    ["18.0", 0, 18],
    ["90", 0, 90],
  ])("%j at scale %i → %i", (text, scale, value) => {
    expect(parseDecimalText(text, scale)).toEqual({ ok: true, value });
  });

  it("counts fraction digits after dropping trailing zeros (ADR-0010 §9)", () => {
    expect(parseDecimalText("45.5000", 2)).toEqual({ ok: true, value: 4550 });
    expect(parseDecimalText("3.000", 3)).toEqual({ ok: true, value: 3000 });
    expect(parseDecimalText("45.5012", 2)).toEqual({ ok: false, error: "PRECISION" });
    expect(parseDecimalText("3.0005", 3)).toEqual({ ok: false, error: "PRECISION" });
    expect(parseDecimalText("136.505", 2)).toEqual({ ok: false, error: "PRECISION" });
    expect(parseDecimalText("18.5", 0)).toEqual({ ok: false, error: "PRECISION" });
  });

  it.each([
    "",
    "   ",
    "-1.00",
    "+1.00",
    "1e3",
    "1E3",
    "1,500.00",
    "1.500,00",
    "1 500",
    ".5",
    "5.",
    "1.2.3",
    "NaN",
    "Infinity",
    "0x10",
    "١٢٣",
    "1 000",
  ])("%j is not a decimal → FORMAT", (text) => {
    expect(parseDecimalText(text, 2)).toEqual({ ok: false, error: "FORMAT" });
  });

  it("refuses values beyond the safe integer range instead of losing digits", () => {
    expect(parseDecimalText("90071992547409.91", 2)).toEqual({ ok: true, value: 9007199254740991 });
    expect(parseDecimalText("90071992547409.92", 2)).toEqual({ ok: false, error: "FORMAT" });
    expect(parseDecimalText("9".repeat(400), 2)).toEqual({ ok: false, error: "FORMAT" });
  });

  it("is exact where float math is not", () => {
    // 0.1 + 0.2 style traps: 1.15 * 100 = 114.99999999999999 in float.
    expect(parseDecimalText("1.15", 2)).toEqual({ ok: true, value: 115 });
    expect(parseDecimalText("4.35", 2)).toEqual({ ok: true, value: 435 });
    expect(parseDecimalText("1.005", 3)).toEqual({ ok: true, value: 1005 });
  });
});
