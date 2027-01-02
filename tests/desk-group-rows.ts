/** Desk rows for the Slice 29 group and submit tests: a passed, unblocked PDF unless overridden. */
import type { DeskRow } from "../src/contracts/desk";

let seq = 0;
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function row(overrides: Partial<DeskRow> = {}): DeskRow {
  seq += 1;
  return {
    id: uuid(seq),
    fileName: `f-${seq}.pdf`,
    status: "EXTRACTED",
    quarantineReason: null,
    manuallyCorrected: false,
    createdAt: "2026-12-01T09:00:00.000Z",
    source: "LLM",
    invoiceNo: `INV-${seq}`,
    supplierTaxId: "1234567890",
    supplierName: null,
    einvoiceProfile: null,
    invoiceDate: "2026-12-01",
    period: "2026-12",
    currency: "TRY",
    departmentId: uuid(999_999),
    departmentName: "Operations",
    departmentArchived: false,
    netMinor: 10_000,
    grossMinor: 12_000,
    expiresAt: null,
    closing: null,
    failingCheck: null,
    failingCount: 0,
    checkCount: 7,
    duplicateOf: null,
    registeredDocument: null,
    precheck: null,
    deliveryFailures: [],
    resendTargets: [],
    ...overrides,
  };
}

export const precheck = (kind: "OK" | "SHORT" | "NO_ENVELOPE" | "PERIOD_CLOSED") => ({
  kind,
  limitMinor: 50_000,
  reservedMinor: 0,
  ledgerMinor: 0,
  availableMinor: 50_000,
  shortMinor: kind === "SHORT" ? 2_500 : null,
});

/** The four reasons that block SUBMIT, in the order they are named. */
export const BLOCKS = [
  { name: "ARCHIVED", overrides: { departmentArchived: true, precheck: precheck("OK") } },
  { name: "PERIOD_CLOSED", overrides: { precheck: precheck("PERIOD_CLOSED") } },
  { name: "NO_ENVELOPE", overrides: { precheck: precheck("NO_ENVELOPE") } },
  { name: "SHORT", overrides: { precheck: precheck("SHORT") } },
] as const;
