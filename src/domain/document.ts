import { CURRENCY } from "../contracts/budget";
import type { CheckKind } from "../contracts/desk";
import {
  type DocumentStatus,
  type QuarantineReason,
  SUPPORTED_VAT_RATES,
} from "../contracts/documents";

/** Half-up rounding of a non-negative rational `numerator / denominator`, in exact integer math. */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

type ValidationLine = {
  quantityMilli: number;
  unitPriceMinor: number;
  discountMinor: number;
  vatRate: number;
  /** VAT as read by the extractor. */
  vatMinor: number;
  withholding?: boolean;
};

type ValidationInput = {
  currency: string;
  documentDiscountMinor?: number;
  netMinor: number;
  vatMinor: number;
  grossMinor: number;
  lines: readonly ValidationLine[];
};

type ComputedLine = { netMinor: number; vatMinor: number };

type ValidationResult = {
  /** `null` means every check passed and the document may become EXTRACTED. */
  reason: Extract<QuarantineReason, "UNSUPPORTED_CONTENT" | "ARITHMETIC_MISMATCH"> | null;
  lines: ComputedLine[];
};

const abs = (n: bigint) => (n < 0n ? -n : n);

/** M2: line amounts in integer minor units. A negative net (discount > gross) yields zero VAT. */
function computeLine(line: ValidationLine): { net: bigint; vat: bigint } {
  const gross = roundHalfUp(BigInt(line.quantityMilli) * BigInt(line.unitPriceMinor), 1000n);
  const net = gross - BigInt(line.discountMinor);
  const vat = net < 0n ? 0n : roundHalfUp(net * BigInt(line.vatRate), 100n);
  return { net, vat };
}

function isUnsupported(input: ValidationInput): boolean {
  return (
    input.currency !== CURRENCY ||
    (input.documentDiscountMinor ?? 0) > 0 ||
    input.lines.some((l) => l.withholding === true || !SUPPORTED_VAT_RATES.includes(l.vatRate))
  );
}

/** M3: a line's VAT may differ from the computed value by at most 1 kuruş. */
const LINE_VAT_TOLERANCE = 1n;

export type ArithmeticCheck = {
  /** lineVat/lineNet per line; netSum/vatSum against the header (±line count); headerGross exact. */
  kind: CheckKind;
  /** Zero-based line index, `null` for header checks. */
  line: number | null;
  read: number;
  computed: number;
  difference: number;
  tolerance: number;
  ok: boolean;
};

function check(
  kind: ArithmeticCheck["kind"],
  line: number | null,
  read: bigint,
  computed: bigint,
  tolerance: bigint,
): ArithmeticCheck {
  const difference = read - computed;
  return {
    kind,
    line,
    read: Number(read),
    computed: Number(computed),
    difference: Number(difference),
    tolerance: Number(tolerance),
    ok: abs(difference) <= tolerance,
  };
}

/**
 * M3 as a report: every tolerance check the gate applies, with the read value, the computed value
 * and the allowed difference. The gate fails exactly when one of these is not `ok`.
 */
export function arithmeticChecks(
  input: ValidationInput,
  computed: readonly ComputedLine[],
): ArithmeticCheck[] {
  const tolerance = BigInt(input.lines.length);
  const checks: ArithmeticCheck[] = [];
  let netSum = 0n;
  let vatSum = 0n;
  for (const [i, c] of computed.entries()) {
    const read = input.lines[i] as ValidationLine;
    const net = BigInt(c.netMinor);
    checks.push({ ...check("lineNet", i, net, net, 0n), ok: net >= 0n });
    checks.push(check("lineVat", i, BigInt(read.vatMinor), BigInt(c.vatMinor), LINE_VAT_TOLERANCE));
    netSum += net;
    vatSum += BigInt(c.vatMinor);
  }
  const net = BigInt(input.netMinor);
  const vat = BigInt(input.vatMinor);
  checks.push(check("netSum", null, net, netSum, tolerance));
  checks.push(check("vatSum", null, vat, vatSum, tolerance));
  checks.push(check("headerGross", null, BigInt(input.grossMinor), net + vat, 0n));
  return checks;
}

/**
 * Validates already schema-parsed (but still untrusted) invoice data.
 * Priority: UNSUPPORTED_CONTENT > ARITHMETIC_MISMATCH. Computed lines are returned in every case.
 */
export function validateExtraction(input: ValidationInput): ValidationResult {
  const computed = input.lines.map(computeLine);
  // Inputs are schema-bounded so each computed line value is a safe integer.
  const lines = computed.map((c) => ({ netMinor: Number(c.net), vatMinor: Number(c.vat) }));
  if (isUnsupported(input)) return { reason: "UNSUPPORTED_CONTENT", lines };
  if (arithmeticChecks(input, lines).some((c) => !c.ok)) {
    return { reason: "ARITHMETIC_MISMATCH", lines };
  }
  return { reason: null, lines };
}

/**
 * D2/§4 rows 4–5: the duplicate check is the lowest-priority gate, so it only applies when every
 * content and arithmetic check passed. `keyTaken` is a fact the shell read under the unique index.
 */
export function applyDuplicateGate(
  reason: ValidationResult["reason"],
  keyTaken: boolean,
): QuarantineReason | null {
  if (reason !== null) return reason;
  return keyTaken ? "DUPLICATE_CONFLICT" : null;
}

type DocumentState = { status: DocumentStatus; quarantineReason: QuarantineReason | null };

const CORRECTABLE_REASONS: readonly (QuarantineReason | null)[] = [
  "ARITHMETIC_MISMATCH",
  "DUPLICATE_CONFLICT",
];
const DISCARDABLE_STATUSES: readonly DocumentStatus[] = ["QUARANTINED", "EXTRACTED", "EXPIRED"];

/** State table rows 6–7: CORRECT only from QUARANTINED with a correctable reason (Q1). */
export function canCorrect(state: DocumentState): boolean {
  return state.status === "QUARANTINED" && CORRECTABLE_REASONS.includes(state.quarantineReason);
}

/** State table rows 8, 11, 16. */
export function canDiscard(state: DocumentState): boolean {
  return DISCARDABLE_STATUSES.includes(state.status);
}

type FieldChange = { field: string; before: unknown; after: unknown };

function flatten(value: unknown, prefix: string, out: Map<string, unknown>): void {
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
}

/** Leaf-level diff of two JSON-like values, keyed by dotted path ("lines.1.vatMinor"). */
export function diffFields(before: unknown, after: unknown): FieldChange[] {
  const a = new Map<string, unknown>();
  const b = new Map<string, unknown>();
  flatten(before, "", a);
  flatten(after, "", b);
  const changes: FieldChange[] = [];
  for (const field of new Set([...a.keys(), ...b.keys()])) {
    const prev = a.get(field) ?? null;
    const next = b.get(field) ?? null;
    if (prev !== next) changes.push({ field, before: prev, after: next });
  }
  return changes;
}
