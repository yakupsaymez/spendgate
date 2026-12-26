import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-product-refs.mjs");
const roots: string[] = [];

const ADR =
  "# ADR 0002\n\n## Bağlam\n\n1. not a decision\n\n## Karar\n\n1. **Kuruş.** x\n2. **Net.** y\n\n## Reddedilen\n";
const ROADMAP = "- **AC1.1** Given x\n- **AC13B.3 (refs)** Given y\n";

function product(rules: string, appendix = "| Davranış | Issue |\n|---|---|\n| d | [#41] |") {
  return `# Spec\n\n## 1. Problem\n\nfree text\n\n## 5. Kurallar\n\n${rules}\n\n## 8. Ek\n\n${appendix}\n`;
}

function run(productText: string) {
  const root = mkdtempSync(join(tmpdir(), "sg-refs-"));
  roots.push(root);
  const files: Record<string, string> = {
    "docs/PRODUCT.md": productText,
    "docs/adr/0002-money.md": ADR,
    "docs/ROADMAP.md": ROADMAP,
    "docs/archive/ROADMAP-v1-v2.md": "- **AC0.1** Given z\n",
    "docs/archive/ROADMAP-v3.md": "- **AC23C.7** Given w\n",
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const res = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-product-refs (AC13B.3)", () => {
  it("passes on the real docs/PRODUCT.md", () => {
    const res = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
  });

  it("accepts ADR items, current ACs (with a title) and archived ACs", () => {
    const rules = [
      "- **M1** a [ADR-0002 §2]",
      "- **M2** b [AC13B.3] [#41]",
      "| Kural | Ref |\n|---|---|\n| c | [AC0.1] |",
    ].join("\n");
    const res = run(product(rules));
    expect(res.status, res.output).toBe(0);
  });

  it("accepts an AC that only the v3 archive defines, and names every source (ADR-0027 §1)", () => {
    const res = run(product("- **M1** a [AC23C.7]"));
    expect(res.status, res.output).toBe(0);
    expect(run(product("- **M1** a [AC23C.8]")).output).toContain(
      "docs/ROADMAP.md or docs/archive/ROADMAP-v3.md or docs/archive/ROADMAP-v1-v2.md",
    );
  });

  it("fails on a rule without a reference, with file:line", () => {
    const res = run(product("- **M1** a [ADR-0002 §1]\n- **M2** no reference"));
    expect(res.status).toBe(1);
    expect(res.output).toContain("docs/PRODUCT.md:10: rule has no");
  });

  it("fails on a table row without a reference but not on its header", () => {
    const res = run(product("| Kural | Ref |\n|---|---|\n| c | none |"));
    expect(res.status).toBe(1);
    expect(res.output).toContain("docs/PRODUCT.md:11: rule has no");
    expect(res.output).not.toContain("docs/PRODUCT.md:9");
  });

  it("fails on an ADR item or AC id that does not exist", () => {
    const res = run(
      product("- **M1** a [ADR-0002 §3]\n- **M2** b [AC1.2]\n- **M3** c [ADR-0009 §1]"),
    );
    expect(res.status).toBe(1);
    expect(res.output).toContain("[ADR-0002 §3] does not exist");
    expect(res.output).toContain("[AC1.2] does not exist");
    expect(res.output).toContain("[ADR-0009 §1] does not exist");
  });

  it("does not count a 'Bağlam' list item as an ADR decision item", () => {
    const res = run(product("- **M1** a [ADR-0002 §1]\n- **M2** b [ADR-0002 §2]"));
    expect(res.status).toBe(0);
    expect(run(product("- **M1** a [ADR-0002 §4]")).status).toBe(1);
  });

  it("rejects [#N] alone outside the appendix and requires it inside", () => {
    const alone = run(product("- **M1** a [#41]"));
    expect(alone.status).toBe(1);
    expect(alone.output).toContain("[#N] is a reference only in the appendix");
    const missing = run(
      product("- **M1** a [AC1.1]", "| Davranış | Issue |\n|---|---|\n| d | [AC1.1] |"),
    );
    expect(missing.status).toBe(1);
    expect(missing.output).toContain("appendix row needs an issue reference");
  });

  it("fails when §5 is missing instead of passing on zero rules", () => {
    const res = run("# Spec\n\n## 1. Problem\n\n- free text\n\n## 8. Ek\n\n| d | [#41] |\n");
    expect(res.status).toBe(1);
    expect(res.output).toContain("no '## 5.' section");
  });

  it("fails when the rule sections hold no rule", () => {
    const res = run(product("only prose, no bullet or row"));
    expect(res.status).toBe(1);
    expect(res.output).toContain("found 0 rules");
  });
});
