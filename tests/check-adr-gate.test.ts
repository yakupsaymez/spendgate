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
    expect(gate(["M\tdocs/ROADMAP.md", "M\tsrc/server/app.ts"])).toBe(1);
    expect(gate(["M\tdocs/MILESTONES.md"])).toBe(1);
  });

  it("passes when a protected doc changes with a new or updated ADR", () => {
    expect(gate(["M\tdocs/MILESTONES.md", "A\tdocs/adr/0003-schema-evolution.md"])).toBe(0);
    expect(gate(["M\tdocs/ROADMAP.md", "M\tdocs/adr/0001-tech-stack-and-boundaries.md"])).toBe(0);
  });

  it("no longer protects docs/PRODUCT.md (AC13B.4: product-sync owns it)", () => {
    expect(gate(["M\tdocs/PRODUCT.md"])).toBe(0);
  });

  it("fails on any change to an existing archive file, even with an ADR (AC13B.4)", () => {
    const adr = "M\tdocs/adr/0008-v3-scope-and-contract-consolidation.md";
    expect(gate(["M\tdocs/archive/PRODUCT-v1.0.md", adr])).toBe(1);
    expect(gate(["D\tdocs/archive/ROADMAP-v1-v2.md", adr])).toBe(1);
    expect(gate(["R100\tdocs/archive/MILESTONES-v1-v2.md\tdocs/old.md", adr])).toBe(1);
    expect(gate(["A\tdocs/archive/NEW.md", "M\tdocs/ROADMAP.md", adr])).toBe(0);
  });

  it("passes when no protected doc changes", () => {
    expect(gate(["M\tsrc/server/app.ts"])).toBe(0);
    expect(gate([])).toBe(0);
  });

  it("does not count a deleted ADR as justification", () => {
    expect(
      gate(["M\tdocs/ROADMAP.md", "D\tdocs/adr/0002-money-ledger-and-quarantine-rules.md"]),
    ).toBe(1);
  });
});
