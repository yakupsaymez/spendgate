import type { Extraction } from "../src/contracts/documents";

type Line = Extraction["lines"][number];

export function line(overrides: Partial<Line> = {}): Line {
  return {
    description: "Item",
    quantityMilli: 1000,
    unitPriceMinor: 100_000,
    discountMinor: 0,
    vatRate: 20,
    netMinor: 100_000,
    vatMinor: 20_000,
    withholdingTenths: 0,
    ...overrides,
  };
}

let invoiceSeq = 0;

/** Each call gets a fresh invoice number so unrelated tests never share a duplicate key (D1). */
export function invoice(lines: Line[], overrides: Partial<Extraction> = {}): Extraction {
  invoiceSeq += 1;
  const base: Extraction = {
    supplierTaxId: "1234567890",
    invoiceNo: `FIX${process.pid}-${invoiceSeq}`,
    invoiceDate: "2026-11-15",
    currency: "TRY",
    documentDiscountMinor: 0,
    netMinor: 0,
    vatMinor: 0,
    grossMinor: 0,
    withheldVatMinor: 0,
    payableMinor: 0,
    lines,
    ...overrides,
  };
  // AC10.1: unless a test says otherwise, the payable amount is consistent with the header.
  return {
    ...base,
    payableMinor: overrides.payableMinor ?? base.grossMinor - base.withheldVatMinor,
  };
}

/**
 * AC10.1: one 20% line (VAT 200.00 TL) with 5/10 withholding: 100.00 TL withheld, so the payable
 * amount is 1.100,00 TL while the budget still blocks the 1.000,00 TL header net.
 */
export function withholdingInvoice(overrides: Partial<Extraction> = {}): Extraction {
  return invoice([line({ withholdingTenths: 5 })], {
    netMinor: 100_000,
    vatMinor: 20_000,
    grossMinor: 120_000,
    withheldVatMinor: 10_000,
    ...overrides,
  });
}

/**
 * AC10.2: 20% / 10% / 1% lines (3.000 + 500 + 100 TL) with a 36,00 TL document discount, split
 * 30,00 / 5,00 / 1,00 TL. Line values are as printed (before the discount); the header is after it.
 */
export function discountedInvoice(headerVatDelta = 0): Extraction {
  return invoice(
    [
      line({ unitPriceMinor: 300_000, netMinor: 300_000, vatMinor: 60_000 }),
      line({ unitPriceMinor: 50_000, netMinor: 50_000, vatRate: 10, vatMinor: 5_000 }),
      line({ unitPriceMinor: 10_000, netMinor: 10_000, vatRate: 1, vatMinor: 100 }),
    ],
    {
      documentDiscountMinor: 3_600,
      netMinor: 356_400,
      vatMinor: 64_449 + headerVatDelta,
      grossMinor: 356_400 + 64_449 + headerVatDelta,
    },
  );
}

/**
 * AC1.1: 2 lines at 20% and 10% VAT.
 * Line B: 1.5 × 333.33 TL = 499.995 TL → half-up 500.00 TL.
 * Header net is 1 kuruş above the line sum (within the 2-kuruş tolerance) so the test can prove
 * that the header net, not the line sum, becomes the authoritative amount.
 */
export function twoLineInvoice(lineBVatRead = 5_000): Extraction {
  return invoice(
    [
      line({ quantityMilli: 2_000, unitPriceMinor: 150_000, netMinor: 300_000, vatMinor: 60_000 }),
      line({
        quantityMilli: 1_500,
        unitPriceMinor: 33_333,
        vatRate: 10,
        netMinor: 50_000,
        vatMinor: lineBVatRead,
      }),
    ],
    { netMinor: 350_001, vatMinor: 65_000, grossMinor: 415_001 },
  );
}

/** AC1.4: 3 identical lines (computed net 300 000, VAT 60 000); header net shifted by `netDelta`. */
export function threeLineInvoice(netDelta: number): Extraction {
  const net = 300_000 + netDelta;
  return invoice([line(), line(), line()], {
    netMinor: net,
    vatMinor: 60_000,
    grossMinor: net + 60_000,
  });
}

/** One 0%-VAT line whose net equals the header net; used to hit exact budget amounts (Slice 4). */
export function netInvoice(netMinor: number, invoiceDate: string): Extraction {
  return invoice([line({ unitPriceMinor: netMinor, netMinor, vatRate: 0, vatMinor: 0 })], {
    netMinor,
    vatMinor: 0,
    grossMinor: netMinor,
    invoiceDate,
  });
}
