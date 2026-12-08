import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-skips.mjs");
const roots: string[] = [];

function fixture(files: Record<string, string | object>): string {
  const root = mkdtempSync(join(tmpdir(), "sg-skips-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

function run(root: string, args: string[] = [], env: Record<string, string> = {}) {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root, ...args], {
    encoding: "utf8",
    env: { ...process.env, CI: "", ...env },
  });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

const entry = (file: string, test: string, extra: object = {}) => ({
  file,
  test,
  count: 1,
  reason: "needs a special environment",
  issue: 1,
  ci: "skip",
  ...extra,
});

const vitestReport = (file: string, tests: [string, string, string[]?][]) => ({
  testResults: [
    {
      name: file,
      assertionResults: tests.map(([title, status, ancestorTitles]) => ({
        title,
        status,
        ancestorTitles: ancestorTitles ?? [],
      })),
    },
  ],
});

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-skips static scan (AC13B.1)", () => {
  it("passes on the real repository", () => {
    const res = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
  });

  it("fails on every unregistered skip form and names file:line", () => {
    const cases = [
      'it.skip("a", () => {});',
      'it.todo("a");',
      'test.fixme("a", async () => {});',
      'it.skipIf(process.env.X === "1")("a", () => {});',
      'it.runIf(false)("a", () => {});',
      'describe.skip("a", () => {});',
      'it("a", (ctx) => { ctx.skip(); });',
      'test.skip(process.env.X !== "1", "on request only");',
      'it.skip.each([1, 2])("a %s", () => {});',
      'describe.skip.each([1])("a", () => {});',
      'it.skip.for([1])("a", () => {});',
      'it.todo.each([1])("a %s");',
      'it("a", { skip: true }, () => {});',
      'it("a", { timeout: 5, skip: process.env.X === "1" }, () => {});',
      'describe("a", { todo: true }, () => {});',
      'test("a", {\n  skip: true,\n}, () => {});',
    ];
    for (const code of cases) {
      const res = run(fixture({ "tests/x.test.ts": `${code}\n` }));
      expect(res.status, code).toBe(1);
      expect(res.output, code).toContain("tests/x.test.ts:1");
    }
  });

  it("passes when each skip is registered by file and test or describe title", () => {
    const root = fixture({
      "tests/x.test.ts": [
        'describe.skipIf(!on)("drill", () => { it("one", () => {}); it("two", () => {}); });',
        'it("needs icu", async (ctx) => { if (!icu) ctx.skip(); });',
      ].join("\n"),
      "e2e/audit.spec.ts":
        'test.skip(process.env.A !== "1", "on request");\ntest("shot", () => {});\n',
      "tests/skip-allowlist.json": [
        entry("tests/x.test.ts", "drill", { count: 2 }),
        entry("tests/x.test.ts", "needs icu", { ci: "run" }),
        entry("e2e/audit.spec.ts", "*"),
      ],
    });
    expect(run(root).status).toBe(0);
  });

  it("registers a chained .each/.for skip by the title in its second call", () => {
    const root = fixture({
      "tests/x.test.ts": 'it.skip.each([1, 2])("case %s", () => {});\n',
      "tests/skip-allowlist.json": [entry("tests/x.test.ts", "case %s")],
    });
    expect(run(root).status).toBe(0);
  });

  it("registers an options-object skip by its test title", () => {
    const root = fixture({
      "tests/x.test.ts":
        'it("case", { skip: !on }, () => {});\nit("plain", { timeout: 5 }, () => {});\n',
      "tests/skip-allowlist.json": [entry("tests/x.test.ts", "case")],
    });
    expect(run(root).status).toBe(0);
  });

  it("never allows .only, even when registered or chained", () => {
    const chained = run(
      fixture({ "tests/x.test.ts": 'test.only.each([1])("focus", () => {});\n' }),
    );
    expect(chained.status).toBe(1);
    expect(chained.output).toContain(".only is never allowed");

    const option = run(fixture({ "tests/x.test.ts": 'it("focus", { only: true }, () => {});\n' }));
    expect(option.status).toBe(1);
    expect(option.output).toContain(".only is never allowed");

    const root = fixture({
      "tests/x.test.ts": 'it.only("focus", () => {});\n',
      "tests/skip-allowlist.json": [entry("tests/x.test.ts", "focus")],
    });
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(".only is never allowed");
  });

  it("ignores skip calls inside strings and comments", () => {
    const code = 'const s = "it.skip(\\"x\\")"; // it.only("y")\nconst t = `test.fixme(z)`;\n';
    expect(run(fixture({ "tests/x.test.ts": code })).status).toBe(0);
  });

  it("fails on a stale entry and on an entry without issue or ci", () => {
    const stale = run(fixture({ "tests/skip-allowlist.json": [entry("tests/x.test.ts", "gone")] }));
    expect(stale.status).toBe(1);
    expect(stale.output).toContain("stale entry");
    const root = fixture({
      "tests/x.test.ts": 'it.skip("a", () => {});\n',
      "tests/skip-allowlist.json": [{ file: "tests/x.test.ts", test: "a", count: 1, reason: "r" }],
    });
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain("issue must be");
    expect(res.output).toContain('ci must be "run" or "skip"');
  });
});

describe("check-skips run reports (AC13B.1, AC13B.2)", () => {
  const allowlist = [
    entry("tests/x.test.ts", "drill", { count: 2 }),
    entry("tests/x.test.ts", "needs icu", { ci: "run" }),
  ];

  it("fails when the report is missing and --reset deletes a stale one", () => {
    const root = fixture({ "var/reports/vitest.json": vitestReport("tests/x.test.ts", []) });
    expect(run(root, ["--reset", "vitest"]).status).toBe(0);
    expect(existsSync(join(root, "var/reports/vitest.json"))).toBe(false);
    const res = run(root, ["--vitest"]);
    expect(res.status).toBe(1);
    expect(res.output).toContain("var/reports/vitest.json is missing");
  });

  it("compares skipped tests per file with the summed allowlist count", () => {
    const report = (skipped: number) =>
      vitestReport("tests/x.test.ts", [
        ["ok", "passed"],
        ...Array.from({ length: skipped }, (_, i): [string, string, string[]] => [
          `t${i}`,
          "skipped",
          ["drill"],
        ]),
      ]);
    const ok = run(
      fixture({ "tests/skip-allowlist.json": allowlist, "var/reports/vitest.json": report(3) }),
      ["--vitest"],
    );
    expect(ok.status, ok.output).toBe(0);
    expect(ok.output).toContain("vitest: koşan=1 geçen=1 atlanan=3 başarısız=0");
    const over = run(
      fixture({ "tests/skip-allowlist.json": allowlist, "var/reports/vitest.json": report(4) }),
      ["--vitest"],
    );
    expect(over.status).toBe(1);
    expect(over.output).toContain("4 skipped test(s), allowlist permits 3");
  });

  it('fails in CI when a ci:"run" entry was skipped, and allows ci:"skip" entries', () => {
    const root = fixture({
      "tests/skip-allowlist.json": allowlist,
      "var/reports/vitest.json": vitestReport("tests/x.test.ts", [
        ["needs icu", "skipped"],
        ["one", "skipped", ["drill"]],
      ]),
    });
    expect(run(root, ["--vitest"]).status).toBe(0);
    const ci = run(root, ["--vitest"], { CI: "true" });
    expect(ci.status).toBe(1);
    expect(ci.output).toContain('"needs icu" is marked ci:"run" but skipped in CI');
    expect(ci.output).not.toContain('"drill"');
  });

  it("reads Playwright skipped tests from the JSON report", () => {
    const report = {
      suites: [
        {
          title: "audit.spec.ts",
          file: "audit.spec.ts",
          specs: [{ title: "shot", file: "audit.spec.ts", tests: [{ status: "skipped" }] }],
        },
      ],
    };
    const res = run(fixture({ "var/reports/playwright.json": report }), ["--playwright"]);
    expect(res.status).toBe(1);
    expect(res.output).toContain("e2e/audit.spec.ts: 1 skipped test(s), allowlist permits 0");
    expect(res.output).toContain("playwright: koşan=0 geçen=0 atlanan=1 başarısız=0");
  });
});

describe("check-skips --changed (AC13B.2)", () => {
  const git = (root: string, ...a: string[]) =>
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: root });

  function repoWithChangedTest(report: object) {
    const root = fixture({ "README.md": "x\n" });
    git(root, "init", "-q", "-b", "main");
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "base");
    git(root, "switch", "-q", "-c", "slice/1-x");
    mkdirSync(join(root, "tests"), { recursive: true });
    writeFileSync(join(root, "tests/new.test.ts"), 'it("a", () => {});\n');
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "test");
    mkdirSync(join(root, "var/reports"), { recursive: true });
    writeFileSync(join(root, "var/reports/vitest.json"), JSON.stringify(report));
    return root;
  }

  it("passes when every changed test file ran and passed", () => {
    const root = repoWithChangedTest(vitestReport(`tests/new.test.ts`, [["a", "passed"]]));
    const res = run(root, ["--changed", "main"]);
    expect(res.status, res.output).toBe(0);
  });

  it("names a changed test file that did not run, was skipped or failed", () => {
    const absent = run(repoWithChangedTest(vitestReport("tests/other.test.ts", [])), [
      "--changed",
      "main",
    ]);
    expect(absent.status).toBe(1);
    expect(absent.output).toContain("tests/new.test.ts: not in the vitest report");
    const skipped = run(
      repoWithChangedTest(vitestReport("tests/new.test.ts", [["a", "skipped"]])),
      ["--changed", "main"],
    );
    expect(skipped.status).toBe(1);
    expect(skipped.output).toContain("tests/new.test.ts: geçen=0 atlanan=1 başarısız=0");
  });
});
