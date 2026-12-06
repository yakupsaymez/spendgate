import { afterEach, describe, expect, it } from "vitest";
import {
  formatCalendarDate,
  formatInstant,
  formatPeriod,
  remainingUntil,
} from "../src/client/format/time";

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("Europe/Istanbul display (A1)", () => {
  it("shows an instant in Istanbul time whatever the runtime zone is", () => {
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(formatInstant("2026-03-28T21:30:00Z", "tr")).toBe("29 Mar 2026 00:30");
      expect(formatInstant("2026-03-28T21:30:00Z", "en")).toBe("29 Mar 2026, 00:30");
    }
  });

  it("never shifts a calendar date or period across a UTC boundary", () => {
    for (const tz of ["America/Los_Angeles", "Pacific/Kiritimati"]) {
      process.env.TZ = tz;
      expect(formatCalendarDate("2026-11-01", "tr")).toBe("1 Kas 2026");
      expect(formatCalendarDate("2026-12-31", "en")).toBe("31 Dec 2026");
      expect(formatPeriod("2026-11", "tr")).toBe("Kasım 2026");
      expect(formatPeriod("2026-01", "en")).toBe("January 2026");
    }
  });

  it("counts the cosmetic SLA countdown down to zero", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    expect(remainingUntil("2026-12-09T09:12:30Z", now)).toEqual({ hours: 71, minutes: 12 });
    expect(remainingUntil("2026-12-06T09:59:59Z", now)).toBeNull();
  });
});
