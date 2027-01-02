import { describe, expect, it } from "vitest";
import {
  moveSelection,
  nextPeriod,
  periodsOf,
  settleSelection,
} from "../src/client/screens/desk/desk-model";
import { row } from "./desk-group-rows";

describe("what is left of the desk model (DESIGN §7.7)", () => {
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
