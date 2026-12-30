import { describe, expect, it } from "vitest";
import { countSuffix } from "../src/client/i18n/tr/approval";

describe("the Turkish suffix of a count: “9 kontrolün 9'u”", () => {
  it.each([
    [1, "'i"],
    [2, "'si"],
    [3, "'ü"],
    [4, "'ü"],
    [5, "'i"],
    [6, "'sı"],
    [7, "'si"],
    [8, "'i"],
    [9, "'u"],
    [10, "'u"],
    [13, "'ü"],
    [20, "'si"],
    [30, "'u"],
    [40, "'ı"],
    [50, "'si"],
    [60, "'ı"],
    [70, "'i"],
    [80, "'i"],
    [90, "'ı"],
    [100, "'ü"],
    [107, "'si"],
  ])("%i%s", (n, suffix) => {
    expect(countSuffix(n)).toBe(suffix);
  });
});
