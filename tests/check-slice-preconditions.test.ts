import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-slice-preconditions.mjs");
const roots: string[] = [];

const ROADMAP = [
  "# Plan",
  "## Dilim 13B — Süreç",
  "- **G13B.1** owner copies agents",
  "- **K13B.1** agent precedence",
  "- **AC13B.1** not a precondition",
  "## Dilim 14 — Smoke",
  "- **G14.1** ruleset",
  "## Dilim 17 — Eval",
  "- **G17.1 (isteğe bağlı)** old format: the suffix inside the bold text",
  "- **G17.2** (isteğe bağlı) new format: the suffix right after the bold id",
  "- **K17.1** plain",
  "",
].join("\n");

function fixture(discovery: string | null, slice = "13b") {
  const root = mkdtempSync(join(tmpdir(), "sg-pre-"));
  roots.push(root);
  const files: Record<string, string> = { "docs/ROADMAP.md": ROADMAP };
  if (discovery !== null) files[`docs/discovery/slice-${slice}.md`] = discovery;
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}

function run(root: string, args: string[], env: Record<string, string> = {}) {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root, ...args], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_HEAD_REF: "", ...env },
  });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

const ANSWERED = [
  "- **G13B.1** KARŞILANDI: copied, cmp identical",
  "- **K13B.1** KARŞILANDI: docs | KALAN: merge sonrası — ruleset",
].join("\n");

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-slice-preconditions (AC13B.5)", () => {
  it("passes on the real repository", () => {
    const res = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
  });

  it("passes outside slice branches", () => {
    expect(run(fixture(null), ["--branch", "main"]).status).toBe(0);
    expect(run(fixture(null), ["--branch", "chore/x"]).status).toBe(0);
  });

  it("fails on a slice branch without its lowercase discovery file", () => {
    const res = run(fixture(null), ["--branch", "slice/13b-process"]);
    expect(res.status).toBe(1);
    expect(res.output).toContain("docs/discovery/slice-13b.md is missing");
  });

  it("fails when an id is unanswered and names it", () => {
    const res = run(fixture("- **G13B.1** KARŞILANDI: copied\n- **K13B.1** TODO"), [
      "--branch",
      "slice/13b-process",
    ]);
    expect(res.status).toBe(1);
    expect(res.output).toContain("K13B.1 has no");
    expect(res.output).not.toContain("G13B.1 has no");
    expect(res.output).not.toContain("G14.1");
  });

  it("accepts the three answers and a KALAN suffix; reads GITHUB_HEAD_REF in CI", () => {
    const root = fixture(`${ANSWERED}\n`);
    expect(run(root, ["--branch", "slice/13b-x"]).status).toBe(0);
    expect(run(root, [], { GITHUB_HEAD_REF: "slice/13b-x" }).status).toBe(0);
    const optional = fixture(
      "- **G13B.1** İSTEĞE BAĞLI YOK: skipped\n- **K13B.1** ENGEL: no docs\n",
    );
    expect(run(optional, ["--branch", "slice/13b-x"]).status).toBe(0);
  });

  it("--require-closed fails on ENGEL and on a KALAN that is not 'merge sonrası'", () => {
    expect(run(fixture(ANSWERED), ["--branch", "slice/13b-x", "--require-closed"]).status).toBe(0);
    const open = run(
      fixture("- **G13B.1** KARŞILANDI: owner | KALAN: Filtre 2 adım 7\n- **K13B.1** ENGEL: none"),
      ["--branch", "slice/13b-x", "--require-closed"],
    );
    expect(open.status).toBe(1);
    expect(open.output).toContain("G13B.1 has an open KALAN: Filtre 2 adım 7");
    expect(open.output).toContain("K13B.1 is ENGEL");
  });

  it("AC23B.1: collects both suffix formats and fails when either is unanswered", () => {
    const none = run(fixture("- **K17.1** KARŞILANDI: plain\n", "17"), ["--branch", "slice/17-x"]);
    expect(none.status).toBe(1);
    expect(none.output).toContain("G17.1 has no");
    expect(none.output).toContain("G17.2 has no");
    expect(none.output).not.toContain("K17.1 has no");
    const oldOnly = run(
      fixture("- **G17.1** İSTEĞE BAĞLI YOK: x\n- **K17.1** KARŞILANDI: y\n", "17"),
      ["--branch", "slice/17-x"],
    );
    expect(oldOnly.status).toBe(1);
    expect(oldOnly.output).toContain("G17.2 has no");
    expect(oldOnly.output).not.toContain("G17.1 has no");
  });

  it("AC23B.1: accepts answers written plain or with the suffix in either place", () => {
    const answers = [
      "- **G17.1 (isteğe bağlı)** İSTEĞE BAĞLI YOK: no key",
      "- **G17.2** (isteğe bağlı) KARŞILANDI: key present",
      "- **K17.1** KARŞILANDI: measured",
    ].join("\n");
    const res = run(fixture(`${answers}\n`, "17"), ["--branch", "slice/17-x", "--require-closed"]);
    expect(res.status, res.output).toBe(0);
    expect(res.output).toContain("answers 3 precondition(s)");
    const plain =
      "- **G17.1** İSTEĞE BAĞLI YOK: a\n- **G17.2** KARŞILANDI: b\n- **K17.1** ENGEL: c";
    expect(run(fixture(plain, "17"), ["--branch", "slice/17-x"]).status).toBe(0);
  });
});
