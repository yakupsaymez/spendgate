import { describe, expect, it } from "vitest";
import {
  bucketOf,
  groupRows,
  moveSelection,
  nextJob,
  nextPeriod,
  periodsOf,
  reasonOf,
  settleSelection,
  sortRows,
  stopOf,
  visibleRows,
} from "../src/client/screens/desk/desk-model";
import type { DeskRow } from "../src/contracts/desk";
import { DOCUMENT_STATUSES, QUARANTINE_REASONS } from "../src/contracts/documents";

let seq = 0;
function row(overrides: Partial<DeskRow>): DeskRow {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    fileName: `f-${seq}.pdf`,
    status: "EXTRACTED",
    quarantineReason: null,
    manuallyCorrected: false,
    createdAt: `2026-11-01T00:00:${String(seq % 60).padStart(2, "0")}.000Z`,
    source: "LLM",
    invoiceNo: `INV-${seq}`,
    supplierTaxId: "1234567890",
    supplierName: null,
    einvoiceProfile: null,
    invoiceDate: "2026-11-15",
    period: "2026-11",
    currency: "TRY",
    departmentId: "00000000-0000-4000-8000-000000000999",
    departmentArchived: false,
    departmentName: "Operations",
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

const now = new Date("2026-12-07T10:00:00Z");
const check = {
  kind: "lineVat" as const,
  line: 1,
  read: 5002,
  computed: 5000,
  difference: 2,
  tolerance: 1,
};

describe("desk model (DESIGN §6.5–§6.7, §7.7)", () => {
  it("buckets statuses into the five tabs", () => {
    expect(bucketOf("QUARANTINED")).toBe("mine");
    expect(bucketOf("EXPIRED")).toBe("mine");
    expect(bucketOf("RESERVED")).toBe("approval");
    expect(bucketOf("UPLOADED")).toBe("reading");
    for (const s of ["POSTED", "REVERSED", "REJECTED", "DISCARDED"] as const) {
      expect(bucketOf(s)).toBe("closed");
    }
  });

  it("orders work: fixable quarantine, dead quarantine, passed, expired, nearest deadline", () => {
    const parse = row({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
    const arith = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    const dup = row({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    const passed = row({});
    const expired = row({ status: "EXPIRED" });
    const late = row({ status: "RESERVED", expiresAt: "2026-12-09T00:00:00.000Z" });
    const soon = row({ status: "RESERVED", expiresAt: "2026-12-08T00:00:00.000Z" });
    const ids = sortRows([late, passed, parse, soon, expired, arith, dup]).map((r) => r.id);
    expect(ids).toEqual([dup, arith, parse, passed, expired, soon, late].map((r) => r.id));
  });

  // DUR #3 fix 3: SIGNATURE_INVALID had no place in the order and sorted before the fixable groups.
  it("puts a signature quarantine with the dead ones, right after PARSE_FAILED", () => {
    const sig = row({ status: "QUARANTINED", quarantineReason: "SIGNATURE_INVALID" });
    const parse = row({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
    const unsupported = row({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" });
    const arith = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    const dup = row({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    const passed = row({});
    const ids = sortRows([sig, passed, unsupported, arith, parse, dup]).map((r) => r.id);
    expect(ids).toEqual([dup, arith, parse, sig, unsupported, passed].map((r) => r.id));
  });

  it("gives every quarantine reason and status a place in the order", () => {
    const first = row({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    const keys = [
      ...QUARANTINE_REASONS.filter((r) => r !== "DUPLICATE_CONFLICT").map((r) =>
        row({ status: "QUARANTINED", quarantineReason: r }),
      ),
      ...DOCUMENT_STATUSES.filter((s) => s !== "QUARANTINED").map((s) => row({ status: s })),
    ];
    for (const other of keys) {
      expect(sortRows([other, first])[0]?.id, `${other.status} ${other.quarantineReason}`).toBe(
        first.id,
      );
    }
  });

  it("names a signature quarantine in the reason column", () => {
    const sig = row({ status: "QUARANTINED", quarantineReason: "SIGNATURE_INVALID" });
    expect(reasonOf(sig, now)).toEqual({ kind: "signature" });
  });

  it("never repeats a group heading", () => {
    const a = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    const b = row({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    const c = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    const groups = groupRows([a, b, c]);
    expect(groups.map((g) => g.key)).toEqual(["ARITHMETIC_MISMATCH", "DUPLICATE_CONFLICT"]);
    expect(groups[0]?.rows).toHaveLength(2);
  });

  it("filters by tab and period; a period filter hides undated documents", () => {
    const nov = row({});
    const dec = row({ invoiceDate: "2026-12-02", period: "2026-12" });
    const undated = row({
      status: "QUARANTINED",
      quarantineReason: "PARSE_FAILED",
      period: null,
      invoiceDate: null,
    });
    const posted = row({ status: "POSTED" });
    const all = [nov, dec, undated, posted];
    expect(visibleRows(all, { tab: "mine", period: null })).toHaveLength(3);
    expect(visibleRows(all, { tab: "mine", period: "2026-12" }).map((r) => r.id)).toEqual([dec.id]);
    expect(visibleRows(all, { tab: "closed", period: null }).map((r) => r.id)).toEqual([posted.id]);
    expect(periodsOf(all)).toEqual(["2026-11", "2026-12"]);
    expect(nextPeriod(["2026-11", "2026-12"], null)).toBe("2026-11");
    expect(nextPeriod(["2026-11", "2026-12"], "2026-12")).toBeNull();
  });

  it("finds the next job among correctable documents only", () => {
    const dead = row({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" });
    const fix = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    expect(nextJob([row({}), dead, fix])?.id).toBe(fix.id);
    expect(nextJob([row({}), dead])).toBeUndefined();
  });

  it("puts a blocking stop before everything else in the reason", () => {
    const blocked = row({
      precheck: {
        kind: "SHORT",
        limitMinor: 1,
        reservedMinor: 0,
        ledgerMinor: 0,
        availableMinor: 1,
        shortMinor: 9_999,
      },
    });
    expect(reasonOf(blocked, now)).toEqual({ kind: "stop", stop: "SHORT", shortMinor: 9_999 });
    const none = row({
      precheck: {
        kind: "NO_ENVELOPE",
        limitMinor: null,
        reservedMinor: null,
        ledgerMinor: null,
        availableMinor: null,
        shortMinor: null,
      },
    });
    expect(reasonOf(none, now)).toEqual({ kind: "stop", stop: "NO_ENVELOPE" });
    const closed = row({
      precheck: {
        kind: "PERIOD_CLOSED",
        limitMinor: 50_000,
        reservedMinor: 0,
        ledgerMinor: 0,
        availableMinor: 50_000,
        shortMinor: null,
      },
    });
    expect(reasonOf(closed, now)).toEqual({ kind: "stop", stop: "PERIOD_CLOSED" });
    expect(stopOf(closed)).toEqual({ kind: "stop", stop: "PERIOD_CLOSED" });
    const ok = row({
      precheck: {
        kind: "OK",
        limitMinor: 50_000,
        reservedMinor: 0,
        ledgerMinor: 0,
        availableMinor: 50_000,
        shortMinor: null,
      },
    });
    expect(reasonOf(ok, now)).toEqual({ kind: "after", afterMinor: 40_000 });
  });

  it("explains a quarantine by its first failing check, and a deadline by the time left", () => {
    const q = row({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
      failingCheck: check,
    });
    expect(reasonOf(q, now)).toEqual({ kind: "check", check });
    const soon = row({ status: "RESERVED", expiresAt: "2026-12-07T15:30:00.000Z" });
    expect(reasonOf(soon, now)).toEqual({ kind: "left", hours: 5, minutes: 30, urgent: true });
    const later = row({ status: "RESERVED", expiresAt: "2026-12-09T10:00:00.000Z" });
    expect(reasonOf(later, now)).toMatchObject({ hours: 48, urgent: false });
  });

  it("moves and settles the selection", () => {
    const ids = ["a", "b", "c"];
    expect(moveSelection(ids, "b", 1)).toBe("c");
    expect(moveSelection(ids, "c", 1)).toBe("c");
    expect(moveSelection(ids, "a", -1)).toBe("a");
    expect(moveSelection(ids, null, 1)).toBe("a");
    expect(settleSelection(ids, "b", 0)).toBe("b");
    expect(settleSelection(["a", "c"], "b", 1)).toBe("c");
    expect(settleSelection(["a"], "b", 1)).toBe("a");
    expect(settleSelection([], "b", 0)).toBeNull();
  });
});
