import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-adr-gate.mjs");

function gate(nameStatus: string[]) {
  const res = spawnSync(process.execPath, [SCRIPT, "--stdin"], {
    input: `${nameStatus.join("\n")}\n`,
    encoding: "utf8",
  });
  return res.status;
}

describe("check-adr-gate", () => {
  it("fails when a protected doc changes without an ADR", () => {
    expect(gate(["M\tdocs/PRODUCT.md"])).toBe(1);
    expect(gate(["M\tdocs/ROADMAP.md", "M\tsrc/server/app.ts"])).toBe(1);
    expect(gate(["M\tdocs/MILESTONES.md"])).toBe(1);
  });

  it("passes when a protected doc changes with a new or updated ADR", () => {
    expect(gate(["M\tdocs/PRODUCT.md", "A\tdocs/adr/0003-schema-evolution.md"])).toBe(0);
    expect(gate(["M\tdocs/ROADMAP.md", "M\tdocs/adr/0001-tech-stack-and-boundaries.md"])).toBe(0);
  });

  it("passes when no protected doc changes", () => {
    expect(gate(["M\tsrc/server/app.ts"])).toBe(0);
    expect(gate([])).toBe(0);
  });

  it("does not count a deleted ADR as justification", () => {
    expect(
      gate(["M\tdocs/PRODUCT.md", "D\tdocs/adr/0002-money-ledger-and-quarantine-rules.md"]),
    ).toBe(1);
  });
});
