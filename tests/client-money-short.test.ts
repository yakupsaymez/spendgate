import { describe, expect, it } from "vitest";
import { shortAmount, shortPercent } from "../src/client/format/money";

describe("short amount (AC29.12: what is left rounds down, what is missing rounds up)", () => {
  // Amounts are in kuruş.
  it.each([
    [65_349_999, "653 bin", "654 bin", "653 thousand", "654 thousand"],
    [65_300_000, "653 bin", "653 bin", "653 thousand", "653 thousand"],
    [2_525_000, "25 bin", "26 bin", "25 thousand", "26 thousand"],
    [1_000_000, "10 bin", "10 bin", "10 thousand", "10 thousand"],
    [355_000_000, "3,5 milyon", "3,6 milyon", "3.5 million", "3.6 million"],
    [300_000_000, "3 milyon", "3 milyon", "3 million", "3 million"],
    [12_345_000_000, "123 milyon", "124 milyon", "123 million", "124 million"],
    [9_999_999_999, "99,9 milyon", "100 milyon", "99.9 million", "100 million"],
    [99_999_999, "999 bin", "1 milyon", "999 thousand", "1 million"],
    [99_999_999_999, "999 milyon", "1 milyar", "999 million", "1 billion"],
    [125_000_000_000, "1,2 milyar", "1,3 milyar", "1.2 billion", "1.3 billion"],
  ])("%i", (minor, trDown, trUp, enDown, enUp) => {
    expect(shortAmount(minor, "tr", "down")).toBe(trDown);
    expect(shortAmount(minor, "tr", "up")).toBe(trUp);
    expect(shortAmount(minor, "en", "down")).toBe(enDown);
    expect(shortAmount(minor, "en", "up")).toBe(enUp);
  });

  it("writes an amount under ten thousand in full", () => {
    expect(shortAmount(999_999, "tr", "down")).toBe("9.999,99");
    expect(shortAmount(999_999, "en", "up")).toBe("9,999.99");
    expect(shortAmount(0, "tr", "down")).toBe("0,00");
  });

  it("keeps the minus sign and rounds the size of the amount", () => {
    expect(shortAmount(-2_525_000, "tr", "up")).toBe("−26 bin");
  });
});

describe("short percent", () => {
  it("rounds down and writes the sign the local way", () => {
    expect(shortPercent(819, 1_000, "tr")).toBe("%81");
    expect(shortPercent(819, 1_000, "en")).toBe("81%");
    expect(shortPercent(1_500, 1_000, "en")).toBe("150%");
  });

  it("says under one percent for a small share, and zero only for nothing", () => {
    expect(shortPercent(9, 1_000, "tr")).toBe("<%1");
    expect(shortPercent(9, 1_000, "en")).toBe("<1%");
    expect(shortPercent(0, 1_000, "tr")).toBe("%0");
  });

  it("has no percent of an empty budget", () => {
    expect(shortPercent(100, 0, "tr")).toBeNull();
  });
});
