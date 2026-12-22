import { describe, expect, it } from "vitest";
import { documentFieldsSchema, normalizeInvoiceNo } from "../src/contracts/documents";
import {
  applyDuplicateGate,
  arithmeticChecks,
  canCorrect,
  canDiscard,
  diffFields,
  roundHalfUp,
  unsupportedContent,
  validateExtraction,
} from "../src/domain/document";
import {
  discountedInvoice,
  invoice,
  line,
  threeLineInvoice,
  twoLineInvoice,
  withholdingInvoice,
} from "./fixtures";

describe("roundHalfUp", () => {
  it("rounds exact halves up and everything below down", () => {
    expect(roundHalfUp(49_999_500n, 1000n)).toBe(50_000n);
    expect(roundHalfUp(49_999_499n, 1000n)).toBe(49_999n);
    expect(roundHalfUp(5n, 10n)).toBe(1n);
    expect(roundHalfUp(4n, 10n)).toBe(0n);
    expect(roundHalfUp(0n, 100n)).toBe(0n);
  });
});

describe("validateExtraction — arithmetic gate (M2/M3)", () => {
  it("AC1.1 consistent 2-line invoice passes and computes half-up line values", () => {
    const result = validateExtraction(twoLineInvoice());
    expect(result.reason).toBeNull();
    expect(result.lines).toEqual([
      { netMinor: 300_000, vatMinor: 60_000 },
      { netMinor: 50_000, vatMinor: 5_000 },
    ]);
  });

  it("AC1.2 line VAT off by 1 kuruş is within tolerance", () => {
    expect(validateExtraction(twoLineInvoice(5_001)).reason).toBeNull();
    expect(validateExtraction(twoLineInvoice(4_999)).reason).toBeNull();
  });

  it("AC1.3 line VAT off by 2 kuruş is ARITHMETIC_MISMATCH", () => {
    expect(validateExtraction(twoLineInvoice(5_002)).reason).toBe("ARITHMETIC_MISMATCH");
    expect(validateExtraction(twoLineInvoice(4_998)).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC1.4 line-sum vs header net tolerance equals line count", () => {
    expect(validateExtraction(threeLineInvoice(3)).reason).toBeNull();
    expect(validateExtraction(threeLineInvoice(-3)).reason).toBeNull();
    expect(validateExtraction(threeLineInvoice(4)).reason).toBe("ARITHMETIC_MISMATCH");
    expect(validateExtraction(threeLineInvoice(-4)).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("line-sum vs header VAT tolerance equals line count", () => {
    const base = threeLineInvoice(0);
    const vat = (delta: number) =>
      invoice(base.lines, {
        netMinor: 300_000,
        vatMinor: 60_000 + delta,
        grossMinor: 360_000 + delta,
      });
    expect(validateExtraction(vat(3)).reason).toBeNull();
    expect(validateExtraction(vat(4)).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC1.5 header net + VAT must equal gross with zero tolerance", () => {
    const inv = twoLineInvoice();
    expect(validateExtraction({ ...inv, grossMinor: inv.grossMinor + 1 }).reason).toBe(
      "ARITHMETIC_MISMATCH",
    );
    expect(validateExtraction({ ...inv, grossMinor: inv.grossMinor - 1 }).reason).toBe(
      "ARITHMETIC_MISMATCH",
    );
  });

  it("discount larger than line gross is ARITHMETIC_MISMATCH", () => {
    const inv = invoice([line({ discountMinor: 100_001, netMinor: 0, vatMinor: 0 })]);
    expect(validateExtraction(inv).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("handles products beyond 2^53 exactly via bigint", () => {
    const inv = invoice(
      [
        line({
          quantityMilli: 1_000_000_000,
          unitPriceMinor: 999_999_999,
          vatRate: 0,
          netMinor: 999_999_999_000_000,
          vatMinor: 0,
        }),
      ],
      { netMinor: 999_999_999_000_000, vatMinor: 0, grossMinor: 999_999_999_000_000 },
    );
    expect(validateExtraction(inv).reason).toBeNull();
  });
});

describe("validateExtraction — unsupported content (AC1.7)", () => {
  it("non-TRY currency is UNSUPPORTED_CONTENT", () => {
    expect(validateExtraction({ ...twoLineInvoice(), currency: "USD" }).reason).toBe(
      "UNSUPPORTED_CONTENT",
    );
  });

  it("an unsupported withholding ratio (6/10) is UNSUPPORTED_CONTENT", () => {
    const inv = withholdingInvoice();
    const lines = inv.lines.map((l) => ({ ...l, withholdingTenths: 6 }));
    expect(validateExtraction({ ...inv, lines, withheldVatMinor: 12_000 }).reason).toBe(
      "UNSUPPORTED_CONTENT",
    );
  });

  it("an unsupported VAT rate (18%) is UNSUPPORTED_CONTENT", () => {
    const inv = invoice([line({ vatRate: 18, vatMinor: 18_000 })], {
      netMinor: 100_000,
      vatMinor: 18_000,
      grossMinor: 118_000,
    });
    expect(validateExtraction(inv).reason).toBe("UNSUPPORTED_CONTENT");
  });

  it("AC23D.3: unsupportedContent lists currency, VAT and withholding once each", () => {
    const bad = { vatRate: 18, withholdingTenths: 6 };
    expect(unsupportedContent({ currency: "USD", lines: [bad, bad] })).toEqual([
      { kind: "CURRENCY", value: "USD" },
      { kind: "VAT_RATE", value: 18 },
      { kind: "WITHHOLDING", value: 6 },
    ]);
    // Two different unsupported rates are two causes.
    const lines = [bad, { vatRate: 8, withholdingTenths: 0 }];
    expect(unsupportedContent({ currency: "TRY", lines })).toEqual([
      { kind: "VAT_RATE", value: 18 },
      { kind: "VAT_RATE", value: 8 },
      { kind: "WITHHOLDING", value: 6 },
    ]);
    expect(unsupportedContent(twoLineInvoice())).toEqual([]);
    // A stored document without a currency gives no currency cause.
    expect(unsupportedContent({ currency: null, lines: [] })).toEqual([]);
  });

  it("UNSUPPORTED_CONTENT wins over ARITHMETIC_MISMATCH", () => {
    const inv = { ...twoLineInvoice(5_002), currency: "USD" };
    expect(validateExtraction(inv).reason).toBe("UNSUPPORTED_CONTENT");
  });
});

describe("validateExtraction — withholding and document discount (AC10.1, AC10.2)", () => {
  it("AC10.1 a 5/10 withholding invoice passes: net + vat == gross, payable == gross − withheld", () => {
    expect(validateExtraction(withholdingInvoice()).reason).toBeNull();
  });

  it("AC10.1 payable 1 kuruş off is ARITHMETIC_MISMATCH (0 tolerance)", () => {
    const off = validateExtraction(withholdingInvoice({ payableMinor: 110_001 }));
    expect(off.reason).toBe("ARITHMETIC_MISMATCH");
    const checks = arithmeticChecks(withholdingInvoice({ payableMinor: 110_001 }), off.lines);
    expect(checks.find((c) => c.kind === "headerPayable")).toMatchObject({
      ok: false,
      difference: 1,
      tolerance: 0,
    });
  });

  it("AC10.1 a withheld total beyond the line-count tolerance is ARITHMETIC_MISMATCH", () => {
    const inv = withholdingInvoice({ withheldVatMinor: 10_002, payableMinor: 109_998 });
    expect(validateExtraction(inv).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC10.2 multi-rate invoice with a document discount passes on allocated lines", () => {
    const result = validateExtraction(discountedInvoice());
    expect(result.reason).toBeNull();
    // Stored computed lines stay M2 (before the document discount).
    expect(result.lines).toEqual([
      { netMinor: 300_000, vatMinor: 60_000 },
      { netMinor: 50_000, vatMinor: 5_000 },
      { netMinor: 10_000, vatMinor: 100 },
    ]);
  });

  it("AC10.2 header VAT beyond tolerance of the allocated VAT is ARITHMETIC_MISMATCH", () => {
    expect(validateExtraction(discountedInvoice(3)).reason).toBeNull();
    expect(validateExtraction(discountedInvoice(4)).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC10.2 a discount above the line nets is ARITHMETIC_MISMATCH, not UNSUPPORTED_CONTENT", () => {
    const inv = { ...discountedInvoice(), documentDiscountMinor: 360_001 };
    expect(validateExtraction(inv).reason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC10.2 a negative line net is ARITHMETIC_MISMATCH and blocks the allocation", () => {
    const inv = discountedInvoice();
    const lines = inv.lines.map((l, i) => (i === 2 ? { ...l, discountMinor: 10_001 } : l));
    const result = validateExtraction({ ...inv, lines });
    expect(result.reason).toBe("ARITHMETIC_MISMATCH");
    const cap = arithmeticChecks({ ...inv, lines }, result.lines).find(
      (c) => c.kind === "discountCap",
    );
    expect(cap?.ok).toBe(false);
  });
});

describe("document transitions", () => {
  it("CORRECT is allowed only for ARITHMETIC_MISMATCH and DUPLICATE_CONFLICT quarantine", () => {
    expect(canCorrect({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" })).toBe(
      true,
    );
    expect(canCorrect({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" })).toBe(
      true,
    );
    expect(canCorrect({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" })).toBe(false);
    expect(canCorrect({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" })).toBe(
      false,
    );
    expect(canCorrect({ status: "EXTRACTED", quarantineReason: null })).toBe(false);
  });

  it("DISCARD is allowed from QUARANTINED, EXTRACTED and EXPIRED only", () => {
    for (const status of ["QUARANTINED", "EXTRACTED", "EXPIRED"] as const) {
      expect(canDiscard({ status, quarantineReason: null })).toBe(true);
    }
    for (const status of ["UPLOADED", "RESERVED", "POSTED", "DISCARDED", "REVERSED"] as const) {
      expect(canDiscard({ status, quarantineReason: null })).toBe(false);
    }
  });
});

describe("diffFields", () => {
  it("returns one entry per changed leaf with before/after values", () => {
    const before = { netMinor: 1, lines: [{ vatMinor: 5_002, vatRate: 10 }] };
    const after = { netMinor: 1, lines: [{ vatMinor: 5_000, vatRate: 10 }] };
    expect(diffFields(before, after)).toEqual([
      { field: "lines.0.vatMinor", before: 5_002, after: 5_000 },
    ]);
  });

  it("reports added and removed lines as null on the missing side", () => {
    expect(diffFields({ lines: [{ a: 1 }] }, { lines: [{ a: 1 }, { a: 2 }] })).toEqual([
      { field: "lines.1.a", before: null, after: 2 },
    ]);
  });
});

describe("normalizeInvoiceNo (D1)", () => {
  it("removes whitespace and hyphens and upper-cases locale-independently", () => {
    expect(normalizeInvoiceNo("abc-2026 000000001")).toBe("ABC2026000000001");
    expect(normalizeInvoiceNo(" a-b\tc\n1 ")).toBe("ABC1");
    // Turkish dotless/dotted i must not depend on the runtime locale.
    expect(normalizeInvoiceNo("inv-i")).toBe("INVI");
    // #9: Turkish ı/İ fold to ASCII; non-ASCII letters are not case-mapped (SQL COLLATE "C" twin).
    expect(normalizeInvoiceNo("ınv-İ")).toBe("INVI");
    expect(normalizeInvoiceNo("é-ß")).toBe("éß");
  });

  it("an invoice number that normalizes to empty fails the shared schema", () => {
    expect(normalizeInvoiceNo(" - -\t")).toBe("");
    const issues = documentFieldsSchema.shape.invoiceNo.safeParse("- -");
    expect(issues.success).toBe(false);
  });
});

describe("applyDuplicateGate (D2 priority)", () => {
  it("flags DUPLICATE_CONFLICT only when every other check passed", () => {
    expect(applyDuplicateGate(null, true)).toBe("DUPLICATE_CONFLICT");
    expect(applyDuplicateGate(null, false)).toBeNull();
    expect(applyDuplicateGate("ARITHMETIC_MISMATCH", true)).toBe("ARITHMETIC_MISMATCH");
    expect(applyDuplicateGate("UNSUPPORTED_CONTENT", true)).toBe("UNSUPPORTED_CONTENT");
  });
});
