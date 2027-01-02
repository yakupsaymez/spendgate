import { afterEach, describe, expect, it } from "vitest";
import {
  formatCalendarDate,
  formatDay,
  formatInstant,
  formatMoment,
  formatPeriod,
  remainingUntil,
  sameDayClock,
} from "../src/client/format/time";

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("Europe/Istanbul display (A1)", () => {
  it("shows an instant in Istanbul time whatever the runtime zone is", () => {
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(formatInstant("2026-03-28T21:30:00Z", "tr")).toBe("29.03.2026 00:30");
      expect(formatInstant("2026-03-28T21:30:00Z", "en")).toBe("2026-03-29 00:30");
    }
  });

  // 21:30 UTC is already the next day in Istanbul.
  it("writes the Istanbul day of an instant whatever the runtime zone is", () => {
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(formatDay("2026-03-28T21:30:00Z", "tr")).toBe("29.03.2026");
      expect(formatDay("2026-03-28T21:30:00Z", "en")).toBe("2026-03-29");
    }
  });

  // AC27.1 (L9, K27.4): the year is read in Istanbul, three hours ahead of the stored UTC value.
  it("writes this year's instants short in TR; another year's, and every EN one, with the year", () => {
    const now = new Date("2026-12-26T09:00:00Z");
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(formatMoment("2026-12-17T18:53:00Z", "tr", now)).toBe("17.12 21:53");
      expect(formatMoment("2026-12-17T18:53:00Z", "en", now)).toBe("2026-12-17 21:53");
      // The first and the last minute of the Istanbul year.
      expect(formatMoment("2025-12-31T21:00:00Z", "tr", now)).toBe("01.01 00:00");
      expect(formatMoment("2025-12-31T20:59:00Z", "tr", now)).toBe("31.12.2025 23:59");
      expect(formatMoment("2026-12-31T20:59:00Z", "tr", now)).toBe("31.12 23:59");
      expect(formatMoment("2026-12-31T21:00:00Z", "tr", now)).toBe("01.01.2027 00:00");
      expect(formatMoment("2026-12-31T21:00:00Z", "en", now)).toBe("2027-01-01 00:00");
    }
  });

  it("takes the year of `now` in Istanbul too: at 00:00 the old year's instants grow longer", () => {
    const deadline = "2026-12-31T20:59:00Z";
    expect(formatMoment(deadline, "tr", new Date("2026-12-31T20:59:59Z"))).toBe("31.12 23:59");
    expect(formatMoment(deadline, "tr", new Date("2026-12-31T21:00:00Z"))).toBe("31.12.2026 23:59");
  });

  it("never shifts a calendar date or period across a UTC boundary", () => {
    for (const tz of ["America/Los_Angeles", "Pacific/Kiritimati"]) {
      process.env.TZ = tz;
      expect(formatCalendarDate("2026-11-01", "tr")).toBe("01.11.2026");
      expect(formatCalendarDate("2026-12-31", "en")).toBe("2026-12-31");
      expect(formatPeriod("2026-11", "tr")).toBe("Kasım 2026");
      expect(formatPeriod("2026-01", "en")).toBe("January 2026");
    }
  });

  // Slice 29: "bugün 15:42" is said only when both instants fall on the same Istanbul day.
  it("writes the clock alone for an instant of the same Istanbul day", () => {
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      const now = new Date("2027-01-02T12:00:00Z");
      expect(sameDayClock("2027-01-02T12:42:00Z", now)).toBe("15:42");
      // Another UTC day, the same Istanbul day (00:30 on the 2nd).
      expect(sameDayClock("2027-01-01T21:30:00Z", now)).toBe("00:30");
      // The same UTC day as the next instant, but still the 1st in Istanbul.
      expect(sameDayClock("2027-01-01T20:59:00Z", now)).toBeNull();
      expect(sameDayClock("2027-01-02T20:59:00Z", new Date("2027-01-02T21:00:00Z"))).toBeNull();
    }
  });

  it("counts the cosmetic SLA countdown down to zero", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    expect(remainingUntil("2026-12-09T09:12:30Z", now)).toEqual({ hours: 71, minutes: 12 });
    expect(remainingUntil("2026-12-06T09:59:59Z", now)).toBeNull();
  });
});
