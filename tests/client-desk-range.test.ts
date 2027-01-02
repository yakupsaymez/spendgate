import { describe, expect, it } from "vitest";
import {
  inRange,
  monthClosed,
  shownRows,
  undatedOpenCount,
} from "../src/client/screens/desk/desk-range";
import type { DocumentStatus } from "../src/contracts/documents";

const closed = (closedAt: string | null, status: DocumentStatus = "POSTED") => ({
  status,
  period: "2026-12",
  closing: { closedAt, decidedAt: null, decidedByRole: null, reversalReason: null },
});
const open = (status: DocumentStatus, period: string | null = "2026-12") => ({
  status,
  period,
  closing: null,
});

describe("closed range (Bugün / Bu hafta / Bu ay)", () => {
  // Thursday 17 December 2026, 16:41 in Istanbul; that week began on Monday the 14th.
  const now = new Date("2026-12-17T13:41:00.000Z");

  it.each([
    ["2026-12-17T06:00:00.000Z", true, true, true],
    ["2026-12-16T20:59:00.000Z", false, true, true], // 23:59 on the 16th in Istanbul
    ["2026-12-16T21:00:00.000Z", true, true, true], // 00:00 on the 17th in Istanbul
    ["2026-12-13T21:00:00.000Z", false, true, true], // Monday 00:00
    ["2026-12-13T20:59:00.000Z", false, false, true], // Sunday 23:59
    ["2026-11-30T21:00:00.000Z", false, false, true], // 1 December 00:00
    ["2026-11-30T20:59:00.000Z", false, false, false],
  ])("closed at %s", (closedAt, today, week, month) => {
    expect(inRange(closed(closedAt), "today", now)).toBe(today);
    expect(inRange(closed(closedAt), "week", now)).toBe(week);
    expect(inRange(closed(closedAt), "month", now)).toBe(month);
  });

  it("has a week that reaches into last year but a month that does not", () => {
    // Saturday 2 January 2027; the week began on Monday 28 December.
    const january = new Date("2027-01-02T09:00:00.000Z");
    const newYearsEve = closed("2026-12-31T09:00:00.000Z");
    expect(inRange(newYearsEve, "week", january)).toBe(true);
    expect(inRange(newYearsEve, "month", january)).toBe(false);
    expect(shownRows([newYearsEve], january)).toEqual([newYearsEve]);
  });

  it("is in no range without a written closing time, and an open document never is", () => {
    for (const range of ["today", "week", "month"] as const) {
      expect(inRange(closed(null), range, now)).toBe(false);
      expect(inRange(open("EXPIRED"), range, now)).toBe(false);
    }
  });

  it("shows all open work and only this month's or week's closed documents", () => {
    const rows = [
      open("RESERVED", "2026-01"),
      closed("2026-11-20T09:00:00.000Z", "REJECTED"),
      closed("2026-12-02T09:00:00.000Z", "DISCARDED"),
      closed(null, "REVERSED"),
      open("QUARANTINED", null),
    ];
    expect(shownRows(rows, now)).toEqual([rows[0], rows[2], rows[4]]);
  });
});

describe("AC29.11: when a month is closed", () => {
  const at = "2026-12-04T09:00:00.000Z";
  const envelope = (period: string, closedAt: string | null) => ({ period, closedAt });

  it("is closed only when every budget of the month is closed", () => {
    const november = [envelope("2026-11", at), envelope("2026-11", at)];
    expect(monthClosed(november, "2026-11")).toBe(true);
    expect(monthClosed([...november, envelope("2026-11", null)], "2026-11")).toBe(false);
  });

  it("does not count a department that never got a budget", () => {
    // Departments A and B have December budgets; C has none and so has no envelope.
    const envelopes = [envelope("2026-12", at), envelope("2026-12", at), envelope("2026-11", null)];
    expect(monthClosed(envelopes, "2026-12")).toBe(true);
  });

  it("is not closed when no budget was entered at all", () => {
    expect(monthClosed([envelope("2026-11", at)], "2026-12")).toBe(false);
  });
});

describe("open documents a month filter hides for want of a date", () => {
  const rows = [
    open("QUARANTINED", null),
    open("EXTRACTED", null),
    open("EXTRACTED", "2026-12"),
    { ...closed("2026-12-02T09:00:00.000Z", "DISCARDED"), period: null },
  ];

  it("counts only the open ones, and nothing with all periods", () => {
    expect(undatedOpenCount(rows, "2026-12")).toBe(2);
    expect(undatedOpenCount(rows, null)).toBe(0);
  });
});
