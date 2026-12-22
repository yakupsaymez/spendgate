import { CURRENCY } from "../contracts/budget";
import type { CheckKind } from "../contracts/desk";
import {
  type DocumentSource,
  type DocumentStatus,
  type QuarantineReason,
  SUPPORTED_VAT_RATES,
  SUPPORTED_WITHHOLDING_TENTHS,
} from "../contracts/documents";
import { allocateDiscount, roundHalfUp, vatOf, withheldOf } from "./invoice-math";

export { roundHalfUp } from "./invoice-math";

type ValidationLine = {
  quantityMilli: number;
  unitPriceMinor: number;
  discountMinor: number;
  vatRate: number;
  /** VAT as read by the extractor, as printed on the line (before any document discount). */
  vatMinor: number;
  /** AC10.1: VAT withholding ratio in tenths; 0 = none. */
  withholdingTenths: number;
};

type ValidationInput = {
  currency: string;
  documentDiscountMinor: number;
  netMinor: number;
  vatMinor: number;
  grossMinor: number;
  withheldVatMinor: number;
  payableMinor: number;
  lines: readonly ValidationLine[];
};

type ComputedLine = { netMinor: number; vatMinor: number };

type ValidationResult = {
  /** `null` means every check passed and the document may become EXTRACTED. */
  reason: Extract<QuarantineReason, "UNSUPPORTED_CONTENT" | "ARITHMETIC_MISMATCH"> | null;
  /** M2 line values, before any document discount (what `document_lines` stores). */
  lines: ComputedLine[];
};

const abs = (n: bigint) => (n < 0n ? -n : n);
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

/** M2: line amounts in integer minor units. */
function computeLine(line: ValidationLine): { net: bigint; vat: bigint } {
  const gross = roundHalfUp(BigInt(line.quantityMilli) * BigInt(line.unitPriceMinor), 1000n);
  const net = gross - BigInt(line.discountMinor);
  return { net, vat: vatOf(net, line.vatRate) };
}

type UnsupportedContent =
  | { kind: "CURRENCY"; value: string }
  | { kind: "VAT_RATE" | "WITHHOLDING"; value: number };

/**
 * AC1.7, AC23D.3 (ADR-0020 §2): every value the gate does not support, each once. The gate stops
 * on a non-empty list and the desk names the same values from the stored fields. `null` is a stored
 * document without a currency: nothing to name.
 */
export function unsupportedContent(input: {
  currency: string | null;
  lines: readonly Pick<ValidationLine, "vatRate" | "withholdingTenths">[];
}): UnsupportedContent[] {
  const { currency, lines } = input;
  const rates = new Set(lines.map((l) => l.vatRate));
  const tenths = new Set(lines.map((l) => l.withholdingTenths));
  const found: UnsupportedContent[] = [];
  if (currency !== null && currency !== CURRENCY) found.push({ kind: "CURRENCY", value: currency });
  for (const value of rates) {
    if (!SUPPORTED_VAT_RATES.includes(value)) found.push({ kind: "VAT_RATE", value });
  }
  for (const value of tenths) {
    if (!SUPPORTED_WITHHOLDING_TENTHS.includes(value)) found.push({ kind: "WITHHOLDING", value });
  }
  return found;
}

/** M3: a line's VAT may differ from the computed value by at most 1 kuruş. */
const LINE_VAT_TOLERANCE = 1n;

export type ArithmeticCheck = {
  /**
   * lineVat/lineNet per line; netSum/vatSum/withheldSum against the header (±line count);
   * discountCap, headerGross and headerPayable exact.
   */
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
 *
 * AC10.2: the document discount is allocated across the M2 line nets (`allocateDiscount`); header
 * VAT and withholding are checked against the allocated lines. A discount that cannot be
 * allocated fails `discountCap` and the sums fall back to an empty allocation.
 * AC10.1: withholding checks appear only when the invoice carries any.
 */
export function arithmeticChecks(
  input: ValidationInput,
  computed: readonly ComputedLine[],
): ArithmeticCheck[] {
  const tolerance = BigInt(input.lines.length);
  const checks: ArithmeticCheck[] = [];
  const nets = computed.map((c) => BigInt(c.netMinor));
  for (const [i, c] of computed.entries()) {
    const read = input.lines[i] as ValidationLine;
    const net = nets[i] as bigint;
    checks.push({ ...check("lineNet", i, net, net, 0n), ok: net >= 0n });
    checks.push(check("lineVat", i, BigInt(read.vatMinor), BigInt(c.vatMinor), LINE_VAT_TOLERANCE));
  }
  const discount = BigInt(input.documentDiscountMinor);
  const lineNetSum = sum(nets);
  const alloc = allocateDiscount(
    nets.map((netMinor, position) => ({ position, netMinor })),
    discount,
  );
  if (discount > 0n) {
    checks.push({ ...check("discountCap", null, discount, lineNetSum, 0n), ok: alloc !== null });
  }
  const shares = alloc ?? nets.map(() => 0n);
  const vats = nets.map((net, i) =>
    vatOf(net - (shares[i] ?? 0n), (input.lines[i] as ValidationLine).vatRate),
  );
  const withheld = vats.map((vat, i) =>
    withheldOf(vat, (input.lines[i] as ValidationLine).withholdingTenths),
  );
  const net = BigInt(input.netMinor);
  const vat = BigInt(input.vatMinor);
  const gross = BigInt(input.grossMinor);
  const withheldRead = BigInt(input.withheldVatMinor);
  checks.push(check("netSum", null, net, lineNetSum - discount, tolerance));
  checks.push(check("vatSum", null, vat, sum(vats), tolerance));
  const withholds =
    withheldRead > 0n ||
    BigInt(input.payableMinor) !== gross ||
    input.lines.some((l) => l.withholdingTenths > 0);
  if (withholds) checks.push(check("withheldSum", null, withheldRead, sum(withheld), tolerance));
  checks.push(check("headerGross", null, gross, net + vat, 0n));
  if (withholds) {
    checks.push(check("headerPayable", null, BigInt(input.payableMinor), gross - withheldRead, 0n));
  }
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
  if (unsupportedContent(input).length > 0) return { reason: "UNSUPPORTED_CONTENT", lines };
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
): NonNullable<ValidationResult["reason"]> | "DUPLICATE_CONFLICT" | null {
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

/**
 * AC15.11 (ADR-0010 §13): an e-Fatura's fields come from the XML, so a correction may move only
 * its department. Returns the changed fields that are locked (empty = allowed).
 */
export function lockedFields(source: DocumentSource, changes: readonly FieldChange[]): string[] {
  if (source !== "EINVOICE_XML") return [];
  return changes.map((c) => c.field).filter((field) => field !== "departmentId");
}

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
