import { describe, expect, it } from "vitest";
import { clockSuffix } from "../src/client/i18n/tr/suffix";

describe("the Turkish locative suffix of a clock time, as it is read aloud", () => {
  it.each([
    ["16:38", "'de"],
    ["09:40", "'ta"],
    ["15:15", "'te"],
    ["11:20", "'de"],
    ["16:30", "'da"],
    ["16:03", "'te"],
    ["16:41", "'de"],
    ["16:00", "'da"],
    ["17:00", "'de"],
    ["20:00", "'de"],
    ["10:00", "'da"],
    ["00:00", "'da"],
    ["00:09", "'da"],
    ["12:50", "'de"],
  ])("%s%s", (clock, suffix) => {
    expect(clockSuffix(clock)).toBe(suffix);
  });

  it("reads the time at the end of a dated moment", () => {
    expect(clockSuffix("01.01 16:38")).toBe("'de");
    expect(clockSuffix("17.12 09:00")).toBe("'da");
  });
});
