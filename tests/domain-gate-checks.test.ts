import { describe, expect, it } from "vitest";
import { arithmeticChecks, validateExtraction } from "../src/domain/document";
import { twoLineInvoice } from "./fixtures";

const checksOf = (input: ReturnType<typeof twoLineInvoice>) =>
  arithmeticChecks(input, validateExtraction(input).lines);

describe("arithmeticChecks — the M3 gate, reported per check (A.2 §4)", () => {
  it("reports line VAT read vs computed with the ±1 kuruş tolerance", () => {
    const vat = checksOf(twoLineInvoice(5_002)).filter((c) => c.kind === "lineVat");
    expect(vat).toEqual([
      {
        kind: "lineVat",
        line: 0,
        read: 60_000,
        computed: 60_000,
        difference: 0,
        tolerance: 1,
        ok: true,
      },
      {
        kind: "lineVat",
        line: 1,
        read: 5_002,
        computed: 5_000,
        difference: 2,
        tolerance: 1,
        ok: false,
      },
    ]);
  });

  it("reports header sums with ±line-count tolerance and net + VAT = gross with zero tolerance", () => {
    const input = { ...twoLineInvoice(), netMinor: 350_003, grossMinor: 415_003 };
    const byKind = Object.fromEntries(
      checksOf(input)
        .filter((c) => c.line === null)
        .map((c) => [c.kind, c]),
    );
    expect(byKind.netSum).toMatchObject({
      read: 350_003,
      computed: 350_000,
      difference: 3,
      tolerance: 2,
      ok: false,
    });
    expect(byKind.vatSum).toMatchObject({ difference: 0, tolerance: 2, ok: true });
    expect(byKind.headerGross).toMatchObject({
      read: 415_003,
      computed: 415_003,
      tolerance: 0,
      ok: true,
    });
  });

  it("flags a negative line net (discount above the line gross)", () => {
    const base = twoLineInvoice();
    const input = {
      ...base,
      lines: base.lines.map((l, i) => (i === 1 ? { ...l, discountMinor: 60_000 } : l)),
    };
    const net = checksOf(input).find((c) => c.kind === "lineNet" && c.line === 1);
    expect(net).toMatchObject({ computed: -10_000, ok: false });
  });

  it("agrees with validateExtraction: the gate fails exactly when a check fails", () => {
    for (const input of [twoLineInvoice(), twoLineInvoice(5_001), twoLineInvoice(5_002)]) {
      const failed = checksOf(input).some((c) => !c.ok);
      expect(failed).toBe(validateExtraction(input).reason === "ARITHMETIC_MISMATCH");
    }
  });
});
