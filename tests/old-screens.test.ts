import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every client module that names `word`, except the one that defines it. */
function usersOf(word: string, home: string): string[] {
  return readdirSync("src/client", { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join("src/client", name))
    .filter((path) => path !== home && new RegExp(`\\b${word}\\b`).test(readFileSync(path, "utf8")))
    .sort();
}

// ADR-0022 §2: a screen keeps its old look until its own slice. The short date is a Savak rule, so
// the Desk, Budget and Admin go on writing the year (e2e/old-screens.spec.ts sees it on screen).
describe("AC27.1: the short date belongs to the screens that moved to Savak", () => {
  const TIME = "src/client/format/time.ts";
  const MOVED = [
    "src/client/screens/approver/",
    "src/client/screens/login/",
    "src/client/screens/desk/desk-row.tsx",
    "src/client/screens/desk/desk-states.tsx",
    "src/client/screens/desk/row-detail.tsx",
    "src/client/ui/savak",
  ];

  it("no old screen uses formatMoment", () => {
    const old = usersOf("formatMoment", TIME).filter((p) => !MOVED.some((m) => p.startsWith(m)));
    expect(old).toEqual([]);
  });

  it("the old screens still write their instants with formatInstant", () => {
    const users = usersOf("formatInstant", TIME);
    for (const screen of ["admin", "budget", "desk"]) {
      expect(
        users.some((p) => p.startsWith(`src/client/screens/${screen}/`)),
        screen,
      ).toBe(true);
    }
  });
});
