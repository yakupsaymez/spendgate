import { describe, expect, it } from "vitest";
import { formatDateInput, parseDateInput } from "../src/client/format/date-input";

describe("invoice date entry (E1: the date picks the envelope month)", () => {
  it("TR reads gg.aa.yyyy and EN reads ISO yyyy-mm-dd into the contract value", () => {
    expect(parseDateInput("15.11.2026", "tr")).toBe("2026-11-15");
    expect(parseDateInput(" 01.02.2026 ", "tr")).toBe("2026-02-01");
    expect(parseDateInput("2026-11-15", "en")).toBe("2026-11-15");
    expect(parseDateInput("29.02.2028", "tr")).toBe("2028-02-29");
  });

  it("rejects impossible days, two-digit years, mixed separators and the other language's form", () => {
    for (const text of ["31.02.2026", "29.02.2026", "32.01.2026", "15.13.2026", "00.11.2026"]) {
      expect(parseDateInput(text, "tr")).toBeNull();
    }
    for (const text of [
      "15.11.26",
      "15/11/2026",
      "15-11-2026",
      "15.11-2026",
      "2026-11-15",
      "",
      "5.11.2026",
    ]) {
      expect(parseDateInput(text, "tr")).toBeNull();
    }
    for (const text of [
      "2026-02-31",
      "26-11-15",
      "2026/11/15",
      "11/15/2026",
      "15.11.2026",
      "2026-1-5",
    ]) {
      expect(parseDateInput(text, "en")).toBeNull();
    }
  });

  it("formats the contract value for editing without any time zone involved", () => {
    expect(formatDateInput("2026-11-15", "tr")).toBe("15.11.2026");
    expect(formatDateInput("2026-11-15", "en")).toBe("2026-11-15");
  });
});
