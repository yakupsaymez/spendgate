import { describe, expect, it } from "vitest";
import {
  approvalExpiresAt,
  availableOf,
  canExpire,
  canReverse,
  canSubmit,
  checkClose,
  checkLimitChange,
  checkReserve,
  decideApproval,
  istanbulPeriod,
  periodEnded,
  periodOf,
  precheck,
  precheckApplies,
  submitBlock,
  toSafeMinor,
} from "../src/domain/budget";

const balance = { limitMinor: 1_000_000, reservedMinor: 300_000, ledgerMinor: 100_000 };

describe("istanbulPeriod", () => {
  it("is the Europe/Istanbul month, not the UTC one", () => {
    expect(istanbulPeriod(new Date("2032-06-30T20:30:00Z"))).toBe("2032-06");
    expect(istanbulPeriod(new Date("2032-06-30T21:30:00Z"))).toBe("2032-07");
  });
});

describe("AC34.1 submitBlock: why a submittable document cannot be submitted", () => {
  const open = { ...balance, closedAt: null };
  const closed = { ...balance, closedAt: new Date("2032-07-01T00:00:00Z") };
  const over = 600_001;

  it("answers in SUBMIT's order: archive, envelope, closed period, balance", () => {
    const why = (departmentArchived: boolean, env: typeof closed | typeof open | null) =>
      submitBlock({ departmentArchived, envelope: env, amountMinor: over });
    expect(why(true, null)).toEqual({ reason: "DEPARTMENT_ARCHIVED", shortMinor: null });
    expect(why(true, closed)).toEqual({ reason: "DEPARTMENT_ARCHIVED", shortMinor: null });
    expect(why(false, null)).toEqual({ reason: "NO_ENVELOPE", shortMinor: null });
    expect(why(false, closed)).toEqual({ reason: "PERIOD_CLOSED", shortMinor: null });
    expect(why(false, open)).toEqual({ reason: "SHORT", shortMinor: 1 });
  });

  it("is null when nothing blocks it", () => {
    expect(
      submitBlock({ departmentArchived: false, envelope: open, amountMinor: 600_000 }),
    ).toBeNull();
  });
});

describe("periodOf", () => {
  it("slices the calendar month without any timezone conversion", () => {
    expect(periodOf("2026-11-30")).toBe("2026-11");
    expect(periodOf("2026-12-01")).toBe("2026-12");
  });
  it("rejects malformed dates", () => {
    expect(() => periodOf("2026-1-01")).toThrow();
  });
});

describe("toSafeMinor", () => {
  it("accepts driver strings and numbers that are safe integers", () => {
    expect(toSafeMinor("700000")).toBe(700_000);
    expect(toSafeMinor(0)).toBe(0);
    expect(toSafeMinor("-5")).toBe(-5);
  });
  it("rejects unsafe or non-integer values", () => {
    expect(() => toSafeMinor("9007199254740993")).toThrow();
    expect(() => toSafeMinor("1.5")).toThrow();
    expect(() => toSafeMinor(null)).toThrow();
  });
});

describe("budget invariant (E2, E4, E5)", () => {
  it("available = limit − reserved − ledger", () => {
    expect(availableOf(balance)).toBe(600_000);
  });
  it("reserving exactly the available amount passes; one kuruş more fails", () => {
    expect(checkReserve(balance, 600_000)).toBeNull();
    expect(checkReserve(balance, 600_001)).toBe("INSUFFICIENT_BUDGET");
  });
  it("limit may drop to the committed amount but not below", () => {
    expect(checkLimitChange(balance, 400_000)).toBeNull();
    expect(checkLimitChange(balance, 399_999)).toBe("LIMIT_BELOW_COMMITTED");
  });
});

describe("precheck (informational E2/E4 preview)", () => {
  it("OK when the envelope covers the net amount, with the balance breakdown", () => {
    expect(precheck(balance, 600_000)).toEqual({
      kind: "OK",
      limitMinor: 1_000_000,
      reservedMinor: 300_000,
      ledgerMinor: 100_000,
      availableMinor: 600_000,
      shortMinor: null,
    });
  });
  it("SHORT by exactly the missing amount when one kuruş over", () => {
    const r = precheck(balance, 600_001);
    expect(r.kind).toBe("SHORT");
    expect(r.shortMinor).toBe(1);
    expect(r.availableMinor).toBe(600_000);
  });
  it("NO_ENVELOPE without a balance", () => {
    expect(precheck(null, 1)).toEqual({
      kind: "NO_ENVELOPE",
      limitMinor: null,
      reservedMinor: null,
      ledgerMinor: null,
      availableMinor: null,
      shortMinor: null,
    });
  });
  it("AC10.4 PERIOD_CLOSED wins over the balance: a closed period never reads as covered", () => {
    expect(precheck(balance, 1, true)).toEqual({
      kind: "PERIOD_CLOSED",
      limitMinor: 1_000_000,
      reservedMinor: 300_000,
      ledgerMinor: 100_000,
      availableMinor: 600_000,
      shortMinor: null,
    });
    expect(precheck(balance, 600_001, true).kind).toBe("PERIOD_CLOSED");
  });
  it("applies only where SUBMIT is possible (rows 9, 15)", () => {
    expect(precheckApplies("EXTRACTED")).toBe(true);
    expect(precheckApplies("EXPIRED")).toBe(true);
    for (const s of ["UPLOADED", "QUARANTINED", "RESERVED", "POSTED", "REVERSED"] as const) {
      expect(precheckApplies(s)).toBe(false);
    }
  });
});

describe("canSubmit (rows 9, 15)", () => {
  it("EXTRACTED and EXPIRED may be submitted", () => {
    expect(canSubmit({ status: "EXTRACTED" })).toBe(true);
    expect(canSubmit({ status: "EXPIRED" })).toBe(true);
    for (const status of ["QUARANTINED", "RESERVED", "POSTED", "REVERSED", "DISCARDED"] as const) {
      expect(canSubmit({ status })).toBe(false);
    }
  });
});

describe("canReverse (row 17)", () => {
  it("only POSTED may be reversed", () => {
    expect(canReverse({ status: "POSTED" })).toBe(true);
    for (const status of ["RESERVED", "EXPIRED", "REJECTED", "REVERSED"] as const) {
      expect(canReverse({ status })).toBe(false);
    }
  });
});

describe("approval token (A1, A3)", () => {
  const submittedAt = new Date("2026-11-20T09:00:00Z");
  const expiresAt = new Date(approvalExpiresAt(submittedAt));

  it("expires exactly 72 hours after submission", () => {
    expect(expiresAt.toISOString()).toBe("2026-11-23T09:00:00.000Z");
  });

  const live = {
    consumedAt: null,
    expiresAt,
    reservationActive: true,
    documentStatus: "RESERVED" as const,
  };

  it("is valid strictly before expiry", () => {
    expect(decideApproval(live, new Date(expiresAt.getTime() - 1))).toBe("OK");
  });
  it("is expired at now ≥ expires_at", () => {
    expect(decideApproval(live, expiresAt)).toBe("EXPIRED");
  });
  it("a consumed or released token cannot decide again", () => {
    expect(decideApproval({ ...live, consumedAt: submittedAt }, submittedAt)).toBe("CONSUMED");
    expect(decideApproval({ ...live, reservationActive: false }, submittedAt)).toBe("CONSUMED");
    expect(decideApproval({ ...live, documentStatus: "POSTED" }, submittedAt)).toBe("CONSUMED");
  });
});

describe("canExpire (row 14, A3, A4)", () => {
  const expiresAt = new Date("2026-11-23T09:00:00Z");
  const live = {
    consumedAt: null,
    expiresAt,
    reservationActive: true,
    documentStatus: "RESERVED" as const,
  };

  it("is false strictly before expiry and true at now ≥ expires_at", () => {
    expect(canExpire(live, new Date(expiresAt.getTime() - 1))).toBe(false);
    expect(canExpire(live, expiresAt)).toBe(true);
  });
  it("never touches a decided, released or non-RESERVED reservation", () => {
    const later = new Date(expiresAt.getTime() + 1);
    expect(canExpire({ ...live, consumedAt: expiresAt }, later)).toBe(false);
    expect(canExpire({ ...live, reservationActive: false }, later)).toBe(false);
    expect(canExpire({ ...live, documentStatus: "EXPIRED" }, later)).toBe(false);
  });
});

describe("A5 period close needs an ended Istanbul month", () => {
  const empty = { limitMinor: 1_000, reservedMinor: 0, ledgerMinor: 0 };
  // 2032-06-30 23:30 Istanbul (UTC+3) is still June; 00:30 the next day is July.
  const lastJuneMinute = new Date("2032-06-30T20:30:00Z");
  const firstJulyMinute = new Date("2032-06-30T21:30:00Z");

  it("the current and a future month have not ended; a past one has", () => {
    expect(periodEnded("2032-06", lastJuneMinute)).toBe(false);
    expect(periodEnded("2032-07", lastJuneMinute)).toBe(false);
    expect(periodEnded("2032-06", firstJulyMinute)).toBe(true);
    expect(periodEnded("2031-12", firstJulyMinute)).toBe(true);
  });

  it("checkClose refuses a month that has not ended, before looking at reservations", () => {
    expect(checkClose(empty, null, "2032-06", lastJuneMinute)).toBe("PERIOD_NOT_ENDED");
    expect(checkClose(empty, null, "2033-01", lastJuneMinute)).toBe("PERIOD_NOT_ENDED");
    expect(checkClose(empty, null, "2032-06", firstJulyMinute)).toBeNull();
    const held = { ...empty, reservedMinor: 1 };
    expect(checkClose(held, null, "2032-06", firstJulyMinute)).toBe("OPEN_RESERVATIONS_EXIST");
    expect(checkClose(empty, new Date(), "2032-06", firstJulyMinute)).toBe("PERIOD_CLOSED");
  });
});
