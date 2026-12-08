// Runtime half of the skip gate (AC13B.1, AC13B.2): reads Vitest and Playwright JSON reports into
// one shape: [{ file, title, ancestors, status: "passed" | "failed" | "skipped" }].
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";

export const REPORT_FILES = {
  vitest: "var/reports/vitest.json",
  playwright: "var/reports/playwright.json",
};

const toRepoPath = (root, file, prefix) => {
  const rel = isAbsolute(file) ? relative(root, file) : file;
  const posix = rel.split(sep).join("/");
  return posix.startsWith(`${prefix}/`) ? posix : `${prefix}/${posix}`;
};

const VITEST_STATUS = { passed: "passed", failed: "failed" };

function readVitest(root, report) {
  return report.testResults.flatMap((file) =>
    file.assertionResults.map((a) => ({
      file: toRepoPath(root, file.name, "tests"),
      title: a.title,
      ancestors: a.ancestorTitles ?? [],
      status: VITEST_STATUS[a.status] ?? "skipped",
    })),
  );
}

const PLAYWRIGHT_STATUS = { expected: "passed", flaky: "passed", unexpected: "failed" };

function readPlaywright(root, report) {
  const out = [];
  const visit = (suite, ancestors) => {
    const titles =
      suite.title && !suite.file?.endsWith(suite.title) ? [...ancestors, suite.title] : ancestors;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        out.push({
          file: toRepoPath(root, spec.file, "e2e"),
          title: spec.title,
          ancestors: titles,
          status: PLAYWRIGHT_STATUS[test.status] ?? "skipped",
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child, titles);
  };
  for (const suite of report.suites ?? []) visit(suite, []);
  return out;
}

/** Returns the tests of one runner's report, or null when the report file is missing. */
export function readReport(root, runner) {
  const path = join(root, REPORT_FILES[runner]);
  if (!existsSync(path)) return null;
  const report = JSON.parse(readFileSync(path, "utf8"));
  return runner === "vitest" ? readVitest(root, report) : readPlaywright(root, report);
}

/** The single deterministic summary line gate-runner relays verbatim (AC13B.2). */
export function summaryLine(runner, tests) {
  const count = (s) => tests.filter((t) => t.status === s).length;
  const passed = count("passed");
  const failed = count("failed");
  return `${runner}: koşan=${passed + failed} geçen=${passed} atlanan=${count("skipped")} başarısız=${failed}`;
}
