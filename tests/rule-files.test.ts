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
    const parts = [
      ["plan"],
      ["■ DUR ve SOR"],
      ["ENGEL"],
      ["live check", "approval"],
      ["patch", "waits for approval", "never applies it"],
    ];
    parts.forEach((words, i) => {
      for (const word of words) expect(points[i]).toContain(word);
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

describe("approval records (ADR-0029)", () => {
  const paragraph = (start: string) =>
    section("Autonomous Execution Rule")
      .split("\n")
      .find((l) => l.startsWith(`**${start}`)) ?? "";

  it("hands off at 80% of the context, not at 60%", () => {
    for (const text of [rules, details]) {
      expect(text).toMatch(/80%/);
      expect(text).not.toMatch(/60\s?%|%\s?60/);
    }
    expect(read("docs/ELESTIRMEN.md")).toContain("%80");
  });

  it("asks for no fixed approval sentence", () => {
    for (const text of [rules, details]) expect(text).not.toContain("Canlı kontrol onaylandı mı?");
  });

  it("says what an approval is and what a record covers", () => {
    const approval = paragraph("Approval");
    for (const part of [
      "product owner's word",
      "record",
      "work, commit and scope",
      "a new commit voids a push, PR or merge approval",
      "does not count",
      "Yalnız metin",
    ]) {
      expect(approval).toContain(part);
    }
  });

  it("lists what is always asked", () => {
    const asked = paragraph("Always asked");
    for (const part of [
      "passwords",
      "keys",
      "permanent deletion",
      "the live system",
      "publishing",
      "money",
      "loosening a permission or protection",
      "`CLAUDE.md` text and locked-file patches: asked unless the owner's word",
    ]) {
      expect(asked).toContain(part);
    }
  });

  it("needs an approval for every push, PR and merge, not only for a behavior change", () => {
    const gate = section("Working Protocol")
      .split("\n")
      .find((l) => l.startsWith("- **Branch & Live Gate:**"));
    expect(gate).toContain("Every `git push`, PR and merge needs a valid approval of the HEAD");
  });

  it("carries the same rules in the slice commands", () => {
    const skill = (name: string) => read(`.claude/skills/${name}/SKILL.md`);
    const finish = skill("slice-finish");
    expect(finish).toContain("`git rev-parse HEAD` is the approved commit");
    expect(finish).not.toContain("Canlı kontrol onaylandı mı?");
    expect(finish).not.toContain("explicit approval");
    expect(finish).not.toContain("Leave final merge to the user");
    const merge = skill("slice-merge");
    expect(merge).toContain("`headRefOid` must equal the approved commit");
    expect(merge).toContain("--match-head-commit <approved commit>");
    expect(merge).not.toContain("IS the live-verification approval");
    const stop = skill("slice-start")
      .split("\n")
      .find((l) => l.startsWith("7a."));
    expect(stop).toContain("wait for the critic's result");
    expect(stop).toContain("80%");
  });
});
