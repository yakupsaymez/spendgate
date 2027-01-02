import { describe, expect, it } from "vitest";
import { barParts } from "../src/client/screens/desk/budget-parts";

const parts = (limit: number, ledger: number, reserved: number, net: number) =>
  barParts({ limitMinor: limit, ledgerMinor: ledger, reservedMinor: reserved }, net);

describe("the budget bar's parts (AC29.13)", () => {
  it("cuts the parts from their running total, so rounding never adds up past the budget", () => {
    // Each third alone rounds down to 33; the running total does not lose the remainder.
    expect(parts(3_000, 1_000, 1_000, 1_000)).toEqual({
      posted: 33,
      pending: 33,
      mine: 34,
      short: 0,
      cut: false,
    });
  });

  it("leaves what is left empty", () => {
    expect(parts(1_000, 200, 300, 100)).toMatchObject({
      posted: 20,
      pending: 30,
      mine: 10,
      short: 0,
    });
  });

  it("scales to the whole need when the budget is short, the wall at the budget", () => {
    // 1.250 needed of 1.000: the wall stands at 80 %, the missing part beyond it.
    expect(parts(1_000, 500, 250, 500)).toEqual({
      posted: 40,
      pending: 20,
      mine: 20,
      short: 20,
      cut: false,
    });
  });

  it("stops scaling at twice the budget and says the missing part is cut", () => {
    expect(parts(1_000, 0, 0, 5_000)).toEqual({
      posted: 0,
      pending: 0,
      mine: 50,
      short: 50,
      cut: true,
    });
  });

  it("keeps a sliver of the missing part visible", () => {
    const p = parts(100_000, 0, 0, 100_001);
    expect(p.short).toBe(2);
    expect(p.mine).toBe(98);
  });
});
