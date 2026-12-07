/** Input handed to the extractor: the uploaded file only, never user instructions. */
export type ExtractionRequest = { fileName: string; mimeType: string; bytes: Uint8Array };

type ExtractionFailureReason =
  | "TIMEOUT"
  | "REFUSAL"
  | "MAX_TOKENS"
  | "MALFORMED_OUTPUT"
  | "UNSUPPORTED_MEDIA"
  | "PROVIDER_ERROR";

/** Typed failure value; every one of them lands the document in QUARANTINED (PARSE_FAILED). */
export type ExtractionFailed = { ok: false; reason: ExtractionFailureReason };

/**
 * `raw` is untrusted: the shell parses it with `extractionSchema` and the domain validates it.
 * Adapters must return failures as values and never throw into routes.
 */
export type ExtractionResult = { ok: true; raw: unknown } | ExtractionFailed;

export interface LLMExtractorPort {
  extract(request: ExtractionRequest): Promise<ExtractionResult>;
}

export type FakeScript =
  | { kind: "output"; raw: unknown }
  | { kind: "fail"; reason: ExtractionFailureReason };

/** Deterministic adapter: the result is looked up by file name. Unknown files fail as PROVIDER_ERROR. */
export class FakeLLMAdapter implements LLMExtractorPort {
  constructor(private readonly scripts: ReadonlyMap<string, FakeScript>) {}

  async extract({ fileName }: ExtractionRequest): Promise<ExtractionResult> {
    const script = this.scripts.get(fileName);
    if (!script) return { ok: false, reason: "PROVIDER_ERROR" };
    return script.kind === "output"
      ? { ok: true, raw: script.raw }
      : { ok: false, reason: script.reason };
  }
}

const demoLines = (lineBVat: number) => [
  {
    description: "Sunucu bakım hizmeti",
    quantityMilli: 2_000,
    unitPriceMinor: 150_000,
    discountMinor: 0,
    vatRate: 20,
    netMinor: 300_000,
    vatMinor: 60_000,
    withholdingTenths: 0,
  },
  {
    description: "Yedek parça",
    quantityMilli: 1_500,
    unitPriceMinor: 33_333,
    discountMinor: 0,
    vatRate: 10,
    netMinor: 50_000,
    vatMinor: lineBVat,
    withholdingTenths: 0,
  },
];

/** Header 350 000 + 65 000 kuruş; line B VAT 5 000 is consistent, anything else a mismatch. */
export const demoInvoice = (
  invoiceNo: string,
  lineBVat: number,
  currency = "TRY",
  invoiceDate = "2026-11-15",
) => ({
  supplierTaxId: "1234567890",
  invoiceNo,
  invoiceDate,
  currency,
  documentDiscountMinor: 0,
  netMinor: 350_000,
  vatMinor: 65_000,
  grossMinor: 415_000,
  withheldVatMinor: 0,
  payableMinor: 415_000,
  lines: demoLines(lineBVat),
});

/** Demo scripts for dev and E2E until the real Anthropic adapter lands (Slice 3). */
export const DEMO_SCRIPTS: ReadonlyMap<string, FakeScript> = new Map<string, FakeScript>([
  ["fatura-tutarli.pdf", { kind: "output", raw: demoInvoice("DMO2026000000001", 5_000) }],
  ["fatura-kdv-hatali.pdf", { kind: "output", raw: demoInvoice("DMO2026000000002", 5_002) }],
  ["fatura-usd.pdf", { kind: "output", raw: demoInvoice("DMO2026000000003", 5_000, "USD") }],
  // Same supplier and invoice as fatura-tutarli.pdf, read with different formatting (D1).
  ["fatura-mukerrer.pdf", { kind: "output", raw: demoInvoice("dmo-2026 000000001", 5_000) }],
  // Own key so the approval flow never collides with the duplicate demos (Slice 4).
  ["fatura-onay.pdf", { kind: "output", raw: demoInvoice("DMO2026000000010", 5_000) }],
  ["fatura-zaman-asimi.pdf", { kind: "fail", reason: "TIMEOUT" }],
]);
