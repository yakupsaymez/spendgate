import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// ADR-0027 §3: CLAUDE.md is loaded into every session, so it stays short and carries the rules;
// command options, evidence and the long texts are in docs/PROCESS.md.
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const rules = read("CLAUDE.md");
const details = read("docs/PROCESS.md");
const scripts = Object.keys(JSON.parse(read("package.json")).scripts);

const section = (heading: string) =>
  rules.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
const named = (text: string) =>
  [...text.matchAll(/\bnpm run ([\w:.-]*\w)/g)].map((m) => m[1] as string);

describe("CLAUDE.md and docs/PROCESS.md (ADR-0027 §3)", () => {
  it("keeps CLAUDE.md within 10,000 bytes, without the retired advisor rule", () => {
    expect(Buffer.byteLength(rules)).toBeLessThanOrEqual(10_000);
    expect(rules).not.toMatch(/advisor/i);
  });

  it("keeps the heading that guard-bash.mjs names", () => {
    expect(read(".claude/hooks/guard-bash.mjs")).toContain('CLAUDE.md "Known Limits"');
    expect(section("Known Limits")).not.toBe("");
  });

  it("lists the five points where the agent stops", () => {
    const points = section("Autonomous Execution Rule").match(/^\d\. .*$/gm) ?? [];
    expect(points).toHaveLength(5);
    ["plan", "■ DUR ve SOR", "ENGEL", "Canlı kontrol onaylandı mı?", "patch"].forEach((part, i) => {
      expect(points[i]).toContain(part);
    });
  });

  it("explains every command marked [P] in docs/PROCESS.md", () => {
    const marked = section("Commands")
      .split("\n")
      .filter((l) => l.startsWith("- ") && l.includes("**[P]**"));
    const commands = marked.flatMap((l) => [
      ...named(l),
      ...(l.match(/scripts\/[\w-]+\.sh/g) ?? []),
    ]);
    expect(commands).toContain("seal:drill");
    for (const command of commands) expect(details, command).toContain(command);
  });

  it("names only npm scripts that exist", () => {
    const all = [...named(rules), ...named(details)];
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((name) => !scripts.includes(name))).toEqual([]);
  });
});
