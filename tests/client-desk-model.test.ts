import { describe, expect, it } from "vitest";
import {
  moveSelection,
  nextPeriod,
  periodsOf,
  settleSelection,
  stopOf,
} from "../src/client/screens/desk/desk-model";
import { precheck, row } from "./desk-group-rows";

describe("what is left of the desk model (DESIGN §7.7, §8f)", () => {
  it("names the pre-check outcomes that block SUBMIT, and no other", () => {
    expect(stopOf(row({ precheck: precheck("SHORT") }))).toEqual({
      kind: "stop",
      stop: "SHORT",
      shortMinor: 2_500,
    });
    for (const stop of ["NO_ENVELOPE", "PERIOD_CLOSED"] as const) {
      expect(stopOf(row({ precheck: precheck(stop) }))).toEqual({ kind: "stop", stop });
    }
    expect(stopOf(row({ precheck: precheck("OK") }))).toBeNull();
    expect(stopOf(row())).toBeNull();
  });

  it("lists the periods once, in order, and cycles through them from all periods", () => {
    const rows = ["2026-12", "2026-11", "2026-12", null].map((period) => row({ period }));
    expect(periodsOf(rows)).toEqual(["2026-11", "2026-12"]);
    // Shift+D walks the picker's order: all periods, then the newest month first.
    expect(nextPeriod(["2026-11", "2026-12"], null)).toBe("2026-12");
    expect(nextPeriod(["2026-11", "2026-12"], "2026-12")).toBe("2026-11");
    expect(nextPeriod(["2026-11", "2026-12"], "2026-11")).toBeNull();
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
