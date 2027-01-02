/** Slice 29: a closed row's one word (its job) and a group head's total, as the board draws them. */
import { describe, expect, it } from "vitest";
import { groupTotal, verbOf } from "../src/client/screens/desk/desk-groups";
import type { DeskRow } from "../src/contracts/desk";
import { precheck, row, uuid } from "./desk-group-rows";

const quarantined = (
  quarantineReason: DeskRow["quarantineReason"],
  overrides: Partial<DeskRow> = {},
) => row({ status: "QUARANTINED", quarantineReason, ...overrides });
const held = { id: uuid(1), status: "POSTED", invoiceDate: "2026-11-02", key: "D1" } as const;

describe("verbOf", () => {
  it.each([
    [
      "undelivered",
      row({
        status: "RESERVED",
        deliveryFailures: [{ role: "PRIMARY", recipient: "a@b.co", errorClass: "OTHER" }],
      }),
      "resend",
    ],
    ["pending", row({ status: "RESERVED" }), null],
    ["expired", row({ status: "EXPIRED" }), "resubmit"],
    ["expired, blocked", row({ status: "EXPIRED", precheck: precheck("SHORT") }), null],
    ["passed the gate", row(), "submit"],
    ["passed, blocked", row({ precheck: precheck("NO_ENVELOPE") }), null],
    ["closed", row({ status: "POSTED" }), null],
    ["PDF arithmetic", quarantined("ARITHMETIC_MISMATCH"), "correct"],
    ["XML arithmetic", quarantined("ARITHMETIC_MISMATCH", { source: "EINVOICE_XML" }), "ask"],
    ["PDF unread", quarantined("PARSE_FAILED"), "reupload"],
    ["XML unread", quarantined("PARSE_FAILED", { source: "EINVOICE_XML" }), "ask"],
    ["signature", quarantined("SIGNATURE_INVALID", { source: "EINVOICE_XML" }), "ask"],
    ["unsupported", quarantined("UNSUPPORTED_CONTENT"), "discard"],
    ["duplicate", quarantined("DUPLICATE_CONFLICT", { registeredDocument: held }), "compare"],
    // Nothing to compare with when no recorded document was found (critic's correction).
    ["duplicate, PDF, no record", quarantined("DUPLICATE_CONFLICT"), "correct"],
    [
      "duplicate, XML, no record",
      quarantined("DUPLICATE_CONFLICT", { source: "EINVOICE_XML" }),
      "discard",
    ],
    [
      "duplicate, rejected record",
      quarantined("DUPLICATE_CONFLICT", {
        registeredDocument: { ...held, status: "REJECTED" },
      }),
      "discard",
    ],
  ] as const)("%s", (_name, given, verb) => {
    expect(verbOf(given)).toBe(verb);
  });
});

describe("groupTotal", () => {
  const two = [row({ netMinor: 10_000 }), row({ netMinor: 250 })];

  it("sums the net amounts of a closed group", () => {
    expect(groupTotal({ key: "gatePassed", rows: two }, false)).toEqual({
      minor: 10_250,
      known: 2,
      count: 2,
    });
  });

  it("is not written on an open group of the operator's own work", () => {
    expect(groupTotal({ key: "gatePassed", rows: two }, true)).toBeNull();
  });

  it("stays on an open group of the other sections", () => {
    expect(groupTotal({ key: "pending", rows: two }, true)).not.toBeNull();
    expect(groupTotal({ key: "posted", rows: two }, true)).not.toBeNull();
  });

  it("says in how many documents an amount was read", () => {
    const rows = [...two, row({ netMinor: null })];
    expect(groupTotal({ key: "uncorrectable", rows }, false)).toEqual({
      minor: 10_250,
      known: 2,
      count: 3,
    });
  });

  it("is not written without any amount", () => {
    const rows = [row({ netMinor: null })];
    expect(groupTotal({ key: "uncorrectable", rows }, false)).toBeNull();
  });

  it("is never written where a foreign currency document is", () => {
    const rows = [...two, row({ currency: "USD" })];
    expect(groupTotal({ key: "uncorrectable", rows }, false)).toBeNull();
    // A document whose currency was never read counts as lira.
    const unread = [...two, row({ currency: null, netMinor: null })];
    expect(groupTotal({ key: "uncorrectable", rows: unread }, false)?.minor).toBe(10_250);
  });
});
